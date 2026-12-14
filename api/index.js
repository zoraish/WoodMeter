import { createAppServer } from '../src/server.js';

let app = null;

function getApp() {
  if (!app) {
    app = createAppServer();
  }
  return app;
}

export default async function handler(req, res) {
  try {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const rewrittenPath = url.searchParams.get('__path');
    if (rewrittenPath !== null) {
      url.searchParams.delete('__path');
      const qs = url.searchParams.toString();
      req.url = `${rewrittenPath.startsWith('/') ? rewrittenPath : `/${rewrittenPath}`}${qs ? `?${qs}` : ''}`;
    } else if (url.pathname === '/api/index') {
      const qs = url.searchParams.toString();
      req.url = `/${qs ? `?${qs}` : ''}`;
    }

    await getApp().handleHttp(req, res);
  } catch (err) {
    console.error('Vercel handler error:', err);
    if (!res.headersSent) {
      res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(
        JSON.stringify({
          error: 'Serverless function error',
          detail: err?.message || String(err),
        })
      );
    }
  }
}
