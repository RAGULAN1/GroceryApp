import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { showAlert } from "../../lib/alert";
import { STATUS, eventLabel, fetchFunctionOrders, quoteMessage, updateFunctionOrder } from "../../lib/functionOrders";
import { daysLeft } from "../../lib/expiry";
import { whatsappLink } from "../../lib/orderText";
import { FChip, FRow, FilterPanel } from "./AdminFilters";

const GREEN = "#1A2E1A";
const SITE = "https://kadaiveedhistore.com";
const showDate = (d) => (d ? d.split("-").reverse().join("-") : "");

/**
 * Admin -> 📝 Lists -> 🎉 Function orders (PLAN.md Phase 2): bulk orders for weddings / temple functions.
 * Type the total price and the advance, send it on WhatsApp; when the UPI advance comes, mark it received.
 */
export default function FunctionOrdersPanel({ canEdit = true }) {
  const [list, setList] = useState(null);
  const [error, setError] = useState("");
  const [show, setShow] = useState("open");
  const [edit, setEdit] = useState({});
  const [busy, setBusy] = useState("");
  const load = useCallback(async () => {
    try {
      setError("");
      setList(await fetchFunctionOrders());
    } catch (e) {
      setError(e.message);
      setList([]);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  if (list === null) return <ActivityIndicator color={GREEN} style={{ marginTop: 20 }} />;

  const open = (o) => o.status !== "delivered" && o.status !== "cancelled";
  const shown = list.filter((o) => (show === "open" ? open(o) : show === "all" ? true : !open(o))).sort((a, b) => (show === "open" ? a.eventDate.localeCompare(b.eventDate) : 0));
  const val = (o, k) => edit[o.id]?.[k] ?? (k === "ownerNote" ? o.ownerNote : o[k] ? String(o[k]) : "");
  const setVal = (o, k, v) => setEdit((e) => ({ ...e, [o.id]: { ...e[o.id], [k]: v } }));

  const save = async (o, changes, then) => {
    setBusy(o.id);
    try {
      await updateFunctionOrder(o.path, changes);
      const next = { ...o, ...changes };
      setList((l) => l.map((x) => (x.id === o.id ? next : x)));
      setEdit((e) => ({ ...e, [o.id]: undefined }));
      then?.(next);
    } catch (e) {
      showAlert("Could not save", e.message);
    } finally {
      setBusy("");
    }
  };
  const sendQuote = (o) => {
    const total = Math.round(Number(val(o, "quoteTotal")) || 0);
    const advance = Math.round(Number(val(o, "advance")) || 0);
    if (!(total > 0) || !(advance > 0) || advance > total) return showAlert("Check the price", "Type the total and the advance (advance not more than the total).");
    save(o, { quoteTotal: total, advance, ownerNote: val(o, "ownerNote").trim(), status: "quoted", quotedAt: new Date().toISOString() }, (next) =>
      Linking.openURL(whatsappLink(quoteMessage(next, "Kadai Veedhi", SITE), next.phone)),
    );
  };

  return (
    <View style={{ gap: 12, marginTop: 8 }} nativeID="function-orders">
      <View style={styles.head}>
        <Text style={styles.title}>🎉 Function / bulk orders</Text>
        <Pressable onPress={load} style={styles.btn}>
          <Text style={styles.btnText}>↻ Refresh</Text>
        </Pressable>
      </View>
      <Text style={styles.help}>Weddings, temple functions, parties. Type the total and the advance → Send price on WhatsApp. When the UPI advance comes, tap ✅ Advance received.</Text>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <FilterPanel>
        <FRow label="Show:">
          {[
            ["open", `Open (${list.filter(open).length})`],
            ["closed", "Done / cancelled"],
            ["all", `All (${list.length})`],
          ].map(([k, l]) => (
            <FChip key={k} label={l} active={show === k} onPress={() => setShow(k)} />
          ))}
        </FRow>
      </FilterPanel>
      {shown.length === 0 ? <Text style={styles.help}>No function orders here.</Text> : null}
      {shown.map((o) => {
        const left = daysLeft(o.eventDate);
        return (
          <View key={o.id} style={styles.card} nativeID={`fnadmin-${o.id}`}>
            <View style={styles.head}>
              <Text style={styles.name}>
                {eventLabel(o.event, false)} · {showDate(o.eventDate)}
                {left !== null && left >= 0 && open(o) ? <Text style={[styles.small, left <= 3 && { color: "#B3261E", fontWeight: "800" }]}> ({left === 0 ? "today" : `in ${left} days`})</Text> : null}
              </Text>
              <Text style={styles.status}>{(STATUS[o.status] || STATUS.new)[0]}</Text>
            </View>
            <Text style={styles.small}>
              {o.name} · {o.phone}
              {o.people ? ` · ${o.people} people` : ""}
            </Text>
            <Text style={styles.items}>{o.items}</Text>
            {o.address ? <Text style={styles.small}>📍 {o.address}</Text> : null}
            {canEdit && (o.status === "new" || o.status === "quoted") ? (
              <View style={styles.row}>
                <Text style={styles.small}>Total ₹</Text>
                <TextInput nativeID={`fn-total-${o.id}`} value={val(o, "quoteTotal")} onChangeText={(v) => setVal(o, "quoteTotal", v.replace(/\D/g, ""))} keyboardType="number-pad" style={styles.input} />
                <Text style={styles.small}>Advance ₹</Text>
                <TextInput
                  nativeID={`fn-adv-${o.id}`}
                  value={val(o, "advance")}
                  onChangeText={(v) => setVal(o, "advance", v.replace(/\D/g, ""))}
                  placeholder={val(o, "quoteTotal") ? String(Math.round((Number(val(o, "quoteTotal")) * 0.3) / 10) * 10) : ""}
                  keyboardType="number-pad"
                  style={styles.input}
                />
                <Pressable onPress={() => setVal(o, "advance", String(Math.round((Number(val(o, "quoteTotal")) * 0.3) / 10) * 10))}>
                  <Text style={styles.link}>30%</Text>
                </Pressable>
              </View>
            ) : null}
            {canEdit && (o.status === "new" || o.status === "quoted") ? (
              <TextInput value={val(o, "ownerNote")} onChangeText={(v) => setVal(o, "ownerNote", v)} placeholder="Note for the customer (optional) e.g. delivery the day before" placeholderTextColor="#999" style={[styles.input, { width: "100%", textAlign: "left" }]} />
            ) : null}
            <View style={styles.row}>
              {canEdit && (o.status === "new" || o.status === "quoted") ? (
                <Pressable nativeID={`fn-quote-${o.id}`} disabled={busy === o.id} onPress={() => sendQuote(o)} style={styles.green}>
                  <Text style={styles.greenText}>💬 {o.status === "quoted" ? "Send price again" : "Send price on WhatsApp"}</Text>
                </Pressable>
              ) : null}
              {canEdit && o.status === "quoted" ? (
                <Pressable nativeID={`fn-paid-${o.id}`} disabled={busy === o.id} onPress={() => save(o, { status: "advancePaid", advancePaidAt: new Date().toISOString() })} style={styles.solid}>
                  <Text style={styles.greenText}>✅ Advance received ₹{o.advance}</Text>
                </Pressable>
              ) : null}
              {canEdit && o.status === "advancePaid" ? (
                <Pressable nativeID={`fn-done-${o.id}`} disabled={busy === o.id} onPress={() => save(o, { status: "delivered", deliveredAt: new Date().toISOString() })} style={styles.solid}>
                  <Text style={styles.greenText}>📦 Delivered (balance ₹{o.quoteTotal - o.advance})</Text>
                </Pressable>
              ) : null}
              {canEdit && open(o) ? (
                <Pressable
                  onPress={() =>
                    showAlert("Cancel this function order?", "", [
                      { text: "No", style: "cancel" },
                      { text: "Cancel order", onPress: () => save(o, { status: "cancelled" }) },
                    ])
                  }
                  style={styles.btn}
                >
                  <Text style={styles.btnText}>✕ Cancel</Text>
                </Pressable>
              ) : null}
              <Pressable onPress={() => Linking.openURL(`tel:${o.phone}`)} style={styles.btn}>
                <Text style={styles.btnText}>📞 Call</Text>
              </Pressable>
            </View>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" },
  title: { fontSize: 18, fontWeight: "800", color: GREEN },
  help: { color: "#666", fontSize: 13 },
  error: { color: "#B3261E" },
  card: { backgroundColor: "#fff", borderRadius: 12, padding: 12, gap: 6, borderWidth: 1, borderColor: "#eee" },
  name: { fontWeight: "800", color: "#222", fontSize: 15, flex: 1 },
  status: { fontWeight: "700", color: GREEN, fontSize: 12 },
  small: { color: "#666", fontSize: 12 },
  items: { color: "#222", backgroundColor: "#FAFAF5", borderRadius: 8, padding: 8 },
  row: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  input: { width: 90, borderWidth: 1, borderColor: "#ddd", borderRadius: 8, paddingHorizontal: 8, paddingVertical: 6, color: "#222", textAlign: "center" },
  link: { color: GREEN, fontWeight: "800", textDecorationLine: "underline" },
  btn: { borderWidth: 1, borderColor: GREEN, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 7 },
  btnText: { color: GREEN, fontWeight: "700" },
  green: { backgroundColor: "#1FA855", borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8 },
  solid: { backgroundColor: GREEN, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8 },
  greenText: { color: "#fff", fontWeight: "800" },
});
