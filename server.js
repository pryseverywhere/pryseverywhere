
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT || 3000);
const API_KEY = process.env.SERPAPI_KEY;
const PUBLIC = path.join(__dirname, 'public');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8'
};

const recent = new Map();

const RETAILERS = {
  amazon: {
    label: 'Amazon',
    hint: 'Amazon.in',
    domains: ['amazon.in', 'amazon.com'],
    aliases: ['amazon']
  },
  flipkart: {
    label: 'Flipkart',
    hint: 'Flipkart',
    domains: ['flipkart.com'],
    aliases: ['flipkart']
  },
  myntra: {
    label: 'Myntra',
    hint: 'Myntra',
    domains: ['myntra.com'],
    aliases: ['myntra']
  },
  ajio: {
    label: 'AJIO',
    hint: 'AJIO',
    domains: ['ajio.com'],
    aliases: ['ajio']
  },
  croma: {
    label: 'Croma',
    hint: 'Croma',
    domains: ['croma.com'],
    aliases: ['croma']
  },
  reliance: {
    label: 'Reliance Digital',
    hint: 'Reliance Digital',
    domains: ['reliancedigital.in'],
    aliases: ['reliance digital', 'reliance']
  },
  tatacliq: {
    label: 'Tata CLiQ',
    hint: 'Tata CLiQ',
    domains: ['tatacliq.com'],
    aliases: ['tata cliq', 'tatacliq']
  }
};

// Product category synonyms.
// These allow short searches such as "Mokobara bag".

const SYNONYMS = {
  bag: [
    'bag', 'bags', 'backpack', 'backpacks',
    'rucksack', 'luggage', 'suitcase',
    'trolley', 'duffel', 'duffle',
    'handbag', 'handbags', 'sling',
    'tote', 'briefcase', 'cabin',
    'travelbag', 'travel'
  ],

  shoes: [
    'shoe', 'shoes', 'sneaker', 'sneakers',
    'trainer', 'trainers', 'footwear',
    'running', 'sportswear', 'sports',
    'slipper', 'sandals', 'boots'
  ],

  watch: [
    'watch', 'watches', 'smartwatch',
    'smartwatches', 'wearable'
  ],

  phone: [
    'phone', 'mobile', 'smartphone',
    'smartphones', 'handset'
  ],

  headphones: [
    'headphone', 'headphones', 'earphone',
    'earphones', 'earbuds', 'airpods',
    'headset'
  ],

  television: [
    'tv', 'television', 'smarttv',
    'led', 'oled', 'qled'
  ],

  shirt: [
    'shirt', 'shirts', 'tshirt',
    'tshirts', 'tee', 'polo'
  ],

  laptop: [
    'laptop', 'notebook', 'computer',
    'ultrabook'
  ],

  perfume: [
    'perfume', 'fragrance', 'cologne',
    'deodorant'
  ]
};

const STOP = new Set([
  'the', 'and', 'for', 'with', 'from',
  'new', 'buy', 'online', 'price',
  'offers', 'offer', 'sale', 'best',
  'latest', 'official', 'store',
  'india', 'in', 'on', 'at', 'by',
  'of', 'a', 'an', 'to', 'is',
  'this', 'that', 'product', 'original',
  'genuine', 'free', 'delivery', 'men', 'women', 'unisex', 'adult', 'kids', 'kid'
]);

const CATEGORY_WORDS = new Set(
  Object.values(SYNONYMS).flat()
);

function send(res, code, body, type = 'application/json; charset=utf-8') {
  res.writeHead(code, {
    'Content-Type': type,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  });

  res.end(
    type.includes('json') ? JSON.stringify(body) : body
  );
}

function canonical(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/\bh\s*(?:&|and)\s*m\b/g, ' hm ').replace(/\+/g, ' plus ')
    .replace(/&/g, ' and ')
    .replace(/(\d+)\s+(gb|tb|mb|inch|inches|cm|mm|mah|hz|mp)\b/g, '$1$2')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

function tokens(value) {
  return canonical(value)
    .split(' ')
    .filter(x => x.length > 1 && !STOP.has(x));
}

// Find the synonym group for a product word.

function synonymGroup(word) {
  for (const group of Object.values(SYNONYMS)) {
    if (group.includes(word)) return group;
  }

  return [word];
}

// Allow minor spelling variations.

function similarWord(a, b) {
  if (a === b) return true;

  if (a.length < 5 || b.length < 5) return false;

  if (Math.abs(a.length - b.length) > 1) return false;

  let differences = 0;
  let i = 0;
  let j = 0;

  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++;
      j++;
    } else {
      differences++;

      if (differences > 1) return false;

      if (a.length > b.length) i++;
      else if (b.length > a.length) j++;
      else {
        i++;
        j++;
      }
    }
  }

  return differences + (a.length - i) + (b.length - j) <= 1;
}

// Approximate product matching with relevance scoring.

function matchProduct(query, title, selectedBrand = '') {
  const q = tokens(query);
  const t = tokens(title);

  if (!q.length || !t.length) return null;

  const titleSet = new Set(t);
  const brandWords = canonical(selectedBrand).split(' ').filter(Boolean);
  const titleText = String(title || '');
  const titleWordsForBrand = canonical(titleText).split(' ').filter(Boolean); const accessoryListing = /\b(?:replacement|repair|spare parts?|ear\s?(?:pads?|tips?)|earcups?|cushions?|carrying case|hard case|protective case|screen protector|charging cable|adapter|cover|covers|accessories|shoe\s?laces?|shoelaces?|insoles?|socks?|shoe\s?(?:care|cleaner|bag|polish))\b/i.test(titleText); const compatibilityListing = /\b(?:compatible with|works? with|made for|designed for|for (?:apple )?(?:iphone|ipad|airpods)|for apple)\b/i.test(titleText); if (accessoryListing || compatibilityListing) return null;

  if (brandWords.length) {
    // Preserve short brand tokens such as the H, and, and M in H&M.
    const leadingWords = titleWordsForBrand.slice(0, 10);
    if (!brandWords.every(word => leadingWords.includes(word))) return null;

    const compatibilityListing = /\b(?:compatible\s+with|works?\s+with|made\s+for|designed\s+for|for\s+(?:apple\s+)?(?:iphone|ipad|airpods)|for\s+apple)\b/i.test(titleText);
    const accessoryListing = /\b(?:replacement|repair|spare parts?|driver cone|ear\s?(?:pads?|tips?)|earcups?|ear cups?|cushions?|earhooks?|carrying case|hard case|protective case|screen protector|charging cable|adapter|cover|covers|silicone|silicon|foam|grip|hook|caps?|accessories)\b/i.test(titleText) || /(?:के लिए|एक्सेसरी|ईयरटिप्स|ईयर\s?टिप्स|ईयरबड्स|ईयरबड|फोम|कुशन|ईयरफोन|ईयरफ़ोन|सिलिकॉन|कवर|रिप्लेसमेंट|रिपेयर)/i.test(titleText);
    if (compatibilityListing || accessoryListing) return null;
  }

  let score = 0;
  let maximum = 0;
  let matched = [];
  let missed = [];

  const anchors = q.filter(
    word => !CATEGORY_WORDS.has(word) && !/\d/.test(word) && !brandWords.includes(word)
  );

  let anchorMatches = 0;

  for (const word of q) {
    const category = CATEGORY_WORDS.has(word);
    const identifier = /\d/.test(word);

    const weight = identifier ? 6 : category ? 3 : brandWords.includes(word) ? 5 : 4;
    maximum += weight;

    const group = synonymGroup(word);

    const exactCategoryMatch = category && titleSet.has(word);
    let found = exactCategoryMatch || group.some(
      synonym => titleSet.has(synonym)
    );

    if (!found && !category && !identifier) {
      found = t.some(
        titleWord => similarWord(word, titleWord)
      );
    }

    if (found) {
      score += category && !exactCategoryMatch ? weight * 0.55 : weight;
      matched.push(word);

      if (anchors.includes(word)) anchorMatches++;
    } else {
      missed.push(word);
    }
  }

  // Model numbers and storage capacities must match.
  const identifiers = q.filter(x => /\d/.test(x));

  if (identifiers.some(x => !titleSet.has(x))) {
    return null;
  }

  // Prevent unrelated brands from appearing.
  const requiredAnchorMatches = anchors.length >= 3 ? Math.ceil(anchors.length * 0.67) : anchors.length; if (anchorMatches < requiredAnchorMatches) {
    return null;
  }

  const percentage = Math.round((score / maximum) * 100);

  if (percentage < (anchors.length ? 60 : 35)) return null;

  let matchLabel = 'Related match';

  if (percentage >= 80 && missed.length === 0) {
    matchLabel = 'Strong match';
  } else if (percentage >= 60) {
    matchLabel = 'Good match';
  }

  return {
    score: percentage,
    matchLabel,
    matchedTerms: matched
  };
}

function normalize(item) {
  const priceValue =
    item.extracted_price != null &&
    Number.isFinite(Number(item.extracted_price))
      ? Number(item.extracted_price)
      : null;

  return {
    title: item.title || '',
    source: item.source || item.merchant || 'Retailer',
    price: item.price ||
      (priceValue !== null
        ? `₹${priceValue.toLocaleString('en-IN')}`
        : ''),
    extracted_price: priceValue,
    old_price: item.old_price || '',
    link: item.link || item.product_link || '',
    thumbnail: item.thumbnail || '',
    rating: item.rating || '',
    reviews: item.reviews || ''
  };
}


const GOOGLE_TRANSLATE_API_KEY = process.env.GOOGLE_TRANSLATE_API_KEY || '';
const translatedTitleCache = new Map();

function titleIsEnglishSafe(title) {
  return /^[\u0000-\u024f\u1e00-\u1eff\u2000-\u206f\u20a0-\u20cf\u2100-\u214f\u2190-\u21ff\u2200-\u22ff\u2300-\u23ff\u2460-\u24ff\u25a0-\u27bf\u2e00-\u2e7f\u3000-\u303f\uff00-\uffef\s]*$/.test(String(title || ''));
}

function englishSafeTitle(title) {
  const translated = translatedTitleCache.get(title);
  if (translated && titleIsEnglishSafe(translated)) return translated;
  if (titleIsEnglishSafe(title)) return title;
  return 'Retailer listing — English title unavailable';
}

async function translateProductTitles(items) {
  const englishFallback = items.map(item => ({
    ...item,
    sourceTitle: item.title,
    title: englishSafeTitle(item.title)
  }));

  if (!GOOGLE_TRANSLATE_API_KEY) {
    return { items: englishFallback, ready: false };
  }

  const titles = [...new Set(items.map(item => item.title).filter(Boolean))];
  const pending = titles.filter(title => !translatedTitleCache.has(title));

  try {
    for (let offset = 0; offset < pending.length; offset += 35) {
      const batch = pending.slice(offset, offset + 35);
      const endpoint = new URL('https://translation.googleapis.com/language/translate/v2');
      endpoint.searchParams.set('key', GOOGLE_TRANSLATE_API_KEY);
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ q: batch, target: 'en', format: 'text' }),
        signal: AbortSignal.timeout(12000)
      });
      const payload = await response.json();
      if (!response.ok || !Array.isArray(payload.data?.translations) || payload.data.translations.length !== batch.length) {
        throw new Error('Translation service did not return every listing title.');
      }
      payload.data.translations.forEach((translation, index) => {
        translatedTitleCache.set(batch[index], translation.detectedSourceLanguage === 'en' ? batch[index] : translation.translatedText);
      });
      while (translatedTitleCache.size > 3000) translatedTitleCache.delete(translatedTitleCache.keys().next().value);
    }

    return {
      items: items.map(item => ({
        ...item,
        sourceTitle: item.title,
        title: translatedTitleCache.get(item.title) || item.title
      })),
      ready: true
    };
  } catch (error) {
    console.error('Product-title translation unavailable:', error.message);
    return { items: englishFallback, ready: false };
  }
}

function belongsTo(item, retailer) {
  const r = RETAILERS[retailer];

  const source = String(item.source || '').toLowerCase();

  let host = '';

  try {
    host = new URL(item.link).hostname
      .toLowerCase()
      .replace(/^www\./, '');
  } catch {}

  return r.domains.some(
    domain =>
      host === domain ||
      host.endsWith('.' + domain) ||
      source.includes(domain.replace('.com', '').replace('.in', ''))
  ) || r.aliases.some(alias => source.includes(alias));
}

async function shoppingSearch(query, retailer, selectedBrand = '') {
  const r = RETAILERS[retailer];

  const api = new URL('https://serpapi.com/search.json');

  api.searchParams.set('engine', 'google_shopping');

  // Add Apple’s headphone product families when that brand and category are selected.
  const isAppleHeadphoneSearch =
    canonical(selectedBrand).split(' ').includes('apple') &&
    tokens(query).some(word => synonymGroup(word).includes('headphone'));
  const providerQuery = isAppleHeadphoneSearch
    ? `${query} AirPods EarPods`
    : query;

  api.searchParams.set('q', `${providerQuery} ${r.hint}`);

  api.searchParams.set('gl', 'in');
  api.searchParams.set('hl', 'en');
  api.searchParams.set('api_key', API_KEY);

  const response = await fetch(api, {
    signal: AbortSignal.timeout(25000)
  });

  const payload = await response.json();

  if (!response.ok || payload.error) {
    throw new Error(
      payload.error || `Provider HTTP ${response.status}`
    );
  }

  const raw = [
    ...(payload.shopping_results || []),
    ...(payload.inline_shopping_results || [])
  ].map(normalize);

  return raw
    .filter(item => belongsTo(item, retailer))
    .map(item => {
      const match = matchProduct(query, item.title, selectedBrand);

      if (!match) return null;

      return {
        ...item,
        ...match
      };
    })
    .filter(Boolean);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(
    req.url,
    `http://${req.headers.host || 'localhost'}`
  );

  if (url.pathname === '/api/search') {
    if (req.method !== 'GET') {
      return send(res, 405, {
        error: 'Method not allowed'
      });
    }

    const q = (url.searchParams.get('q') || '').trim();
    const selectedBrand = (url.searchParams.get('brand') || '').trim().slice(0, 80);

    if (q.length < 2 || q.length > 240) {
      return send(res, 400, {
        error: 'Enter a product or brand name between 2 and 240 characters.'
      });
    }

    if (!API_KEY) {
      return send(res, 503, {
        error: 'Live search is not configured. Add SERPAPI_KEY in Render.'
      });
    }

    const selected = (
      url.searchParams.get('retailers') ||
      'amazon,flipkart,myntra'
    )
      .split(',')
      .map(x => x.trim().toLowerCase())
      .filter(x => RETAILERS[x]);

    const retailers = [...new Set(selected)];

    if (!retailers.length) {
      return send(res, 400, {
        error: 'Select at least one retailer.'
      });
    }

    const ip = req.socket.remoteAddress || 'unknown';

    const now = Date.now();
    const previous = recent.get(ip) || 0;

    if (now - previous < 2500) {
      return send(res, 429, {
        error: 'Please wait before searching again.'
      });
    }

    recent.set(ip, now);

    try {
      // Search every selected retailer independently.

      const settled = await Promise.allSettled(
        retailers.map(id => shoppingSearch(q, id, selectedBrand))
      );

      const results = [];
      const retailerStatus = {};

      settled.forEach((result, i) => {
        const id = retailers[i];

        if (result.status === 'fulfilled') {
          retailerStatus[id] = {
            label: RETAILERS[id].label,
            count: result.value.length,
            status: result.value.length
              ? 'matches'
              : 'no_match'
          };

          results.push(
            ...result.value.map(item => ({
              ...item,
              retailerId: id,
              retailerLabel: RETAILERS[id].label
            }))
          );
        } else {
          retailerStatus[id] = {
            label: RETAILERS[id].label,
            count: 0,
            status: 'provider_error'
          };
        }
      });

      // Remove duplicate listings.

      const seen = new Set();

      const unique = results.filter(item => {
        const key = (
          canonical(item.title) +
          '|' +
          item.source +
          '|' +
          item.price
        ).toLowerCase();

        if (seen.has(key)) return false;

        seen.add(key);
        return true;
      });

      const translated = await translateProductTitles(unique);
      const displayResults = translated.items;

      // Sort by relevance by default.

      displayResults.sort((a, b) =>
        b.score - a.score ||
        (a.extracted_price ?? Infinity) -
        (b.extracted_price ?? Infinity)
      );

      return send(res, 200, {
        query: q,
        provider: 'Google Shopping via SerpApi',
        matchingMode: 'approximate_relevance',
        translationReady: translated.ready, translationStatus: translated.ready ? 'ready' : (GOOGLE_TRANSLATE_API_KEY ? 'unavailable' : 'missing_key'),
        fetchedAt: new Date().toISOString(),
        retailers: retailerStatus,
        results: displayResults,
        searchesUsed: retailers.length
      });

    } catch (err) {
      console.error('Search error:', err);

      return send(res, 502, {
        error: 'Could not complete the shopping search. Please try again.'
      });
    }
  }

  let requested;

  try {
    requested = url.pathname === '/'
      ? 'index.html'
      : decodeURIComponent(url.pathname.slice(1));
  } catch {
    return send(res, 400, {
      error: 'Invalid path'
    });
  }

  const file = path.resolve(PUBLIC, requested);

  if (!file.startsWith(PUBLIC + path.sep)) {
    return send(res, 403, {
      error: 'Forbidden'
    });
  }

  fs.readFile(file, (err, data) => {
    if (err) {
      return send(res, 404, {
        error: 'Not found'
      });
    }

    send(
      res,
      200,
      data,
      MIME[path.extname(file)] || 'application/octet-stream'
    );
  });
});

server.listen(PORT, () => {
  console.log(
    `PrysEverywhere running at http://localhost:${PORT}`
  );
});
