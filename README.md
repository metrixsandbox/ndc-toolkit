# NDC Toolkit

Scan a drug package with a phone camera or a USB scanner, type an NDC, or search by drug name. The toolkit reads the NDC, lot,
expiry and serial from the barcode and checks the drug against public databases:

- **RxNorm** (NLM RxNav): NDC status (active or obsolete), RxNorm concept, labeler, packaging, marketing end date
- **FDA NDC directory** (openFDA): product name, strength, dosage form, route, marketing category, DailyMed label
- **FDA drug shortages** (openFDA): shortages for this NDC, and for the same drug under other NDCs (matched by RxNorm ID)
- **FDA recalls** (openFDA enforcement reports): recalls naming the product NDC, flagged when the recall's lot list names the scanned lot

It flags expired or soon-to-expire packages, recalls that name the lot, shortages, and NDCs whose marketing has
ended. Every scan is kept in the browser (not sent anywhere) and can be exported as CSV, for expiry sweeps or
returns.

**Reference only.** Confirm against the package, the label and your wholesaler before acting.

## What it reads

| Input | Example |
| --- | --- |
| 2D DataMatrix on a DSCSA package (GS1: GTIN, expiry, lot, serial) | camera, or a USB scanner typing `01003040949023401727011510AB12C␝21SN0001` |
| The human-readable form printed under the code | `(01)00304094902340(17)270115(10)AB12C(21)SN0001` |
| Linear UPC-A on older packages | `304094902340` |
| An NDC in any format | `0409-4902-34`, `00409-4902-34`, `00409490234`, `0409490234`, product NDC `0409-4902` |
| A drug name, or the start of one | `etomidate`, `amidate`, `sodium bicarb 8.4` (finished products in the FDA NDC directory, prescription first; misspellings get RxNorm suggestions) |

A barcode carries 10 NDC digits without hyphens, which can be read three ways (4-4-2, 5-3-2, 5-4-1). The toolkit
asks RxNorm and the FDA directory which one exists, so the 10- and 11-digit forms it shows are the real ones.

USB scanners: many send the GS1 separator as Ctrl+] or `^`; both are understood. If lot and serial come out
merged, set the scanner to send the separator (often called FNC1 or GS) and the toolkit will warn when it looks merged.

## Your watch list (optional)

**Import watch list** loads `drugs.json` and/or `ndcs.json` from the NDC availability runner (its `latest/`
folder). A scanned NDC on the list then shows whether Cardinal can supply it, quantity available, on hand and days
on hand, Epic use, expected return, the Cardinal alert and Vizient essential status; a name search lists matching
watched drugs first. Re-import after each read to keep it current; the as-of time of the read is shown.

The files are read in the browser and kept in its local storage on that device only. They are never uploaded
and are not part of this repository.

## Privacy

There is no server. The page calls RxNav and openFDA straight from the browser and sends only the NDC, a drug
name you search for, and, for shortages, the RxNorm ID. Lot, serial, scan history and an imported watch list stay
in the browser's local storage.

## Development

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # parser, NDC conversion and flag tests
npm run build    # static site in dist/
```

The camera decoder is [zxing-cpp](https://github.com/zxing-cpp/zxing-cpp) compiled to WebAssembly
([zxing-wasm](https://github.com/Sec-ant/zxing-wasm)); its .wasm file is bundled, so nothing loads from a CDN.
Camera access needs HTTPS (or localhost).

| File | What it does |
| --- | --- |
| `src/lib/gs1.js` | GS1 element strings, separators and scanner quirks, UPC-A, expiry dates |
| `src/lib/ndc.js` | NDC layouts, 10/11-digit conversion, GTIN check digits |
| `src/lib/lookup.js` | RxNav and openFDA calls |
| `src/lib/summary.js` | Drug name and flags from the lookups |
| `src/lib/history.js` | Scan history and CSV export |
| `src/lib/watch.js` | Watch-list import and matching (drugs.json, ndcs.json) |
| `src/components/` | Camera scanner, result card, name search results, scan history |

Pushing to `main` runs the tests and deploys to GitHub Pages (`.github/workflows/deploy.yml`).

## Rate limits

openFDA allows 240 requests a minute and 1,000 a day per IP address without an API key. A lookup makes about
six requests, so about 160 scans a day from one network. For more, request a free key at open.fda.gov and add it
to the openFDA calls in `src/lib/lookup.js`.

This replaces the older experiments `gs1`, `RxNormAPINDCFetch`, `drugfinder`, `medication-tracker` and
`pharmacyinventory`.
