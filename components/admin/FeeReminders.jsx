import { useState } from "react";
import { Linking, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { SITE_URL } from "../../constants/store";
import { gstinNow } from "../../lib/gstMode";
import { niceDate, planState } from "../../lib/shops";
import { useStoreSettings } from "../../lib/storeSettings";
import { feeTax } from "../../lib/feeInvoices";
import { validUpiId } from "../../lib/upi";
import { whatsappLink } from "../../lib/orderText";

const GREEN = "#1A2E1A";
const SENT_KEY = "kv_fee_reminders"; // { shopId: "YYYY-MM-DD" } - this browser only
const rs = (v) => `₹${(Math.round((Number(v) || 0) * 100) / 100).toLocaleString("en-IN")}`;
const today = () => new Date().toLocaleDateString("en-CA");
const readSent = () => {
  if (Platform.OS !== "web" || typeof localStorage === "undefined") return {};
  try {
    return JSON.parse(localStorage.getItem(SENT_KEY) || "{}") || {};
  } catch {
    return {};
  }
};

/** Amount the shop pays for 1 month: the pack fee, + 18% GST when Kadai Veedhi has a GSTIN (prices are before GST). */
export function feeDue(shop, kv = {}) {
  const p = planState(shop);
  if (!p.plan?.fee) return null;
  if (!kv.gstin) return { fee: p.plan.fee, gst: 0, total: p.plan.fee };
  const t = feeTax(p.plan.fee, gstinNow(shop), kv.gstin);
  return { fee: t.taxable, gst: t.total - t.taxable, total: t.total };
}

/** The WhatsApp text (English + Tamil) for one shop whose fee is due, or whose trial / pack needs choosing. */
export function reminderText(shop, kv = {}) {
  const p = planState(shop);
  const name = shop.shopName || "";
  if (p.state === "none" || p.state === "trial-over") {
    const head = p.state === "trial-over" ? `Your 30-day free trial ended on ${niceDate(p.till)}.` : "Please choose your Kadai Veedhi pack.";
    return [
      `🏪 ${name} - Kadai Veedhi`,
      head,
      "Billing Pack ₹499 a month (₹4,999 a year) · Full Pack ₹999 a month (₹9,999 a year)" + (kv.gstin ? " + 18% GST" : ""),
      "Reply with the pack you want. Thank you!",
      "",
      p.state === "trial-over" ? `உங்கள் 30 நாள் இலவச சோதனை ${niceDate(p.till)} அன்று முடிந்தது.` : "உங்கள் கடை வீதி திட்டத்தைத் தேர்ந்தெடுக்கவும்.",
      "பில்லிங் திட்டம் மாதம் ₹499 · முழு திட்டம் மாதம் ₹999. எந்தத் திட்டம் வேண்டும் என்று பதில் அனுப்பவும். நன்றி!",
    ].join("\n");
  }
  const due = feeDue(shop, kv);
  if (!due) return "";
  const amount = due.gst ? `${rs(due.fee)} + GST 18% ${rs(due.gst)} = ${rs(due.total)}` : rs(due.total);
  const payLink = validUpiId(kv.upiId) ? `${SITE_URL}/pay?am=${due.total}&note=${encodeURIComponent(`${p.plan.label} ${name}`.slice(0, 40))}` : "";
  return [
    `🏪 ${name} - Kadai Veedhi ${p.plan.label} fee`,
    `Amount for 1 month: ${amount}`,
    p.till ? `Paid till ${niceDate(p.till)} - payment is due now.` : "Payment is due now.",
    payLink ? `💳 Pay by UPI: ${payLink}` : "",
    "After paying, please send the screenshot here. Thank you!",
    "",
    `கடை வீதி ${p.plan.label} மாதக் கட்டணம் ${rs(due.total)} செலுத்த வேண்டும்.`,
    payLink ? "மேலே உள்ள லிங்க் மூலம் UPI-ல் செலுத்தி, ஸ்கிரீன்ஷாட் அனுப்பவும். நன்றி!" : "செலுத்திய பின் ஸ்கிரீன்ஷாட் அனுப்பவும். நன்றி!",
  ]
    .filter((l, i, a) => l || a[i - 1])
    .join("\n");
}

/** Admin -> Shops -> 💰 Plan payment pending: one-tap WhatsApp reminder to each shop, with the amount and a UPI pay link. */
export default function FeeReminders({ shops }) {
  const kv = useStoreSettings();
  const [sent, setSent] = useState(readSent);
  const due = shops.filter((x) => x.status === "approved" && reminderText(x, kv));
  if (!due.length) return null;
  const send = (x) => {
    Linking.openURL(whatsappLink(reminderText(x, kv), x.mobile));
    const next = { ...sent, [x.id]: today() };
    setSent(next);
    if (Platform.OS === "web" && typeof localStorage !== "undefined") localStorage.setItem(SENT_KEY, JSON.stringify(next));
  };
  return (
    <View nativeID="fee-rem" style={styles.box}>
      <Text style={styles.title}>📲 Send fee reminders ({due.length})</Text>
      <Text style={styles.small}>
        One WhatsApp message per shop, in English and Tamil, with the amount{kv.gstin ? " (fee + 18% GST)" : ""}
        {validUpiId(kv.upiId) ? " and your UPI pay link" : ". Add your UPI ID in Admin → Settings to send a pay link too"}. When they pay, tap 💰 Paid 1 month or make a 🧾 Fee invoice.
      </Text>
      {due.map((x) => {
        const p = planState(x);
        const d = feeDue(x, kv);
        const when = sent[x.id];
        return (
          <View key={x.id} nativeID={`fee-rem-${x.id}`} style={styles.row}>
            <View style={{ flex: 1 }}>
              <Text style={styles.name}>{x.shopName}</Text>
              <Text style={styles.small}>
                {d ? `${p.plan.label} · ${rs(d.total)} due` : p.state === "trial-over" ? `Trial over ${niceDate(p.till)} · choose a pack` : "No pack yet"}
                {when ? ` · ✓ sent ${when === today() ? "today" : niceDate(when)}` : ""}
              </Text>
            </View>
            <Pressable nativeID={`fee-rem-send-${x.id}`} onPress={() => send(x)} style={[styles.btn, when === today() && styles.btnDone]}>
              <Text style={[styles.btnText, when === today() && { color: GREEN }]}>{when === today() ? "Send again" : "💬 Remind"}</Text>
            </Pressable>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { padding: 12, borderRadius: 10, borderWidth: 1, borderColor: "#E8D9A8", backgroundColor: "#FFF9E8", gap: 6, marginBottom: 10 },
  title: { fontWeight: "800", color: GREEN, fontSize: 15 },
  small: { fontSize: 12, color: "#555" },
  row: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 6, borderTopWidth: 1, borderTopColor: "#F0E6C8" },
  name: { fontWeight: "700", color: GREEN },
  btn: { backgroundColor: "#25D366", borderRadius: 8, paddingHorizontal: 12, paddingVertical: 7 },
  btnDone: { backgroundColor: "#fff", borderWidth: 1, borderColor: "#ccc" },
  btnText: { color: "#fff", fontWeight: "700", fontSize: 13 },
});

const FEE_STEPS = [
  "A new shop is free for 30 days (Trial). After that it shows here.",
  "Tap 💬 Remind: the shop gets a WhatsApp message with the amount and your UPI pay link.",
  "When they pay: open the shop → 🧾 Fee invoice → Save & print. It also marks them paid. (Or tap 💰 Paid 1 month without an invoice.)",
  "Send the invoice PDF to the shop on WhatsApp. Invoices are never changed - a wrong one stays; make a new one.",
  "Not paying? ⋮ → Make inactive. Nothing is blocked by itself.",
];

/** Admin -> Shops -> 💰 Plan payment pending: how collecting pack fees works. */
export function FeeHelp() {
  const [open, setOpen] = useState(false);
  return (
    <View nativeID="fee-help" style={[styles.box, { backgroundColor: "#F3F7F0", borderColor: "#D5E3CF" }]}>
      <Pressable nativeID="fee-help-open" onPress={() => setOpen(!open)}>
        <Text style={styles.title}>❓ How pack fees work {open ? "▴" : "▾"}</Text>
      </Pressable>
      {open ? FEE_STEPS.map((s, i) => <Text key={i} style={styles.small}>{`${i + 1}. ${s}`}</Text>) : null}
    </View>
  );
}
