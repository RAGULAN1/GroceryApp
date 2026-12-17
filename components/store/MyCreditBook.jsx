import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { COLORS } from "../../constants/store";
import { fetchBook, fetchEntries, nextDue } from "../../lib/credit";
import { useLang } from "../../lib/i18n";
import { myUid } from "../../lib/shops";
import { useStoreSettings } from "../../lib/storeSettings";
import UpiPayBox from "./UpiPayBox";

/** My account -> 📒 My credit book (only for families with a book): balance, due date, history, pay by UPI. */
export default function MyCreditBook() {
  const { t } = useLang();
  const s = useStoreSettings();
  const [book, setBook] = useState(null);
  const [entries, setEntries] = useState([]);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    myUid()
      .then((uid) => (uid ? fetchBook(uid) : null))
      .then((b) => {
        setBook(b);
        if (b) fetchEntries(b.uid).then(setEntries);
      })
      .catch(() => {});
  }, []);
  if (!book) return null;
  const due = nextDue(book.dueDay).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
  return (
    <View style={styles.card} nativeID="my-credit">
      <Text style={styles.title}>📒 {t("My credit book")}</Text>
      <Text style={styles.big}>₹{book.balance}</Text>
      <Text style={styles.line}>
        {t("To pay by {date}", { date: due })} · {t("Limit")} ₹{book.limit}
        {!book.active ? ` · ${t("Credit stopped")}` : ""}
      </Text>
      {book.balance > 0 && s.upiId ? <UpiPayBox upiId={s.upiId} payee={s.shopName || "Kadai Veedhi"} amount={book.balance} orderNo={t("Credit book")} /> : null}
      {entries.length ? (
        <Pressable onPress={() => setOpen(!open)}>
          <Text style={styles.link}>{open ? "▴" : "▾"} {t("History")}</Text>
        </Pressable>
      ) : null}
      {open
        ? entries.slice(0, 30).map((e) => (
            <Text key={e.id} style={styles.entry}>
              {new Date(e.at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })} · {e.type === "payment" ? `💵 ${t("Paid")}` : `🧾 ${t("Bought")}`} ₹{e.amount}
              {e.orderId ? ` · #${e.orderId.slice(-6).toUpperCase()}` : ""}
            </Text>
          ))
        : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: COLORS.white, borderRadius: 16, borderWidth: 1, borderColor: COLORS.border, padding: 16, gap: 6, marginBottom: 14 },
  title: { fontSize: 17, fontWeight: "800", color: COLORS.text },
  big: { fontSize: 28, fontWeight: "800", color: COLORS.terracotta },
  line: { color: COLORS.muted },
  link: { color: COLORS.green, fontWeight: "700", marginTop: 4 },
  entry: { color: COLORS.text, fontSize: 13, borderTopWidth: 1, borderTopColor: "#F0ECE2", paddingTop: 4 },
});
