import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDatabase } from './db/database.js';
import { WoodMeterRepository, ValidationError } from './db/repositories.js';
import { JsonWoodMeterRepository } from './db/jsonRepository.js';
import { generateBillPdf, generateReportPdf } from './utils/pdf.js';
import { generateReportXlsx } from './utils/xlsx.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function resolveExistingDir(candidates) {
  for (const dir of candidates) {
    if (fs.existsSync(dir)) return dir;
  }
  return candidates[0];
}

const PUBLIC_DIR = resolveExistingDir([
  path.join(__dirname, 'public'),
  path.join(process.cwd(), 'src', 'public'),
]);
const SHARED_DIR = resolveExistingDir([
  path.join(__dirname, 'shared'),
  path.join(process.cwd(), 'src', 'shared'),
]);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

function sendJson(res, statusCode, data) {
  const payload = JSON.stringify(data);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(payload);
}

function sendBinary(res, statusCode, contentType, filename, buffer) {
  res.writeHead(statusCode, {
    'Content-Type': contentType,
    'Content-Disposition': `attachment; filename="${filename}"`,
    'Content-Length': buffer.length,
    'Cache-Control': 'no-store',
  });
  res.end(buffer);
}

function readJsonBody(req) {
  if (req.body !== undefined) {
    if (req.body === null) return Promise.resolve({});
    if (Buffer.isBuffer(req.body)) {
      const str = req.body.toString('utf8').trim();
      try {
        return Promise.resolve(str ? JSON.parse(str) : {});
      } catch {
        return Promise.reject(new ValidationError('Invalid JSON payload.'));
      }
    }
    if (typeof req.body === 'string') {
      const str = req.body.trim();
      try {
        return Promise.resolve(str ? JSON.parse(str) : {});
      } catch {
        return Promise.reject(new ValidationError('Invalid JSON payload.'));
      }
    }
    return Promise.resolve(req.body);
  }

  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 5 * 1024 * 1024) {
        reject(new ValidationError('Request body too large.'));
      }
    });
    req.on('end', () => {
      if (!raw.trim()) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new ValidationError('Invalid JSON payload.'));
      }
    });
    req.on('error', reject);
  });
}

function serveStaticFile(res, filePath) {
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    return false;
  }
  const ext = path.extname(filePath);
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  const data = fs.readFileSync(filePath);
  res.writeHead(200, { 'Content-Type': contentType });
  res.end(data);
  return true;
}

export function createAppServer({ dbPath } = {}) {
  const resolvedDbPath =
    dbPath ||
    process.env.WOODMETER_DB ||
    (process.env.VERCEL
      ? '/tmp/woodmeter.db'
      : path.join(__dirname, '..', 'data', 'woodmeter.db'));

  let db = null;
  let repo = null;
  let initPromise = null;

  async function ensureReady() {
    if (repo) return repo;
    if (!initPromise) {
      initPromise = (async () => {
        try {
          db = await createDatabase(resolvedDbPath);
        } catch (err) {
          console.warn('SQLite init failed, falling back to JSON store:', err?.message || err);
          db = null;
        }
        if (db) {
          repo = new WoodMeterRepository(db);
        } else {
          const jsonPath =
            resolvedDbPath === ':memory:'
              ? null
              : resolvedDbPath.replace(/\.db$/i, '.json');
          repo = new JsonWoodMeterRepository(jsonPath);
        }
        server.db = db;
        server.repo = repo;
        return repo;
      })();
    }
    return initPromise;
  }

  const requestHandler = async (req, res) => {
    try {
      await ensureReady();
      const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
      const pathname = url.pathname;
      const method = req.method.toUpperCase();

      // ==================== API ROUTES ====================
      if (pathname.startsWith('/api/')) {
        if (method === 'GET' && pathname === '/api/health') {
          return sendJson(res, 200, { ok: true });
        }

        if (method === 'GET' && pathname === '/api/dashboard') {
          return sendJson(res, 200, repo.getDashboardStats());
        }

        // Settings
        if (pathname === '/api/settings') {
          if (method === 'GET') {
            return sendJson(res, 200, repo.getSettings());
          }
          if (method === 'PUT') {
            const body = await readJsonBody(req);
            return sendJson(res, 200, repo.updateSettings(body));
          }
        }

        // Customers
        if (pathname === '/api/customers') {
          if (method === 'GET') {
            const search = url.searchParams.get('search') || '';
            return sendJson(res, 200, repo.listCustomers(search));
          }
          if (method === 'POST') {
            const body = await readJsonBody(req);
            return sendJson(res, 201, repo.createCustomer(body));
          }
        }
        const custMatch = pathname.match(/^\/api\/customers\/(\d+)$/);
        if (custMatch) {
          const id = Number(custMatch[1]);
          if (method === 'GET') {
            const customer = repo.getCustomer(id);
            return customer
              ? sendJson(res, 200, customer)
              : sendJson(res, 404, { error: 'Customer not found.' });
          }
          if (method === 'PUT') {
            const body = await readJsonBody(req);
            const customer = repo.updateCustomer(id, body);
            return customer
              ? sendJson(res, 200, customer)
              : sendJson(res, 404, { error: 'Customer not found.' });
          }
          if (method === 'DELETE') {
            const ok = repo.deleteCustomer(id);
            return ok
              ? sendJson(res, 200, { deleted: true })
              : sendJson(res, 404, { error: 'Customer not found.' });
          }
        }

        // Bills
        if (method === 'GET' && pathname === '/api/bills/next-number') {
          return sendJson(res, 200, { billNumber: repo.getNextBillNumber() });
        }

        if (pathname === '/api/bills') {
          if (method === 'GET') {
            const bills = repo.listBills({
              search: url.searchParams.get('search') || '',
              customerId: url.searchParams.get('customerId') || '',
              dateFrom: url.searchParams.get('dateFrom') || '',
              dateTo: url.searchParams.get('dateTo') || '',
              status: url.searchParams.get('status') || '',
            });
            return sendJson(res, 200, bills);
          }
          if (method === 'POST') {
            const body = await readJsonBody(req);
            return sendJson(res, 201, repo.createBill(body));
          }
        }

        const billPdfMatch = pathname.match(/^\/api\/bills\/(\d+)\/pdf$/);
        if (billPdfMatch && method === 'GET') {
          const bill = repo.getBill(Number(billPdfMatch[1]));
          if (!bill) {
            return sendJson(res, 404, { error: 'Bill not found.' });
          }
          const settings = repo.getSettings();
          const pdfBuf = generateBillPdf(bill, settings);
          const safeName = bill.billNumber.replace(/[^a-zA-Z0-9_-]/g, '_');
          return sendBinary(
            res,
            200,
            'application/pdf',
            `Bill_${safeName}.pdf`,
            pdfBuf
          );
        }

        const billMatch = pathname.match(/^\/api\/bills\/(\d+)$/);
        if (billMatch) {
          const id = Number(billMatch[1]);
          if (method === 'GET') {
            const bill = repo.getBill(id);
            return bill
              ? sendJson(res, 200, bill)
              : sendJson(res, 404, { error: 'Bill not found.' });
          }
          if (method === 'PUT') {
            const body = await readJsonBody(req);
            const bill = repo.updateBill(id, body);
            return bill
              ? sendJson(res, 200, bill)
              : sendJson(res, 404, { error: 'Bill not found.' });
          }
          if (method === 'DELETE') {
            const ok = repo.deleteBill(id);
            return ok
              ? sendJson(res, 200, { deleted: true })
              : sendJson(res, 404, { error: 'Bill not found.' });
          }
        }

        // Measurements
        if (pathname === '/api/measurements') {
          if (method === 'GET') {
            const rows = repo.listMeasurements({
              search: url.searchParams.get('search') || '',
              customerName: url.searchParams.get('customerName') || '',
              mobile: url.searchParams.get('mobile') || '',
              woodType: url.searchParams.get('woodType') || 'all',
              dateFrom: url.searchParams.get('dateFrom') || '',
              dateTo: url.searchParams.get('dateTo') || '',
              billId: url.searchParams.get('billId') || '',
            });
            return sendJson(res, 200, rows);
          }
          if (method === 'POST') {
            const body = await readJsonBody(req);
            return sendJson(res, 201, repo.createStandaloneMeasurements(body));
          }
        }

        const measMatch = pathname.match(/^\/api\/measurements\/(\d+)$/);
        if (measMatch) {
          const id = Number(measMatch[1]);
          if (method === 'GET') {
            const m = repo.getMeasurement(id);
            return m
              ? sendJson(res, 200, m)
              : sendJson(res, 404, { error: 'Measurement not found.' });
          }
          if (method === 'PUT') {
            const body = await readJsonBody(req);
            const result = repo.updateMeasurement(id, body);
            return result
              ? sendJson(res, 200, result)
              : sendJson(res, 404, { error: 'Measurement not found.' });
          }
          if (method === 'DELETE') {
            const result = repo.deleteMeasurement(id);
            return result
              ? sendJson(res, 200, result)
              : sendJson(res, 404, { error: 'Measurement not found.' });
          }
        }

        // Reports
        if (method === 'GET' && pathname === '/api/reports') {
          const filters = {
            dateFrom: url.searchParams.get('dateFrom') || '',
            dateTo: url.searchParams.get('dateTo') || '',
          };
          return sendJson(res, 200, repo.getReports(filters));
        }

        if (method === 'GET' && pathname === '/api/reports/export') {
          const format = (url.searchParams.get('format') || 'xlsx').toLowerCase();
          const filters = {
            dateFrom: url.searchParams.get('dateFrom') || '',
            dateTo: url.searchParams.get('dateTo') || '',
          };
          const report = repo.getReports(filters);
          const settings = repo.getSettings();
          const dateTag = new Date().toISOString().slice(0, 10);

          if (format === 'pdf') {
            const buf = generateReportPdf(report, settings, filters);
            return sendBinary(
              res,
              200,
              'application/pdf',
              `WoodMeter_Report_${dateTag}.pdf`,
              buf
            );
          }

          const xlsxBuf = generateReportXlsx(report);
          return sendBinary(
            res,
            200,
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            `WoodMeter_Report_${dateTag}.xlsx`,
            xlsxBuf
          );
        }

        return sendJson(res, 404, { error: 'API endpoint not found.' });
      }

      // ==================== SHARED & STATIC FILES ====================
      if (pathname === '/shared/calculations.js') {
        const sharedFile = path.join(SHARED_DIR, 'calculations.js');
        if (serveStaticFile(res, sharedFile)) return;
      }

      const safeRelPath = path
        .normalize(pathname === '/' ? '/index.html' : pathname)
        .replace(/^(\.\.(\/|\\|$))+/, '');
      const fullPath = path.join(PUBLIC_DIR, safeRelPath);
      if (fullPath.startsWith(PUBLIC_DIR) && serveStaticFile(res, fullPath)) {
        return;
      }

      // SPA fallback
      const indexFile = path.join(PUBLIC_DIR, 'index.html');
      if (serveStaticFile(res, indexFile)) return;

      res.writeHead(404);
      res.end('Not Found');
    } catch (err) {
      if (err instanceof ValidationError || err.statusCode === 400) {
        return sendJson(res, 400, { error: err.message });
      }
      console.error('Server error:', err);
      return sendJson(res, 500, { error: 'Internal server error.' });
    }
  };

  const server = http.createServer(requestHandler);
  server.db = db;
  server.repo = repo;
  server.ensureReady = ensureReady;
  server.handleHttp = requestHandler;
  server.closeDb = () => {
    if (db && typeof db.close === 'function') db.close();
  };
  return server;
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const port = Number(process.env.PORT) || 3456;
  const host = process.env.HOST || '127.0.0.1';
  const server = createAppServer();
  server.listen(port, host, () => {
    console.log(`WoodMeter server running at http://${host}:${port}`);
  });
}
