import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Linking, Pressable, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { showAlert } from "../../lib/alert";
import { addEntry, dueState, fetchBooks, fetchEntries, nextDue, reminderLink, saveBook } from "../../lib/credit";
import { useStoreSettings } from "../../lib/storeSettings";
import { FChip, FRow, FSearch, FilterPanel } from "./AdminFilters";

const GREEN = "#1A2E1A";
const ACCENT = "#C4622D";
const rs = (n) => `₹${Math.round(Number(n) || 0).toLocaleString("en-IN")}`;
const day = (iso) => (iso ? new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : "");

/**
 * Admin -> 📒 Credit (owner only): credit book for regular families (PLAN.md Phase 1).
 * Open a book for a customer, set limit + due day, record payments / purchases,
 * and send a Tamil reminder on WhatsApp with a UPI pay link (free, owner taps Send).
 */
export default function CreditPanel({ customers = [] }) {
  const s = useStoreSettings();
  const [books, setBooks] = useState(null);
  const [error, setError] = useState("");
  const [show, setShow] = useState("all");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState("");
  const [adding, setAdding] = useState(false);

  const load = useCallback(async () => {
    try {
      setError("");
      setBooks(await fetchBooks());
    } catch (e) {
      setError(e.message);
      setBooks([]);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  if (books === null) return <ActivityIndicator color={GREEN} style={{ marginTop: 30 }} />;
  const sq = q.trim().toLowerCase();
  const shown = books.filter((b) => (show === "all" ? true : show === "due" ? !!dueState(b) : show === "off" ? !b.active : b.active) && (!sq || `${b.name} ${b.phone}`.toLowerCase().includes(sq)));
  const total = books.reduce((t, b) => t + b.balance, 0);
  const dueCount = books.filter((b) => dueState(b)).length;

  return (
    <View style={{ gap: 12 }}>
      <View style={styles.head}>
        <Text style={styles.title}>📒 Credit book</Text>
        <Pressable nativeID="credit-add" onPress={() => setAdding(!adding)} style={[styles.btn, styles.solid]}>
          <Text style={[styles.btnText, { color: "#fff" }]}>＋ Open a credit book</Text>
        </Pressable>
      </View>
      <Text style={styles.help}>
        Monthly credit for regular families. Customers with an open book can choose &quot;📒 Credit book&quot; at checkout (up to their limit). Accepted credit
        orders are added here by themselves. Send reminders on WhatsApp with a UPI pay link - the money comes straight to your UPI.
      </Text>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <View style={styles.summary}>
        <Text style={styles.sumText}>
          Total to collect: <Text style={{ fontWeight: "800" }}>{rs(total)}</Text> · {books.filter((b) => b.active).length} families · ⏰ {dueCount} due / overdue
        </Text>
      </View>
      {adding ? <OpenBook customers={customers} existing={books} onDone={(b) => { setAdding(false); setBooks((l) => [b, ...l.filter((x) => x.uid !== b.uid)]); }} /> : null}

      <FilterPanel>
        <FSearch value={q} onChange={setQ} placeholder="Search name or phone" />
        <FRow label="Show:">
          {[
            ["all", `All (${books.length})`],
            ["due", `⏰ Due / overdue (${dueCount})`],
            ["on", "Active"],
            ["off", "Stopped"],
          ].map(([k, l]) => (
            <FChip key={k} label={l} active={show === k} onPress={() => setShow(k)} />
          ))}
        </FRow>
      </FilterPanel>

      {shown.length === 0 ? <Text style={styles.muted}>{books.length ? "No books here." : "No credit books yet. Tap ＋ Open a credit book."}</Text> : null}
      {shown.map((b) => (
        <BookCard key={b.uid} book={b} open={open === b.uid} onToggle={() => setOpen(open === b.uid ? "" : b.uid)} shopName={s.shopName} onChanged={(nb) => setBooks((l) => l.map((x) => (x.uid === nb.uid ? nb : x)))} />
      ))}
    </View>
  );
}

function OpenBook({ customers, existing, onDone }) {
  const [q, setQ] = useState("");
  const [pick, setPick] = useState(null);
  const [limit, setLimit] = useState("3000");
  const [dueDay, setDueDay] = useState("10");
  const [busy, setBusy] = useState(false);
  const sq = q.trim().toLowerCase();
  const list = sq
    ? customers
        .map((c) => ({ uid: c.fields?.uid?.stringValue, name: c.fields?.displayName?.stringValue || "", phone: String(c.fields?.phone?.stringValue || "").replace(/^\+91/, "") }))
        .filter((c) => c.uid && !existing.some((b) => b.uid === c.uid) && `${c.name} ${c.phone}`.toLowerCase().includes(sq))
        .slice(0, 8)
    : [];
  const save = async () => {
    setBusy(true);
    try {
      onDone(await saveBook(pick.uid, { name: pick.name, phone: pick.phone, active: true, limit, dueDay }));
    } catch (e) {
      showAlert("Could not open the book", e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={styles.card} nativeID="credit-open">
      <Text style={styles.sub}>Open a credit book</Text>
      {!pick ? (
        <>
          <TextInput nativeID="credit-search" value={q} onChangeText={setQ} placeholder="Customer name or mobile (they must have an account)" placeholderTextColor="#999" style={styles.input} />
          {list.map((c) => (
            <Pressable key={c.uid} onPress={() => setPick(c)} style={styles.pickRow}>
              <Text style={styles.line}>
                👤 {c.name} · {c.phone}
              </Text>
            </Pressable>
          ))}
          {sq && !list.length ? <Text style={styles.muted}>No customer found. Ask them to sign up on the website first.</Text> : null}
        </>
      ) : (
        <>
          <Text style={styles.line}>
            👤 {pick.name} · {pick.phone}
          </Text>
          <View style={styles.row}>
            <Text style={styles.label}>Credit limit ₹</Text>
            <TextInput nativeID="credit-limit" value={limit} onChangeText={(t) => setLimit(t.replace(/\D/g, ""))} keyboardType="number-pad" style={[styles.input, { width: 110 }]} />
            <Text style={styles.label}>Due day of month (1-28)</Text>
            <TextInput nativeID="credit-due" value={dueDay} onChangeText={(t) => setDueDay(t.replace(/\D/g, "").slice(0, 2))} keyboardType="number-pad" style={[styles.input, { width: 70 }]} />
          </View>
          <View style={styles.row}>
            <Pressable nativeID="credit-save" onPress={save} disabled={busy} style={[styles.btn, styles.solid]}>
              <Text style={[styles.btnText, { color: "#fff" }]}>✅ Open book</Text>
            </Pressable>
            <Pressable onPress={() => setPick(null)} style={styles.btn}>
              <Text style={styles.btnText}>Change customer</Text>
            </Pressable>
          </View>
        </>
      )}
    </View>
  );
}

function BookCard({ book, open, onToggle, shopName, onChanged }) {
  const [entries, setEntries] = useState(null);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [limit, setLimit] = useState(String(book.limit));
  const [dueDay, setDueDay] = useState(String(book.dueDay));
  const [busy, setBusy] = useState(false);
  const state = dueState(book);
  useEffect(() => {
    if (open) fetchEntries(book.uid).then(setEntries);
  }, [open, book.uid]);

  const record = async (type) => {
    setBusy(true);
    try {
      const balance = await addEntry(book.uid, { type, amount, note });
      onChanged({ ...book, balance });
      setAmount("");
      setNote("");
      setEntries(await fetchEntries(book.uid));
    } catch (e) {
      showAlert("Could not save", e.message);
    } finally {
      setBusy(false);
    }
  };
  const saveSettings = async (changes) => {
    try {
      onChanged(await saveBook(book.uid, { ...book, limit, dueDay, ...changes }));
    } catch (e) {
      showAlert("Could not save", e.message);
    }
  };

  return (
    <View style={[styles.card, !book.active && { opacity: 0.65 }]} nativeID={`book-${book.uid}`}>
      <Pressable onPress={onToggle} style={styles.head}>
        <View style={{ flex: 1 }}>
          <Text style={styles.name}>
            {book.name} {state === "overdue" ? <Text style={styles.overdue}> ⏰ Overdue</Text> : state === "due" ? <Text style={styles.due}> ⏰ Due soon</Text> : null}
          </Text>
          <Text style={styles.small}>
            📞 {book.phone} · Limit {rs(book.limit)} · Due on the {book.dueDay}th ({nextDue(book.dueDay).toLocaleDateString("en-IN", { day: "numeric", month: "short" })})
          </Text>
        </View>
        <Text style={[styles.balance, book.balance > 0 && { color: ACCENT }]}>{rs(book.balance)}</Text>
      </Pressable>
      <View style={styles.row}>
        {book.balance > 0 && book.phone ? (
          <Pressable nativeID={`remind-${book.uid}`} onPress={() => Linking.openURL(reminderLink(book, shopName))} style={[styles.btn, { borderColor: "#1FA855" }]}>
            <Text style={[styles.btnText, { color: "#1FA855" }]}>💬 Reminder on WhatsApp</Text>
          </Pressable>
        ) : null}
        <Pressable onPress={onToggle} style={styles.btn}>
          <Text style={styles.btnText}>{open ? "▴ Close" : "▾ Record payment / history"}</Text>
        </Pressable>
      </View>
      {open ? (
        <View style={{ gap: 8, marginTop: 6 }}>
          <View style={styles.row}>
            <TextInput nativeID={`amount-${book.uid}`} value={amount} onChangeText={(t) => setAmount(t.replace(/\D/g, ""))} keyboardType="number-pad" placeholder="Amount ₹" placeholderTextColor="#999" style={[styles.input, { width: 120 }]} />
            <TextInput value={note} onChangeText={setNote} placeholder="Note (optional)" placeholderTextColor="#999" style={[styles.input, { flex: 1, minWidth: 140 }]} />
          </View>
          <View style={styles.row}>
            <Pressable nativeID={`pay-${book.uid}`} disabled={busy} onPress={() => record("payment")} style={[styles.btn, styles.solid]}>
              <Text style={[styles.btnText, { color: "#fff" }]}>💵 Payment received</Text>
            </Pressable>
            <Pressable disabled={busy} onPress={() => record("purchase")} style={styles.btn}>
              <Text style={styles.btnText}>🧾 Add purchase</Text>
            </Pressable>
          </View>
          <View style={styles.row}>
            <Text style={styles.label}>Limit ₹</Text>
            <TextInput value={limit} onChangeText={(t) => setLimit(t.replace(/\D/g, ""))} keyboardType="number-pad" style={[styles.input, { width: 100 }]} />
            <Text style={styles.label}>Due day</Text>
            <TextInput value={dueDay} onChangeText={(t) => setDueDay(t.replace(/\D/g, "").slice(0, 2))} keyboardType="number-pad" style={[styles.input, { width: 60 }]} />
            <Pressable onPress={() => saveSettings({})} style={styles.btn}>
              <Text style={styles.btnText}>💾 Save</Text>
            </Pressable>
            <View style={styles.row}>
              <Switch value={book.active} onValueChange={(on) => saveSettings({ active: on })} />
              <Text style={styles.small}>{book.active ? "Credit allowed" : "Credit stopped"}</Text>
            </View>
          </View>
          {entries === null ? <ActivityIndicator color={GREEN} /> : null}
          {entries && entries.length === 0 ? <Text style={styles.muted}>No entries yet.</Text> : null}
          {(entries || []).slice(0, 50).map((e) => (
            <Text key={e.id} style={styles.entry}>
              {day(e.at)} · {e.type === "payment" ? "💵 Paid" : "🧾 Bought"} {rs(e.amount)}
              {e.orderId ? ` · order #${e.orderId.slice(-6).toUpperCase()}` : ""}
              {e.note ? ` · ${e.note}` : ""}
            </Text>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  title: { fontSize: 20, fontWeight: "800", color: GREEN },
  sub: { fontSize: 16, fontWeight: "800", color: GREEN },
  help: { color: "#555", lineHeight: 19 },
  error: { color: "#B3261E" },
  muted: { color: "#777", textAlign: "center", marginVertical: 12 },
  summary: { backgroundColor: "#FFF8E6", borderRadius: 10, padding: 10 },
  sumText: { color: "#333" },
  card: { backgroundColor: "#fff", borderRadius: 12, padding: 14, borderWidth: 1, borderColor: "#eee", gap: 6 },
  name: { fontSize: 16, fontWeight: "800", color: GREEN },
  small: { color: "#777", fontSize: 12 },
  balance: { fontSize: 20, fontWeight: "800", color: GREEN },
  overdue: { color: "#B3261E", fontSize: 13 },
  due: { color: "#8A5A00", fontSize: 13 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "center" },
  label: { fontSize: 12, fontWeight: "700", color: "#555" },
  line: { color: "#333" },
  input: { borderWidth: 1, borderColor: "#ddd", borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8, color: "#222" },
  pickRow: { padding: 8, borderRadius: 8, backgroundColor: "#F3F7F0" },
  entry: { fontSize: 13, color: "#333", borderTopWidth: 1, borderTopColor: "#f3f3f3", paddingTop: 4 },
  btn: { borderWidth: 1, borderColor: GREEN, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8 },
  solid: { backgroundColor: ACCENT, borderColor: ACCENT },
  btnText: { color: GREEN, fontWeight: "700" },
});
