import { useRouter } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useLang } from "../../lib/i18n";
import { SHOP_PLANS, niceDate, planState } from "../../lib/shops";

/**
 * Shop screen: the shop's pack and monthly payment (set by Kadai Veedhi in Admin -> Shops).
 * Trial over / this month not paid -> a red note on every page (nothing is blocked by itself - Kadai Veedhi decides).
 * full (Dashboard): also shows the normal line, e.g. "🎁 Free trial: 12 days left".
 * No pack chosen yet is Kadai Veedhi's job, so the shop sees nothing for it.
 */
export default function PlanNotice({ shop, full = false }) {
  const { t } = useLang();
  const router = useRouter();
  const p = planState(shop);
  if (p.state === "none") return null;
  const packs = Object.values(SHOP_PLANS)
    .filter((x) => x.fee)
    .map((x) => `${t(x.label)} ₹${x.fee}`)
    .join(" · ");
  let text = "";
  if (p.state === "trial-over") text = `⚠️ ${t("Your free trial ended on")} ${niceDate(p.till)}. ${t("Please choose a pack and pay Kadai Veedhi.")} (${packs} / ${t("month")})`;
  else if (p.state === "unpaid")
    text = `⚠️ ${t("Your monthly payment is due")}: ${t(p.plan.label)} ₹${p.plan.fee} / ${t("month")}.${p.till ? ` (${t("Paid till")} ${niceDate(p.till)})` : ""} ${t("Please pay Kadai Veedhi (cash or UPI).")}`;
  else if (!full) return null;
  else if (p.state === "trial") text = `🎁 ${t("Free trial")}: ${p.daysLeft} ${t("days left")} (${niceDate(p.till)})`;
  else text = `✓ ${t(p.plan.label)} ₹${p.plan.fee} / ${t("month")} · ${t("Paid till")} ${niceDate(p.till)}`;
  return (
    <View nativeID="plan-notice" style={[styles.box, p.due ? styles.due : p.state === "trial" && p.daysLeft <= 5 ? styles.soon : styles.ok]}>
      <Text style={[styles.text, p.due && { color: "#B3261E" }]}>{text}</Text>
      {p.due ? (
        <Pressable nativeID="plan-notice-contact" onPress={() => router.push("/contact")} style={styles.btn}>
          <Text style={styles.btnText}>{t("Contact Kadai Veedhi")}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderRadius: 10, borderWidth: 1, padding: 10, gap: 8, marginBottom: 10, flexDirection: "row", flexWrap: "wrap", alignItems: "center" },
  due: { backgroundColor: "#FDF0EF", borderColor: "#F2B8B5" },
  soon: { backgroundColor: "#FFF8E1", borderColor: "#FFE08A" },
  ok: { backgroundColor: "#EEF6EE", borderColor: "#CFE3CF" },
  text: { flex: 1, minWidth: 200, fontSize: 14, fontWeight: "700", color: "#1A2E1A", lineHeight: 20 },
  btn: { borderRadius: 8, borderWidth: 1, borderColor: "#B3261E", paddingHorizontal: 12, paddingVertical: 7, backgroundColor: "#fff" },
  btnText: { fontSize: 13, fontWeight: "800", color: "#B3261E" },
});
