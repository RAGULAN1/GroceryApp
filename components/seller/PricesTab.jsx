import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { COLORS } from "../../constants/store";
import { useLang } from "../../lib/i18n";
import { showAlert } from "../../lib/alert";
import { showCode } from "../../lib/productCodes";
import { fetchListings } from "../../lib/shops";
import { changePrices, loadPriceLog } from "../../lib/shopBooks";
import { formatPrice } from "../../lib/price";

const rs = (v) => formatPrice(Math.round(Number(v) * 100) / 100);
const when = (iso) => new Date(iso).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "numeric", minute: "2-digit" });

/**
 * Shop screen -> ⚡ Today's prices ("My products - Edit"): change many prices at once (daily rice, oil, dal
 * rates). Type the new prices, then Save - the old prices are kept in "Price changes".
 */
export default function PricesTab({ shop }) {
  const { t } = useLang();
  const [list, setList] = useState(null);
  const [log, setLog] = useState([]);
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");
  const [edit, setEdit] = useState({}); // listingId -> new price text
  const [busy, setBusy] = useState(false);

  const loadLog = () =>
    loadPriceLog(shop.id, new Date(Date.now() - 30 * 86400000).toISOString())
      .then(setLog)
      .catch(() => {});
  useEffect(() => {
    fetchListings(shop.id, { signedIn: true })
      .then((l) => setList(l.filter((x) => x.active !== false).sort((a, b) => String(a.category).localeCompare(String(b.category)) || String(a.name).localeCompare(String(b.name)))))
      .catch((e) => {
        setList([]);
        showAlert(t("Could not load"), e.message);
      });
    loadLog();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- load once per shop
  }, [shop.id]);

  const cats = useMemo(() => [...new Set((list || []).map((p) => p.category || "Other"))], [list]);
  const sq = q.trim().toLowerCase().replace(/^#/, "");
  const shown = (list || []).filter((p) => (!cat || (p.category || "Other") === cat) && (!sq || `${p.name} ${p.nameTa || ""} ${p.code || ""}`.toLowerCase().includes(sq))).slice(0, 300);
  const changed = (list || []).filter((p) => edit[p.id] !== undefined && edit[p.id] !== "" && Number(edit[p.id]) !== Number(p.price));

  const save = async () => {
    if (!changed.length) return;
    if (changed.some((p) => !(Number(edit[p.id]) > 0))) return showAlert(t("Check the prices"), t("A price must be more than ₹0."));
    setBusy(true);
    try {
      await changePrices(shop.id, changed.map((p) => ({ listing: p, price: Number(edit[p.id]) })), shop.team?.name || "");
      const done = Object.fromEntries(changed.map((p) => [p.id, String(Math.round(Number(edit[p.id]) * 100) / 100)]));
      setList((l) => l.map((p) => (done[p.id] ? { ...p, price: done[p.id] } : p)));
      setEdit({});
      showAlert(t("Saved"), t("{n} prices changed.", { n: changed.length }));
      loadLog();
    } catch (e) {
      showAlert(t("Could not save"), e.message);
    } finally {
      setBusy(false);
    }
  };

  if (list === null) return <ActivityIndicator color={COLORS.green} style={{ marginVertical: 30 }} />;
  return (
    <View style={{ gap: 12 }}>
      <View style={styles.card}>
        <Text style={styles.h2}>⚡ {t("Today's prices")}</Text>
        <Text style={styles.muted}>{t("Type the new prices, then tap Save. The old prices are kept below.")}</Text>
        <TextInput nativeID="pr-search" value={q} onChangeText={setQ} placeholder={t("Search my products")} placeholderTextColor="#9AA096" style={styles.input} />
        <View style={styles.row}>
          {["", ...cats].map((c) => (
            <Pressable key={c || "all"} nativeID={`pr-cat-${c || "all"}`} onPress={() => setCat(c)} style={[styles.chip, cat === c && styles.chipOn]}>
              <Text style={[styles.chipText, cat === c && { color: "#fff" }]}>{c ? t(c) : t("All")}</Text>
            </Pressable>
          ))}
        </View>
      </View>

      <View style={styles.card} nativeID="pr-list">
        {shown.length === 0 ? <Text style={styles.muted}>{t("No products found.")}</Text> : null}
        {shown.map((p) => {
          const v = edit[p.id];
          const isChanged = v !== undefined && v !== "" && Number(v) !== Number(p.price);
          const overMrp = isChanged && Number(p.mrp) > 0 && Number(v) > Number(p.mrp);
          return (
            <View key={p.id} style={[styles.pickRow, isChanged && { backgroundColor: "#FFF8E1" }]} nativeID={`pr-row-${p.id}`}>
              <Text style={styles.code}>{showCode(p.code)}</Text>
              <View style={{ flex: 1 }}>
                <Text>
                  {p.emoji || "🛒"} {p.name} <Text style={styles.muted}>{p.unit}</Text>
                </Text>
                <Text style={styles.muted}>
                  {t("Now")} {rs(p.price)}
                  {Number(p.mrp) > 0 ? ` · MRP ${rs(p.mrp)}` : ""}
                  {overMrp ? <Text style={{ color: COLORS.danger, fontWeight: "800" }}> · {t("More than MRP")}</Text> : null}
                </Text>
              </View>
              <TextInput
                nativeID={`pr-new-${p.id}`}
                value={v ?? ""}
                onChangeText={(x) => setEdit((e) => ({ ...e, [p.id]: x.replace(/[^\d.]/g, "").slice(0, 9) }))}
                keyboardType="numeric"
                placeholder={String(Number(p.price) || "")}
                placeholderTextColor="#B0B5AC"
                style={[styles.input, { width: 100, textAlign: "right" }]}
              />
            </View>
          );
        })}
      </View>

      <View style={[styles.card, styles.sticky]}>
        <View style={styles.row}>
          <Pressable nativeID="pr-save" disabled={busy || !changed.length} onPress={save} style={[styles.btn, styles.btnSolid, (busy || !changed.length) && { opacity: 0.5 }]}>
            {busy ? <ActivityIndicator color="#fff" size="small" /> : <Text style={[styles.btnText, { color: "#fff" }]}>💾 {t("Save {n} prices", { n: changed.length })}</Text>}
          </Pressable>
          {changed.length ? (
            <Pressable nativeID="pr-undo" onPress={() => setEdit({})} style={styles.btn}>
              <Text style={styles.btnText}>{t("Cancel")}</Text>
            </Pressable>
          ) : null}
        </View>
      </View>

      <View style={styles.card} nativeID="pr-log">
        <Text style={styles.h3}>🕘 {t("Price changes (last 30 days)")}</Text>
        {log.length === 0 ? <Text style={styles.muted}>{t("No price changes yet.")}</Text> : null}
        {log.slice(0, 100).map((x) => (
          <View key={x.id} style={styles.entry}>
            <Text style={{ flex: 1 }}>
              {when(x.at)} · {x.name} <Text style={styles.muted}>{x.unit}</Text>
              {x.by ? <Text style={styles.muted}> · {x.by}</Text> : null}
            </Text>
            <Text style={{ fontWeight: "800", color: Number(x.new) > Number(x.old) ? COLORS.danger : COLORS.green }}>
              {rs(x.old)} → {rs(x.new)}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: COLORS.white, borderRadius: 14, borderWidth: 1.5, borderColor: COLORS.border, padding: 14, gap: 8 },
  sticky: { position: "sticky", bottom: 8, zIndex: 5 },
  h2: { fontSize: 18, fontWeight: "900", color: COLORS.text },
  h3: { fontSize: 16, fontWeight: "800", color: COLORS.text },
  muted: { color: COLORS.muted, fontSize: 13 },
  row: { flexDirection: "row", gap: 8, alignItems: "center", flexWrap: "wrap" },
  input: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, backgroundColor: "#fff", color: COLORS.text, fontSize: 15, minWidth: 0 },
  btn: { borderWidth: 1.5, borderColor: COLORS.green, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10, alignItems: "center", justifyContent: "center" },
  btnSolid: { backgroundColor: COLORS.green },
  btnText: { color: COLORS.green, fontWeight: "800" },
  pickRow: { flexDirection: "row", gap: 8, alignItems: "center", paddingVertical: 8, paddingHorizontal: 4, borderTopWidth: 1, borderTopColor: COLORS.border },
  code: { color: COLORS.terracotta, fontWeight: "900", minWidth: 52 },
  chip: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 18, paddingHorizontal: 12, paddingVertical: 7 },
  chipOn: { backgroundColor: COLORS.green, borderColor: COLORS.green },
  chipText: { fontWeight: "800", color: COLORS.text },
  entry: { flexDirection: "row", gap: 8, alignItems: "center", paddingVertical: 7, borderTopWidth: 1, borderTopColor: COLORS.border },
});
