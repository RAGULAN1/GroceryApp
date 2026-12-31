# Kadai Veedhi: Master and CRUD work order

For Claude in VS Code. Read `PLAN.md` and `PENDING.md` first.
**This app is live at kadaiveedhistore.com with real customers.** Do one step at a time, and never deploy without my OK.

Written 24 December 2026 from a read of the code. The app was not run.

## 1. The concept

**Master:** a list set up once and reused everywhere, such as categories, brands and GST rates.
**Transaction:** daily activity that uses masters, such as an order or a bill.

| Action | On screen | In this app |
|---|---|---|
| Create | Add new | `saveMaster()` without an id |
| Read | The list | `loadMasters()` |
| Update | Edit | `saveMaster()` with an id |
| Delete | Remove, then restore from the Bin | `setMasterActive(id, false)` |

### Rules for every master

1. **Remove means hide.** Only the owner deletes for good, from the Bin.
2. **Old orders and bills never change.** They keep their own copy of the name, price and GST rate.
3. **Permission is checked in `firestore.rules`**, not only by hiding a button.
4. **No empty or duplicate names.**
5. **The `masters` collection can be read by anyone.** Never put phone numbers, buying prices or other private details in it.

## 2. What exists now: do not rebuild it

| Master | Status |
|---|---|
| Categories, types, product names, brands, quantities | Done, in Admin > Master |
| User roles and permission ticks | Done |
| Bin with restore | Done |
| Partner shops adding to the common lists | Done, controlled by ticks |
| Delivery areas, charges | Done, in Admin > Store. Keep them there |

Main files: `lib/masters.js`, `components/admin/MasterPanel.jsx`, `lib/roles.js`, `lib/bin.js`.

## 3. What needs work

| Step | Problem now |
|---|---|
| 1. GST rates | Fixed in code as 0, 5, 12, 18, 28. This is out of date |
| 2. Suppliers | Only one phone number, kept on one device |
| 3. Category, type and brand names | Renaming in Master does not update products already saved |
| 4. GST on online products | Partner shop items have GST and HSN. Kadai Veedhi's own products do not |

---

## Step 1: GST rate master

India removed the general 12% and 28% slabs from 22 September 2025. The main rates are now 0, 5, 18 and 40. `GST_RATES` in `lib/shops.js` still offers 12 and 28, and has no 40.

**Build**
- Use the `masters` collection with a new kind, `gst`. Store the rate as text in `name`, such as `"5"`.
- Add Admin > Master > GST rates. Make a small panel of its own: `MasterPanel` finds Tamil names automatically, which makes no sense for a number.
- Starting list: 0, 5, 18, 40. If nothing is saved yet or it cannot load, use this same list.
- Accept only a number from 0 to 100, with no duplicates.
- Owner and Admins only. In `firestore.rules`, staff with Products "edit" can now change every kind except `role`. Exclude `gst` in the same places: create, update and delete.
- `app/seller.jsx` must show the active rates from the master in place of `GST_RATES`.
- Check that the Bin shows a removed GST rate with a clear label.

**Items already saved with 12 or 28**
- Do not change them automatically. The correct rate depends on the product.
- Show the shop a warning on those items: "This GST rate is no longer in the list. Choose the correct rate."
- Old bills must still print with the rate they were made with.

## Step 2: Supplier master

`components/admin/DistributorOrder.jsx` keeps one WhatsApp number in the browser (`kv_distributor_phone`). It is lost on another phone or if the browser data is cleared.

**Data:** a new, private collection `suppliers`. **Do not use `masters`**, because anyone can read it.

| Field | Rule |
|---|---|
| `name` | Required, up to 60 letters |
| `phone` | 10-digit mobile number |
| `items` | Optional note, such as "Rice, dal" |
| `gstin` | Optional |
| `active` | true/false |

**Build**
- Add Admin > Master > Suppliers: Add, Edit, Remove, Restore.
- In "Order from distributor", choose a supplier from the list, then send on WhatsApp as now. Keep typing a number by hand as an option.
- If this device already has a saved number, offer to save it as the first supplier.
- Partner shops use the same screen part. Keep each shop's suppliers private, at `shops/<shopId>/suppliers`. A shop must never see Kadai Veedhi's suppliers or another shop's.

**Permission**
- Kadai Veedhi's suppliers: owner and Admins can do everything. Staff with Products "edit" can add and edit. Staff who can open Products or Dashboard can read.
- A shop's suppliers: only that approved shop, and owner or Admins.
- Customers and signed-out visitors: no access.

## Step 3: Safe names in Master

Products save the category, type and brand as **names**, not IDs. If "Snacks" is renamed "Snack Items" in Master, products already saved still say "Snacks". The app already prevents this for the 17 website categories by locking their English name.

**Build the simple, safe version**
- Lock the English name of a category, type or brand after it is saved. The Tamil name and emoji can still change.
- Show a note: "To correct the English name, add a new one, move the products to it, then remove the old one."
- Before removing a category, type or brand, show how many of Kadai Veedhi's own products use it. If any do, do not remove it.
- Apply the name lock in `firestore.rules` too.
- Removing one of the 17 built-in categories does not hide it on the website, because `applyCategories()` always keeps them. Tell me, and ask if I want that changed.

Do not change the live products to use IDs now. That is a large change with little benefit today.

## Step 4: GST and HSN on online products

**Decided (2026-12-31): not needed for Kadai Veedhi.** Kadai Veedhi is an online app for shops and does not sell products itself. If it ever sells, it is added as a shop in the shop list. Each shop fills in its own GST under its own GSTIN (My products → ⋯ More), and counter bills already print it.

Done instead: a suggested GST rate and HSN for each built-in category (`lib/gstSuggest.js`). Shops with a GSTIN see the suggestion with "Please check", can use it on one product, or fill it for every product without a rate. Rates follow the 0 / 5 / 18 / 40% list; check them on gst.gov.in or the free GST helpline 1800-103-4786.

The old plan is kept below in case this changes.

- Add GST rate (from the Step 1 master) and HSN code to the product editor and `adminProducts`.
- Copy both into each order item when the order is placed. `lib/billPrint.js` already prints them if they are there.
- Prices already include GST, so the customer's total must not change.

---

## 4. Test each step

- [ ] `npm run lint` shows no new errors
- [ ] Owner and Admin can add, edit, remove and restore
- [ ] Staff without the tick, partner shops, riders and customers cannot change what they should not. Test the rules in the Firebase emulator, not only on screen
- [ ] A signed-out visitor cannot read `suppliers`
- [ ] Empty and duplicate names are refused
- [ ] An old bill prints exactly as before
- [ ] A new online order and a new counter bill both work, including the offline counter bill
- [ ] English and Tamil both show correctly
- [ ] Existing categories, brands and roles still work

## 5. Before going live

1. Commit to Git before starting each step.
2. Take a Firestore backup.
3. Show me the changes and the test results, and wait for my OK.
4. Deploy the rules first (`npm run deploy:rules`), then the website (`npm run deploy:web`).
5. Place one test order on the live site, then cancel it.

Also update `PENDING.md`, which still lists the GST rates as 0/5/12/18%.

## 6. Also noticed: check separately

The order rule in `firestore.rules` checks coupons, points and credit, but not item prices or the order total. A person with technical skill could send an order with a wrong total. Find out if anything else checks it. If not, suggest a fix before online payment is added. Until then, compare the total with the item prices before packing.

**Status (2026-12-31):** two checks now warn before packing. Neither changes or blocks an order.
- The free Cloudflare Worker checks every new order against the price list every 30 minutes (`push-worker/src/jobs.js` → `priceChecks`). A wrong order shows "⚠️ Price check" in Admin → Orders and sends a notification to the owner.
- A partner shop's Orders screen checks at once against the shop's own prices (`lib/orderCheck.js`). It also shows the Worker's warning. "✅ Accept & pack" asks before accepting a warned order.

Still to do before online payment is added: the payment must be taken from a total the server works out, not the total in the order.
