# Price collection from shop pages

Status: implemented (D-022). Owner decision: collect shop prices and stock automatically, on a
schedule, and show them by store.

## What it does

Every few hours the collector reads the **public product pages** of the shops that allow it and
records the price and stock a shopper sees there. Prices are kept per country and shown:

- in lists (catalog, picker, compare) as a range: `৳13,599 – ৳14,500 · 4 shops · 3 in stock`;
- on product pages as a table of shops (in stock and cheapest first, then out of stock, no price,
  stale), with links to each shop's page;
- in the builder and on shared builds as **price by store**: the total at each shop (shops that
  can supply every part first) and the **lowest total**, with each part bought where it is
  cheapest. "In stock only" can be toggled.

Totals only count offers a shop can sell now (not out of stock, not stale) and always say how many
parts they cover. Missing prices are never guessed.

## Rules of conduct (non-negotiable)

| Rule                     | How                                                                                                                                                                               |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Obey robots.txt          | Fetched first per shop (RFC 9309: group for `PCBuilderPriceBot` else `*`, longest match, `*`/`$`), re-checked on every request and redirect. 401/403/429 on robots.txt = blocked. |
| Never use site search    | Shops disallow it, so pages are found through their **sitemaps** only.                                                                                                            |
| Be slow                  | One request at a time per shop, at least `minIntervalSeconds` apart (default 6 s), longer when robots.txt sets `Crawl-delay`. Shops run in parallel, each paced on its own.       |
| Identify honestly        | `User-Agent: PCBuilderPriceBot/1.0 (+<PUBLIC_BASE_URL>/methodology#price-collection)`. The methodology page explains the bot and how to opt out.                                  |
| Never work around blocks | 401/403/429 or a challenge page (Cloudflare, CAPTCHA) stops all requests to that shop for the run and pauses it for 24 h. No proxies, no headless browsers, no CAPTCHA solving.   |
| Respect opt-outs         | `collection.enabled: false` in `retailers.json` turns a shop off; `PRICE_COLLECTION_ENABLED=false` turns everything off.                                                          |

Shops' terms of service have not been reviewed yet (recorded per shop in `collection.note`). Do
that, or ask shops for a feed, before relying on this commercially (risk R3).

## Architecture

```
cron ──▶ npm run prices:collect            (CLI, own process: preferred)
     └─▶ POST /api/internal/jobs/collect-prices  (Bearer JOBS_TOKEN; runs after the 202 response)
            │
            ▼
   runCollection (src/server/collector/job.ts)
     lease "price-collection" (job_leases) ─ one run at a time, across machines
     collection_runs row ─ status and per-shop counts
     per enabled shop (parallel):
       PoliteFetcher (fetcher.ts) ─ robots.txt, pacing, limits, block detection
       1. refresh due links   ─ extract.ts → listings.ts applyExtraction
       2. discovery (budget)  ─ sitemaps.ts → discovery.ts → domain/pricing/matching.ts
```

Pure logic lives in `src/domain/pricing` (`collection.ts`, `price-text.ts`, `matching.ts`,
`store-pricing.ts`); I/O in `src/server/collector`.

### Reading a page (extract.ts)

1. JSON-LD `Product` → `offers` (Offer or AggregateOffer, also inside `@graph`).
2. Microdata (`itemprop="price"`, `availability`, `sku`, `mpn`).
3. `product:price:*` meta tags.
4. Shop selectors from the config (`priceSelector`, `availabilitySelector`, `titleSelector`).
5. **What a shopper sees wins:** if `visiblePriceSelector` shows no number ("To be announced"),
   the price is recorded as absent, whatever the page data says. A price of 0 is also absent.

Prices are parsed with Bengali digits and lakh grouping (`১,২৩,৪০০`, `৳1,23,400`, `Tk. 25,500`).
Availability maps schema.org values and shop wording ("Stock Out", "Upcoming", "Pre-Order").

### Linking pages to products (discovery + matching)

Candidate URLs come from the sitemap: every required word of our product name must be in the URL.
The top three candidates are read, and the **page title** is judged:

- words in our name must all appear (units normalized: `3200MHz` = `3200`, `8GB` = `8G`);
- text in parentheses, years and CAS latency are soft: missing → review, never confirmed;
- words from the product's own data (codename, family, socket, generation) and ordinals
  ("12th") are tolerated;
- **bundles and other products are rejected**: "PC", "laptop", "combo", words from other part
  types ("RAM", "SSD" in a CPU title), capacities in CPU/GPU titles, SO-DIMM for desktop memory,
  enclosures for SSDs;
- variant words we don't have ("Ti", "OC", "White", "Tray", "Chinese") → review;
- the **box part number** confirms the match, but only in the page's own identifiers (structured
  SKU/MPN, title or address), never in the page text: pages list related products' part numbers
  (a Corsair CL16 kit's page names the C18 kit, which once caused a wrong link in testing). The number must match exactly: a longer number that starts with ours is
  another variant ("CMH32GX5M2E6000C36C" is not "CMH32GX5M2E6000C36"). Links confirmed by part
  number are re-checked before every run; any that fail go back to review.

Only a single strong match is confirmed automatically; when sibling pages also match ("H9 Flow" and "H9 Flow RGB"), the one with the fewest extra words wins, and a tie goes to review. Weak or ambiguous matches are stored as
`candidate` for review; rejected pages are remembered so they are not read again.

### Recording values (listings.ts)

- Values are append-only in `price_observations` (`kind = 'scraped'`, `listing_id`). Unchanged
  values only move `last_seen_at`; freshness uses it (fresh ≤ 1 day, aging ≤ 3, then stale).
- `retailer_listings.current_observation_id` is the shop's current price; null when the page
  shows none (stock state is still kept in `last_availability`).
- **Held back until seen twice:** a change of more than 50 %, or a first price outside 0.4–2.5×
  the median of other shops.
- A page that now shows another product → `broken`; 404/410 → `gone`; other failures back off
  1 h, 2 h, 4 h … 48 h and become `broken` after 8.

## Operating it

### Schedule (cron)

Every 6 hours, on the app host (or any host with database access):

```cron
0 */6 * * *  cd /srv/pc-builder && DATABASE_URL=… npm run prices:collect >> /var/log/pc-builder-prices.log 2>&1
```

Or, for container setups, from any scheduler:

```bash
curl -fsS -X POST -H "Authorization: Bearer $JOBS_TOKEN" https://<host>/api/internal/jobs/collect-prices
curl -fsS -H "Authorization: Bearer $JOBS_TOKEN" https://<host>/api/internal/jobs/collect-prices   # recent runs
```

A run stops starting new requests after 50 minutes; whatever is left is due next time. The job's
lease lasts 20 minutes and is renewed while the run is alive, so a crashed or restarted process
frees the job within 20 minutes; the next run records the dead one as failed.
Discovery reads at most 40 pages per shop per run, so a new shop is covered over a few runs. For
a first fill: `npm run prices:collect -- --shop=star-tech --discovery-pages=300 --max-minutes=120`.

### Review queue

```bash
npm run listings -- list                       # candidates waiting for review
npm run listings -- list --status=broken       # pages that need a look
npm run listings -- confirm <id> --by=<name>   # link it (replaces another confirmed page)
npm run listings -- reject <id> --by=<name>
```

### Adding or changing a shop

In `data/seed/retailers.json`, give the shop a `collection` block, then `npm run db:seed`:

```json
"collection": {
  "enabled": true,
  "note": "robots.txt allows product pages; page data checked on 2026-12-13.",
  "config": {
    "sitemaps": ["https://www.shop.example/sitemap.xml"],
    "excludeUrlPatterns": ["gaming-pc", "combo", "laptop"],
    "minIntervalSeconds": 6,
    "refreshHours": 6,
    "extraction": { "visiblePriceSelector": "td.product-price" }
  }
}
```

Check first, by hand: robots.txt allows product pages, the sitemap lists them, and a product page
carries a price (JSON-LD, microdata or meta tags) that matches what a shopper sees.

## Shops (2026-12-13)

| Shop                                                                       | Status                                  |
| -------------------------------------------------------------------------- | --------------------------------------- |
| Star Tech, Ryans, Skyland, PC House, Potaka IT, UCC, UCP, Ultra Technology | On                                      |
| TechLand BD                                                                | Off: answers bots with a challenge page |
| PC Palace BD                                                               | Off: sitemap returned a server error    |
| Daraz                                                                      | Off: marketplace                        |
| Other Bangladeshi shops                                                    | Off: not checked yet                    |
