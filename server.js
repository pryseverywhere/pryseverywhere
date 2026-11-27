const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT || 3000);
const API_KEY = process.env.SERPAPI_KEY;
const PUBLIC = path.join(__dirname, 'public');
const MIME = { '.html':'text/html; charset=utf-8', '.css':'text/css; charset=utf-8', '.js':'application/javascript; charset=utf-8', '.json':'application/json; charset=utf-8' };
const recent = new Map();

const RETAILERS = {
  amazon:   { label:'Amazon',   hint:'Amazon.in',   domains:['amazon.in','amazon.com'], aliases:['amazon'] },
  flipkart: { label:'Flipkart', hint:'Flipkart',    domains:['flipkart.com'], aliases:['flipkart'] },
  myntra:   { label:'Myntra',   hint:'Myntra',      domains:['myntra.com'], aliases:['myntra'] },
  ajio:     { label:'AJIO',     hint:'AJIO',        domains:['ajio.com'], aliases:['ajio'] },
  croma:    { label:'Croma',    hint:'Croma',       domains:['croma.com'], aliases:['croma'] },
  reliance: { label:'Reliance Digital', hint:'Reliance Digital', domains:['reliancedigital.in'], aliases:['reliance digital','reliance'] },
  tatacliq: { label:'Tata CLiQ', hint:'Tata CLiQ', domains:['tatacliq.com'], aliases:['tata cliq','tatacliq'] }
};

function send(res, code, body, type='application/json; charset=utf-8') {
  res.writeHead(code, {'Content-Type':type, 'Cache-Control':'no-store', 'X-Content-Type-Options':'nosniff'});
  res.end(type.includes('json') ? JSON.stringify(body) : body);
}
function normalize(item) {
  return {
    title: item.title || '', source: item.source || item.merchant || 'Retailer',
    price: item.price || (item.extracted_price != null ? `₹${Number(item.extracted_price).toLocaleString('en-IN')}` : ''),
    extracted_price: item.extracted_price != null && Number.isFinite(Number(item.extracted_price)) ? Number(item.extracted_price) : null,
    old_price: item.old_price || '', link: item.product_link || item.link || '',
    thumbnail: item.thumbnail || '', rating: item.rating || '', reviews: item.reviews || ''
  };
}
function canonical(text) {
  return String(text || '').toLowerCase().replace(/\+/g,' plus ').replace(/&/g,' and ')
    .replace(/(\d+)\s+(gb|tb|mb|inch|inches|cm|mm|mah|hz|mp)\b/g,'$1$2')
    .replace(/[^a-z0-9]+/g,' ').trim().replace(/\s+/g,' ');
}
const STOP = new Set([
  'the','and','for','with','from','new','buy','online','price','offer','offers','sale',
  'best','latest','official','store','india','in','on','at','by','of','a','an','to',
  'is','this','that','pack','free','delivery','shipping','limited','edition','colour',
  'color','smartphone','mobile','phone','product','original','genuine'
]);
function tokens(text) {
  return canonical(text).split(' ').filter(t => t.length > 1 && !STOP.has(t));
}
const NETWORK_TOKENS = new Set(['4g','5g','wifi','lte']);
const COLOURS = new Set([
  'black','white','blue','green','red','pink','purple','violet','yellow','orange',
  'grey','gray','silver','gold','beige','brown','cream','navy','teal','titanium',
  'natural','midnight','starlight','graphite','onyx','lavender','mint','peach'
]);
function exactEnough(query, title) {
  const q = tokens(query), t = new Set(tokens(title));
  if (!q.length || !t.size) return false;

  // The brand (first meaningful query token) must be present.
  if (!t.has(q[0])) return false;

  // Product/model identifiers and capacity tokens are non-negotiable.
  const identifiers = q.filter(x => /\d/.test(x) && !NETWORK_TOKENS.has(x));
  if (identifiers.some(x => !t.has(x))) return false;

  // If the query specifies a colour, reject a conflicting colour and require
  // the requested colour to be present in the listing title.
  const requestedColours = q.filter(x => COLOURS.has(x));
  const listedColours = [...t].filter(x => COLOURS.has(x));
  if (requestedColours.length) {
    if (requestedColours.some(c => !t.has(c))) return false;
    if (listedColours.some(c => !requestedColours.includes(c))) return false;
  }

  // Require a strong match on model/product words. Marketing copy is tolerated.
  const descriptive = q.filter(x => !/\d/.test(x) && !COLOURS.has(x));
  const matched = descriptive.filter(x => t.has(x)).length;
  const required = Math.max(1, Math.ceil(descriptive.length * 0.60));
  return matched >= required;
}
function belongsTo(item, retailer) {
  const r = RETAILERS[retailer];
  const source = String(item.source || '').toLowerCase();
  let host = '';
  try { host = new URL(item.link).hostname.toLowerCase().replace(/^www\./,''); } catch {}
  return r.domains.some(d => host === d || host.endsWith('.' + d) || source.includes(d.replace('.com','').replace('.in',''))) ||
    r.aliases.some(a => source.includes(a));
}
async function shoppingSearch(query, retailer) {
  const r = RETAILERS[retailer];
  const api = new URL('https://serpapi.com/search.json');
  api.searchParams.set('engine','google_shopping');
  api.searchParams.set('q', `${query} ${r.hint}`);
  api.searchParams.set('gl','in'); api.searchParams.set('hl','en'); api.searchParams.set('api_key',API_KEY);
  const response = await fetch(api, {signal:AbortSignal.timeout(25000)});
  const payload = await response.json();
  if (!response.ok || payload.error) throw new Error(payload.error || `Shopping provider returned HTTP ${response.status}.`);
  const raw = [...(payload.shopping_results || []), ...(payload.inline_shopping_results || [])].map(normalize);
  return raw.filter(x => belongsTo(x, retailer) && exactEnough(query, x.title));
}
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  if (url.pathname === '/api/search') {
    if (req.method !== 'GET') return send(res, 405, {error:'Method not allowed'});
    const q = (url.searchParams.get('q') || '').trim();
    if (q.length < 3 || q.length > 240) return send(res, 400, {error:'Paste a product title between 3 and 240 characters.'});
    if (!API_KEY) return send(res, 503, {error:'Live search is not configured. Add SERPAPI_KEY to your Render service environment.'});
    const selected = (url.searchParams.get('retailers') || 'amazon,flipkart,myntra').split(',').map(x => x.trim().toLowerCase()).filter(x => RETAILERS[x]);
    const retailers = [...new Set(selected)];
    if (!retailers.length) return send(res, 400, {error:'Select at least one retailer.'});
    const ip = req.socket.remoteAddress || 'unknown';
    const now = Date.now(), previous = recent.get(ip) || 0;
    if (now - previous < 2500) return send(res, 429, {error:'Please wait a moment before searching again.'});
    recent.set(ip, now);
    try {
      // One Google Shopping request per selected retailer improves store targeting.
      const settled = await Promise.allSettled(retailers.map(id => shoppingSearch(q, id)));
      const results = [], retailerStatus = {};
      settled.forEach((result, i) => {
        const id = retailers[i];
        if (result.status === 'fulfilled') {
          retailerStatus[id] = {label:RETAILERS[id].label, count:result.value.length, status:result.value.length ? 'matches' : 'no_exact_match'};
          results.push(...result.value.map(x => ({...x, retailerId:id, retailerLabel:RETAILERS[id].label})));
        } else {
          retailerStatus[id] = {label:RETAILERS[id].label, count:0, status:'provider_error'};
        }
      });
      const seen = new Set();
      const unique = results.filter(x => {
        const key = (canonical(x.title)+'|'+x.source+'|'+x.price).toLowerCase();
        if (seen.has(key)) return false; seen.add(key); return true;
      }).sort((a,b)=>(a.extracted_price ?? Infinity)-(b.extracted_price ?? Infinity));
      return send(res, 200, {
        query:q, provider:'Google Shopping via SerpApi', fetchedAt:new Date().toISOString(),
        matchingMode:'strict_title_match', retailers:retailerStatus, results:unique,
        searchesUsed:retailers.length
      });
    } catch (err) {
      return send(res, 502, {error:err.name === 'TimeoutError' ? 'The shopping search timed out. Please try again.' : 'Could not complete the shopping search.'});
    }
  }
  let requested;
  try { requested = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname.slice(1)); }
  catch { return send(res, 400, {error:'Invalid path'}); }
  const file = path.resolve(PUBLIC, requested);
  if (!file.startsWith(PUBLIC + path.sep)) return send(res, 403, {error:'Forbidden'});
  fs.readFile(file, (err, data) => {
    if (err) return send(res, 404, {error:'Not found'});
    send(res, 200, data, MIME[path.extname(file)] || 'application/octet-stream');
  });
});
server.listen(PORT, () => console.log(`PrysEverywhere running at http://localhost:${PORT}`));
