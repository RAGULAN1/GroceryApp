import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { COLORS } from "../../constants/store";
import { useLang } from "../../lib/i18n";
import { showAlert } from "../../lib/alert";
import { findByCode, showCode } from "../../lib/productCodes";
import { fetchListings, stockOf } from "../../lib/shops";
import { shopCan } from "../../lib/roles";
import { STOCK_OUT_REASONS, latestRates, loadStockIns, loadStockOuts, recordStockOut, stockOutLabel } from "../../lib/shopBooks";
import { loadSuppliers } from "../../lib/suppliers";
import { formatPrice } from "../../lib/price";

const rs = (v) => formatPrice(Math.round(Number(v) * 100) / 100);
const toDMY = (day) => String(day || "").split("-").reverse().join("-");

/**
 * Shop app -> Billing -> 🗑 Stock out: items that leave the shop without a sale - damaged, expired,
 * lost, or sent back to the supplier. The stock count goes down; damaged / expired / lost show as a loss in
 * Expenses & profit; a return takes its value off what the shop owes that supplier (Supplier dues).
 */
export default function StockOutTab({ shop }) {
  const { t } = useLang();
  const canAdd = shopCan(shop, "stock:add");
  const [list, setList] = useState(null);
  const [sups, setSups] = useState(null); // null = could not load (needs the My products tick)
  const [rates, setRates] = useState({});
  const [recent, setRecent] = useState([]);
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState(null);
  const [qty, setQty] = useState("1");
  const [reason, setReason] = useState("damaged");
  const [rate, setRate] = useState("");
  const [supId, setSupId] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const loadRecent = () =>
    loadStockOuts(shop.id, new Date(Date.now() - 31 * 86400000).toISOString())
      .then(setRecent)
      .catch(() => {});
  useEffect(() => {
    fetchListings(shop.id, { signedIn: true })
      .then(setList)
      .catch((e) => {
        setList([]);
        showAlert(t("Could not load"), e.message);
      });
    loadStockIns(shop.id, new Date(Date.now() - 365 * 86400000).toISOString())
      .then((l) => setRates(latestRates(l)))
      .catch(() => {});
    if (shopCan(shop, "products"))
      loadSuppliers(shop.id)
        .then((l) => setSups(l.filter((x) => x.active !== false)))
        .catch(() => setSups(null));
    loadRecent();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- load once per shop
  }, [shop.id]);

  const sq = q.trim().toLowerCase();
  const matches = useMemo(() => (sq ? (list || []).filter((p) => `${p.name} ${p.nameTa || ""} ${p.code || ""} ${p.barcode || ""}`.toLowerCase().includes(sq.replace(/^#/, ""))).slice(0, 8) : []), [list, sq]);

  const choose = (p) => {
    setPicked(p);
    setQ("");
    setQty("1");
    setNote("");
    setRate(rates[p.id] ? String(rates[p.id]) : "");
  };
  const lookup = () => {
    const p = findByCode(list, q.trim());
    if (p) return choose(p);
    if (matches.length === 1) choose(matches[0]);
  };

  const save = async () => {
    const n = Number(qty);
    if (!(n > 0)) return showAlert(t("How many?"), t("Type how many."));
    const counted = stockOf(picked) !== null;
    if (counted && n > stockOf(picked)) return showAlert(t("Too many"), t("Only {n} in stock.", { n: stockOf(picked) }));
    if (reason === "return" && !supId) return showAlert(t("Choose the supplier"), t("Which supplier are you sending it back to?"));
    const sup = (sups || []).find((x) => x.id === supId);
    setBusy(true);
    try {
      const now = await recordStockOut(
        shop.id,
        { listingId: picked.id, name: picked.name, unit: picked.unit, qty: n, reason, rate: Number(rate) || 0, supplierId: reason === "return" ? supId : "", supplierName: sup?.name || "", note, counted },
        shop.team?.name || "",
      );
      if (counted) setList((l) => l.map((x) => (x.id === picked.id ? { ...x, stockQty: now } : x)));
      setPicked(null);
      loadRecent();
    } catch (e) {
      showAlert(t("Could not save"), e.message);
    } finally {
      setBusy(false);
    }
  };

  if (list === null) return <ActivityIndicator color={COLORS.green} style={{ marginVertical: 30 }} />;
  const stockNow = picked ? stockOf(picked) : null;
  const total = (Number(rate) || 0) * (Number(qty) || 0);
  const lossMonth = recent.filter((r) => r.reason !== "return").reduce((a, r) => a + (Number(r.total) || 0), 0);

  return (
    <View style={{ gap: 12 }}>
      <View style={styles.card}>
        <Text style={styles.h2}>🗑 {t("Stock out")}</Text>
        <Text style={styles.muted}>{t("Damaged, expired or lost items, and goods sent back to a supplier. The stock goes down.")}</Text>
        {canAdd ? (
          <View style={styles.row}>
            <TextInput
              nativeID="out-search"
              value={q}
              onChangeText={setQ}
              onSubmitEditing={lookup}
              placeholder={t("Barcode, code (#MA01) or name")}
              placeholderTextColor="#9AA096"
              autoCapitalize="characters"
              style={[styles.input, { flex: 1 }]}
            />
            <Pressable nativeID="out-find" onPress={lookup} style={styles.btn}>
              <Text style={styles.btnText}>🔍</Text>
            </Pressable>
          </View>
        ) : (
          <Text style={styles.muted}>{t("You can see the list. Taking stock out needs the Add stock tick.")}</Text>
        )}
        {matches.map((p) => (
          <Pressable key={p.id} nativeID={`out-pick-${p.id}`} onPress={() => choose(p)} style={styles.pickRow}>
            <Text style={styles.code}>{showCode(p.code)}</Text>
            <Text style={{ flex: 1 }}>
              {p.emoji || "🛒"} {p.name} <Text style={styles.muted}>{p.unit}</Text>
            </Text>
            <Text style={styles.muted}>{stockOf(p) !== null ? `${t("Stock")}: ${stockOf(p)}` : ""}</Text>
          </Pressable>
        ))}
      </View>

      {picked ? (
        <View style={[styles.card, { borderColor: COLORS.danger }]} nativeID="out-picked">
          <Text style={styles.h3}>
            <Text style={styles.code}>{showCode(picked.code)} </Text>
            {picked.emoji || "🛒"} {picked.name} <Text style={styles.muted}>{picked.unit}</Text>
          </Text>
          <Text style={styles.muted} nativeID="out-now">
            {stockNow !== null ? t("Stock now: {n}", { n: stockNow }) : t("Stock is not counted for this product - only the loss is saved.")}
          </Text>
          <Text style={styles.label}>{t("Why?")}</Text>
          <View style={styles.row}>
            {STOCK_OUT_REASONS.map(([k, l]) => (
              <Pressable key={k} nativeID={`out-r-${k}`} onPress={() => setReason(k)} style={[styles.chip, reason === k && styles.chipOn]}>
                <Text style={[styles.chipText, reason === k && { color: "#fff" }]}>{t(l)}</Text>
              </Pressable>
            ))}
          </View>
          {reason === "return" ? (
            sups === null ? (
              <Text style={styles.warn}>{t("Returning to a supplier needs the My products tick.")}</Text>
            ) : sups.length === 0 ? (
              <Text style={styles.warn}>{t("Add the supplier in Suppliers first.")}</Text>
            ) : (
              <View style={styles.row}>
                {sups.map((x) => (
                  <Pressable key={x.id} nativeID={`out-sup-${x.id}`} onPress={() => setSupId(x.id)} style={[styles.chip, supId === x.id && styles.chipOn]}>
                    <Text style={[styles.chipText, supId === x.id && { color: "#fff" }]}>{x.name}</Text>
                  </Pressable>
                ))}
              </View>
            )
          ) : null}
          <Text style={styles.label}>{t("How many?")}</Text>
          <TextInput nativeID="out-qty" value={qty} onChangeText={(v) => setQty(v.replace(/[^\d.]/g, "").slice(0, 7))} keyboardType="numeric" selectTextOnFocus style={[styles.input, styles.qtyInput]} />
          <Text style={styles.label}>{t("Buy rate ₹ (for one)")}</Text>
          <View style={styles.row}>
            <TextInput nativeID="out-rate" value={rate} onChangeText={(v) => setRate(v.replace(/[^\d.]/g, "").slice(0, 9))} keyboardType="numeric" placeholder="₹" placeholderTextColor="#9AA096" style={[styles.input, { width: 120 }]} />
            <Text style={styles.muted} nativeID="out-total">
              {total > 0 ? `${reason === "return" ? t("Taken off the supplier due") : t("Loss")}: ${rs(total)}` : t("Filled from the last Add stock buy rate.")}
            </Text>
          </View>
          <TextInput nativeID="out-note" value={note} onChangeText={setNote} maxLength={120} placeholder={t("Note (optional)")} placeholderTextColor="#9AA096" style={styles.input} />
          <View style={styles.row}>
            <Pressable nativeID="out-save" disabled={busy} onPress={save} style={[styles.btn, styles.btnDanger, busy && { opacity: 0.6 }]}>
              {busy ? <ActivityIndicator color="#fff" size="small" /> : <Text style={[styles.btnText, { color: "#fff" }]}>➖ {t("Take {n} out of stock", { n: Number(qty) || 0 })}</Text>}
            </Pressable>
            <Pressable onPress={() => setPicked(null)} style={styles.btn}>
              <Text style={styles.btnText}>{t("Cancel")}</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      <View style={styles.card} nativeID="out-recent">
        <Text style={styles.h3}>📋 {t("Last 30 days")}</Text>
        <Text style={styles.muted} nativeID="out-loss">
          {t("Loss (damaged, expired, lost)")}: {rs(lossMonth)}
        </Text>
        {recent.length === 0 ? <Text style={styles.muted}>{t("Nothing taken out yet.")}</Text> : null}
        {recent.slice(0, 50).map((r) => (
          <View key={r.id} style={styles.entry} nativeID={`out-row-${r.id}`}>
            <Text style={{ flex: 1 }}>
              {toDMY(r.day)} · {t(stockOutLabel(r.reason))}
              {r.supplierName ? ` (${r.supplierName})` : ""} · {r.name} × {r.qty}
              {r.note ? ` · ${r.note}` : ""}
            </Text>
            <Text style={{ fontWeight: "800" }}>{rs(r.total)}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: COLORS.white, borderRadius: 14, borderWidth: 1.5, borderColor: COLORS.border, padding: 14, gap: 8 },
  h2: { fontSize: 18, fontWeight: "900", color: COLORS.text },
  h3: { fontSize: 16, fontWeight: "800", color: COLORS.text },
  muted: { color: COLORS.muted, fontSize: 13 },
  warn: { color: COLORS.danger, fontWeight: "700" },
  label: { fontWeight: "800", color: COLORS.text, marginTop: 4 },
  row: { flexDirection: "row", gap: 8, alignItems: "center", flexWrap: "wrap" },
  input: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, backgroundColor: "#fff", color: COLORS.text, fontSize: 15, minWidth: 0 },
  qtyInput: { width: 90, textAlign: "center", fontWeight: "900", fontSize: 18 },
  btn: { borderWidth: 1.5, borderColor: COLORS.green, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10, alignItems: "center", justifyContent: "center" },
  btnDanger: { backgroundColor: COLORS.danger, borderColor: COLORS.danger },
  btnText: { color: COLORS.green, fontWeight: "800" },
  pickRow: { flexDirection: "row", gap: 10, alignItems: "center", paddingVertical: 9, borderTopWidth: 1, borderTopColor: COLORS.border },
  code: { color: COLORS.terracotta, fontWeight: "900", minWidth: 52 },
  chip: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 18, paddingHorizontal: 12, paddingVertical: 7 },
  chipOn: { backgroundColor: COLORS.green, borderColor: COLORS.green },
  chipText: { fontWeight: "800", color: COLORS.text },
  entry: { flexDirection: "row", gap: 8, alignItems: "center", paddingVertical: 7, borderTopWidth: 1, borderTopColor: COLORS.border },
});
