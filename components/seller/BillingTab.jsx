import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { COLORS } from "../../constants/store";
import { useStoreLayout } from "../../hooks/use-store-layout";
import { useLang } from "../../lib/i18n";
import { showAlert } from "../../lib/alert";
import { shopUpiId } from "../../lib/upi";
import { PAYMENT_MODES, billLabel, billTotals, fetchBills, offlineBills, paymentLabel, periodRange, saveBill, syncOfflineBills, voidBill } from "../../lib/bills";
import { cameraScanSupported, scanBarcode } from "../../lib/barcode";
import { cleanCode, ensureCodes, findByCode, linkBarcode, showCode } from "../../lib/productCodes";
import { PAPERS, billText, getPaper, printBill, setPaper, shopHeader } from "../../lib/billPrint";
import { useGstRates } from "../../lib/gst";
import { gstModeOf, gstStamp, hasRate } from "../../lib/gstMode";
import { whatsappLink } from "../../lib/orderText";
import { formatPrice, parsePrice } from "../../lib/price";
import { fetchListings, stockOf } from "../../lib/shops";
import { parseUnit, sizeLabel } from "../../lib/variants";
import { shopCan } from "../../lib/roles";
import { cleanMobile, loadCreditBook } from "../../lib/shopBooks";
import { billPoints, loadPoints, loyaltyOn, pointValueOf, pointsFor, usablePoints, voidBillPoints } from "../../lib/counterLoyalty";
import { readScaleGrams, scaleSupported } from "../../lib/scale";

const rs = (v) => formatPrice(Math.round(Number(v) * 100) / 100);
const looksLikeBarcode = (v) => /^\d{6,14}$/.test(String(v || "").trim());

/**
 * A barcode scanner gun types very fast (a few ms per key) and ends with Enter. This listens on the whole
 * Billing page, so a scan works even when the cursor is not in the search box: when a very fast burst of
 * keys ends with Enter, the box that had the cursor is put back as it was and onScan(code) gets the code.
 * Nothing is ever swallowed while typing, so normal (human) typing is never changed.
 * skipIds: boxes that handle Enter themselves (the search box).
 */
function useScannerGun(onScan, skipIds) {
  const cb = useRef(onScan);
  cb.current = onScan;
  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const FAST = 35; // ms between keys: scanners are ~5-20, people ~100+
    let buf = "", last = 0, scanning = false, first = null; // first = { el, value } before the first fast key
    const restore = () => {
      const { el, value } = first || {};
      if (!el || !("value" in el)) return;
      const proto = el.tagName === "TEXTAREA" ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(el, value);
      el.dispatchEvent(new Event("input", { bubbles: true }));
    };
    const onKey = (e) => {
      const el = e.target;
      if (el?.id && skipIds.includes(el.id)) return;
      const now = Date.now();
      const gap = now - last;
      last = now;
      if (e.key === "Enter") {
        if (scanning && buf.length >= 6 && gap <= 100) {
          e.preventDefault();
          e.stopPropagation();
          const code = buf;
          restore();
          cb.current(code);
        }
        buf = "";
        scanning = false;
        first = null;
        return;
      }
      if (e.key.length !== 1 || e.ctrlKey || e.altKey || e.metaKey) return;
      if (gap > FAST || !buf) {
        // could be the first key of a scan: remember the box as it was
        buf = e.key;
        scanning = false;
        first = { el, value: el && "value" in el ? el.value : undefined };
        return;
      }
      // keys this fast = a scanner gun (still typed into the box; put back on Enter)
      scanning = true;
      buf += e.key;
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- skipIds is a fixed list
  }, []);
}

/** Counter bill (from the shop's products or typed items) -> plain bill for printing / WhatsApp. */
export function counterBill(b, shop) {
  return {
    title: "Bill",
    number: billLabel(b.billNo, b.offlineNo),
    date: b.createdAt,
    shop: shopHeader(shop, null, b),
    customer: { name: b.customerName, phone: b.customerPhone, gstin: b.customerGstin },
    offline: !!b.offline,
    items: b.items,
    subtotal: b.subtotal,
    discount: b.discount,
    total: b.total,
    payment: paymentLabel(b.payment),
    cashGiven: b.cashGiven,
    cancelled: b.status === "void",
  };
}

/** Seller dashboard -> 🧾 Billing: counter billing for walk-in customers. */
export default function BillingTab({ shop }) {
  const { t } = useLang();
  const { isWide } = useStoreLayout();
  const [products, setProducts] = useState(null);
  const [q, setQ] = useState("");
  const searchRef = useRef(null);
  const [lines, setLines] = useState([]); // { key, name, unit, price, qty }
  const [discount, setDiscount] = useState("");
  const [payment, setPayment] = useState("cash");
  const [books, setBooks] = useState(null); // credit book (for "balance now" on a credit bill)
  const [cash, setCash] = useState("");
  const [custName, setCustName] = useState("");
  const [custPhone, setCustPhone] = useState("");
  const [custGstin, setCustGstin] = useState("");
  const [waiting, setWaiting] = useState(() => offlineBills(shop.id)); // bills made without internet
  const [extraName, setExtraName] = useState("");
  const [extraPrice, setExtraPrice] = useState("");
  const [paper, setPaperState] = useState(getPaper());
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null); // the bill just saved
  const [history, setHistory] = useState(null);
  const [unknown, setUnknown] = useState(""); // a scanned barcode no product has yet
  const [linkQ, setLinkQ] = useState("");
  const gstOn = gstModeOf(shop) === "regular";
  const gstRates = useGstRates();
  const noRate = gstOn ? lines.filter((l) => !hasRate(l.gstRate)) : []; // a warning only: the bill can be saved
  const canLink = shopCan(shop, "products:edit");
  const [pts, setPts] = useState(null); // the customer's loyalty points (null = none / off)
  const [usePts, setUsePts] = useState(false);
  const loyMobile = loyaltyOn(shop) ? cleanMobile(custPhone) : "";
  useEffect(() => {
    setUsePts(false);
    if (!loyMobile) return setPts(null);
    let live = true;
    loadPoints(shop.id, loyMobile).then((p) => live && setPts(p), () => live && setPts(null));
    return () => {
      live = false;
    };
  }, [loyMobile, shop.id]);

  // products: from the internet, else the copy saved on this phone (so billing works offline)
  const cacheKey = `kv_listings_${shop.id}`;
  useEffect(() => {
    fetchListings(shop.id, { signedIn: true })
      .then((l) => ensureCodes(shop.id, l)) // every product gets its short code (#MA01)
      .then((l) => {
        const list = l.filter((x) => x.active !== false);
        setProducts(list);
        try {
          localStorage.setItem(cacheKey, JSON.stringify(list));
        } catch {}
      })
      .catch(() => {
        try {
          setProducts(JSON.parse(localStorage.getItem(cacheKey) || "[]"));
        } catch {
          setProducts([]);
        }
      });
  }, [shop.id, cacheKey]);

  const loadHistory = useCallback(() => {
    const [from] = periodRange("today");
    fetchBills(shop.id, from)
      .then(setHistory)
      .catch(() => setHistory([]));
  }, [shop.id]);
  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  // upload bills made without internet, as soon as the internet is back
  useEffect(() => {
    const trySync = async () => {
      if (!offlineBills(shop.id).length) return;
      const n = await syncOfflineBills(shop.id).catch(() => 0);
      setWaiting(offlineBills(shop.id));
      if (n) loadHistory();
    };
    trySync();
    const timer = setInterval(trySync, 30000);
    window.addEventListener("online", trySync);
    return () => {
      clearInterval(timer);
      window.removeEventListener("online", trySync);
    };
  }, [shop.id, loadHistory]);

  const sq = q.trim().toLowerCase();
  // Products show only while something is typed in the search box (a list under the box).
  const shown = useMemo(() => {
    if (!sq) return [];
    const code = cleanCode(sq);
    return (products || [])
      .filter((p) => !sq || `${p.name} ${p.nameTa || ""}`.toLowerCase().includes(sq) || (code && p.code === code) || String(p.barcode || "") === sq.trim() || String(p.code || "").toLowerCase().startsWith(sq.replace(/^#/, "")))
      .slice(0, 30);
  }, [products, sq]);
  // loyalty points used come off like a discount; the bill earns points on what is paid
  const usedPts = usePts && pts ? usablePoints(shop, pts, billTotals(lines, discount).total) : 0;
  const ptsMoney = Math.round(usedPts * pointValueOf(shop) * 100) / 100;
  const tot = billTotals(lines, (Number(discount) || 0) + ptsMoney);
  const earnPts = loyMobile ? pointsFor(shop, tot.total) : 0;
  const change = payment === "cash" && Number(cash) > 0 ? Number(cash) - tot.total : null;

  const add = (p) =>
    setLines((ls) => {
      const key = p.id;
      const hit = ls.find((l) => l.key === key);
      return hit
        ? ls.map((l) => (l.key === key ? { ...l, qty: l.qty + 1 } : l))
        : [
            ...ls,
            {
              key,
              listingId: p.id,
              tracked: stockOf(p) !== null,
              name: p.name,
              unit: p.unit || "",
              price: String(parsePrice(p.price)),
              qty: 1,
              ...(p.gstRate ? { gstRate: p.gstRate, hsn: p.hsn || "" } : {}),
            },
          ];
    });
  /** A barcode (camera, scanner gun or typed) or a product code (#MA01 / ma1) -> add that product. Returns true when found. */
  const addByBarcode = (code) => {
    const p = findByCode(products, code);
    if (p) {
      add(p);
      setUnknown("");
    }
    return !!p;
  };
  // a scan: add the product, or offer to link this new barcode to one
  const onScan = (code) => {
    const c = String(code || "").trim();
    if (!c || addByBarcode(c)) return;
    setUnknown(c);
    setLinkQ("");
  };
  useScannerGun(onScan, ["bill-search", "bill-link-search"]);
  // the cursor waits in the search box, ready for the next scan or search
  useEffect(() => {
    if (products) setTimeout(() => searchRef.current?.focus(), 100);
  }, [products]);
  const linkMatches = useMemo(() => {
    const lq = linkQ.trim().toLowerCase().replace(/^#/, "");
    if (!unknown || !lq) return [];
    return (products || []).filter((p) => `${p.name} ${p.nameTa || ""} ${p.code || ""}`.toLowerCase().includes(lq)).slice(0, 8);
  }, [products, linkQ, unknown]);
  const linkTo = async (p) => {
    setBusy(true);
    try {
      await linkBarcode(shop.id, p.id, unknown);
      const updated = { ...p, barcode: unknown };
      setProducts((l) => {
        const next = (l || []).map((x) => (x.id === p.id ? updated : x));
        try {
          localStorage.setItem(cacheKey, JSON.stringify(next));
        } catch {}
        return next;
      });
      add(updated);
      setUnknown("");
      setLinkQ("");
      searchRef.current?.focus();
    } catch (e) {
      showAlert(t("Could not save"), e.message);
    } finally {
      setBusy(false);
    }
  };
  const scan = async () => {
    try {
      const code = await scanBarcode({ title: t("Point the camera at the barcode"), close: t("Close") });
      if (code) onScan(code);
    } catch {
      showAlert(t("Camera scan not available"), t("This browser cannot scan with the camera. Type the barcode number, or use a barcode scanner gun."));
    }
  };
  const addExtra = () => {
    const price = parsePrice(extraPrice);
    if (!extraName.trim() || !(price > 0)) return showAlert(t("Item and price"), t("Type the item name and its price."));
    setLines((ls) => [...ls, { key: `x${Date.now()}`, name: extraName.trim(), unit: "", price: String(price), qty: 1 }]);
    setExtraName("");
    setExtraPrice("");
  };
  const setQty = (key, qty) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, qty: Math.max(0, qty), grams: undefined } : l)).filter((l) => l.qty > 0));
  /** Loose item sold by weight: the owner types the grams / ml read from the scale (750 -> 0.75 of "per kg"). */
  const [scaleBusy, setScaleBusy] = useState("");
  const fromScale = async (key, base) => {
    setScaleBusy(key);
    try {
      setWeight(key, String(await readScaleGrams()), base);
    } catch (e) {
      if (e?.name !== "NotFoundError") showAlert(t("Scale"), t(e.message)); // NotFoundError = no device picked
    } finally {
      setScaleBusy("");
    }
  };
  const setWeight = (key, typed, base) =>
    setLines((ls) => ls.map((l) => (l.key === key ? { ...l, grams: typed, qty: Math.round(((Number(typed) || 0) / base.amount) * 1000) / 1000 } : l)));
  const setLinePrice = (key, price) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, price } : l)));
  const clear = () => {
    setLines([]);
    setDiscount("");
    setCash("");
    setCustName("");
    setCustPhone("");
    setCustGstin("");
    setPayment("cash");
    setUsePts(false);
  };

  const save = async (then) => {
    if (!lines.length) return showAlert(t("Empty bill"), t("Tap products to add them to the bill."));
    if (lines.some((l) => !(parsePrice(l.price) > 0))) return showAlert(t("Price missing"), t("Every item needs a price."));
    if (lines.some((l) => !(Number(l.qty) > 0))) return showAlert(t("Weight missing"), t("Type the weight for every loose item."));
    if (custPhone && !/^[6-9]\d{9}$/.test(custPhone.replace(/\D/g, "").slice(-10))) return showAlert(t("Mobile number"), t("Type a 10-digit mobile number, or leave it empty."));
    const onCredit = payment === "credit";
    if (onCredit && (!cleanMobile(custPhone) || !custName.trim())) return showAlert(t("Credit bill"), t("Type the customer's mobile number and name for a credit bill."));
    if (onCredit && typeof navigator !== "undefined" && navigator.onLine === false) return showAlert(t("No internet"), t("A credit bill needs the internet. Please take cash / UPI, or try again."));
    setBusy(true);
    try {
      const saved = await saveBill(shop.id, { lines, discount: (Number(discount) || 0) + ptsMoney, payment, cashGiven: onCredit ? 0 : cash, customerName: custName, customerPhone: custPhone, customerGstin: custGstin, pointsUsed: usedPts, pointsEarned: earnPts, ...gstStamp(shop), ...(onCredit ? { credit: { admin: !shop.team, by: shop.team?.name || "" } } : {}) });
      if (loyMobile && (usedPts || earnPts)) {
        if (saved.offline) {
          if (usedPts) showAlert(t("Loyalty points"), t("No internet - the points were not taken off. The discount stays on the bill."));
        } else
          await billPoints(shop.id, { phone: loyMobile, name: custName, used: usedPts, earned: earnPts, billId: saved.id }, shop.team?.name || "").catch(() =>
            showAlert(t("Loyalty points"), t("The bill is saved, but the points could not be saved. Please check the internet.")),
          );
      }
      if (onCredit) setBooks(null); // the bill is in the customer's Credit book: read the new balance
      setDone(saved);
      if (saved.offline) setWaiting(offlineBills(shop.id));
      else setHistory((h) => [saved, ...(h || [])]);
      // show the new stock counts on the tiles
      const sold = {};
      lines.filter((l) => l.tracked).forEach((l) => (sold[l.listingId] = (sold[l.listingId] || 0) + l.qty));
      if (Object.keys(sold).length) setProducts((ps) => ps.map((p) => (sold[p.id] ? { ...p, stockQty: String((Number(p.stockQty) || 0) - sold[p.id]) } : p)));
      clear();
      const bill = counterBill(saved, shop);
      if (then === "print") printBill(bill, paper);
      if (then === "whatsapp") Linking.openURL(whatsappLink(billText(bill), saved.customerPhone));
    } catch (e) {
      showAlert(t("Could not save the bill"), e.text ? t(e.text) : e.message);
    } finally {
      setBusy(false);
    }
  };

  const cancelBill = (b) =>
    b.payment === "credit" && shop.team ? showAlert(t("Credit bill"), t("Only the shop owner can cancel a credit bill.")) :
    showAlert(t("Cancel bill {no}?", { no: billLabel(b.billNo, b.offlineNo) }), t("It stays in the list as CANCELLED and is not counted in sales."), [
      { text: t("No"), style: "cancel" },
      {
        text: t("Cancel bill"),
        onPress: async () => {
          try {
            // the stock comes back; a credit bill also comes off the customer's balance
            const back = await voidBill(shop.id, b, shop.team?.name || "");
            if (back.length) setProducts((ps) => (ps || []).map((p) => { const x = back.find((i) => i.listingId === p.id); return x ? { ...p, stockQty: String(Math.round(((Number(p.stockQty) || 0) + x.qty) * 1000) / 1000) } : p; }));
            if (b.payment === "credit") setBooks(null);
            // a cancelled bill gives back the points it used and takes off the points it earned
            if ((b.pointsUsed || b.pointsEarned) && cleanMobile(b.customerPhone))
              await voidBillPoints(shop.id, { phone: b.customerPhone, used: b.pointsUsed, earned: b.pointsEarned, billId: b.id }, shop.team?.name || "").catch(() =>
                showAlert(t("Loyalty points"), t("The bill is cancelled, but the points could not be changed.")),
              );
            setHistory((h) => h.map((x) => (x.id === b.id ? { ...x, status: "void" } : x)));
          } catch (e) {
            showAlert(t("Could not cancel"), e.message);
          }
        },
      },
    ]);

  const todayTotal = (history || []).filter((b) => b.status !== "void").reduce((s, b) => s + b.total, 0);

  return (
    <View style={{ gap: 14 }}>
      {done ? (
        <View style={styles.doneBox} nativeID="bill-done">
          <Text style={styles.doneTitle}>
            ✅ {t("Bill {no} saved", { no: billLabel(done.billNo, done.offlineNo) })} · {rs(done.total)}
            {done.offline ? `\n⏳ ${t("No internet - saved on this phone. It uploads by itself when the internet is back.")}` : ""}
          </Text>
          <View style={styles.row}>
            <Btn label="🖨️ Print" onPress={() => printBill(counterBill(done, shop), paper)} />
            <Btn label="💬 WhatsApp" onPress={() => Linking.openURL(whatsappLink(billText(counterBill(done, shop)), done.customerPhone))} />
            <Btn label="✕" onPress={() => setDone(null)} />
          </View>
        </View>
      ) : null}

      <View style={[{ gap: 14 }, isWide && { flexDirection: "row", alignItems: "flex-start" }]}>
        {/* products to tap */}
        <View style={[styles.card, isWide && { flex: 1.2 }]}>
          <View style={styles.row}>
            <TextInput
              nativeID="bill-search"
              value={q}
              onChangeText={setQ}
              onSubmitEditing={() => {
                // Enter: barcode / code first, else the only (or first) match, else a new barcode -> link it
                if (addByBarcode(q) || (shown[0] && add(shown[0]) !== false)) setQ("");
                else if (looksLikeBarcode(q)) {
                  onScan(q);
                  setQ("");
                }
                searchRef.current?.focus();
              }}
              ref={searchRef}
              placeholder={t("Search, code (#MA01) or scan barcode")}
              placeholderTextColor="#9AA096"
              style={[styles.input, { flex: 1 }]}
            />
            {cameraScanSupported() ? <Btn nativeID="bill-scan" label="📷 Scan" onPress={scan} /> : null}
          </View>
          {unknown ? (
            <View style={styles.unknown} nativeID="bill-unknown">
              <Text style={styles.unknownTitle}>
                ⚠️ {t("Barcode {code} is not on any product.", { code: unknown })}
              </Text>
              {canLink ? (
                <>
                  <Text style={styles.muted}>{t("Find the product to link this barcode to it. Next time the scan adds it at once.")}</Text>
                  <TextInput nativeID="bill-link-search" value={linkQ} onChangeText={setLinkQ} autoFocus placeholder={t("Product name or code")} placeholderTextColor="#9AA096" style={styles.input} />
                  {linkMatches.map((p) => (
                    <Pressable key={p.id} nativeID={`bill-link-${p.id}`} disabled={busy} onPress={() => linkTo(p)} style={styles.result}>
                      <Text style={styles.tileEmoji}>{p.emoji || "🛒"}</Text>
                      <Text style={[styles.tileName, { flex: 1 }]} numberOfLines={1}>
                        {p.code ? <Text style={styles.tileCode}>{showCode(p.code)} </Text> : null}
                        {p.name}
                        {p.barcode ? <Text style={styles.tileUnit}> · {t("has another barcode")}</Text> : null}
                      </Text>
                      <Text style={styles.resultAdd}>🔗</Text>
                    </Pressable>
                  ))}
                </>
              ) : (
                <Text style={styles.muted}>{t("Ask the shop owner to add this barcode to the product in My products.")}</Text>
              )}
              <Pressable
                nativeID="bill-unknown-close"
                onPress={() => {
                  setUnknown("");
                  searchRef.current?.focus();
                }}
                style={{ alignSelf: "flex-start" }}
              >
                <Text style={styles.unknownClose}>✕ {t("Close")}</Text>
              </Pressable>
            </View>
          ) : null}
          {products === null ? <ActivityIndicator color={COLORS.green} style={{ margin: 16 }} /> : null}
          {products && products.length === 0 ? <Text style={styles.muted}>{t("Add products in \"My products\" first - or type items below.")}</Text> : null}
          {products?.length > 0 && !sq ? <Text style={styles.muted} nativeID="bill-search-hint">🔎 {t("Type a product name, code or barcode to find it.")}</Text> : null}
          {sq && products ? (
            <View style={styles.results} nativeID="bill-results">
              {shown.length === 0 ? <Text style={[styles.muted, { padding: 10 }]}>{t("No product found")}</Text> : null}
              {shown.map((p) => (
                <Pressable
                  key={p.id}
                  nativeID={`tile-${p.id}`}
                  onPress={() => {
                    add(p);
                    setQ("");
                    searchRef.current?.focus();
                  }}
                  style={({ pressed }) => [styles.result, pressed && { backgroundColor: "#F1F3EE" }, p.inStock === false && { opacity: 0.5 }]}
                >
                  <Text style={styles.tileEmoji}>{p.emoji || "🛒"}</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.tileName} numberOfLines={1}>
                      {p.code ? <Text style={styles.tileCode}>{showCode(p.code)} </Text> : null}
                      {p.name}
                    </Text>
                    {stockOf(p) !== null ? <Text style={[styles.tileUnit, stockOf(p) <= 5 && { color: COLORS.danger, fontWeight: "800" }]}>{t("Stock")}: {stockOf(p)}</Text> : null}
                  </View>
                  <Text style={styles.tilePrice}>
                    {rs(parsePrice(p.price))}
                    {p.unit ? <Text style={styles.tileUnit}> /{p.unit}</Text> : null}
                  </Text>
                  <Text style={styles.resultAdd}>＋</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
          <Text style={styles.label}>{t("Item not in the list")}</Text>
          <View style={styles.row}>
            <TextInput nativeID="extra-name" value={extraName} onChangeText={setExtraName} placeholder={t("Item name")} placeholderTextColor="#9AA096" style={[styles.input, { flex: 2, minWidth: 140 }]} />
            <TextInput nativeID="extra-price" value={extraPrice} onChangeText={(v) => setExtraPrice(v.replace(/[^\d.]/g, ""))} placeholder={`₹ ${t("Price")}`} keyboardType="numeric" placeholderTextColor="#9AA096" style={[styles.input, { flex: 1, minWidth: 80 }]} />
            <Btn solid nativeID="extra-add" label="＋ Add" onPress={addExtra} />
          </View>
        </View>

        {/* the bill */}
        <View style={[styles.card, isWide && { flex: 1 }]} nativeID="bill-box">
          <View style={styles.rowBetween}>
            <Text style={styles.h2}>🧾 {t("New bill")}</Text>
            {lines.length ? <Btn label="Clear" onPress={clear} /> : null}
          </View>
          {lines.length === 0 ? <Text style={styles.muted}>{t("Tap products to add them.")}</Text> : null}
          {lines.map((l) => {
            const wb = parseUnit(l.unit);
            return (
            <View key={l.key} style={styles.line}>
              <View style={{ flex: 1 }}>
                <Text style={styles.lineName}>{l.name}</Text>
                {gstOn && !hasRate(l.gstRate) ? <Text nativeID={`no-gst-${l.key}`} style={styles.noGst}>⚠️ {t("No GST rate")}</Text> : null}
                {gstOn && !l.listingId ? (
                  // a typed item has no product to take the rate from
                  <View style={styles.row}>
                    <Text style={styles.mu}>GST</Text>
                    {gstRates.map((r) => (
                      <Pressable key={r} nativeID={`line-gst-${r}`} onPress={() => setLines((ls) => ls.map((x) => (x.key === l.key ? { ...x, gstRate: r } : x)))} style={[styles.rate, l.gstRate === r && styles.chipOn]}>
                        <Text style={[styles.chipText, l.gstRate === r && { color: "#fff" }]}>{r}%</Text>
                      </Pressable>
                    ))}
                  </View>
                ) : null}
                <View style={styles.row}>
                  <Text style={styles.mu}>₹</Text>
                  <TextInput value={String(l.price)} onChangeText={(v) => setLinePrice(l.key, v.replace(/[^\d.]/g, ""))} keyboardType="numeric" style={styles.priceInput} />
                  {l.unit ? <Text style={styles.mu}>/{l.unit}</Text> : null}
                </View>
                {wb ? (
                  <View style={styles.row}>
                    <Text style={styles.mu}>⚖️</Text>
                    <TextInput
                      nativeID={`weight-${l.key}`}
                      value={l.grams ?? String(Math.round(l.qty * wb.amount))}
                      onChangeText={(v) => setWeight(l.key, v.replace(/\D/g, "").slice(0, 6), wb)}
                      keyboardType="number-pad"
                      style={styles.priceInput}
                    />
                    <Text style={styles.mu}>{wb.kind === "ml" ? "ml" : "g"}</Text>
                    {scaleSupported() ? (
                      <Pressable nativeID={`scale-${l.key}`} onPress={() => fromScale(l.key, wb)} disabled={!!scaleBusy} style={styles.scaleBtn}>
                        <Text style={styles.scaleText}>{scaleBusy === l.key ? "..." : `⚖️ ${t("Scale")}`}</Text>
                      </Pressable>
                    ) : null}
                  </View>
                ) : null}
              </View>
              <View style={styles.qty}>
                <Pressable onPress={() => setQty(l.key, l.qty - 1)} style={styles.qtyBtn}>
                  <Text style={styles.qtyBtnText}>−</Text>
                </Pressable>
                {wb && !Number.isInteger(l.qty) ? (
                  <Text style={styles.qtyText}>{sizeLabel(Math.round(l.qty * wb.amount), wb.kind)}</Text>
                ) : (
                  // the shopkeeper can type the count (e.g. 12) instead of tapping + many times
                  <TextInput
                    nativeID={`qty-${l.key}`}
                    value={String(l.qty)}
                    onChangeText={(v) => {
                      const n = parseInt(v.replace(/\D/g, ""), 10);
                      if (n > 0) setQty(l.key, Math.min(n, 9999));
                    }}
                    keyboardType="number-pad"
                    selectTextOnFocus
                    style={[styles.qtyText, styles.qtyInput]}
                  />
                )}
                <Pressable onPress={() => setQty(l.key, l.qty + 1)} style={styles.qtyBtn}>
                  <Text style={styles.qtyBtnText}>+</Text>
                </Pressable>
              </View>
              <Text style={styles.lineTotal}>{rs(parsePrice(l.price) * l.qty)}</Text>
            </View>
            );
          })}

          {noRate.length ? (
            <Text nativeID="bill-no-gst" style={styles.noGstBox}>
              ⚠️ {t("Items with no GST rate: {n}. The bill will show no GST for them.", { n: noRate.length })}{" "}
              {noRate.some((l) => l.listingId) ? t("The shop admin can add the rate in My products.") : ""}
            </Text>
          ) : null}
          <View style={styles.sumRow}>
            <Text>{t("Subtotal")}</Text>
            <Text>{rs(tot.subtotal)}</Text>
          </View>
          <View style={styles.sumRow}>
            <Text>{t("Discount")} ₹</Text>
            <TextInput nativeID="bill-discount" value={discount} onChangeText={(v) => setDiscount(v.replace(/[^\d.]/g, ""))} keyboardType="numeric" placeholder="0" placeholderTextColor="#9AA096" style={styles.priceInput} />
          </View>
          {usedPts ? (
            <View style={styles.sumRow} nativeID="bill-points-used">
              <Text>⭐ {t("Points used ({n})", { n: usedPts })}</Text>
              <Text>− {rs(ptsMoney)}</Text>
            </View>
          ) : null}
          <View style={[styles.sumRow, styles.totalRow]}>
            <Text style={styles.total}>{t("TOTAL")}</Text>
            <Text style={styles.total} nativeID="bill-total">
              {rs(tot.total)}
            </Text>
          </View>

          <View style={styles.row}>
            {PAYMENT_MODES.filter(([k]) => k !== "upi" || shopUpiId(shop)).map(([k, l]) => (
              <Pressable key={k} nativeID={`pay-${k}`} onPress={() => setPayment(k)} style={[styles.chip, payment === k && styles.chipOn]}>
                <Text style={[styles.chipText, payment === k && { color: "#fff" }]}>{t(l)}</Text>
              </Pressable>
            ))}
          </View>
          {payment === "credit" ? <CreditHint shop={shop} phone={custPhone} total={tot.total} books={books} setBooks={setBooks} t={t} /> : null}
          {payment === "cash" ? (
            <View style={styles.row}>
              <TextInput nativeID="bill-cash" value={cash} onChangeText={(v) => setCash(v.replace(/[^\d.]/g, ""))} placeholder={`${t("Cash given")} ₹`} keyboardType="numeric" placeholderTextColor="#9AA096" style={[styles.input, { flex: 1 }]} />
              {change != null ? <Text style={[styles.change, change < 0 && { color: COLORS.danger }]}>{change < 0 ? `${t("Short")} ${rs(-change)}` : `${t("Change to give")} ${rs(change)}`}</Text> : null}
            </View>
          ) : null}
          <View style={styles.row}>
            <TextInput nativeID="bill-phone" value={custPhone} onChangeText={setCustPhone} placeholder={t("Customer mobile (optional)")} keyboardType="phone-pad" placeholderTextColor="#9AA096" style={[styles.input, { flex: 1, minWidth: 140 }]} />
            <TextInput nativeID="bill-name" value={custName} onChangeText={setCustName} placeholder={t("Name (optional)")} placeholderTextColor="#9AA096" style={[styles.input, { flex: 1, minWidth: 120 }]} />
            {gstOn ? (
              <TextInput value={custGstin} onChangeText={(v) => setCustGstin(v.toUpperCase())} placeholder={t("Customer GSTIN (optional)")} placeholderTextColor="#9AA096" maxLength={15} style={[styles.input, { flex: 1, minWidth: 160 }]} />
            ) : null}
          </View>
          {loyMobile && pts !== null ? (
            <View style={styles.row} nativeID="bill-points">
              <Text style={{ color: "#856404", fontWeight: "700" }}>
                ⭐ {t("{n} points", { n: pts })} (₹{Math.round(pts * pointValueOf(shop) * 100) / 100})
                {earnPts ? ` · ${t("This bill earns {n} points", { n: earnPts })}` : ""}
              </Text>
              {usablePoints(shop, pts, billTotals(lines, discount).total) > 0 ? (
                <Pressable nativeID="bill-use-points" onPress={() => setUsePts(!usePts)} style={[styles.chip, usePts && styles.chipOn]}>
                  <Text style={[styles.chipText, usePts && { color: "#fff" }]}>{usePts ? "☑" : "☐"} {t("Use points")}</Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}
          <View style={styles.row}>
            <Text style={styles.mu}>{t("Printer paper")}:</Text>
            {PAPERS.map(([k, l]) => (
              <Pressable
                key={k}
                onPress={() => {
                  setPaper(k);
                  setPaperState(k);
                }}
                style={[styles.chipSm, paper === k && styles.chipOn]}
              >
                <Text style={[styles.chipSmText, paper === k && { color: "#fff" }]}>{t(l)}</Text>
              </Pressable>
            ))}
          </View>
          <View style={styles.row}>
            <Btn solid busy={busy} nativeID="bill-print" label="🖨️ Save & print" onPress={() => save("print")} />
            <Btn busy={busy} nativeID="bill-wa" label="💬 Save & WhatsApp" onPress={() => save("whatsapp")} />
            <Btn busy={busy} nativeID="bill-save" label="💾 Save only" onPress={() => save()} />
          </View>
        </View>
      </View>

      <View style={styles.card}>
        <View style={styles.rowBetween}>
          <Text style={styles.h2}>{t("Today's bills")}</Text>
          <Text style={styles.h2} nativeID="today-total">
            {rs(todayTotal)}
          </Text>
        </View>
        {waiting.length ? <Text style={styles.waiting}>⏳ {t("{n} bill(s) made without internet - they upload by itself when the internet is back.", { n: waiting.length })}</Text> : null}
        {history === null ? <ActivityIndicator color={COLORS.green} /> : null}
        {history && history.length === 0 ? <Text style={styles.muted}>{t("No bills yet today.")}</Text> : null}
        <ScrollView style={{ maxHeight: 420 }} nestedScrollEnabled>
          {[...waiting, ...(history || [])].map((b) => (
            <View key={b.offline ? `off-${b.offlineNo}` : b.id} style={[styles.histRow, b.status === "void" && { opacity: 0.5 }]} nativeID={`hist-${b.id}`}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.lineName, b.status === "void" && { textDecorationLine: "line-through" }]}>
                  {billLabel(b.billNo, b.offlineNo)} · {rs(b.total)} · {t(paymentLabel(b.payment))}
                  {b.offline ? " · ⏳" : ""}
                  {b.status === "void" ? ` · ${t("CANCELLED")}` : ""}
                </Text>
                <Text style={styles.mu}>
                  {new Date(b.createdAt).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })} · {t("{n} items", { n: b.items.length })}
                  {b.customerPhone ? ` · ${b.customerName ? `${b.customerName} ` : ""}${b.customerPhone}` : ""}
                </Text>
              </View>
              <Btn label="🖨️" onPress={() => printBill(counterBill(b, shop), paper)} />
              <Btn label="💬" onPress={() => Linking.openURL(whatsappLink(billText(counterBill(b, shop)), b.customerPhone))} />
              {b.status !== "void" && !b.offline && shopCan(shop, "billing:edit") ? <Btn danger label="✕" onPress={() => cancelBill(b)} /> : null}
            </View>
          ))}
        </ScrollView>
      </View>
    </View>
  );
}

function Btn({ label, onPress, solid, danger, busy, nativeID }) {
  const { t } = useLang();
  return (
    <Pressable nativeID={nativeID} onPress={onPress} disabled={busy} style={[styles.btn, solid && styles.btnSolid, danger && styles.btnDanger, busy && { opacity: 0.6 }]}>
      <Text style={[styles.btnText, solid && { color: "#fff" }, danger && { color: COLORS.danger }]}>{t(label)}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  noGst: { color: "#8A5A00", fontSize: 12, fontWeight: "700" },
  noGstBox: { color: "#856404", backgroundColor: "#FFF3CD", borderRadius: 8, padding: 8, fontWeight: "600", lineHeight: 19 },
  rate: { borderWidth: 1, borderColor: COLORS.green, borderRadius: 12, paddingHorizontal: 8, paddingVertical: 3 },
  unknown: { backgroundColor: "#FFF8EC", borderWidth: 1, borderColor: "#F0D78C", borderRadius: 12, padding: 12, gap: 8, marginTop: 10 },
  unknownTitle: { fontWeight: "800", color: COLORS.text },
  unknownClose: { color: COLORS.muted, fontWeight: "700", paddingVertical: 4 },
  card: { backgroundColor: COLORS.white, borderRadius: 14, borderWidth: 1, borderColor: COLORS.border, padding: 14, gap: 8 },
  h2: { fontSize: 18, fontWeight: "800", color: COLORS.text },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "center" },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  input: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, fontSize: 15, backgroundColor: "#FFFDF8", color: COLORS.text },
  muted: { color: COLORS.muted, textAlign: "center", marginVertical: 8 },
  mu: { color: COLORS.muted, fontSize: 13 },
  label: { fontWeight: "700", color: COLORS.text, marginTop: 4 },
  results: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 12, backgroundColor: "#FFFDF8", maxHeight: 360, overflow: "scroll" },
  result: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 10, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  resultAdd: { color: COLORS.green, fontWeight: "900", fontSize: 20, paddingHorizontal: 4 },
  tileEmoji: { fontSize: 20 },
  tileCode: { color: COLORS.terracotta, fontWeight: "900", fontSize: 12 },
  tileName: { fontWeight: "700", color: COLORS.text, fontSize: 13 },
  tilePrice: { color: COLORS.terracotta, fontWeight: "800" },
  tileUnit: { color: COLORS.muted, fontWeight: "400", fontSize: 11 },
  line: { flexDirection: "row", alignItems: "center", gap: 8, borderBottomWidth: 1, borderBottomColor: "#F0ECE2", paddingVertical: 6 },
  lineName: { fontWeight: "700", color: COLORS.text },
  lineTotal: { width: 74, textAlign: "right", fontWeight: "800", color: COLORS.text },
  priceInput: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 8, paddingHorizontal: 6, paddingVertical: 3, width: 70, fontSize: 14, color: COLORS.text },
  scaleBtn: { borderWidth: 1, borderColor: COLORS.green, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4 },
  scaleText: { color: COLORS.green, fontWeight: "700", fontSize: 12 },
  qty: { flexDirection: "row", alignItems: "center", gap: 6 },
  qtyBtn: { width: 30, height: 30, borderRadius: 15, backgroundColor: COLORS.green, alignItems: "center", justifyContent: "center" },
  qtyBtnText: { color: "#fff", fontSize: 18, fontWeight: "800", lineHeight: 20 },
  qtyText: { minWidth: 22, textAlign: "center", fontWeight: "800" },
  qtyInput: { width: 44, borderWidth: 1, borderColor: COLORS.border, borderRadius: 6, paddingVertical: 4, backgroundColor: "#fff", color: COLORS.text },
  sumRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  totalRow: { borderTopWidth: 1, borderTopColor: COLORS.text, paddingTop: 6 },
  total: { fontSize: 22, fontWeight: "800", color: COLORS.text },
  change: { fontWeight: "800", color: "#155724", fontSize: 16 },
  chip: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 18, paddingHorizontal: 12, paddingVertical: 7, backgroundColor: COLORS.white },
  chipOn: { backgroundColor: COLORS.green, borderColor: COLORS.green },
  chipText: { color: COLORS.text, fontWeight: "700" },
  chipSm: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 14, paddingHorizontal: 9, paddingVertical: 4 },
  chipSmText: { color: COLORS.text, fontSize: 12 },
  btn: { borderWidth: 1, borderColor: COLORS.green, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, alignItems: "center" },
  btnSolid: { backgroundColor: COLORS.terracotta, borderColor: COLORS.terracotta },
  btnDanger: { borderColor: COLORS.danger },
  btnText: { color: COLORS.green, fontWeight: "700" },
  waiting: { backgroundColor: "#FFF3CD", color: "#856404", borderRadius: 8, padding: 8, fontWeight: "600" },
  doneBox: { backgroundColor: "#E8F5E9", borderColor: "#4CAF50", borderWidth: 2, borderRadius: 12, padding: 12, gap: 8 },
  doneTitle: { fontSize: 16, fontWeight: "800", color: "#155724" },
  histRow: { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: "#F0ECE2" },
});

/** Credit bill: the customer's balance now and after this bill. */
function CreditHint({ shop, phone, total, books, setBooks, t }) {
  const m = cleanMobile(phone);
  useEffect(() => {
    if (books === null) loadCreditBook(shop.id).then(setBooks, () => setBooks([]));
  }, [books, shop.id, setBooks]);
  const book = (books || []).find((c) => c.phone === m);
  const old = book?.balance || 0;
  const stop = !m || books === null ? "" : book?.active === false ? "This customer's credit book is closed." : shop.team && !book ? "This customer has no credit book. Only the shop owner can open one." : shop.team && typeof book?.limit === "number" && old + total > book.limit ? "This bill goes over the customer's credit limit. Ask the shop owner." : "";
  return (
    <Text nativeID="credit-hint" style={{ color: "#856404", fontWeight: "700", fontSize: 13 }}>
      📒 {t("Pay later - type the customer's mobile number and name.")}
      {m ? ` ${t("Balance now")}: ${rs(old)} → ${rs(old + total)}` : ""}
      {stop ? <Text style={{ color: COLORS.danger }}>{`\n⚠️ ${t(stop)}`}</Text> : null}
    </Text>
  );
}

