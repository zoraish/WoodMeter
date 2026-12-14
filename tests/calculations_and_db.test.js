import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import {
  PI_WOOD,
  calculateRoundWood,
  calculateRectangularWood,
  calculateBillSummary,
  formatCft,
} from '../src/shared/calculations.js';
import { createAppServer } from '../src/server.js';
import { JsonWoodMeterRepository } from '../src/db/jsonRepository.js';

async function invokeApi(server, method, urlPath, body = null) {
  const payload = body ? JSON.stringify(body) : '';
  const req = Readable.from(payload ? [payload] : []);
  req.method = method;
  req.url = urlPath;
  req.headers = { host: 'localhost' };

  return new Promise((resolve, reject) => {
    const chunks = [];
    let statusCode = 200;
    let headers = {};

    const res = {
      writeHead(code, hdrs = {}) {
        statusCode = code;
        headers = hdrs;
      },
      end(chunk) {
        if (chunk) {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
        }
        const buffer = Buffer.concat(chunks);
        resolve({
          status: statusCode,
          headers,
          buffer,
          json() {
            return JSON.parse(buffer.toString('utf8'));
          },
        });
      },
    };

    server.handleHttp(req, res).catch(reject);
  });
}

describe('Wood Measurement Formulas & Validation', () => {
  it('calculates Round Wood diameter and CFT accurately using Ghera', () => {
    const p1 = calculateRoundWood({
      lengthInches: 120,
      circumferenceInches: 36,
      quantity: 1,
      ratePerCft: 1500,
    });
    assert.equal(p1.valid, true);
    assert.ok(Math.abs(p1.diameterInches - 36 / PI_WOOD) < 1e-10);
    const expectedCft1 = (36 * 36 * 120) / (4 * PI_WOOD * 1728);
    assert.ok(Math.abs(p1.cftPerPiece - expectedCft1) < 1e-10);
    assert.equal(formatCft(p1.cftPerPiece), '7.162');
    assert.ok(Math.abs(p1.totalAmount - expectedCft1 * 1500) < 1e-8);

    const p2 = calculateRoundWood({
      lengthInches: 96,
      circumferenceInches: 42,
      quantity: 2,
      ratePerCft: 1500,
    });
    const expectedCft2 = (42 * 42 * 96) / (4 * PI_WOOD * 1728);
    assert.ok(Math.abs(p2.cftPerPiece - expectedCft2) < 1e-10);
    assert.ok(Math.abs(p2.totalCft - expectedCft2 * 2) < 1e-10);
    assert.equal(formatCft(p2.cftPerPiece), '7.799');

    const p3 = calculateRoundWood({
      lengthInches: 144,
      circumferenceInches: 30,
      quantity: 1,
      ratePerCft: 1500,
    });
    const expectedCft3 = (30 * 30 * 144) / (4 * PI_WOOD * 1728);
    assert.ok(Math.abs(p3.cftPerPiece - expectedCft3) < 1e-10);
    assert.equal(formatCft(p3.cftPerPiece), '5.968');
    assert.equal(p3.widthInches, null);
    assert.equal(p3.heightInches, null);
  });

  it('calculates Rectangular Wood CFT accurately', () => {
    const r1 = calculateRectangularWood({
      lengthInches: 120,
      widthInches: 6,
      heightInches: 4,
      quantity: 1,
      ratePerCft: 1200,
    });
    assert.equal(r1.valid, true);
    assert.ok(Math.abs(r1.cftPerPiece - 2880 / 1728) < 1e-10);
    assert.equal(formatCft(r1.cftPerPiece), '1.667');
    assert.ok(Math.abs(r1.totalAmount - (2880 / 1728) * 1200) < 1e-8);
    assert.equal(r1.circumferenceInches, null);

    const r2 = calculateRectangularWood({
      lengthInches: 96,
      widthInches: 5,
      heightInches: 3,
      quantity: 3,
      ratePerCft: 1200,
    });
    assert.ok(Math.abs(r2.cftPerPiece - 1440 / 1728) < 1e-10);
    assert.ok(Math.abs(r2.totalCft - (1440 / 1728) * 3) < 1e-10);
    assert.equal(formatCft(r2.cftPerPiece), '0.833');

    const r3 = calculateRectangularWood({
      lengthInches: 72,
      widthInches: 8,
      heightInches: 4,
      quantity: 1,
      ratePerCft: 1200,
    });
    assert.ok(Math.abs(r3.cftPerPiece - 2304 / 1728) < 1e-10);
    assert.equal(formatCft(r3.cftPerPiece), '1.333');
  });

  it('rejects negative measurements, zero dimensions, non-integer quantities, and negative rates', () => {
    assert.equal(
      calculateRoundWood({
        lengthInches: -10,
        circumferenceInches: 36,
        quantity: 1,
        ratePerCft: 1500,
      }).valid,
      false
    );
    assert.equal(
      calculateRoundWood({
        lengthInches: 120,
        circumferenceInches: 0,
        quantity: 1,
        ratePerCft: 1500,
      }).valid,
      false
    );
    assert.equal(
      calculateRectangularWood({
        lengthInches: 120,
        widthInches: 6,
        heightInches: 4,
        quantity: 1.5,
        ratePerCft: 1200,
      }).valid,
      false
    );
    assert.equal(
      calculateRectangularWood({
        lengthInches: 120,
        widthInches: 6,
        heightInches: 4,
        quantity: 1,
        ratePerCft: -50,
      }).valid,
      false
    );
  });

  it('calculates mixed bill summary preserving full precision', () => {
    const items = [
      { woodType: 'round', lengthInches: 120, circumferenceInches: 36, quantity: 1, ratePerCft: 1500 },
      { woodType: 'round', lengthInches: 96, circumferenceInches: 42, quantity: 1, ratePerCft: 1500 },
      { woodType: 'rectangular', lengthInches: 120, widthInches: 6, heightInches: 4, quantity: 2, ratePerCft: 1200 },
    ];
    const summary = calculateBillSummary(items, { discount: 500, advancePayment: 10000 });
    const expectedRoundCft =
      (36 * 36 * 120) / (4 * PI_WOOD * 1728) +
      (42 * 42 * 96) / (4 * PI_WOOD * 1728);
    const expectedRectCft = ((120 * 6 * 4) / 1728) * 2;
    assert.ok(Math.abs(summary.roundCft - expectedRoundCft) < 1e-10);
    assert.ok(Math.abs(summary.rectCft - expectedRectCft) < 1e-10);
    assert.ok(Math.abs(summary.grandTotalCft - (expectedRoundCft + expectedRectCft)) < 1e-10);
    assert.equal(summary.totalEntries, 3);
    assert.equal(summary.totalQuantity, 4);
    assert.ok(Math.abs(summary.finalAmount - (summary.subtotal - 500)) < 1e-10);
    assert.ok(Math.abs(summary.remainingBalance - (summary.finalAmount - 10000)) < 1e-10);
  });
});

describe('API & SQLite Persistence End-to-End', () => {
  it('supports full CRUD, bill recalculation, reports, PDF and XLSX exports', async () => {
    const server = createAppServer({ dbPath: ':memory:' });

    // 1. Create customer
    const custRes = await invokeApi(server, 'POST', '/api/customers', {
      name: 'Ramesh Timber Depot',
      mobile: '9876543210',
      address: 'Timber Market Road',
    });
    assert.equal(custRes.status, 201);
    const customer = custRes.json();
    assert.equal(customer.name, 'Ramesh Timber Depot');

    // 2. Create mixed bill with Round + Rectangular items
    const billRes = await invokeApi(server, 'POST', '/api/bills', {
      customerId: customer.id,
      billDate: '2026-12-14',
      discount: 200,
      advancePayment: 5000,
      items: [
        {
          woodType: 'round',
          woodName: 'Sagwan Log A',
          lengthInches: 120,
          circumferenceInches: 36,
          quantity: 1,
          ratePerCft: 1500,
        },
        {
          woodType: 'rectangular',
          woodName: 'Sal Beam B',
          lengthInches: 120,
          widthInches: 6,
          heightInches: 4,
          quantity: 3,
          ratePerCft: 1200,
        },
      ],
    });
    assert.equal(billRes.status, 201);
    const bill = billRes.json();
    assert.equal(bill.items.length, 2);
    assert.equal(bill.totalPieces, 2);
    assert.equal(bill.totalQuantity, 4);
    assert.equal(bill.status, 'partial');
    assert.equal(formatCft(bill.rectCft), '5.000'); // (120*6*4/1728)*3 = 5.000
    assert.equal(Math.round(bill.rectAmount), 6000);

    // 3. Edit a measurement inside the bill and verify bill totals recalculate
    const rectItem = bill.items.find((i) => i.woodType === 'rectangular');
    const editMeasRes = await invokeApi(server, 'PUT', `/api/measurements/${rectItem.id}`, {
      quantity: 6,
    });
    assert.equal(editMeasRes.status, 200);
    const editPayload = editMeasRes.json();
    assert.equal(formatCft(editPayload.updatedBill.rectCft), '10.000');
    assert.equal(Math.round(editPayload.updatedBill.rectAmount), 12000);
    assert.equal(editPayload.updatedBill.totalQuantity, 7);

    // 4. Dashboard reflects saved data
    const dashRes = await invokeApi(server, 'GET', '/api/dashboard');
    const dash = dashRes.json();
    assert.equal(dash.totalWoodRecords, 2);
    assert.equal(dash.totalRoundWoodPieces, 1);
    assert.equal(dash.totalRectangularWoodPieces, 6);
    assert.equal(dash.totalCustomers, 1);
    assert.equal(dash.totalBills, 1);

    // 5. Reports endpoint & XLSX/PDF exports
    const repRes = await invokeApi(server, 'GET', '/api/reports');
    const rep = repRes.json();
    assert.equal(rep.customerWise.length, 1);
    assert.equal(rep.monthly.length, 1);

    const pdfBillRes = await invokeApi(server, 'GET', `/api/bills/${bill.id}/pdf`);
    assert.equal(pdfBillRes.status, 200);
    assert.equal(pdfBillRes.buffer.subarray(0, 5).toString('ascii'), '%PDF-');

    const xlsxRes = await invokeApi(server, 'GET', '/api/reports/export?format=xlsx');
    assert.equal(xlsxRes.status, 200);
    assert.equal(xlsxRes.buffer[0], 0x50); // P
    assert.equal(xlsxRes.buffer[1], 0x4b); // K

    const pdfRepRes = await invokeApi(server, 'GET', '/api/reports/export?format=pdf');
    assert.equal(pdfRepRes.status, 200);
    assert.equal(pdfRepRes.buffer.subarray(0, 5).toString('ascii'), '%PDF-');

    // 6. Delete measurement updates bill
    const delMeasRes = await invokeApi(server, 'DELETE', `/api/measurements/${rectItem.id}`);
    assert.equal(delMeasRes.status, 200);
    const delPayload = delMeasRes.json();
    assert.equal(delPayload.updatedBill.totalPieces, 1);
    assert.equal(delPayload.updatedBill.rectCft, 0);

    // 7. Validation errors return 400
    const badBillRes = await invokeApi(server, 'POST', '/api/bills', {
      items: [
        { woodType: 'round', lengthInches: -5, circumferenceInches: 30, quantity: 1, ratePerCft: 1000 },
      ],
    });
    assert.equal(badBillRes.status, 400);

    // 8. Standalone measurements, settings update (including Hindi language), customer update, and static files
    const setRes = await invokeApi(server, 'PUT', '/api/settings', {
      businessName: 'Bharat Timber Co.',
      defaultRoundRate: 1600,
      defaultRectRate: 1300,
      language: 'hi',
    });
    assert.equal(setRes.status, 200);
    assert.equal(setRes.json().businessName, 'Bharat Timber Co.');
    assert.equal(setRes.json().language, 'hi');

    const badLangRes = await invokeApi(server, 'PUT', '/api/settings', {
      language: 'fr',
    });
    assert.equal(badLangRes.status, 400);

    const standRes = await invokeApi(server, 'POST', '/api/measurements', {
      measurementDate: '2026-12-14',
      items: [
        { woodType: 'round', woodName: 'Standalone Log', lengthInches: 144, circumferenceInches: 30, quantity: 2, ratePerCft: 1600 },
      ],
    });
    assert.equal(standRes.status, 201);
    const createdStandalone = standRes.json();
    assert.equal(createdStandalone.length, 1);
    assert.equal(createdStandalone[0].billId, null);
    assert.equal(formatCft(createdStandalone[0].cftPerPiece), '5.968');
    assert.equal(formatCft(createdStandalone[0].totalCft), '11.937');

    const custUpd = await invokeApi(server, 'PUT', `/api/customers/${customer.id}`, {
      mobile: '9988776655',
    });
    assert.equal(custUpd.status, 200);
    assert.equal(custUpd.json().mobile, '9988776655');

    const htmlRes = await invokeApi(server, 'GET', '/');
    assert.equal(htmlRes.status, 200);
    assert.ok(htmlRes.buffer.toString('utf8').includes('WoodMeter'));

    const sharedJsRes = await invokeApi(server, 'GET', '/shared/calculations.js');
    assert.equal(sharedJsRes.status, 200);
    assert.ok(sharedJsRes.buffer.toString('utf8').includes('calculateRoundWood'));

    // 9. Verify all 6 prompt example pieces in a single mixed bill
    const sixBillRes = await invokeApi(server, 'POST', '/api/bills', {
      customerName: 'Prompt Example Trader',
      customerMobile: '9123456789',
      billDate: '2026-12-14',
      discount: 1000,
      advancePayment: 15000,
      items: [
        { woodType: 'round', woodName: 'Round 1', lengthInches: 120, circumferenceInches: 36, quantity: 1, ratePerCft: 1500 },
        { woodType: 'round', woodName: 'Round 2', lengthInches: 96, circumferenceInches: 42, quantity: 1, ratePerCft: 1500 },
        { woodType: 'round', woodName: 'Round 3', lengthInches: 144, circumferenceInches: 30, quantity: 1, ratePerCft: 1500 },
        { woodType: 'rectangular', woodName: 'Rect 1', lengthInches: 120, widthInches: 6, heightInches: 4, quantity: 1, ratePerCft: 1200 },
        { woodType: 'rectangular', woodName: 'Rect 2', lengthInches: 96, widthInches: 5, heightInches: 3, quantity: 1, ratePerCft: 1200 },
        { woodType: 'rectangular', woodName: 'Rect 3', lengthInches: 72, widthInches: 8, heightInches: 4, quantity: 1, ratePerCft: 1200 },
      ],
    });
    assert.equal(sixBillRes.status, 201);
    const sixBill = sixBillRes.json();
    const expRoundCft =
      (36 * 36 * 120) / (4 * PI_WOOD * 1728) +
      (42 * 42 * 96) / (4 * PI_WOOD * 1728) +
      (30 * 30 * 144) / (4 * PI_WOOD * 1728);
    const expRectCft = (120 * 6 * 4 + 96 * 5 * 3 + 72 * 8 * 4) / 1728;
    assert.ok(Math.abs(sixBill.roundCft - expRoundCft) < 1e-10);
    assert.ok(Math.abs(sixBill.rectCft - expRectCft) < 1e-10);
    assert.equal(formatCft(sixBill.roundCft), '20.929');
    assert.equal(formatCft(sixBill.rectCft), '3.833');
    assert.equal(formatCft(sixBill.totalCft), '24.762');
    assert.ok(Math.abs(sixBill.roundAmount - expRoundCft * 1500) < 1e-8);
    assert.ok(Math.abs(sixBill.rectAmount - expRectCft * 1200) < 1e-8);
    assert.ok(Math.abs(sixBill.finalAmount - (sixBill.subtotal - 1000)) < 1e-8);
    assert.ok(Math.abs(sixBill.remainingBalance - (sixBill.finalAmount - 15000)) < 1e-8);

    server.db.close();
  });

  it('handles Vercel serverless adapter rewrites, pre-parsed req.body, and VERCEL=1 /tmp DB', async () => {
    const prevVercel = process.env.VERCEL;
    const prevDb = process.env.WOODMETER_DB;
    process.env.VERCEL = '1';
    process.env.WOODMETER_DB = '/tmp/woodmeter_vercel_test.db';

    try {
      const { default: vercelHandler } = await import('../api/index.js');

      const invokeVercel = (method, urlPath, bodyObj = undefined) =>
        new Promise((resolve, reject) => {
          const req = Readable.from([]);
          req.method = method;
          req.url = urlPath;
          req.headers = { host: 'woodmeter.vercel.app' };
          if (bodyObj !== undefined) {
            req.body = bodyObj;
          }
          const chunks = [];
          let status = 200;
          const res = {
            writeHead(code) {
              status = code;
            },
            end(chunk) {
              if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
              resolve({ status, text: Buffer.concat(chunks).toString('utf8') });
            },
          };
          vercelHandler(req, res).catch(reject);
        });

      const rootRes = await invokeVercel('GET', '/api/index?__path=/');
      assert.equal(rootRes.status, 200);
      assert.ok(rootRes.text.includes('WoodMeter'));

      const healthRes = await invokeVercel('GET', '/api/index?__path=/api/health');
      assert.equal(healthRes.status, 200);
      assert.equal(JSON.parse(healthRes.text).ok, true);

      const postRes = await invokeVercel('POST', '/api/index?__path=/api/customers', {
        name: 'Vercel Test Buyer',
        mobile: '9000011111',
      });
      assert.equal(postRes.status, 201);
      assert.equal(JSON.parse(postRes.text).name, 'Vercel Test Buyer');
    } finally {
      if (prevVercel === undefined) delete process.env.VERCEL;
      else process.env.VERCEL = prevVercel;
      if (prevDb === undefined) delete process.env.WOODMETER_DB;
      else process.env.WOODMETER_DB = prevDb;
    }
  });

  it('JsonWoodMeterRepository fallback supports full CRUD, bill recalculation, and reports', () => {
    const repo = new JsonWoodMeterRepository(null);
    const cust = repo.createCustomer({ name: 'Fallback Trader', mobile: '9876500000' });
    const bill = repo.createBill({
      customerId: cust.id,
      billDate: '2026-12-14',
      discount: 100,
      advancePayment: 1000,
      items: [
        { woodType: 'round', woodName: 'Teak Log', lengthInches: 120, circumferenceInches: 36, quantity: 1, ratePerCft: 1500 },
        { woodType: 'rectangular', woodName: 'Sal Beam', lengthInches: 120, widthInches: 6, heightInches: 4, quantity: 3, ratePerCft: 1200 },
      ],
    });
    assert.equal(bill.items.length, 2);
    assert.equal(formatCft(bill.rectCft), '5.000');

    const rectItem = bill.items.find((i) => i.woodType === 'rectangular');
    const upd = repo.updateMeasurement(rectItem.id, { quantity: 6 });
    assert.equal(formatCft(upd.updatedBill.rectCft), '10.000');
    assert.equal(upd.updatedBill.totalQuantity, 7);

    const dash = repo.getDashboardStats();
    assert.equal(dash.totalWoodRecords, 2);
    assert.equal(dash.totalCustomers, 1);

    const rep = repo.getReports();
    assert.equal(rep.customerWise.length, 1);
    assert.equal(rep.daily.length, 1);

    const del = repo.deleteMeasurement(rectItem.id);
    assert.equal(del.updatedBill.totalPieces, 1);
  });
});
