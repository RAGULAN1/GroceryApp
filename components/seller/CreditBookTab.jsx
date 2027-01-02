import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { COLORS } from "../../constants/store";
import { showAlert } from "../../lib/alert";
import { useLang } from "../../lib/i18n";
import { whatsappLink } from "../../lib/orderText";
import { formatPrice } from "../../lib/price";
import { shopCan } from "../../lib/roles";
import { addOldBalance, addPayment, cleanMobile, loadCreditBook, loadCreditEntries } from "../../lib/shopBooks";
import { shopUpiId } from "../../lib/upi";

const rs = (v) => formatPrice(Math.round(Number(v) * 100) / 100);
const when = (iso) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

/**
 * Shop screen -> Billing -> 📒 Credit book: customers who buy now and pay later.
 * A counter bill with "📒 Credit" adds to the customer's balance; here the shop records payments,
 * adds an old balance, and sends a free WhatsApp reminder. Needs the Counter billing tick; only the shop owner changes it here.
 */
export default function CreditBookTab({ shop }) {
  const { t } = useLang();
  const canWrite = !shop.team && shopCan(shop, "billing:add"); // a billing person only makes credit bills (firestore.rules)
  const [list, setList] = useState(null);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(null); // a customer's page
  const [adding, setAdding] = useState(false); // new customer / old balance form

  const load = useCallback(() => {
    loadCreditBook(shop.id)
      .then(setList)
      .catch((e) => {
        setList([]);
        showAlert(t("Could not load"), e.message);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- t does not change the data
  }, [shop.id]);
  useEffect(load, [load]);

  if (list === null) return <ActivityIndicator color={COLORS.green} style={{ marginVertical: 30 }} />;
  if (open) return <Customer shop={shop} c={open} canWrite={canWrite} t={t} onBack={() => { setOpen(null); load(); }} />;

  const sq = q.trim().toLowerCase();
  const shown = list.filter((c) => !sq || `${c.name} ${c.phone}`.toLowerCase().includes(sq));
  const owed = list.filter((c) => c.balance > 0);
  const total = owed.reduce((s, c) => s + c.balance, 0);
  return (
    <View style={{ gap: 12 }}>
      <View style={styles.card}>
        <Text style={styles.h2}>📒 {t("Credit book")}</Text>
        <Text style={styles.muted}>{t("Customers who buy now and pay later. In Counter billing choose 📒 Credit - the bill comes here by itself.")}</Text>
        <Text style={styles.big} nativeID="credit-total">
          {t("To collect")}: {rs(total)} <Text style={styles.muted}>· {t("{n} customers", { n: owed.length })}</Text>
        </Text>
        {shop.team ? <Text style={styles.muted} nativeID="credit-owner-only">🔒 {t("Only the shop owner can open a credit book, record a payment or add an old balance.")}</Text> : null}
        <View style={styles.row}>
          <TextInput nativeID="credit-search" value={q} onChangeText={setQ} placeholder={t("Search name or mobile")} placeholderTextColor="#9AA096" style={[styles.input, { flex: 1 }]} />
          {canWrite ? (
            <Pressable nativeID="credit-add" onPress={() => setAdding(true)} style={styles.btn}>
              <Text style={styles.btnText}>➕ {t("Add old balance")}</Text>
            </Pressable>
          ) : null}
        </View>
        {adding ? <EntryForm shop={shop} kind="credit" t={t} onDone={(saved) => { setAdding(false); if (saved) load(); }} /> : null}
      </View>
      {shown.length === 0 ? <Text style={styles.muted}>{t("No credit customers yet.")}</Text> : null}
      {shown.map((c) => (
        <Pressable key={c.phone} nativeID={`credit-row-${c.phone}`} onPress={() => setOpen(c)} style={styles.rowCard}>
          <View style={{ flex: 1 }}>
            <Text style={styles.name}>{c.name || "-"}</Text>
            <Text style={styles.muted}>📱 {c.phone}</Text>
          </View>
          <Text style={[styles.bal, c.balance <= 0 && { color: COLORS.green }]}>{c.balance > 0 ? rs(c.balance) : `✓ ${t("Paid")}`}</Text>
        </Pressable>
      ))}
    </View>
  );
}

/** One customer: balance, entries, record a payment, WhatsApp reminder. */
function Customer({ shop, c, canWrite, t, onBack }) {
  const [rows, setRows] = useState(null);
  const [book, setBook] = useState(c);
  const [paying, setPaying] = useState(false);
  const reload = useCallback(() => {
    loadCreditEntries(shop.id, c.phone).then(setRows, () => setRows([]));
    loadCreditBook(shop.id).then((l) => setBook(l.find((x) => x.phone === c.phone) || c), () => {});
  }, [shop.id, c]);
  useEffect(reload, [reload]);
  const remind = () => {
    const msg = [`வணக்கம் ${book.name || ""},`, `${shop.shopName} - உங்கள் கடன் பாக்கி ${rs(book.balance)}.`, "தயவுசெய்து செலுத்தவும். நன்றி!", "", `Hello ${book.name || ""}, your balance at ${shop.shopName} is ${rs(book.balance)}. Please pay. Thank you!`];
    if (shopUpiId(shop)) msg.push(`UPI: ${shopUpiId(shop)}`);
    Linking.openURL(whatsappLink(msg.join("\n"), book.phone));
  };
  const LABEL = { credit: t("Credit bill"), payment: t("Paid"), void: t("Bill cancelled") };
  return (
    <View style={{ gap: 12 }}>
      <Pressable nativeID="credit-back" onPress={onBack}>
        <Text style={styles.link}>‹ {t("Credit book")}</Text>
      </Pressable>
      <View style={styles.card} nativeID="credit-customer">
        <Text style={styles.h2}>{book.name || "-"}</Text>
        <Text style={styles.muted}>📱 {book.phone}</Text>
        <Text style={[styles.big, book.balance <= 0 && { color: COLORS.green }]} nativeID="credit-balance">
          {t("Balance")}: {rs(book.balance)}
        </Text>
        <View style={styles.row}>
          {canWrite && book.balance > 0 ? (
            <Pressable nativeID="credit-pay" onPress={() => setPaying(true)} style={[styles.btn, styles.btnSolid]}>
              <Text style={[styles.btnText, { color: "#fff" }]}>💰 {t("Record payment")}</Text>
            </Pressable>
          ) : null}
          {book.balance > 0 ? (
            <Pressable nativeID="credit-remind" onPress={remind} style={styles.btn}>
              <Text style={styles.btnText}>💬 {t("WhatsApp reminder")}</Text>
            </Pressable>
          ) : null}
        </View>
        {paying ? <EntryForm shop={shop} kind="payment" phone={book.phone} max={book.balance} t={t} onDone={(saved) => { setPaying(false); if (saved) reload(); }} /> : null}
      </View>
      <View style={styles.card}>
        <Text style={styles.h3}>{t("History")}</Text>
        {rows === null ? <ActivityIndicator color={COLORS.green} /> : null}
        {(rows || []).map((r) => (
          <View key={r.id} style={styles.entry}>
            <Text style={{ flex: 1 }}>
              {when(r.at)} · {LABEL[r.type] || r.type}
              {r.billId ? ` ${r.billId}` : ""}
              {r.mode ? ` · ${t(r.mode === "upi" ? "UPI" : "Cash")}` : ""}
              {r.note && r.type !== "void" ? ` · ${r.note}` : ""}
            </Text>
            <Text style={{ fontWeight: "800", color: r.type === "credit" ? COLORS.danger : COLORS.green }}>
              {r.type === "credit" ? "+" : "−"}
              {rs(r.amount)}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

/** kind "payment" (customer paid) or "credit" (old balance / credit given by hand, for a new or old customer). */
function EntryForm({ shop, kind, phone = "", max = 0, t, onDone }) {
  const [mob, setMob] = useState(phone);
  const [name, setName] = useState("");
  const [amount, setAmount] = useState(kind === "payment" && max > 0 ? String(Math.round(max * 100) / 100) : "");
  const [mode, setMode] = useState("cash");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (!cleanMobile(mob)) return showAlert(t("Mobile number"), t("Type the customer's 10-digit mobile number."));
    if (kind === "credit" && !name.trim()) return showAlert(t("Name"), t("Type the customer's name."));
    if (!(Number(amount) > 0)) return showAlert(t("Amount"), t("Type the amount."));
    setBusy(true);
    try {
      const by = shop.team?.name || "";
      if (kind === "payment") await addPayment(shop.id, { phone: mob, amount, mode, note }, by);
      else await addOldBalance(shop.id, { phone: mob, name, amount, note }, by);
      onDone(true);
    } catch (e) {
      showAlert(t("Could not save"), e.text ? t(e.text) : e.message);
      setBusy(false);
    }
  };
  return (
    <View style={styles.form} nativeID={`credit-form-${kind}`}>
      {kind === "credit" ? (
        <>
          <TextInput nativeID="cf-phone" value={mob} onChangeText={setMob} placeholder={t("Customer mobile")} keyboardType="phone-pad" placeholderTextColor="#9AA096" style={styles.input} />
          <TextInput nativeID="cf-name" value={name} onChangeText={setName} placeholder={t("Name")} placeholderTextColor="#9AA096" style={styles.input} />
        </>
      ) : null}
      <TextInput nativeID="cf-amount" value={amount} onChangeText={(v) => setAmount(v.replace(/[^\d.]/g, ""))} placeholder={`${t("Amount")} ₹`} keyboardType="numeric" placeholderTextColor="#9AA096" style={styles.input} />
      {kind === "payment" ? (
        <View style={styles.row}>
          {[["cash", "💵 Cash"], ...(shopUpiId(shop) ? [["upi", "📱 UPI"]] : [])].map(([k, l]) => (
            <Pressable key={k} nativeID={`cf-mode-${k}`} onPress={() => setMode(k)} style={[styles.chip, mode === k && styles.chipOn]}>
              <Text style={[styles.chipText, mode === k && { color: "#fff" }]}>{t(l)}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      <TextInput nativeID="cf-note" value={note} onChangeText={setNote} placeholder={t("Note (optional)")} placeholderTextColor="#9AA096" maxLength={120} style={styles.input} />
      <View style={styles.row}>
        <Pressable nativeID="cf-save" disabled={busy} onPress={save} style={[styles.btn, styles.btnSolid, busy && { opacity: 0.6 }]}>
          <Text style={[styles.btnText, { color: "#fff" }]}>{busy ? t("Please wait...") : t("Save")}</Text>
        </Pressable>
        <Pressable onPress={() => onDone(false)} style={styles.btn}>
          <Text style={styles.btnText}>{t("Cancel")}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: "#fff", borderRadius: 14, borderWidth: 1, borderColor: COLORS.border, padding: 14, gap: 8 },
  rowCard: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: "#fff", borderRadius: 12, borderWidth: 1, borderColor: COLORS.border, padding: 12 },
  h2: { fontSize: 18, fontWeight: "800", color: COLORS.text },
  h3: { fontSize: 15, fontWeight: "800", color: COLORS.text },
  big: { fontSize: 20, fontWeight: "900", color: COLORS.danger },
  name: { fontSize: 15, fontWeight: "800", color: COLORS.text },
  bal: { fontSize: 16, fontWeight: "900", color: COLORS.danger },
  muted: { fontSize: 13, color: COLORS.muted },
  link: { fontSize: 14, fontWeight: "800", color: COLORS.terracotta },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  input: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, color: COLORS.text, backgroundColor: "#fff" },
  btn: { borderWidth: 1, borderColor: COLORS.green, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10 },
  btnSolid: { backgroundColor: COLORS.terracotta, borderColor: COLORS.terracotta },
  btnText: { fontWeight: "800", color: COLORS.green },
  chip: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 18, paddingHorizontal: 12, paddingVertical: 7 },
  chipOn: { backgroundColor: COLORS.green, borderColor: COLORS.green },
  chipText: { fontWeight: "700", color: COLORS.text },
  form: { gap: 8, backgroundColor: COLORS.cream, borderRadius: 10, padding: 10 },
  entry: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: "#F0ECE2" },
});
