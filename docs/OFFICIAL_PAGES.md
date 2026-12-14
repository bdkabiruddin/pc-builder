# Official pages, photos and new components

Status: implemented (D-023). Owner request: add components automatically on a schedule, named as the
manufacturer names them (product page or box label), and give every component its official product
page link and photo.

## What it does

A scheduled job (`npm run catalog:sync`, or `POST /api/internal/jobs/sync-catalog`) reads the
**manufacturers' own sites** under the same rules as the price bot ([PRICE_COLLECTION.md](./PRICE_COLLECTION.md):
robots.txt, sitemaps only, one request at a time, honest User-Agent `PCBuilderCatalogBot`, no
circumvention of blocks). For each enabled manufacturer it:

1. **Refreshes** products that already have an official page (photo and title), every 30 days.
2. **Links** products without one: candidate pages come from the sitemap, then the page itself is
   judged by its official title and the box part number in its own identifiers (strict matching,
   as for shop pages; page text is never used, since it lists related products). One
   strong match is linked; anything uncertain waits for review.
3. **Adds new components**: official pages of models not in the catalog are read (30 per
   manufacturer per run). The product is created under its **official name** (cleaned, see below),
   with its part number, official link and photo, as a **draft**. Specifications are not guessed:
   they stay unknown until checked.
4. **Publishes drafts** once a shop in the default country (Bangladesh) is confirmed to sell
   them. The price collector looks for shop pages of drafts too. A person can also publish or drop
   drafts.

Links made because of a part number are re-checked every run with exact matching (a longer part
number is another variant); a link that fails is removed and the page waits for review. Links from
the catalog data are never changed.

Pages are remembered (`manufacturer_pages`), so a page is read once unless it is linked to a product
(then every 30 days).

## Official names

`cleanOfficialName` turns the page's own title (JSON-LD `Product.name`, else `og:title`, `h1`,
`<title>`) into our product name:

- removes ™ ® © and `(TM)`;
- removes the brand at the start or end ("AMD …", "… | Corsair", "NZXT | …"), with each
  manufacturer's spellings (`nameAliases`);
- after "|": keeps a variant ("PURE POWER 12 | 1000W" → "PURE POWER 12 1000W") and drops site or
  category names ("… | Motherboards | ASUS Bangladesh");
- removes generic category tails ("Desktop Processor", "Graphics Card", "Power Supply" …) and the
  manufacturer's own marketing tails (`stripTitlePatterns`, e.g. Corsair's "80 PLUS Gold Fully
  Modular …").

The result must pass `validateProductName` (D-019). If it does not, the page waits for review
instead of creating a product. The page's raw title is kept (`products.official_title`) for review.

## Photos and links

- `products.image_url` is the photo published on the official page (JSON-LD `image`, else
  `og:image`). Only https images, and never a logo or icon (sites often use their logo as share
  image).
- Photos are **shown from the manufacturer's site** (`<img>` without referrer, lazy), **never
  copied or re-served** by us (no image optimizer proxy). Each photo has a credit linking to the
  official page; a placeholder replaces images that fail. The CSP allows https images for this.
- Product pages show "Official product page" next to the title.
- Manufacturer photos are copyrighted. Showing them with credit is common practice for product
  comparison, but a manufacturer may object: clear `image_url` for its products and switch its sync
  off (risk R14).

## Family pages

Memory, SSD and some PSU makers publish one page per product family (every capacity or wattage).
Such categories are configured with `family: true`: they are matched by family name
(`familyName`: "FOCUS GX-850 (ATX 3) 850W" → "FOCUS GX", "FURY Beast DDR4-3200 16GB (2x8GB) CL16" →
"FURY Beast DDR4") and give products their official link and photo, but never create products
(which would be at the wrong level of detail).

## Manufacturers (2026-12-13)

Configured in `data/seed/manufacturers.json` (`catalogSync`), loaded by `npm run db:seed`.

| Manufacturer                                                               | Status                                                                                |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| ASUS                                                                       | On, **Bangladesh pages** (`/bd/`): motherboards, graphics cards, PSUs, cases, cooling |
| Corsair                                                                    | On (US pages): PSUs, memory, cases, coolers, fans, SSDs, keyboards, mice, headsets    |
| be quiet!, NZXT, Cooler Master                                             | On: PSUs, coolers, cases, fans (categories from product family words in the URL)      |
| Thermaltake                                                                | On: PSUs                                                                              |
| Seasonic                                                                   | On, family pages: links and photos only                                               |
| Lian Li, Thermalright                                                      | On, links only (URLs carry no category)                                               |
| MSI, Gigabyte, Montech                                                     | Off: refuse automated requests (403)                                                  |
| Noctua                                                                     | Off: answers 429                                                                      |
| G.Skill                                                                    | Off: robots.txt disallows product pages                                               |
| AMD                                                                        | Off: did not answer                                                                   |
| ASRock, DeepCool, Arctic, Crucial, Sapphire                                | Off: no usable sitemap or pages                                                       |
| Intel, Kingston, Samsung, Western Digital, Seagate, NVIDIA, Fractal Design | Off: not configured yet                                                               |

Products of manufacturers that are off can still get their official link and photo by hand (in the
catalog data: `manufacturerUrl`; or `npm run catalog:review -- link`).

## Operating it

```cron
# Weekly is enough: manufacturer catalogs change slowly (ASUS alone has ~120 sitemap files)
30 3 * * 0  cd /srv/pc-builder && DATABASE_URL=… npm run catalog:sync >> /var/log/pc-builder-catalog.log 2>&1
```

Or `curl -fsS -X POST -H "Authorization: Bearer $JOBS_TOKEN" https://<host>/api/internal/jobs/sync-catalog`.
Runs never overlap (lease `catalog-sync`) and are recorded in `collection_runs` (`job =
'catalog-sync'`).

Review:

```bash
npm run catalog:review -- list                         # drafts and pages waiting for review
npm run catalog:review -- publish <product-slug>       # put a draft live now
npm run catalog:review -- archive <product-slug>       # drop a draft
npm run catalog:review -- link <page-id> <product-slug>
npm run catalog:review -- ignore <page-id>
```

### Adding a manufacturer

Check by hand first: robots.txt allows product pages, the sitemap lists them (find the child
sitemaps and set `sitemapChildPattern`), and a product page carries the name and a product photo
(JSON-LD or Open Graph). Then add `catalogSync` to its entry in `manufacturers.json`:

```json
"catalogSync": {
  "enabled": true,
  "note": "robots.txt allows product pages; checked on <date>.",
  "config": {
    "sitemaps": ["https://www.maker.example/sitemap.xml"],
    "sitemapChildPattern": "product",
    "categories": [{ "category": "psu", "pathPattern": "^/products/psu/" }],
    "nameAliases": ["MAKER"],
    "stripTitlePatterns": ["\\s+80 PLUS.*$"]
  }
}
```
