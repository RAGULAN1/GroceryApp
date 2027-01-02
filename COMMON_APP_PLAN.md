# Kadai Veedhi: common app plan for all shop types

Written 1 January 2027 from a read of the code at commit `ffe1823`. The app was not run and live data was not opened.

**This app is live with real customers.** Do one step at a time. Show the result and wait for the owner's OK before the next step. Never deploy without a clear OK. `C:\Users\RAGULAN\hotelkadai` is for reading only.

## 1. What is already done

### MASTER_CRUD.md

| Step | Status in the code today |
|---|---|
| 1. GST rate master | **Done.** Rates 0, 5, 18, 40 in Admin > Master. Owner only. Old-rate warning and Bin label are there |
| 2. Supplier master | **Done.** Private `suppliers` and `shops/<id>/suppliers` |
| 3. Safe names | **Done.** Names locked in the rules. Remove is refused while products use the name |
| 4. GST on Kadai Veedhi's own products | **Not needed**, decided 31 December 2026. Each shop fills its own GST, with a suggested rate per category |
| 6. Wrong price in an order | **Warning only.** Checked on the shop screen and by the server every 30 minutes. Nothing is blocked |

MASTER_CRUD.md still says "Owner and Admins". The Admin level was removed later, so only the owner (Super Admin) is Admin now.

### The four parts of this plan

| Part | Already there | Missing |
|---|---|---|
| Shop types | Nothing. Every shop is treated as grocery | All of it |
| GST | GSTIN box, item rate and HSN, CGST/SGST on bills, monthly summary | On/off button, Regular or Composition, GSTIN check, GST kept on each bill |
| Tick & Pick | Full or half UPI, pickup time, "Ready for pickup", "Collected", Billing Pack is Tick & Pick only | Pickup code, credit book payment, "cash at the shop" setting |
| Shop credit book | Balance, entries, payments, WhatsApp reminder, counter credit bill | Shop-admin-only control, limit, open/close, corrections, buyer's view, online use |

Kadai Veedhi's own credit book (`credit/<uid>`) is separate. It stays as it is.

### Problems found that this plan fixes

| # | Problem | Fixed in |
|---|---|---|
| 1 | Bills do not keep the shop's GST details. If a shop adds, changes or removes its GSTIN, **old bills print differently** | A1 |
| 2 | A team member with the billing tick can change any credit balance to any number. The rules do not compare the balance with the entry | D1 |
| 3 | The "Credit book" order rule checks Kadai Veedhi's book even when the order is for another shop. Accepting it in Admin would add the amount to the wrong book | D5, D6 |
| 4 | `purchaseOrders` is missing from the nightly backup list | 0.2 |
| 5 | Notifications for Tick & Pick orders say "on the way" and "We will deliver" | C3 |
| 6 | There are no automatic tests in the project | 0.1 |
| 7 | Cancelling an accepted order or a counter bill does not put the stock back | S1 |
| 8 | If a shop has no UPI ID, its customers' UPI payments go to **Kadai Veedhi's UPI ID** | 0.3 |
| 9 | If one part of the nightly backup fails, the rest of that night is not saved. A collection over 24 MB is left out. **Nobody is told** in either case | 0.4 |

## 2. Decisions

**Made by the owner (1 January 2027)**
- The shop admin is the shop owner's login. Kadai Veedhi's Super Admin can also act.
- Only the shop admin opens or closes a credit book, sets the limit, records payments and corrects entries. A billing person can only make a credit bill within the limit.
- Old credit customers with no limit keep counter credit. The shop sees a "Set a limit" list. Online credit stays off until a limit is set.
- When an accepted order or a counter bill is cancelled, the stock goes back once, only for items whose stock is counted.
- A partner shop's UPI payments go only to that shop's own UPI ID. With no valid UPI ID, the shop has no UPI choices. Kadai Veedhi's own orders, and "All shops" orders that Kadai Veedhi delivers, keep Kadai Veedhi's UPI ID. An "All shops" cart with items from one partner shop and Tick & Pick uses **that shop's own** UPI ID.
- Tick & Pick keeps the half-now advance. The shop admin may also allow the **full payment at the shop**. It is off by default, and only the shop admin or the Super Admin can turn it on or off.
- After the shop taps "Advance received", My orders shows the amount left to pay at the shop and no longer asks for a UPI payment.
- Half now, goods taken, and the rest not paid by the end of the pickup day: the shop is asked what to do. It can ask the buyer to pay online now (with the bill on WhatsApp), add the rest to the credit book (shop admin only, with D1), or mark it paid in cash. If the buyer did not come, nothing goes to credit: the shop sees "Not collected".

**Used in this plan unless the owner changes them**
- A shop with no type is grocery.
- One cart and one order per shop. "Kadai Veedhi - All shops" stays grocery only, so food and wires do not mix with groceries.
- No payment gateway and no new package. All free tools.
- Hotel Kadai is not merged. Its `PLAN.md` says to keep the apps separate; this plan replaces that idea by building hotel here. Its data and logins are not moved.

**Must be answered before the step that needs it.** Free GST helpline: 1800-103-4786, or ask a CA.

| Question | Needed before |
|---|---|
| Who pays GST on hotel food ordered through an app: the hotel or Kadai Veedhi? The law has a special rule for restaurant food sold through apps | Any hotel goes live (E7) |
| A combo of products with different GST rates: may the bill show each product at its own rate, or must the whole combo use the highest rate? | A shop with GST sells such a combo (K2) |
| Exact Composition wording on the bill, and can a Composition shop sell through this app? | A4 |
| Bill title when a Regular shop sells only 0% items | A4 |
| Sales to another state (IGST). Bills always show CGST + SGST today | A4 |
| Does an electrical or plumbing shop need any licence number on the bill? | F1 |

## 3. Shop types

| Part | Grocery (default) | Hotel | Electrical and plumbing | Others |
|---|---|---|---|---|
| Units | kg, g, litre, piece | plate, piece | piece, metre, roll | any |
| Stock | Counted if the shop wants | Not counted; "Sold out today" | Counted | Counted if the shop wants |
| Extra item details | Expiry date | Veg or non-veg | Size, warranty | None |
| Order steps | Same as today | Adds Cooking and Ready | Same as today | Same as today |
| Delivery time | Slot | As soon as possible | Slot | Slot |
| Licence | FSSAI | FSSAI | None; ask | Ask the shop |
| In "All shops" list | Yes (Full Pack) | No | No | No |

**Design**
- New `lib/shopTypes.js` holds what each type can do, under four fixed keys: `grocery`, `hotel`, `electrical`, `other`. Screens ask this file, for example `typeOf(shop).stock`. They never check for "hotel" directly.
- Names live in `masters`, kind `shoptype`: name, Tamil name, emoji, on/off. `parent` holds the fixed key. The owner can add "Bakery" that behaves like `other` without new code.
- The shop keeps `shopType`. It is **not** in `shopOwnerFields()`, so a shop cannot change it.

**From Hotel Kadai: use the idea, not the code**

| Use | Do not use |
|---|---|
| Steps: cooking, then ready | Its separate logins, riders, Admin and Firebase project |
| Veg / non-veg mark | GST added on top of the price. Here prices include GST |
| "Sold out" button on each dish | One GST rate for all hotels |
| Menu sections: Tiffin, Meals and rice, Biryani, Parotta, Side dishes, Tea/coffee/sweets | Limit of 10 dishes in an order |
| "About 30 min" on the hotel page | The menu saved inside the hotel record |

## 4. GST on/off process

New shop fields: `gstMode` (`off`, `regular`, `composition`) and `legacyGstin`. `gstin` stays.

| | Off | Regular | Composition |
|---|---|---|---|
| GSTIN needed | No | Yes | Yes |
| Rate and HSN on items | Hidden | Shown | Hidden |
| Bill title | Bill | Tax Invoice, if it has taxable items | Bill of Supply |
| GST lines on the bill | None | Taxable value, CGST, SGST | None; GSTIN and the confirmed wording |
| Customer's total | Same | Same; prices include GST | Same |

**Turn on:** type the GSTIN (15 characters, correct format) > choose Regular or Composition > for Regular, fill items with no rate > see a sample bill > confirm.
**Turn off:** confirm. The GSTIN and item rates are kept. New bills have no GST.
**Shops that exist now:** no `gstMode` saved. With a GSTIN they work as Regular, and without one as Off, which is today's behaviour. The shop sees "Please confirm your GST".
**Old bills:** every new bill keeps its own `gstMode` and `shopGstin`. A bill without them uses `legacyGstin`, the GSTIN saved once at the shop's first GST change. If the shop never changed it, today's `gstin` is used.
**Who:** only the shop owner and the Super Admin. Each change is written to a private log that nobody can edit.

## 5. Tick & Pick process

1. The buyer chooses products, a pickup time and a payment: full UPI, half UPI, credit book (if opened for them), or the full amount at the shop (if the shop admin allows it; off by default). UPI shows only if the shop has its own valid UPI ID. If no payment is left, Tick & Pick is hidden.
2. The shop accepts and packs, then taps Ready. The buyer gets "Ready to pick".
3. The buyer shows a 4-digit pickup code. The shop types it and taps Collected.

The saved status words stay the same (`Placed`, `Processing`, `Out for Delivery`, `Delivered`). About 10 screens, the reports and the server use them, and phones may still have an older version open. Only the words shown to people change.

## 6. Credit book process

| Action | Shop owner | Billing person | Buyer |
|---|---|---|---|
| Open, close, set the limit | Yes | No | No |
| Add old balance, record payment, correct | Yes | No | No |
| Credit bill within the limit | Yes | Yes | No |
| Cancel a credit bill | Yes | No | No |
| See balance and entries | All | All | Only their own |

- The book stays at `shops/<id>/creditBook/<mobile>`. New fields: `limit` (empty = not set), `buyerUid`, `lastEntryId`.
- **A mobile number alone does not prove who the buyer is**, because sign-up has no OTP. To allow online credit, the buyer shows the shop owner a short code from My account. The owner checks it and links the login.
- The amount is added once, when the shop accepts, and taken off on cancel. Entries are never changed or deleted. A mistake is corrected with a new `adjust` entry and a reason.

## 7. Steps

**For every step:** commit first. Then run `npm run lint` (no new errors), the rules tests and the bill tests, and check English and Tamil. "Rules" below means `firestore.rules`.

### Stage 0: Safety first

**0.1 Test kit**
- Files: new `tests/`, `firebase.json` (emulator ports), `package.json` (`test:rules`, `test:bills`).
- Uses Node, Java 17 and the Firestore emulator already on this PC. No new package.
- Test: covers today's behaviour first. A grocery shop can bill, sell and deliver; shop A cannot read shop B's bills, credit or suppliers. Saves sample prints of today's bills to compare later.

**0.2 Backup gap**
- Files: `push-worker/src/jobs.js` (add `purchaseOrders` to `SUB`).
- Test: run the backup against the emulator. `purchaseOrders` is in the result.

**0.3 UPI only to the shop's own ID** (part 1: website; part 2: database rule, about a week after the website is published)
- Today: `shopAsSettings()` in `lib/shops.js` uses Kadai Veedhi's UPI ID when the shop has none. A wrongly typed ID is also accepted.
- Files: new `lib/checkoutPay.js`, `UpiNotice.jsx` and `NoUpiShops.jsx`; `lib/upi.js`, `lib/shops.js`, `lib/orderShop.js`, `lib/storeSettings.js`, `app/checkout.jsx`, `app/order-confirmed.jsx`, `app/(tabs)/login.jsx`, `app/(tabs)/cart.jsx`, `app/shop.jsx`, `NearbyShops.jsx`, `BillingTab.jsx`, `CreditBookTab.jsx`, `PosterTab.jsx`, `DashboardTab.jsx`, `ShopTab` in `app/seller.jsx`, `EditShopForm.jsx`, `ShopsManager.jsx`, `HelpTab.jsx`, `lib/i18nSeller.js`, `lib/i18nPlan.js`. Part 2: `firestore.rules`.
- Screen tests: `npm run test:screens` opens the real screens in Edge or Chrome against the emulator. No new package.
- Data: no new field. Use `validUpiId()` from `lib/upi.js` everywhere, so an empty and a wrong ID are treated the same.

| Place | A partner shop with no valid UPI ID |
|---|---|
| Checkout, delivery | "Pay now by UPI" and "UPI on delivery" are hidden. Cash on delivery works, even if Kadai Veedhi's own cash setting is off |
| Checkout, Tick & Pick | Hidden while no payment is left. Full payment at the shop (C2) brings it back, and later the credit book (D5) |
| My orders | No change. Each order shows the UPI ID saved in it, so **old orders stay as they are**. For "pay half now" it asks for the half, not the total, while the order is unpaid |
| Pay page (`/pay`) | No change. It is only for Kadai Veedhi's own credit, function orders and pack fees. No shop message may link to it |
| Counter billing | The UPI button is hidden. Old UPI bills still show, print and count in reports |
| Shop credit book | No UPI line in the reminder, and no UPI button when recording a payment |
| Shop's poster | No UPI QR and no Tick & Pick line |
| Paying a supplier | No change. The shop is paying, not receiving |

- Shop's message, in English and Tamil, on the Dashboard and in Shop settings: **"Add your UPI ID to accept UPI and Tick & Pick"**. A wrong ID cannot be saved.
- Admin > Shops: a list "No UPI ID (n)" with each shop's name, mobile and pack, and a WhatsApp button. It includes wrong IDs and leaves out Kadai Veedhi.
- **A Billing Pack shop with no UPI ID gets no online orders** until it allows full payment at the shop (C2), because it only has Tick & Pick. Buyers see "This shop is not taking online orders now." on the shop list, shop page, cart and checkout. Contact the shops on the list before publishing.
- **Part 2, rules**, published about a week after the website so open phones do not break: a new order for a partner shop that pays by UPI must carry that shop's own UPI ID. "All shops" orders (`mode: products`) that Kadai Veedhi delivers are left out of this check; those for Tick & Pick are checked too. A shop's UPI ID must have the correct format, checked only when it changes.
- Test, one for each case:
  1. Shop with its own ID: UPI and Tick & Pick show, and the order saves the shop's ID.
  2. Shop with no ID: no UPI choice, no Tick & Pick, and Kadai Veedhi's ID is nowhere in the order.
  3. Shop with a wrong ID, such as `shop@`: same as no ID.
  4. Shop with no ID: a cash on delivery order works.
  5. Kadai Veedhi's own order keeps Kadai Veedhi's ID.
  6. An "All shops" order that Kadai Veedhi delivers keeps Kadai Veedhi's ID, even with items from a shop that has none. With one shop's items and Tick & Pick it uses that shop's ID, and with no ID there is no Tick & Pick.
  7. An old order still shows the UPI ID saved in it, also after the shop changes or removes its ID.
  8. The pay page shows Kadai Veedhi's ID, and no shop message links to it.
  9. Counter billing with no ID has no UPI button, and an old UPI bill prints as before.
  10. The credit reminder has the shop's own ID, or no UPI line.
  11. The shop's message shows with no ID and goes away after a correct ID is saved.
  12. The Admin list has shops with no ID or a wrong ID, and no others.
  13. Part 2, rules: an order for a partner shop with Kadai Veedhi's UPI ID is refused.

**C2 Full payment at the shop** (moved here from Stage C)
- Files: `firestore.rules`, `lib/storeSettings.js`, `lib/checkoutPay.js`, `lib/shops.js`, `lib/upi.js`, `app/checkout.jsx`, `app/order-confirmed.jsx`, `app/(tabs)/login.jsx`, `ShopTab` and `OrdersTab` in `app/seller.jsx`, `DayCloseTab.jsx`, `PosterTab.jsx`, `UpiNotice.jsx`, `NoUpiShops.jsx`, `HelpTab.jsx`, `lib/i18nSeller.js`, `lib/i18nPlan.js`.
- Data: `pickupCash` on the shop; missing = off. The order saves `paymentMethod: "Cash at the shop"`, with no UPI ID and no advance.

| Setting | Tick & Pick payments the buyer sees |
|---|---|
| Off (default) | Full by UPI, or half by UPI now and the rest at the shop |
| On | The same two, and the full amount at the shop |
| On, shop has no UPI ID | The full amount at the shop only |

- A Billing Pack shop with no UPI ID gets online orders once it turns this on.
- Rules: only the shop owner's login and the Super Admin change `pickupCash`, not the team. A Tick & Pick order for a partner shop must be one of the two UPI payments, or "Cash at the shop" while the shop has it on. "Cash at the shop" is refused for a delivery. D5 adds the credit book to this list.
- Day closing counts the order as cash when it is collected. If the customer paid by UPI at the counter, the shop taps "Paid by UPI" and it is not counted as cash.
- My orders, half now: after "Advance received" it shows "₹… to pay at the shop" and no UPI box.
- Risk: a buyer may not come after the shop has packed the order. That is why it is off by default.
- Test: off = not shown and refused. On = the order works and is counted as cash. A team member cannot change the setting but can still save other shop settings. The old website's orders still work.

**C2b Half-now balance not paid** (part 1: now; part 2: "Add to credit book", with D1)
- Files: new `lib/pickupBalance.js`; `firestore.rules`, `lib/shops.js`, `OrdersTab` in `app/seller.jsx`, `DashboardTab.jsx`, `DayCloseTab.jsx`, `HelpTab.jsx`, `app/(tabs)/login.jsx`, `lib/i18nSeller.js`, `lib/i18nPlan.js`.
- Data, on the order: `balanceStatus` (`due`, `asked`, `cash`, `upi`; `credit` with D1), `balanceAt` (when), and `balanceUpi` (the shop's own UPI ID when it asked for the payment).
- `due` is saved when the shop taps Collected. Orders collected before this step have no `balanceStatus`, so they are left alone.
- On the order, once the advance is received: "Paid in cash" and "Balance received by UPI". After the goods are taken, also "Ask to pay online now". The Dashboard shows the question from the shop's closing time on the pickup day.
- "Ask to pay online now" opens WhatsApp with the bill, the advance and the rest. The buyer then sees the UPI payment for the rest in My orders. Hidden if the shop has no valid UPI ID. The shop taps Send itself.
- Not collected: a Tick & Pick order that is still packed after its pickup day is listed, and the shop can call the buyer or cancel it.
- Day closing counts a balance paid in cash on the day it was received.
- Rules: only on a half-now Tick & Pick order, by the shop owner or a team member who may change orders. `asked` needs the shop's own UPI ID. `cash` and `upi` also mark the order paid, and cannot be changed afterwards.
- Part 2, with D1: the amount is added to the buyer's open book in that shop, once, with an entry ID from the order number. Shop admin only.
- Test: each button; twice is refused; another shop, the buyer and a team member without the tick are refused; old collected orders are not asked about; an order not collected never offers credit or online payment of the rest.

**0.4 Backup health**
- Two parts. **Part 1:** small runs, status and warnings (tests 1-10 and 15-18). **Part 2:** putting a backup back, in a test only (tests 11-14).
- Today: one run copies everything. On a Sunday it needs up to 47 of the 50 requests Cloudflare allows free in one run, or 48 from the "Back up now" button.
- Files: new `push-worker/src/backup.js`, `push-worker/src/firestore.js`, `lib/backupHealth.js` and `components/admin/BackupBar.jsx`; `push-worker/src/jobs.js`, `push-worker/src/index.js`, `push-worker/wrangler.toml`, `lib/push.js`, `ServerPanel.jsx`, `app/admin.jsx`, `package.json`, new `tests/restore.mjs` and tests in `tests/rules/`.
- Data: no Firestore change. The server's storage (Cloudflare KV) keeps the parts and one status record for each day.
- Rules: no change. Only the Super Admin can see, run or download a backup, as today.

**Small runs**
- Change the 10 PM timer to six short runs, every 10 minutes from **11:30 AM to 12:20 PM India time** (see "Backup time and reads"). The number of timers stays at 4 (the free limit is 5).
- Each run makes at most **25** database requests, plus the Google login and up to 5 notifications. That is about 31 of 50.
- Data goes first. Photos go in their own runs, on Sundays only, and never share a run with data.
- Each run continues where the last one stopped. A part that failed is tried again in the next run, and it does not stop the other parts.
- "Back up now" works the same way. The page calls the server for each run and shows the progress. It carries the place reached itself, because this storage can show an old value for a minute.

**Large data in parts**
- Read each collection in pages: at most 300 records, or 20 photos (a free run has very little computer time). Save each page as its own part. Nothing is skipped.
- If a page is over 24 MB, read it again with half as many records.
- A page that comes back full is never treated as the last one.
- The download still gives one file for the day. Backups made before this step still download and can be put back.

**Status and warnings**
- The day's status is `complete` only when every collection, and every photo part on a Sunday, is saved. It keeps the number of records and the size of each collection, and what is missing.
- Notify the Super Admin when the last run ends with something failed or missing. At 1 PM the existing 30-minute timer checks that day's backup, so a day when nothing ran is also noticed. One message for each problem day, in English and Tamil.
- Admin > Settings > Server & backups: green "Complete", or red with the reason and what is missing. Also a red bar at the top of Admin. The page works out "No good backup for over 26 hours" itself, so it shows even if the server has stopped.
- If no phone has Admin notifications turned on, this page says so.
- Correct the old text "9:30 PM" on this page.

**Backup time and reads**
- The Firestore free limit is 50,000 reads a day. It resets at midnight Pacific time: about **1:30 PM India time in winter and 12:30 PM in summer**.
- A backup at 10:30 PM would use reads that the shops still need the next morning. A backup just before the reset uses what is left of that day. If the limit is reached anyway, the app waits about an hour or two for the reset, not until the next afternoon. So the last run is at 12:20 PM, before the reset in both seasons.
- The server cannot see how many reads the app itself has used. So the backup has its own limit: **20,000 reads between two resets**, counting "Back up now" too. Warn from 15,000.
- Before each page, check the reads used so far. If the next page could pass 20,000, stop. Use the last backup's counts to warn before starting.
- If Firestore answers that the limit is reached, stop at once and do not try again before the reset.
- Save the most important data first: orders, bills, credit books, users, shops and products. Photos are last.
- A backup that stopped early is **not** complete. Keep what was saved, name what is missing, and send the warning. Never delete the last complete backup because of it.
- "Back up now" first shows about how many reads it will use, and asks.

**Free plan limits to watch.** Show these on the page and warn at 15,000 reads for the first and at 80% for the others:

| Free limit | Why it matters |
|---|---|
| Firestore: 50,000 record reads a day | A backup reads every record once. At the limit the **live app also stops loading data** until the reset |
| Cloudflare storage: 1 GB | 14 days of data and 2 copies of photos |
| Cloudflare storage: 1,000 saves a day | Shared with notifications |

If a limit gets close, ask the owner before changing how often or how long backups are kept. Do not move to a paid plan.

**Putting a backup back (test only)**
- Built 2 January 2027 in `tests/restore.mjs`, `tests/setup/restore.mjs` and `tests/restore/`. Test 14 (one real file) needs the owner.
- `npm run test:restore` makes sample data, backs it up, empties the emulator, puts the backup back and compares every record.
- `npm run test:restore -- <file>` does the same with one day's file downloaded from Admin. It prints only collection names and counts, never customer details.
- The tool accepts only `127.0.0.1` and uses a test project name. **It has no way to write to the live database.** Putting data back into the live app is separate work, with the owner's OK.
- The real file has customers' private details. Keep it outside the project folder, never commit it, and delete the test copy afterwards.
- Login accounts and passwords are in Firebase Login, not in Firestore, so they are **not** in these backups.

**Test, one for each case**
  1. Full Sunday: every collection and photo is saved, photos are in separate runs, and no run makes more than 35 requests.
  2. A weekday: no photos, and the status is still complete.
  3. 2,500 records in one collection: all are saved, none twice.
  4. A collection that ends exactly on a full page: complete, with nothing lost.
  5. A page over 24 MB is saved in smaller parts.
  6. One request fails once: the next run saves that part, and there is no warning.
  7. One collection fails every time: the others are saved, the status names the missing one, and the Super Admin gets one message.
  8. No run at all that day: the 1 PM check sends the message, and Admin shows red.
  9. "Back up now" finishes in several runs, also while the timer is running.
  10. Staff, a shop and a buyer cannot see, run or download a backup.
  11. After the restore, every record is the same: text, numbers, yes/no, empty values, lists and dates.
  12. The restore tool refuses any address other than `127.0.0.1`.
  13. A backup file made before this step can also be put back.
  14. With the owner's one real file: the counts match the day's status, or the file itself if it is from before this step.
  15. The next page would pass 20,000 reads: the backup stops, keeps what it saved, names what is missing and sends one message.
  16. Firestore answers "limit reached": no more requests are made before the reset.
  17. Two backups between the same two resets share the 20,000 reads. After the reset the count starts again, tested for a winter and a summer date.
  18. After several early stops, the last complete backup is still there.
- Publish: the server first, then the website. The website that is open now must still list and download backups.

### Stage A: GST on/off, with two urgent fixes

D1 and S1 come right after A1 because they correct wrong money and stock in the live app. D1 keeps its name; the rest of the credit book is in Stage D.

**A1 Keep GST details on every bill**
- Files: `lib/bills.js`, `lib/billPrint.js`, `app/checkout.jsx`, `lib/shops.js`, `components/seller/BillingTab.jsx`, `app/(tabs)/login.jsx`, `app/admin.jsx`.
- Data: `gstMode` and `shopGstin` on new bills and orders. An offline bill saves them when it is made, not when it uploads. `legacyGstin` is saved already in this step (not in A2), so that a GSTIN change before A2 does not alter old bills.
- Helpers are in new `lib/gstMode.js`. Kadai Veedhi's own orders (`settings/store`) work the same way. The monthly GST summary uses each bill's own GSTIN.
- Rules: on an order, these two must match the shop if they are sent. Counter bills are not matched, so an offline bill still uploads after a GST change.
- Test: make a bill, change the GSTIN, print again. It is the same. Old sample bills print exactly as before.

**K1 Coupons for each shop** (added 2 January 2027)
- The shop makes its own coupons and pays the discount. They work only on orders from that shop's own page, never in "All shops".
- Files: `lib/coupons.js`, `CouponsPanel.jsx`, `app/seller.jsx`, `app/checkout.jsx`, `app/shop.jsx`, `push-worker/src/backup.js`.
- Data: `shops/<id>/coupons/<CODE>`, the same fields as Kadai Veedhi's coupons, plus `show` (on the shop's page).
- Rules: only the shop admin and the Super Admin change them, not the team. An order's discount must follow the coupon: active, last day, minimum, maximum. "First order only" is checked on the page, not in the rules.
- Test: another shop, a team member and a buyer are refused. A bigger discount is refused. Orders with no coupon work as before.

**K2 Combos for each shop** (after K1)
- Made from the shop's own products at one combo price, and shown on that shop's page only. Online orders only, not counter bills.
- Files: new `lib/comboLines.js`, `lib/shopCombos.js`, `CombosTab.jsx`, `ShopCombos.jsx`; `app/seller.jsx`, `app/shop.jsx`, `lib/billPrint.js`, `lib/orderCheck.js`, `lib/reorder.js`, `push-worker/src/jobs.js`.
- Data: `shops/<id>/combos/<id>`. On an order, a combo is one item with the products inside, each with its part of the price and its GST rate.
- Rules: only the shop admin and the Super Admin change them.
- Test: accepting an order takes each product off the stock; the bill's parts add up to the combo price; a wrong price or wrong products inside give the price warning.

**D1 Safe credit book rules** (publish in three parts, so open phones do not break)
1. Rules accept both the old and the new way.
2. Publish the website.
3. After about a week, rules accept only the new way. S1 can be built while waiting.
- Files: `firestore.rules`, `lib/shopBooks.js`, `lib/bills.js`, `BillingTab.jsx`, `CreditBookTab.jsx`.
- Rules: the balance must change by exactly the amount of the new entry. A billing person can add only a `credit` entry with a bill number, on an open book, within the limit. Everything else is shop owner only, including cancelling a credit bill. Entry IDs come from the bill or order number, so nothing is added twice.
- Build: save the credit bill and its entry together, and do the same when it is cancelled. Stop a credit bill from reopening a closed book. Hide the buttons a billing person can no longer use. Add C2b part 2, "Add to credit book", for an unpaid Tick & Pick balance.
- Until D2 is built: no customer has a limit yet, so counter credit has no upper limit, as today. For a new customer, the shop owner opens the book by making the first credit bill or adding the old balance.
- Test: a billing person cannot record a payment, go over a limit, open a book, set a balance or cancel a credit bill. An old customer with no limit still gets counter credit.

**S1 Put stock back on cancel**
- Today: stock goes down when a shop accepts an order or makes a counter bill. Nothing puts it back.
- Files: `lib/bills.js`, `lib/shops.js`, `lib/kvStock.js`, `OrdersTab` in `app/seller.jsx`, `BillingTab.jsx`, `app/admin.jsx`, `PickupsPanel.jsx`.
- Data: on an order, `stockTaken` (which items and how many were taken off at accept) and `stockBack` (true once returned). Counter bills need no new field: each counted item is already marked `tracked`.
- Build, orders: save the accept, the stock change and `stockTaken` together. On cancel, save the cancel, the returned stock and `stockBack` together. An order cancelled before it was accepted returns nothing.
- Build, counter bills: save the bill and its stock change together, so `tracked` is always true to what was taken. If a product was removed meanwhile, save the bill without counting that item. On cancel, return the `tracked` items in the same save, with the credit entry from D1 if there is one.
- Return an item only if the product still exists and its stock is still counted. Otherwise skip it, so an uncounted item does not start being counted.
- If the person who cancels may not change that stock (Kadai Veedhi staff, or an older open phone), the order is still cancelled and a "Put stock back" button shows for someone who may.
- Orders accepted before this step have no `stockTaken`. Do not guess: show "Check the stock of these items".
- Rules: the shop may write `stockTaken` only when accepting a "Placed" order, and `stockBack` only on a cancelled order, once. A cancelled order cannot be opened again by the shop. A cancelled bill cannot be cancelled again.
- Test: 10 in stock, sell 3, cancel: back to 10. Cancel again, or from two phones together: still 10. Two phones accept together: taken once. Loose rice 0.75 kg comes back as 0.75. An item without stock count stays uncounted. An uploaded offline bill also returns its stock. An order cancelled while "Placed" changes nothing.

**A2 The GST button**
- Files: new `lib/gstMode.js` and `components/seller/GstSettings.jsx`; `app/seller.jsx`, `AddShopForm.jsx`, `EditShopForm.jsx`, `lib/shops.js`.
- Data: `gstMode` (`legacyGstin` is done in A1); new `shops/<id>/gstLog`. Add `gstLog` to the backup list.
- Rules: GST fields change only by the shop owner or Super Admin, not the team. On needs a correct GSTIN. Check this **only when a GST field changes**, so a shop with an old wrong GSTIN can still open and close. `legacyGstin` is written once. `gstLog` is add-only.
- Test: a wrong GSTIN is refused. Team member, buyer and another shop are refused. Turn off and on again: GSTIN and rates are still there.

**A3 Regular shops: rates**
- Files: `app/seller.jsx`, `BillingTab.jsx`, `lib/orderCheck.js`. Reuse `lib/gstSuggest.js`, `lib/gst.js` and "Fill suggested GST".
- Build: list of items with no rate, sample bill, and a warning on the billing screen. No rate is never treated as 0%. Warn if an online order's rate differs from the shop's own.
- Test: one bill with 5%, 0% and no-rate items. The warning shows, the total is unchanged, CGST + SGST is correct with a discount.

**A4 Composition and bill titles** (needs the answers in section 2)
- Files: `lib/billPrint.js`, `GstSettings.jsx`, `BillingTab.jsx`.
- Test: Off, Regular and Composition each print the right bill on 58 mm, 80 mm, A4 and WhatsApp.

**A5 Reports and "Please confirm"**
- Files: `ProfitTab.jsx`, `DashboardTab.jsx`, `HelpTab.jsx`, `lib/demo.js`.
- Build: the GST summary uses each bill's own details, not today's shop setting.
- Test: a month with GST off for half of it counts only the GST half. An existing GSTIN shop sees the confirm message once.

### Stage B: Shop types

**B1 Shop type master**
- Files: new `lib/shopTypes.js` and `components/admin/ShopTypePanel.jsx`; `MasterPanel.jsx`, `BinPanel.jsx`.
- Rules: add `shoptype` beside `role` and `gst` in create, update and delete.
- Test: owner adds, edits, removes and restores. Staff and shops are refused. If the list cannot load, the four types still work.

**B2 Type on the shop**
- Files: `AddShopForm.jsx`, `EditShopForm.jsx`, `ShopsManager.jsx`, `lib/shops.js`, `lib/sellerAccounts.js`, `lib/selfSignup.js`, `app/shop-login.jsx`.
- Rules: only the Super Admin changes `shopType`. A new shop may send it once at sign-up, while "pending"; the owner checks it before approving.
- Test: a shop with no type behaves as today. An approved shop cannot change its type.

**B3 Separate masters for each type**
- Files: `lib/masters.js`, `MasterPanel.jsx`, `OwnItemForm` in `app/seller.jsx`, `ImportProducts.jsx`, `ProductBrowser.jsx`, `app/(tabs)/index.jsx`.
- Data: `shopTypes` on categories and brands; missing = grocery. Types and quantities follow their category. Names stay unique across all types, because products save the name.
- Rules: a shop can add only for its own type.
- Test: a "Biryani" category does not show on the grocery home page or in a grocery shop's forms.

**B4 Buyer chooses the shop type**
- Files: `NearbyShops.jsx`, `app/shops.jsx`, `app/shop.jsx`, `lib/market.js`.
- Build: type buttons, shown only when more than one type is live in that place.
- Rules: an "All shops" order (`mode: products`) only for grocery shops.
- Test: with only grocery shops live, the page looks the same as today. A hotel item never enters the All shops cart.

"Others" works after B4: a normal shop with no extras.

### Stage C: Tick & Pick

**C1 Pickup code**
- Files: `app/checkout.jsx`, `lib/deliveryProof.js` (reuse), `DeliveryCode.jsx`, `OrdersTab` in `app/seller.jsx`.
- Rules: for a pickup order with a code, "Delivered" needs the same code as `users/<uid>/codes/<orderId>`. The shop cannot read the code. The shop owner can finish without it by writing a reason.
- Test: wrong code refused, right code accepted. Orders placed before this step still finish.

**C2 Full payment at the shop** is built earlier, right after 0.3.

**C3 Correct words**
- Files: `push-worker/src/index.js`, `lib/statusMessage.js`, `app/(tabs)/login.jsx`, `app/seller.jsx`.
- Test: a pickup order says "Ready to pick" and "Collected". A delivery order reads as before.

### Stage D: Credit book

D1 is built earlier, right after A1. See Stage A.

**D2 Shop owner's screen**
- Files: `CreditBookTab.jsx`, `HelpTab.jsx`.
- Build: open, close, limit, correct with a reason, "Set a limit" list.
- Test: after opening, bill, payment, correction and cancel, the balance equals the sum of the entries.

**D3 Link the buyer's login**
- Files: `CreditBookTab.jsx`, `MyCreditBook.jsx`, `lib/shopBooks.js`. Reuse `phoneIndex`.
- Build: the owner types the mobile and compares the short code with the one on the buyer's phone.
- Test: a login using someone else's number shows a different code and is not linked.

**D4 Buyer sees their own book**
- Files: `MyCreditBook.jsx`, `firebase.json`, new `firestore.indexes.json`.
- Data: `buyerUid` also on entries.
- Rules: a buyer reads only records with their own `buyerUid`, and writes nothing.
- Test: buyer A cannot read buyer B's book. A buyer with books in two shops sees both.

**D5 Pay with the credit book at checkout**
- Files: `app/checkout.jsx`, `lib/storeSettings.js`.
- Rules: for a shop's order, check **that shop's** book: open, linked to this buyer, limit set, balance + total within the limit. Orders for Kadai Veedhi itself keep the old check.
- Test: a buyer with only Kadai Veedhi credit is refused at another shop. Over the limit is refused.

**D6 Add on accept, take off on cancel**
- Files: `OrdersTab` in `app/seller.jsx`, `lib/shops.js`, `app/admin.jsx`, `PickupsPanel.jsx`, `app/rider.jsx`.
- Rules: a shop credit order cannot leave "Placed", except to be cancelled, unless the credit entry is saved with it. Cancelling an accepted one needs the reverse entry. A shop team member with the Orders tick can do both, because the amount comes from the order.
- Build: add the credit entry to the same save as the stock change from S1, for both accept and cancel.
- Test: two phones accept together: added once. Two waiting orders that together pass the limit: the second cannot be accepted. Accepting in Admin does not touch Kadai Veedhi's book.

### Stage E: Hotel

**E1 Dishes**
- Files: `lib/shops.js`, `OwnItemForm` and `ListingRow` in `app/seller.jsx`, `ProductCard.jsx`, `BillingTab.jsx`.
- Data: `food` (`veg`, `nonveg`) and `soldOutOn` (a date). Save new fields only when known, as `code` is today, so an older screen cannot clear them.
- Rules: the people who may change stock may also change `soldOutOn`.
- Test: "Sold out today" stops online orders and comes back by itself the next day.

**E2 Cooking and Ready**
- Files: `lib/shops.js`, `OrdersTab`, `app/rider.jsx`, `app/(tabs)/login.jsx`, `lib/statusMessage.js`, `push-worker/src/index.js`.
- Data: `prep` (`cooking`, `ready`) on the order, while `status` stays `Processing`.
- Rules: the shop may change `prep`, hotel orders only. A rider cannot pick up before `ready`.
- Test: a full hotel order for delivery and for pickup. A grocery order has no new steps.

**E3 As soon as possible**
- Files: `app/checkout.jsx`, `lib/deliveryDay.js`, `app/shop.jsx`.
- Build: no slot for delivery, "about N min" shown, only while the hotel is open. Tick & Pick can also choose a later time today.
- Test: order at 9 PM from an open hotel works. A closed hotel refuses. Grocery slots are unchanged.

**E4 Hotel's shop screen**
- Files: menu in `app/seller.jsx`, `DashboardTab.jsx`, `HelpTab.jsx`.
- Build: hide stock, labels and expiry pages. Keep suppliers and dues. Billing shows dishes by section.
- Test: a hotel makes a counter bill online and offline. A grocery menu is unchanged.

**E5 Hotel starting list**
- Files: `lib/masterSeed.js`, `lib/gstSuggest.js` (only after the GST answer).
- Test: six menu sections in English and Tamil. Running it twice makes no doubles.

**E6 Demo hotel**
- Files: `lib/demo.js`, `app/shop-demo.jsx`.
- Test: the demo works and sends nothing to Firebase.

**E7 One real hotel**
- Needs: the GST answer, the hotel's FSSAI number, and the owner's OK.
- Test: one week with one hotel. List the problems and fix them before adding another.

### Stage F: Electrical and plumbing

**F1 Items**
- Files: `lib/shops.js`, `app/seller.jsx`, `ProductDetailView.jsx`, `lib/billPrint.js`.
- Data: `size` (such as "1.5 sq mm") and `warranty` (such as "1 year"), copied to the bill item.
- Test: both show to the buyer and on the bill. Grocery bills do not change.

**F2 Sell by metre**
- Files: `lib/variants.js` (`parseUnit` knows only weight and volume today), `BillingTab.jsx`, `lib/bills.js`.
- Test: 2.5 metres of wire gives the right price and takes 2.5 off the stock. Loose rice still works.

**F3 Starting list and one real shop**
- Files: `lib/masterSeed.js`, `lib/gstSuggest.js`.
- Test: one shop for one week, as in E7.

Electrician and plumber visits are a service, not a product. Plan them separately.

## 8. Full test before each publish

- [ ] An existing grocery shop can sell, bill and deliver as before
- [ ] Each new type: add a product, take an order, counter bill online and offline
- [ ] Cancelling an accepted order or a counter bill puts counted stock back once
- [ ] GST Off, Regular and Composition print the correct bill; an old bill prints exactly as before
- [ ] A partner shop's UPI goes only to its own UPI ID; a shop with none shows no UPI
- [ ] Tick & Pick works with each payment; the credit balance equals its entries
- [ ] One shop cannot read or change another shop's private data
- [ ] A buyer cannot change a credit limit, shop type or GST setting, and a changed price shows the price warning
- [ ] The last backup shows "Complete" in Admin
- [ ] English and Tamil both show correctly

A buyer changing a price is **warned about, not blocked**, as today. Blocking needs a server to work out the total. That must be done before online payment is added.

## 9. Publishing each stage

1. Show the changes and the test results. Say what was not tested.
2. Wait for the owner's OK.
3. Take a Firestore backup. From step 0.4 on, check that Admin shows it as complete.
4. Publish the rules (`npm run deploy:rules`), then the website (`npm run deploy:web`), then the server if it changed. New rules must also accept the old website, because phones may still have it open.
5. Place one test order, then cancel it.
6. Push to GitHub, merge into main, and update `PENDING.md`.

**If something goes wrong:** publish the previous commit's website and rules. New fields are extra, so the older version ignores them. From A2 on, check first: the older version would print GST for a shop that turned it off.

## 10. Order of work

**0.1 > 0.2 > 0.3 > C2 > C2b > 0.4 > A1 > D1 > S1 > A2 to A5 > B > C > D2 to D6 > E > F**

0.3 comes before Stage A because customers' money can go to the wrong UPI ID today. C2 follows, so a shop with no UPI ID can still offer Tick & Pick. 0.4 is next, so a failed backup is noticed before the larger changes start. A1 follows because changing a GSTIN alters old bills today. D1 and S1 follow because they fix credit balances and stock in the live app. C2b closes a gap in half-now payments. Publish 0.3, C2 and C2b together, then 0.4, A1, D1 and S1 one at a time, each with its own OK. Hotel comes after Tick & Pick and credit, so it gets both ready-made.

**Start here:** "Read COMMON_APP_PLAN.md. Do step 0.1 only. Show me the result and wait for my OK."
