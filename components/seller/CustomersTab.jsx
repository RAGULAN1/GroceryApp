import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { COLORS } from "../../constants/store";
import { fetchBills } from "../../lib/bills";
import { loadAllPoints, loyaltyOn } from "../../lib/counterLoyalty";
import { useLang } from "../../lib/i18n";
import { whatsappLink } from "../../lib/orderText";
import { formatPrice } from "../../lib/price";

const rs = (v) => formatPrice(Math.round(Number(v) * 100) / 100);
const dmy = (iso) => (iso ? new Date(iso).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "");
const PERIODS = [30, 90, 365];

/** Counter customers from bills that have a 10-digit mobile: bills, total, last visit (most bought first). */
export function customersOf(bills) {
  const by = {};
  for (const b of bills) {
    if (b.status === "void") continue;
    const m = String(b.customerPhone || "").replace(/\D/g, "").slice(-10);
    if (!/^[6-9]\d{9}$/.test(m)) continue;
    const c = (by[m] ||= { phone: m, name: "", bills: 0, total: 0, last: "" });
    c.bills += 1;
    c.total += Number(b.total) || 0;
    if (String(b.createdAt) > c.last) {
      c.last = String(b.createdAt);
      if (String(b.customerName || "").trim()) c.name = String(b.customerName).trim();
    } else if (!c.name && String(b.customerName || "").trim()) c.name = String(b.customerName).trim();
  }
  return Object.values(by).sort((a, b) => b.total - a.total || b.last.localeCompare(a.last));
}

/**
 * Shop screen -> Reports -> 👥 Counter customers ("Sales & bills" or "Counter billing" tick): regular
 * walk-in customers from the counter bills (only bills with the customer's mobile), and a WhatsApp offer
 * sent one by one from the shop's own phone (free - no bulk sending).
 */
export default function CustomersTab({ shop }) {
  const { t } = useLang();
  const [days, setDays] = useState(90);
  const [bills, setBills] = useState(null);
  const [failed, setFailed] = useState(false);
  const [q, setQ] = useState("");
  const [msg, setMsg] = useState("");
  const [sent, setSent] = useState({});
  const [points, setPoints] = useState({}); // mobile -> loyalty points
  useEffect(() => {
    if (loyaltyOn(shop)) loadAllPoints(shop.id).then(setPoints, () => {});
  }, [shop]);

  useEffect(() => {
    setBills(null);
    setFailed(false);
    fetchBills(shop.id, new Date(Date.now() - days * 86400000).toISOString())
      .then(setBills)
      .catch(() => {
        setFailed(true);
        setBills([]);
      });
  }, [shop.id, days]);

  const all = useMemo(() => customersOf(bills || []), [bills]);
  const sq = q.trim().toLowerCase();
  const list = sq ? all.filter((c) => c.phone.includes(sq) || c.name.toLowerCase().includes(sq)) : all;
  const text = msg.trim() ? `${shop.shopName}: ${msg.trim()}` : "";

  return (
    <View style={{ gap: 12 }}>
      <View style={styles.card}>
        <Text style={styles.h2}>👥 {t("Counter customers")}</Text>
        <Text style={styles.muted}>{t("Customers whose mobile number is on a counter bill. Type the mobile in Counter billing to see them here.")}</Text>
        <View style={styles.row}>
          {PERIODS.map((d) => (
            <Pressable key={d} nativeID={`cust-d${d}`} onPress={() => setDays(d)} style={[styles.chip, days === d && styles.chipOn]}>
              <Text style={[styles.chipText, days === d && { color: "#fff" }]}>{t("Last {n} days", { n: d })}</Text>
            </Pressable>
          ))}
        </View>
        {bills ? (
          <Text style={styles.big} nativeID="cust-count">
            {t("{n} customers", { n: all.length })} · {rs(all.reduce((a, c) => a + c.total, 0))}
          </Text>
        ) : null}
        {failed ? <Text style={styles.warn}>⚠️ {t("Could not load. Please check the internet and open this page again.")}</Text> : null}
        {bills && bills.length >= 1000 ? <Text style={styles.muted}>{t("Only the latest 1000 bills are counted. Choose a shorter time.")}</Text> : null}
      </View>

      <View style={styles.card} nativeID="cust-offer">
        <Text style={styles.h3}>💬 {t("WhatsApp offer")}</Text>
        <TextInput
          nativeID="cust-msg"
          value={msg}
          onChangeText={setMsg}
          maxLength={500}
          multiline
          placeholder={t("Type the offer, e.g. 10% off on all oils this Sunday")}
          placeholderTextColor="#9AA096"
          style={[styles.input, { minHeight: 70, textAlignVertical: "top" }]}
        />
        <Text style={styles.muted}>{t("Tap 💬 next to a customer - WhatsApp opens with this message. Send only to customers who agreed to get offers.")}</Text>
      </View>

      <View style={styles.card} nativeID="cust-list">
        <TextInput nativeID="cust-search" value={q} onChangeText={setQ} placeholder={t("Search name or mobile")} placeholderTextColor="#9AA096" style={styles.input} />
        {bills === null ? <ActivityIndicator color={COLORS.green} /> : null}
        {bills && list.length === 0 ? <Text style={styles.muted}>{t("No customers yet.")}</Text> : null}
        {list.slice(0, 300).map((c) => (
          <View key={c.phone} style={styles.entry} nativeID={`cust-${c.phone}`}>
            <View style={{ flex: 1 }}>
              <Text style={styles.name}>{c.name || t("No name")} · {c.phone}</Text>
              <Text style={styles.muted}>
                {t("{n} bills", { n: c.bills })} · {rs(c.total)} · {t("Last visit")}: {dmy(c.last)}
                {points[c.phone] ? ` · ⭐ ${t("{n} points", { n: points[c.phone] })}` : ""}
              </Text>
            </View>
            <Pressable
              nativeID={`cust-wa-${c.phone}`}
              disabled={!text}
              onPress={() => {
                setSent((x) => ({ ...x, [c.phone]: true }));
                Linking.openURL(whatsappLink(text, c.phone));
              }}
              style={[styles.btn, !text && { opacity: 0.4 }]}
            >
              <Text style={styles.btnText}>{sent[c.phone] ? "✓" : "💬"}</Text>
            </Pressable>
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
  big: { fontSize: 18, fontWeight: "900", color: COLORS.green },
  muted: { color: COLORS.muted, fontSize: 13 },
  warn: { color: COLORS.danger, fontWeight: "700" },
  name: { fontWeight: "800", color: COLORS.text },
  row: { flexDirection: "row", gap: 8, alignItems: "center", flexWrap: "wrap" },
  input: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, backgroundColor: "#fff", color: COLORS.text, fontSize: 15, minWidth: 0 },
  btn: { borderWidth: 1.5, borderColor: COLORS.green, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 8, alignItems: "center", justifyContent: "center" },
  btnText: { color: COLORS.green, fontWeight: "800" },
  chip: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 18, paddingHorizontal: 12, paddingVertical: 7 },
  chipOn: { backgroundColor: COLORS.green, borderColor: COLORS.green },
  chipText: { fontWeight: "800", color: COLORS.text },
  entry: { flexDirection: "row", gap: 8, alignItems: "center", paddingVertical: 8, borderTopWidth: 1, borderTopColor: COLORS.border },
});
