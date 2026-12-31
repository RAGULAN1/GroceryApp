import { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { COLORS } from "../../constants/store";
import { useLang } from "../../lib/i18n";
import { showAlert } from "../../lib/alert";
import { addStock } from "../../lib/bills";
import { cameraScanSupported, scanBarcode } from "../../lib/barcode";
import { ensureCodes, findByCode, linkBarcode, showCode } from "../../lib/productCodes";
import { fetchListings, stockOf } from "../../lib/shops";
import { addSupplierDue, latestRates, loadStockIns, recordStockIn } from "../../lib/shopBooks";
import { loadSuppliers } from "../../lib/suppliers";
import { shopCan } from "../../lib/roles";
import { formatPrice } from "../../lib/price";

const rs = (v) => formatPrice(Math.round(Number(v) * 100) / 100);

// the supplier last chosen for each product (this phone only), so it is picked by itself next time
const supKey = (shopId) => `kv_stock_sup_${shopId}`;
const lastSups = (shopId) => {
  try {
    return JSON.parse((typeof localStorage !== "undefined" && localStorage.getItem(supKey(shopId))) || "{}");
  } catch {
    return {};
  }
};

const looksLikeBarcode = (v) => /^\d{6,14}$/.test(String(v || "").trim());

/**
 * Shop app -> Billing -> 📦 Add stock: when new stock comes in, scan the packet's barcode (camera or
 * scanner gun) or type the product code (#MA01) / name, type how many came, and add them to the stock.
 * A barcode not known yet can be linked to a product once - after that every scan finds it.
 */
export default function StockInTab({ shop }) {
  const { t } = useLang();
  const [list, setList] = useState(null);
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState(null); // the product to add stock to
  const [newCode, setNewCode] = useState(""); // a barcode no product has yet
  const [linkQ, setLinkQ] = useState("");
  const [qty, setQty] = useState("1");
  const [rate, setRate] = useState(""); // buy rate per item (for Expenses & profit)
  const [rates, setRates] = useState({}); // last buy rate of each product
  const [sups, setSups] = useState([]); // the shop's suppliers (needs the My products tick)
  const [supId, setSupId] = useState("");
  const [onCredit, setOnCredit] = useState(false);
  const [billNo, setBillNo] = useState("");
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState([]); // added in this visit
  const searchRef = useRef(null);

  useEffect(() => {
    fetchListings(shop.id, { signedIn: true })
      .then((l) => ensureCodes(shop.id, l))
      .then(setList)
      .catch((e) => {
        setList([]);
        showAlert(t("Could not load"), e.message);
      });
    // last year's stock-ins -> each product's last buy rate (filled in by itself)
    loadStockIns(shop.id, new Date(Date.now() - 365 * 86400000).toISOString())
      .then((l) => setRates(latestRates(l)))
      .catch(() => {});
    if (shopCan(shop, "products"))
      loadSuppliers(shop.id)
        .then((l) => setSups(l.filter((x) => x.active !== false)))
        .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps -- load once per shop
  }, [shop.id]);

  const sq = q.trim().toLowerCase();
  const matches = useMemo(
    () => (sq && !looksLikeBarcode(sq) ? (list || []).filter((p) => `${p.name} ${p.nameTa || ""} ${p.code || ""}`.toLowerCase().includes(sq.replace(/^#/, ""))).slice(0, 8) : []),
    [list, sq],
  );
  const lq = linkQ.trim().toLowerCase();
  const linkMatches = useMemo(() => (lq ? (list || []).filter((p) => `${p.name} ${p.nameTa || ""} ${p.code || ""}`.toLowerCase().includes(lq.replace(/^#/, ""))).slice(0, 8) : []), [list, lq]);

  const choose = (p) => {
    setPicked(p);
    setNewCode("");
    setQ("");
    setQty("1");
    setRate(rates[p.id] ? String(rates[p.id]) : "");
    const last = lastSups(shop.id)[p.id] || "";
    setSupId(sups.some((x) => x.id === last) ? last : "");
    setOnCredit(false);
    setBillNo("");
  };
  /** barcode / code typed, scanned or from the scanner gun */
  const lookup = (text) => {
    const v = String(text || "").trim();
    if (!v) return;
    const p = findByCode(list, v);
    if (p) return choose(p);
    if (looksLikeBarcode(v)) {
      setPicked(null);
      setNewCode(v);
      setLinkQ("");
      setQ("");
      return;
    }
    if (matches.length === 1) choose(matches[0]);
  };
  const scan = async () => {
    try {
      const code = await scanBarcode({ title: t("Point the camera at the barcode"), close: t("Close") });
      if (code) lookup(code);
    } catch {
      showAlert(t("Camera scan not available"), t("This browser cannot scan with the camera. Type the barcode number, or use a barcode scanner gun."));
    }
  };
  const link = async (p) => {
    setBusy(true);
    try {
      await linkBarcode(shop.id, p.id, newCode);
      const updated = { ...p, barcode: newCode };
      setList((l) => l.map((x) => (x.id === p.id ? updated : x)));
      choose(updated);
    } catch (e) {
      showAlert(t("Could not save"), e.message);
    } finally {
      setBusy(false);
    }
  };
  const save = async () => {
    const n = Number(qty);
    if (!(n > 0)) return showAlert(t("How many?"), t("Type how many came in."));
    setBusy(true);
    try {
      const now = await addStock(shop.id, picked.id, n);
      setList((l) => l.map((x) => (x.id === picked.id ? { ...x, stockQty: now } : x)));
      const r = Number(rate) || 0;
      let rateSaved = true;
      await recordStockIn(shop.id, { listingId: picked.id, name: picked.name, unit: picked.unit, qty: n, buyRate: r }, shop.team?.name || "").catch(() => (rateSaved = false));
      if (r > 0) setRates((x) => ({ ...x, [picked.id]: r }));
      if (!rateSaved) showAlert(t("Stock added"), t("The buy rate could not be saved. Please check the internet."));
      const sup = sups.find((x) => x.id === supId);
      let credit = "";
      if (sup) {
        try {
          localStorage.setItem(supKey(shop.id), JSON.stringify({ ...lastSups(shop.id), [picked.id]: sup.id }));
        } catch {
          // private mode - fine
        }
        if (onCredit && r * n > 0) {
          await addSupplierDue(shop.id, { supplierId: sup.id, supplierName: sup.name, type: "bill", amount: r * n, billNo, note: `${n} × ${picked.name}` }, shop.team?.name || "")
            .then(() => (credit = sup.name))
            .catch(() => showAlert(t("Stock added"), t("The supplier due could not be saved. Add it in Suppliers -> Supplier dues.")));
        }
      }
      setLog((g) => [{ id: `${picked.id}-${Date.now()}`, name: picked.name, code: picked.code, qty: n, now, rate: r, credit }, ...g].slice(0, 30));
      setPicked(null);
      setQty("1");
      searchRef.current?.focus?.();
    } catch (e) {
      showAlert(t("Could not save"), e.message);
    } finally {
      setBusy(false);
    }
  };

  if (list === null) return <ActivityIndicator color={COLORS.green} style={{ marginVertical: 30 }} />;
  const stockNow = picked ? stockOf(picked) : null;

  return (
    <View style={{ gap: 12 }}>
      <View style={styles.card}>
        <Text style={styles.h2}>📦 {t("Add stock")}</Text>
        <Text style={styles.muted}>{t("Scan the barcode on the packet, or type the product code (#MA01) or name.")}</Text>
        <View style={styles.row}>
          <TextInput
            ref={searchRef}
            nativeID="stock-search"
            value={q}
            onChangeText={setQ}
            onSubmitEditing={() => lookup(q)}
            placeholder={t("Barcode, code (#MA01) or name")}
            placeholderTextColor="#9AA096"
            autoCapitalize="characters"
            style={[styles.input, { flex: 1 }]}
          />
          {cameraScanSupported() ? (
            <Pressable nativeID="stock-scan" onPress={scan} style={styles.btn}>
              <Text style={styles.btnText}>📷 {t("Scan")}</Text>
            </Pressable>
          ) : null}
          <Pressable nativeID="stock-find" onPress={() => lookup(q)} style={styles.btn}>
            <Text style={styles.btnText}>🔍</Text>
          </Pressable>
        </View>
        {matches.map((p) => (
          <Pressable key={p.id} nativeID={`stock-pick-${p.id}`} onPress={() => choose(p)} style={styles.pickRow}>
            <Text style={styles.code}>{showCode(p.code)}</Text>
            <Text style={{ flex: 1 }}>{p.emoji || "🛒"} {p.name} <Text style={styles.muted}>{p.unit}</Text></Text>
            <Text style={styles.muted}>{stockOf(p) !== null ? `${t("Stock")}: ${stockOf(p)}` : ""}</Text>
          </Pressable>
        ))}
      </View>

      {newCode ? (
        <View style={[styles.card, { borderColor: "#E0B400" }]} nativeID="stock-new-code">
          <Text style={styles.h3}>🆕 {t("New barcode {code}", { code: newCode })}</Text>
          <Text style={styles.muted}>{t("Which product is this? Choose it once - next time the scan finds it.")}</Text>
          <TextInput nativeID="stock-link-search" value={linkQ} onChangeText={setLinkQ} placeholder={t("Search my products")} placeholderTextColor="#9AA096" style={styles.input} />
          {linkMatches.map((p) => (
            <Pressable key={p.id} nativeID={`stock-link-${p.id}`} disabled={busy} onPress={() => link(p)} style={styles.pickRow}>
              <Text style={styles.code}>{showCode(p.code)}</Text>
              <Text style={{ flex: 1 }}>{p.emoji || "🛒"} {p.name} <Text style={styles.muted}>{p.unit}</Text></Text>
              <Text style={styles.linkText}>{t("This one")}</Text>
            </Pressable>
          ))}
          <Text style={styles.muted}>{t("Not in your list? Add it in My products first.")}</Text>
          <Pressable onPress={() => setNewCode("")}>
            <Text style={styles.linkText}>✕ {t("Cancel")}</Text>
          </Pressable>
        </View>
      ) : null}

      {picked ? (
        <View style={[styles.card, { borderColor: COLORS.green }]} nativeID="stock-picked">
          <Text style={styles.h3}>
            <Text style={styles.code}>{showCode(picked.code)} </Text>
            {picked.emoji || "🛒"} {picked.name} <Text style={styles.muted}>{picked.unit}</Text>
          </Text>
          <Text style={styles.muted} nativeID="stock-now">
            {stockNow !== null ? t("Stock now: {n}", { n: stockNow }) : t("Stock is not counted yet - it starts counting from this number.")}
          </Text>
          <Text style={styles.label}>{t("How many came in?")}</Text>
          <View style={styles.row}>
            <Pressable onPress={() => setQty(String(Math.max(1, (Number(qty) || 0) - 1)))} style={styles.qtyBtn}>
              <Text style={styles.qtyBtnText}>−</Text>
            </Pressable>
            <TextInput nativeID="stock-qty" value={qty} onChangeText={(v) => setQty(v.replace(/[^\d.]/g, "").slice(0, 7))} keyboardType="numeric" selectTextOnFocus style={[styles.input, styles.qtyInput]} />
            <Pressable onPress={() => setQty(String((Number(qty) || 0) + 1))} style={styles.qtyBtn}>
              <Text style={styles.qtyBtnText}>+</Text>
            </Pressable>
            {[6, 10, 12, 24, 50].map((n) => (
              <Pressable key={n} onPress={() => setQty(String(n))} style={[styles.chip, Number(qty) === n && styles.chipOn]}>
                <Text style={[styles.chipText, Number(qty) === n && { color: "#fff" }]}>{n}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={styles.label}>{t("Buy rate ₹ (for one)")}</Text>
          <View style={styles.row}>
            <TextInput nativeID="stock-rate" value={rate} onChangeText={(v) => setRate(v.replace(/[^\d.]/g, "").slice(0, 9))} keyboardType="numeric" placeholder="₹" placeholderTextColor="#9AA096" style={[styles.input, { width: 120 }]} />
            {Number(rate) > 0 && Number(qty) > 0 ? <Text style={styles.muted} nativeID="stock-rate-total">{t("Total")}: {rs(Number(rate) * Number(qty))}</Text> : <Text style={styles.muted}>{t("What you paid the supplier - used for Expenses & profit.")}</Text>}
          </View>
          {sups.length ? (
            <>
              <Text style={styles.label}>{t("Supplier (optional)")}</Text>
              <View style={styles.row}>
                {sups.map((x) => (
                  <Pressable key={x.id} nativeID={`stock-sup-${x.id}`} onPress={() => { setSupId(supId === x.id ? "" : x.id); if (supId === x.id) setOnCredit(false); }} style={[styles.chip, supId === x.id && styles.chipOn]}>
                    <Text style={[styles.chipText, supId === x.id && { color: "#fff" }]}>{x.name}</Text>
                  </Pressable>
                ))}
              </View>
              {supId && (shopCan(shop, "stock:add") || shopCan(shop, "products:edit")) ? (
                <View style={styles.row}>
                  <Pressable nativeID="stock-credit" onPress={() => setOnCredit(!onCredit)} style={[styles.chip, onCredit && styles.chipOn]}>
                    <Text style={[styles.chipText, onCredit && { color: "#fff" }]}>{onCredit ? "☑" : "☐"} {t("Bought on credit (add to supplier due)")}</Text>
                  </Pressable>
                  {onCredit ? <TextInput nativeID="stock-billno" value={billNo} onChangeText={setBillNo} maxLength={40} placeholder={t("Supplier bill no. (optional)")} placeholderTextColor="#9AA096" style={[styles.input, { width: 200 }]} /> : null}
                </View>
              ) : null}
              {onCredit && !(Number(rate) > 0) ? <Text style={styles.muted}>{t("Type the buy rate - the due is rate × how many.")}</Text> : null}
            </>
          ) : null}
          <View style={styles.row}>
            <Pressable nativeID="stock-add" disabled={busy} onPress={save} style={[styles.btn, styles.btnSolid, busy && { opacity: 0.6 }]}>
              {busy ? <ActivityIndicator color="#fff" size="small" /> : <Text style={[styles.btnText, { color: "#fff" }]}>➕ {t("Add {n} to stock", { n: Number(qty) || 0 })}</Text>}
            </Pressable>
            <Pressable onPress={() => setPicked(null)} style={styles.btn}>
              <Text style={styles.btnText}>{t("Cancel")}</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      {log.length ? (
        <View style={styles.card} nativeID="stock-log">
          <Text style={styles.h3}>✅ {t("Added now")}</Text>
          {log.map((g) => (
            <Text key={g.id} style={styles.logLine}>
              {showCode(g.code)} {g.name}: +{g.qty} → {t("Stock")} {Number.isFinite(g.now) ? g.now : "-"}
              {g.rate ? ` · ${rs(g.rate)} × ${g.qty} = ${rs(g.rate * g.qty)}` : ""}
              {g.credit ? ` · 📥 ${t("On credit from {name}", { name: g.credit })}` : ""}
            </Text>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: COLORS.white, borderRadius: 14, borderWidth: 1.5, borderColor: COLORS.border, padding: 14, gap: 8 },
  h2: { fontSize: 18, fontWeight: "900", color: COLORS.text },
  h3: { fontSize: 16, fontWeight: "800", color: COLORS.text },
  muted: { color: COLORS.muted, fontSize: 13 },
  label: { fontWeight: "800", color: COLORS.text, marginTop: 4 },
  row: { flexDirection: "row", gap: 8, alignItems: "center", flexWrap: "wrap" },
  input: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, backgroundColor: "#fff", color: COLORS.text, fontSize: 15, minWidth: 0 },
  qtyInput: { width: 90, textAlign: "center", fontWeight: "900", fontSize: 18 },
  btn: { borderWidth: 1.5, borderColor: COLORS.green, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10, alignItems: "center", justifyContent: "center" },
  btnSolid: { backgroundColor: COLORS.green },
  btnText: { color: COLORS.green, fontWeight: "800" },
  pickRow: { flexDirection: "row", gap: 10, alignItems: "center", paddingVertical: 9, borderTopWidth: 1, borderTopColor: COLORS.border },
  code: { color: COLORS.terracotta, fontWeight: "900", minWidth: 52 },
  linkText: { color: COLORS.green, fontWeight: "800" },
  qtyBtn: { width: 40, height: 40, borderRadius: 10, borderWidth: 1.5, borderColor: COLORS.green, alignItems: "center", justifyContent: "center" },
  qtyBtnText: { fontSize: 20, fontWeight: "900", color: COLORS.green },
  chip: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 18, paddingHorizontal: 12, paddingVertical: 7 },
  chipOn: { backgroundColor: COLORS.green, borderColor: COLORS.green },
  chipText: { fontWeight: "800", color: COLORS.text },
  logLine: { color: COLORS.text },
});
