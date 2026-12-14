# Open data

The hardware data in this folder is open data under the
[Creative Commons Attribution-ShareAlike 4.0 International](LICENSE) license (CC BY-SA 4.0).
The rest of the repository (the code) is MIT licensed.

You may use, share and change the data for any purpose, including commercial use, if you credit
**"PC Builder contributors"** with a link to the project and share data you build from it under the
same license.

Not included and not covered: manufacturer photos (only links to the official pages are stored)
and shop prices.

## Download the live data

The running site publishes the whole live catalog (this folder plus what reviewers and the catalog
job have added since) with a source for every value:

- `GET /api/v1/open-data`: JSON, everything, with provenance
- `GET /api/v1/open-data/<category>.csv`: one category for spreadsheets (values only)

See the site's **Open data** page and [docs/OPEN_DATA.md](../docs/OPEN_DATA.md).

## What is here

| Path                                | Contents                                                              |
| ----------------------------------- | --------------------------------------------------------------------- |
| `seed/_source.json`                 | The default source (curated, unverified) for files that declare none  |
| `seed/*.json`                       | Products with specifications, shops, manual shop prices               |
| `seed/manufacturers.json`           | Manufacturers and how the catalog job reads their sites               |
| `seed/retailers.json`               | Shops by country and how the price job reads their sites              |
| `seed/market-bd-official-asus.json` | An example of a file with its own source (official pages, with links) |

Every file uses the catalog import format (`src/server/catalog/seed-import.ts`), checked when it
is imported: unknown specification keys, values of the wrong type, duplicate products and
shop-style names are refused.

## Rules for contributions

1. **Official names.** A product's `name` is the manufacturer's official name as on its product
   page or box label, without the manufacturer (stored separately) and without shop words such
   as "price", "best" or "original". The box-label part number goes in `modelNumber`.
2. **A source for every change.** Add the link where a value can be checked to `specSources`:

   ```json
   {
     "name": "Ryzen 5 5600G",
     "specs": { "cpu.tdp_w": 65 },
     "specSources": {
       "cpu.tdp_w": "https://manufacturer.example/ryzen-5-5600g/specifications"
     }
   }
   ```

3. **Unknown stays unknown.** Leave out anything you cannot check. Never estimate a value.
4. **Use the vocabulary.** Values such as sockets, memory types and form factors come from fixed
   lists (`src/domain/hardware/values.ts`); the attribute keys and their units are in
   `src/domain/hardware/attributes/`.

## How to contribute

- **On the site:** "Suggest a correction" on any product page. No account; a reviewer checks the
  source before anything changes.
- **As an issue:** use the "Data correction" issue form on GitHub.
- **As a pull request:** edit the files here, run `npm run check` (it imports every file into a
  test database), and describe your sources in the pull request.

By contributing you agree that your contribution is published under CC BY-SA 4.0.
