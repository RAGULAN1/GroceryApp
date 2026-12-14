# Brand logos

Put official brand logos here to show them on the website (All Brands page, Home "Shop by brand", brand store pages).

- **Only use logos you have permission to use** — ask the brand or your distributor for their logo / "retailer kit". Do not copy logos from Google or brand websites.
- File name = the brand's web name (lower-case, spaces as `-`), e.g.
  - `sakthi.png`, `aachi.png`, `india-gate.png`, `tata-sampann.png`, `3-roses.png`
- Square images work best (e.g. 300×300 px, PNG with a white or transparent background).
- After adding files, run `node scripts/gen-brand-images.js` (it also runs automatically when the site is built with `npm run build:web`).

Brands without a logo here show a photo of one of their products (if any), otherwise their first letter.
