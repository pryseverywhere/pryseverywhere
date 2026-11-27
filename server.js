const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT || 3000);
const API_KEY = process.env.SERPAPI_KEY;
const PUBLIC = path.join(__dirname, 'public');
const MIME = { '.html':'text/html; charset=utf-8', '.css':'text/css', '.js':'application/javascript; charset=utf-8', '.json':'application/json' };
const recent = new Map();

function send(res, code, body, type='application/json; charset=utf-8') {
  res.writeHead(code, {'Content-Type':type, 'Cache-Control':'no-store', 'X-Content-Type-Options':'nosniff'});
  res.end(type.includes('json') ? JSON.stringify(body) : body);
}
function normalize(item) {
  return {
    title: item.title || '',
    source: item.source || item.merchant || 'Retailer',
    price: item.price || (item.extracted_price != null ? `₹${Number(item.extracted_price).toLocaleString('en-IN')}` : ''),
    extracted_price: Number.isFinite(Number(item.extracted_price)) ? Number(item.extracted_price) : null,
    old_price: item.old_price || '',
    link: item.product_link || item.link || '',
    thumbnail: item.thumbnail || '',
    rating: item.rating || '',
    reviews: item.reviews || ''
  };
}
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  if (url.pathname === '/api/search') {
    if (req.method !== 'GET') return send(res, 405, {error:'Method not allowed'});
    const q = (url.searchParams.get('q') || '').trim();
    if (q.length < 2 || q.length > 160) return send(res, 400, {error:'Enter a product name between 2 and 160 characters.'});
    if (!API_KEY) return send(res, 503, {error:'Live search is not configured yet. Add your SerpApi key to the .env file and restart the server.'});
    const ip = req.socket.remoteAddress || 'unknown';
    const now = Date.now(), previous = recent.get(ip) || 0;
    if (now - previous < 2500) return send(res, 429, {error:'Please wait a moment before searching again.'});
    recent.set(ip, now);
    try {
      const api = new URL('https://serpapi.com/search.json');
      api.searchParams.set('engine','google_shopping');
      api.searchParams.set('q',q);
      api.searchParams.set('gl','in');
      api.searchParams.set('hl','en');
      api.searchParams.set('api_key',API_KEY);
      const response = await fetch(api, {signal:AbortSignal.timeout(20000)});
      const payload = await response.json();
      if (!response.ok || payload.error) return send(res, 502, {error:payload.error || `Shopping provider returned HTTP ${response.status}.`});
      const raw = [...(payload.shopping_results || []), ...(payload.inline_shopping_results || [])];
      const seen = new Set();
      const results = raw.map(normalize).filter(x => {
        const key = (x.title+'|'+x.source+'|'+x.price).toLowerCase();
        if (!x.title || seen.has(key)) return false;
        seen.add(key); return true;
      }).slice(0,40);
      return send(res, 200, {query:q, provider:'Google Shopping via SerpApi', fetchedAt:new Date().toISOString(), results});
    } catch (err) {
      return send(res, 504, {error:err.name === 'TimeoutError' ? 'The price search timed out. Please try again.' : 'Could not reach the shopping data provider.'});
    }
  }
  let requested = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname.slice(1));
  const file = path.resolve(PUBLIC, requested);
  if (!file.startsWith(PUBLIC + path.sep)) return send(res, 403, {error:'Forbidden'});
  fs.readFile(file, (err, data) => {
    if (err) return send(res, 404, {error:'Not found'});
    send(res, 200, data, MIME[path.extname(file)] || 'application/octet-stream');
  });
});
server.listen(PORT, () => console.log(`PrysEverywhere running at http://localhost:${PORT}`));
