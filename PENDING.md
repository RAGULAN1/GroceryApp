# Kadai Veedhi - pending list

Updated: 2 Jan 2027. All five PLAN.md build groups (A to E) are live on kadaiveedhistore.com, plus the four apps (/admin, /shop, /delivery and the main site), Tick & Pick, product codes and Add stock.

## 0. COMMON_APP_PLAN.md (common app for all shop types)

### Next

- [ ] C3, correct words for Tick & Pick orders ("Ready to pick", "Collected")

### With a date

- [ ] Sunday 3 Jan 2027 after 12:30 PM: check that the first automatic daily backup, with photos, is complete (Admin > Server & backups)
- [ ] From about 8 Jan 2027, with the owner's OK: 0.3 part 2, the database rule for UPI orders
- [ ] From about 9 Jan 2027, with the owner's OK: D1 part 3, the credit book rules accept only the new way

### Owner to do

- [ ] Do not approve a hotel yet: every type still works like Grocery until the hotel steps (stage E) and the GST answer
- [ ] Thirumurugan stores has no UPI ID: add it, or allow full payment at the shop. Until then its buyers can only use cash on delivery
- [ ] Turn on Admin notifications on the phone (Catalogue > Combos & coupons)
- [ ] Tell the shops that a billing person can no longer open a credit book or record a payment
- [ ] Ask shops to count their fast-selling products once and type the correct stock number
- [ ] If a Composition shop has its GSTIN in the app, ask it to turn GST off until step A4 is ready
- [ ] Download one backup file, so that putting back a real file can be tested

### Ask the GST helpline (free, 1800-103-4786)

- [ ] Composition shops: the exact words on the bill, and can they sell through this app? (A4 waits for this)
- [ ] The bill title when a GST shop sells only 0% items (A4)
- [ ] Sales to another state (IGST). Bills always show CGST + SGST now (A4)
- [ ] Who pays GST on orders through the app, and on hotel food: the shop or Kadai Veedhi? (A4, and before the first hotel)
- [ ] A combo of products with different GST rates. Until then a GST shop should use products with the same rate

### Later steps

- [ ] A4, Composition bills: waits for the GST answers
- [ ] D2 to D6, credit book: the shop owner's screen, link the buyer's login, the buyer sees their own book, pay with it at checkout
- [ ] E1 to E7, hotel
- [ ] F1 to F3, electrical and plumbing. First ask if these shops need a licence number on the bill
- [ ] Look at a small odd list named "products" in the live database. Nothing is deleted without the owner's OK

### Done

- [x] 0.1 test kit, 0.2 backup gap
- [x] Published 1 Jan 2027: 0.3 part 1 (a shop's UPI goes only to its own UPI ID), C2 (full payment at the shop, off by default), C2b part 1 (half-now balance not paid)
- [x] Published 1 Jan 2027: 0.4 part 1 (backup in small runs 11:30 AM - 12:20 PM, warnings, Admin shows complete or what is missing)
- [x] 2 Jan 2027: Back up now on the real server is complete (31 collections, 676 records)
- [x] Published 2 Jan 2027: 0.4 part 2 (test of putting a backup back). Still to do: the same test with one real downloaded file
- [x] Published 2 Jan 2027: K1, coupons for each shop (shop screen > Coupons). The shop pays its own discount, only the shop admin changes them, only for orders from that shop's own page
- [x] Published 2 Jan 2027: A1 (each bill and order keeps its own GST details)
- [x] Published 2 Jan 2027: K2, combos for each shop (shop screen > Combos), on that shop's own page, online orders only
- [x] Published 2 Jan 2027: D1 parts 1 and 2, with C2b part 2 ("Add to credit book"). Only the shop owner opens a book, records payments and cancels credit bills
- [x] Published 2 Jan 2027: S1, cancelling a counter bill or an accepted order puts the stock back once, only for products whose stock is counted
- [x] Published 2 Jan 2027: A2, "My shop has GST" on / off in Shop settings (only the shop admin and the Super Admin, with a list of past changes)
- [x] Published 2 Jan 2027: A3, list of products with no GST rate, a sample bill, and GST rate warnings in billing and on orders
- [x] Published 2 Jan 2027: saving a product sends only what was changed, so the stock number stays right (My products, Excel list, Admin prices and edit)
- [x] A5 published 2 Jan 2027: GST reports by each bill's own GSTIN, GST summary in the CA file, "Please confirm your GST" once for older GSTIN shops
- [x] B1 published 2 Jan 2027: shop type list (Admin > Master > Shop types), owner only
- [x] B2 published 2 Jan 2027: the type on each shop (sign-up, Add shop, Edit shop), only the Super Admin changes it later
- [x] B3 published 2 Jan 2027: categories and brands for each shop type; a shop sees and changes only its own type's lists
- [x] B4 published 2 Jan 2027: buyers choose the shop type; "All shops" is groceries only. Stage B is finished
- [x] C1 published 2 Jan 2027: pickup code for Tick & Pick; the shop types the buyer's 4-digit code

## 1. You do in Admin (free, needed soon)

Admin → Store:

- [ ] UPI ID (turns on "Pay now by UPI", the QR codes, the pay links and 🛍️ Tick & Pick - Tick & Pick stays greyed out until a UPI ID is added, here or in the shop's own Shop settings)
- [ ] FSSAI number (prints on bills)
- [ ] Shop phone number (the easy-mode "📞 Call the shop" button needs it)
- [ ] Grievance officer name, phone and email (needed by law for online shops)
- [ ] Minimum order ₹199 and free delivery above ₹499
- [ ] Shop map location
- [ ] Turn on loyalty points if you want them (points per ₹100, point value)

Other:

- [ ] Correct the product prices (Admin → Prices → "⚡ Today's prices" for daily items)
- [ ] Add delivery areas (Erode and nearby for now)
- [ ] Set low-stock levels and expiry dates for your products (Admin → Dashboard)
- [ ] Add your supplier's WhatsApp number in Low stock → "Order from distributor"

## 1b. On hold - applying (owner, 18 Dec 2026)

Admin → Store details (UPI ID, FSSAI number) wait until these come:

- [ ] Bank current account in the business name (ask for the free UPI ID / QR; or PhonePe Business / Google Pay for Business, free)
- [ ] FSSAI Basic Registration at foscos.fssai.gov.in (about ₹100 a year; turnover under ₹12 lakh)
- [ ] Udyam (MSME) registration at udyamregistration.gov.in (free; banks often ask for it)
- [x] GST registered: GSTIN 33CJSPR1958R1Z2 (18 Dec 2026) - type it in Admin → Store → GSTIN and Save. Ask a CA about monthly/quarterly GST returns and the marketplace (TCS) rules.
- [x] GST on products: decided 31 Dec 2026 - Kadai Veedhi does not sell products, so each shop fills its own GST (with a suggested rate per category). Still to check (free: GST helpline 1800-103-4786 or gst.gov.in): does Kadai Veedhi need TCS registration as a marketplace, and monthly or quarterly returns; GST (18%) on the pack fees.
- [ ] Pack fee GST invoice (Admin → Shops → 🧾 Fee invoice, numbers KV/2026-27/001...): ask the GST helpline the right SAC code for the pack fee (software / online service) and type it once in the SAC box. Fees are before GST: 18% is added (CGST 9% + SGST 9% in Tamil Nadu, IGST 18% for other states).
- [ ] Ask a CA: Tamil Nadu Shop & Establishment registration (if delivery boys / staff are employed)

## 2. You do outside the app (free)

- [ ] Google Business Profile: created 18 Dec 2026 (Grocery delivery service, delivery areas, 7 AM-9 PM, phone 84484 84481) - finish "Get verified" (video) so it shows on Google
- [x] Google Search Console: kadaiveedhistore.com verified (HTML tag + domain), sitemap submitted (455 pages)
- [x] Cloudflare account: 2-step login is on (app codes + email codes, backup codes made)
- [x] Google Cloud → IAM: the server's service account has "Cloud Datastore User" (done 18 Dec 2026 - first backup saved: 16 collections)
- [ ] Send real product photos when ready (I add them to the site)

## 3. Before selling to other shops (PLAN.md)

- [ ] Try the pricing plans with 5–10 shops in Pallipalayam and Namakkal
- [ ] Film the 30-second demo video - the script is ready: docs/demo-video-script.md
- [x] One-page price sheet in Tamil and English: docs/price-sheet.pdf (phone 84484 84481 added)

## 4. Later - these cost money, so your OK is needed first

- [ ] ONDC listing through a seller app such as Mystore: no joining fee, about 3–6% per order (confirm the rate with Mystore)
- [ ] USB weighing scale for the counter: about ₹3,000–8,000 (the "⚖️ Scale" button is already built)
- [ ] Play Store app: ₹2,100 one-time Google developer fee (the website already installs as an app for free)
- [ ] SMS OTP login: needs the paid Firebase plan (now: password login or Continue with Google)
- [ ] Online payment gateway: on hold (now: cash, UPI link/QR, credit book)
- [ ] Split payment (owner's request, 18 Dec 2026): when Kadai Veedhi delivers a shop's order, one payment splits by itself - products amount to the shop's bank, delivery charge to Kadai Veedhi (e.g. ₹550 = ₹500 shop + ₹50 Kadai Veedhi). Needs a gateway with split/route (Razorpay Route or Cashfree Easy Split): about 2% per online payment plus a possible split fee, business KYC for Kadai Veedhi and each shop, and a small server program. When the shop's own boy delivers, the whole amount goes to the shop.

## 5. Small things to know

- Reading handwritten list photos is not perfect, so always check the cart before sending it.
- Speaking the list works in Chrome/Edge and on Android. iPhone Safari may not show the button.
- The USB scale works only in Chrome/Edge on a computer. Typing the weight works everywhere.
