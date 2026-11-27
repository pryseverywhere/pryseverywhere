# PrysEverywhere — live price comparison starter

This project is a runnable website with a server-side Google Shopping search integration through SerpApi. It searches listings indexed by the provider and returns prices, retailer/source names, product links, thumbnails and ratings when available.

## What is included
- Responsive search page for desktop and mobile
- Live search endpoint (`/api/search`)
- India market parameters (`gl=in`, `hl=en`)
- Lowest-price sorting and retailer product links
- Server-side API key handling (the key is never sent to the browser)

## Requirements
- Node.js 18 or newer
- A SerpApi account and API key: https://serpapi.com/

## Run locally
1. Copy `.env.example` to `.env`.
2. Put your API key in `.env` as `SERPAPI_KEY=...`.
3. Start the server:

   ```bash
   npm start
   ```

4. Open http://localhost:3000

No npm packages are required; the server uses Node's built-in modules and native `fetch`.

## Deploy
Deploy this folder to a Node.js host (for example Render, Railway, Fly.io or a VPS), set `SERPAPI_KEY` as a private environment variable, and expose port 3000 (or the host-provided `PORT`).

## Important data notes
- This is a live-search integration, not a guarantee that every retailer appears for every query. The shopping provider returns the listings it currently indexes.
- Retailer coverage, listing order, prices and availability can change. Always verify the final checkout price and product variant on the retailer site.
- Amazon, Flipkart and Myntra are not guaranteed to all appear in every response. Direct affiliate/API partnerships can improve coverage and attribution.
- Flipkart publishes affiliate product-search and product-feed APIs for registered affiliates: https://affiliate.flipkart.com/api-docs/af_overview.html
- Amazon's current affiliate product-data direction is the Creators API; PA-API 5 has been deprecated: https://affiliate-program.amazon.in/creatorsapi/docs/en-us/paapiv5-deprecation
- Keep API keys on the server. Do not put secrets in `public/index.html` or commit `.env`.


## Publish publicly on Render
1. Create a GitHub repository and upload the contents of this project (do not upload `.env`).
2. Sign in to https://render.com/ and create a new **Blueprint** from that GitHub repository.
3. Render detects `render.yaml` and creates the Node web service.
4. In the Render environment settings, enter `SERPAPI_KEY` as a secret environment variable.
5. Deploy. Render will provide a public `https://...onrender.com` address.

The free service may spin down when idle and take a little time to wake on the next visit. A paid always-on plan can be considered once usage justifies it.

## Before launch
- Add the provider API key as a secret; never commit it to GitHub.
- Confirm the provider plan, query limits and commercial-use terms.
- Review retailer data coverage and affiliate requirements before promising that every named retailer will always appear.
- Add a privacy policy and terms before collecting user accounts, emails or alert preferences.


## Version 2: exact-title matching and retailer filters
- Users can paste a copied product title from a retailer listing.
- Users can select one or more retailers: Amazon, Flipkart, Myntra, AJIO, Croma, Reliance Digital and Tata CLiQ.
- The backend runs one Google Shopping search per selected retailer, then filters returned offers by retailer/source and title identifiers.
- Similar or unrelated products are hidden rather than mixed into the price comparison.
- Selecting more retailers uses more SerpApi searches (one request per selected retailer). The free 250-search allowance will therefore be consumed faster.

**Matching limitation:** this is stricter title-based matching over Google Shopping's indexed offers, not a direct authenticated product catalogue integration with each retailer. A retailer may return no exact match if its listing is not indexed or the title differs substantially. Direct retailer APIs/affiliate feeds are the next step for stronger product IDs, variant matching and coverage.
