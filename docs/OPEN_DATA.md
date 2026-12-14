# Open data and community corrections

The hardware catalog is open data, and anyone can help correct it (D-024). This document
describes what is published, under which license, how suggestions are made and reviewed, and how
reviewed corrections survive later imports.

## What is open

| Published                                                                                | License                       |
| ---------------------------------------------------------------------------------------- | ----------------------------- |
| Products: official name, part number, line, generation, release date, official page      | CC BY-SA 4.0                  |
| Specifications, each with source kind and name, source link, verification and confidence | CC BY-SA 4.0                  |
| Manufacturers (name, website) and the shop directory (name, country, website)            | CC BY-SA 4.0                  |
| The files in `data/` in the repository                                                   | CC BY-SA 4.0 (`data/LICENSE`) |
| The code                                                                                 | MIT (`LICENSE`)               |

Not published and not covered by the license:

- **Manufacturer photos.** They belong to the manufacturers (risk R14). The site shows them from
  the manufacturer's own server; the dataset does not include their image links.
- **Shop prices and stock.** They are read from shops' pages for this site only (D-022); shops'
  terms are still under review (B-20).
- **Drafts:** products the catalog job found that no shop in a supported country is known to sell.

Attribution: "PC Builder contributors", with a link to the site. Share-alike: data built from it
must be shared under the same license. The license was chosen so that improvements made by others
stay open, and because version 4.0 covers database rights as well as copyright.

## Downloads

| Endpoint                               | Contents                                                                                                                                      |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/v1/open-data`                | JSON: license, exclusions, attribute list, manufacturers, shops, products with specifications and provenance. `?download` sends it as a file. |
| `GET /api/v1/open-data/<category>.csv` | One category, one row per product, one column per attribute key (values only). UTF-8 with BOM for spreadsheet apps.                           |

Both are built from the live database (published products, selected values) and cached in memory
for 10 minutes; `generatedAt` says when. CSV cells that start with `=`, `+`, `-`, `@` or a tab get
a leading apostrophe so spreadsheet apps never run them as formulas. Lists are joined with `; `,
structured values (slot and port lists) are JSON.

A value that is not in the data is unknown. It is never filled in with a guess.

## Suggesting a correction on the site

Every product page has **Suggest a correction** under its specifications. Missing values in the
"Data quality" card link straight to the form with that value chosen
(`/products/<slug>/suggest?field=spec:<key>`). The form offers:

- **Specifications** of the product's category, missing ones first. The input follows the
  attribute's type: a list for fixed vocabularies, yes/no, a number with its unit, checkboxes for
  lists, text. Slot and port lists (`motherboard.m2_slots`, `gpu.outputs`…) are written as on the
  source; a reviewer converts them to the catalog format.
- **Product details:** official name (checked against the naming rule, D-019), part number, official
  page, release date.
- **Other problems:** wrong photo, wrong shop price or stock, a shop page for another product, a
  duplicate, something else. These are reports a person fixes by hand.

A source link is required for values and details: the manufacturer's page, specification sheet
or manual is best. No account, name, email or IP address is stored. The form states that
suggestions are published under CC BY-SA 4.0.

`POST /api/v1/products/<slug>/contributions` accepts the same body (see API_DOCUMENTATION.md).

### Checks before a suggestion is queued

- The product must be published; the field must belong to its category; the value must have the
  attribute's type and vocabulary; names must pass the naming rule.
- Links must be `http(s)` with a real host name; text is stripped of control characters and
  limited (500 characters, 1000 for reports).
- A value equal to what the site shows is refused. The same pending suggestion (same product,
  field and value) is not queued twice; the sender gets the existing reference.
- A hidden field that people leave empty catches simple form-filling bots.
- Rate limits per client: 5 per minute and 50 per day (`RATE_LIMIT_CONTRIBUTE_PER_MINUTE`,
  `RATE_LIMIT_CONTRIBUTE_PER_DAY`). When 2000 suggestions are pending
  (`CONTRIBUTIONS_MAX_PENDING`), new ones are refused with 503 until the queue shrinks.

## Reviewing

Suggestions are reviewed with the CLI (an admin screen is B-05):

```bash
npm run contributions -- list                       # pending, oldest first
npm run contributions -- show C-12
npm run contributions -- accept C-12                # after opening the source and checking it
npm run contributions -- accept C-13 --value='[{"label":"M2_1","sizes":["2280"],"pcieGen":4,"pcieLanes":4,"sata":false}]'
npm run contributions -- reject C-14 --reason="the source shows 65 W"
```

Open the source link and compare. Accept only when the source shows the value. On acceptance:

- **Specifications** are recorded as the selected value from the source "Community contributions
  (reviewed)" with the contributor's link and the note `Contribution C-12`. The previous value is
  superseded, not deleted, so the history stays complete. The value is **verified, high
  confidence** when the link is on the manufacturer's own site (its website or the product's
  official page host, subdomains included), and **unverified, medium** otherwise. `--verification`
  and `--confidence` override this.
- **Product details** are applied (the URL slug stays the same, so shared links keep working) and
  recorded on the product as a correction marker (see below). A part number another product
  already has is refused as a likely duplicate.
- **Reports** are closed as fixed; the reviewer makes the fix by hand (`--note` says what was done).

Every decision is written to the audit log (`contribution.accept`, `contribution.reject`,
`product.correct`).

## Corrections and later imports

The seed files and the catalog job keep writing to the same products. Two rules keep reviewed
corrections from being undone:

- **Specifications:** a source that repeats a value it stated before does not replace a newer value
  from another source. If the seed still says 3500 MB/s after a reviewed correction to 3600, the
  correction stays. If the seed later says something new (4000), that new statement wins, like any
  change.
- **Product details:** an accepted correction stores `{from, to, contribution}` in
  `products.corrections`. An import that still states the old value keeps the correction (and still
  finds the product by its old part number); an import that states a different value wins and
  clears the marker.
- The catalog job's link re-check leaves products alone whose part number or official page was
  corrected by a person.

## Contributing through GitHub

- The "Data correction" issue form (`.github/ISSUE_TEMPLATE/data-correction.yml`) asks for the
  product, field, value and source, and for agreement to the license.
- Pull requests edit the files in `data/` (see `data/README.md`). Per-value source links go in
  `specSources` (attribute key → link); adding or changing a link is recorded as a change.
  `npm run check` imports every file into a test database and refuses unknown keys, wrong types,
  shop-style names and links for values that are not in the file.

Accepted on-site corrections live in the database. They are part of the live downloads but not
yet written back to `data/`. Exporting them to the repository is B-25.
