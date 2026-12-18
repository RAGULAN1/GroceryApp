# Kadai Veedhi - pending list

Updated: 18 Dec 2026. All five PLAN.md build groups (A to E) are live on kadaiveedhistore.com, plus the four apps (/admin, /shop, /delivery and the main site), Tick & Pick, product codes and Add stock.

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

## 2. You do outside the app (free)

- [ ] Google Business Profile at business.google.com (steps: add "Kadai Veedhi", grocery store, Pallipalayam 638008, delivery areas, phone, website, then verify)
- [ ] Google Search Console: add kadaiveedhistore.com so products show in Google search
- [ ] Cloudflare account: turn on 2-step login (it runs the free notification sender)
- [ ] Google Cloud → IAM (console.cloud.google.com/iam-admin/iam?project=kadai-veedhi): give the service account with "Firebase Authentication Admin" the extra role "Cloud Datastore User" (free). Without it the server's backup, daily summary, waiting-order reminders and price check cannot run. Then Admin → Settings → 🖥️ Server & backups → "Back up now" to check.
- [ ] Send real product photos when ready (I add them to the site)

## 3. Before selling to other shops (PLAN.md)

- [ ] Try the pricing plans with 5–10 shops in Pallipalayam and Namakkal
- [ ] Film the 30-second demo video - the script is ready: docs/demo-video-script.md
- [x] One-page price sheet in Tamil and English: docs/price-sheet.pdf (write your phone number on the line, or tell me and I add it)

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
