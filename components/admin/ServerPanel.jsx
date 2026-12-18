import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { downloadBackup, listBackups, runServerJob } from "../../lib/push";

// Admin -> Settings -> 🖥️ Server & backups (owner only). The free Cloudflare server runs these by itself;
// the buttons run a job now. Backups are kept 14 days on the server; "Download" saves one day as a file.
const JOBS = [
  ["backup", "💾", "Back up now", "Every night at 9:30 PM: a copy of all orders, customers, products, shops and settings, kept 14 days. Photos are copied on Sundays."],
  ["summary", "📊", "Send today's summary now", "Every night at 9:30 PM: today's orders, sales, delivered, not accepted and cancelled - to you, and to each shop for its own orders."],
  ["pending", "⏳", "Check waiting orders now", "Every 30 minutes, 6 AM - 10 PM: orders nobody accepted for 30 minutes - a reminder to you and to that shop."],
  ["price", "⚠️", "Check new orders' prices now", "Every 30 minutes: new orders' prices and totals against your price list. A mismatch shows a red mark on the order and tells you."],
];

const NO_ACCESS = /403|PERMISSION_DENIED|permission/i;

export default function ServerPanel() {
  const [busy, setBusy] = useState("");
  const [result, setResult] = useState(null); // { job, ok, text }
  const [backups, setBackups] = useState(null);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    setError("");
    listBackups()
      .then(setBackups)
      .catch((e) => {
        setBackups([]);
        setError(e.message);
      });
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const run = async (job) => {
    setBusy(job);
    setResult(null);
    try {
      const r = await runServerJob(job);
      const text =
        job === "backup" ? `Saved ${r.collections} collections for ${r.day}.`
        : job === "summary" ? `Today: ${r.orders} orders · ₹${Math.round(r.sales)} · ${r.delivered} delivered · ${r.pending} not accepted · ${r.cancelled} cancelled. Sent to ${r.sent} phone(s).`
        : job === "pending" ? (r.skipped ? "Night time (10 PM - 6 AM) - no reminders." : r.waiting ? `${r.waiting} order(s) waiting. Reminder sent to ${r.sent} phone(s).` : "No orders are waiting.")
        : `Checked ${r.checked} new order(s); ${r.warned} with a price warning.`;
      setResult({ job, ok: true, text });
      if (job === "backup") load();
    } catch (e) {
      setResult({ job, ok: false, text: NO_ACCESS.test(e.message) ? "The server cannot open the database yet. In Google Cloud -> IAM, give the service account the role \"Cloud Datastore User\" (free)." : e.message });
    } finally {
      setBusy("");
    }
  };

  const download = async (day) => {
    setBusy(`dl-${day}`);
    try {
      await downloadBackup(day);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy("");
    }
  };

  return (
    <View style={styles.wrap} nativeID="server-panel">
      <Text style={styles.h1}>🖥️ Server & backups</Text>
      <Text style={styles.muted}>Your free Cloudflare server does these jobs by itself. Use a button to run one now.</Text>
      {JOBS.map(([key, emoji, label, about]) => (
        <View key={key} style={styles.card}>
          <Text style={styles.about}>{emoji} {about}</Text>
          <Pressable nativeID={`job-${key}`} disabled={!!busy} onPress={() => run(key)} style={[styles.btn, busy && busy !== key && { opacity: 0.5 }]}>
            {busy === key ? <ActivityIndicator color="#fff" size="small" /> : <Text style={styles.btnText}>{label}</Text>}
          </Pressable>
          {result?.job === key ? <Text nativeID={`job-result-${key}`} style={[styles.result, !result.ok && styles.bad]}>{result.ok ? "✅ " : "⚠️ "}{result.text}</Text> : null}
        </View>
      ))}

      <View style={styles.card} nativeID="backup-list">
        <Text style={styles.h2}>💾 Saved backups (last 14 days)</Text>
        {backups === null ? <ActivityIndicator color="#1E3A24" /> : null}
        {error ? <Text style={[styles.result, styles.bad]}>⚠️ {error}</Text> : null}
        {backups && !backups.length && !error ? <Text style={styles.muted}>No backups yet - the first one is made tonight at 9:30 PM, or tap “Back up now”.</Text> : null}
        {(backups || []).map((b) => (
          <View key={b.day} style={styles.row}>
            <Text style={{ flex: 1 }}>
              📅 {b.day.split("-").reverse().join("-")} · {(b.collections || []).length} collections
            </Text>
            <Pressable nativeID={`backup-dl-${b.day}`} disabled={!!busy} onPress={() => download(b.day)} style={styles.btnSm}>
              {busy === `dl-${b.day}` ? <ActivityIndicator color="#1E3A24" size="small" /> : <Text style={styles.btnSmText}>⬇️ Download</Text>}
            </Pressable>
          </View>
        ))}
        <Text style={styles.muted}>Keep a downloaded copy once a week (e.g. in Google Drive). If data is ever lost, send me the file and I can put it back.</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 12, paddingBottom: 30 },
  h1: { fontSize: 20, fontWeight: "900", color: "#1E2A1F" },
  h2: { fontSize: 16, fontWeight: "800", color: "#1E2A1F" },
  muted: { color: "#6B7A6C" },
  card: { backgroundColor: "#fff", borderRadius: 12, borderWidth: 1, borderColor: "#E2E8DF", padding: 14, gap: 8 },
  about: { color: "#1E2A1F", lineHeight: 20 },
  btn: { alignSelf: "flex-start", backgroundColor: "#1E3A24", borderRadius: 10, paddingHorizontal: 16, paddingVertical: 10, minWidth: 120, alignItems: "center" },
  btnText: { color: "#fff", fontWeight: "800" },
  result: { color: "#1B5E20", fontWeight: "700" },
  bad: { color: "#B3261E" },
  row: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 6, borderTopWidth: 1, borderTopColor: "#EEF2EC" },
  btnSm: { borderWidth: 1.5, borderColor: "#1E3A24", borderRadius: 8, paddingHorizontal: 12, paddingVertical: 6 },
  btnSmText: { color: "#1E3A24", fontWeight: "800" },
});
