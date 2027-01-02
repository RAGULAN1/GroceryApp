import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { backupHealth, dayText, isGoodBackup, missingText } from "../../lib/backupHealth";
import { backupNow, backupStatus, downloadBackup, runServerJob, seenBackups } from "../../lib/push";

// Admin -> Settings -> 🖥️ Server & backups (owner only). The free Cloudflare server runs these by itself;
// the buttons run a job now. Backups are kept 14 days on the server; "Download" saves one day as a file.
const JOBS = [
  ["backup", "💾", "Back up now", "Every day from 11:30 AM to 12:20 PM, in small parts: a copy of all orders, customers, products, shops and settings, kept 14 days. Photos are copied on Sundays."],
  ["summary", "📊", "Send today's summary now", "Every night at 9:30 PM: today's orders, sales, delivered, not accepted and cancelled - to you, and to each shop for its own orders."],
  ["pending", "⏳", "Check waiting orders now", "Every 30 minutes, 6 AM - 10 PM: orders nobody accepted for 30 minutes - a reminder to you and to that shop."],
  ["price", "⚠️", "Check new orders' prices now", "Every 30 minutes: new orders' prices and totals against your price list. A mismatch shows a red mark on the order and tells you."],
];

const num = (n) => Number(n || 0).toLocaleString("en-IN");
const GB = 1e9;
const NO_ACCESS = /403|PERMISSION_DENIED|permission/i;

export default function ServerPanel() {
  const [busy, setBusy] = useState("");
  const [result, setResult] = useState(null); // { job, ok, text }
  const [server, setServer] = useState(null); // backupStatus()
  const [backups, setBackups] = useState(null);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");

  const load = useCallback((made) => {
    setError("");
    backupStatus(made)
      .then((r) => {
        setServer(r);
        setBackups(r.backups);
      })
      .catch((e) => {
        setBackups(seenBackups() || []);
        setError(e.message);
      });
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const run = async (job) => {
    if (job === "backup") {
      const about = server?.estimate ? `about ${num(server.estimate)}` : "some";
      const used = server ? `\nBackups have used ${num(server.reads)} of ${num(server.readLimit)} since the last reset.` : "";
      if (!window.confirm(`Back up now? It uses ${about} of today's free database reads.${used}\n\nKeep this page open until it is finished.`)) return;
    }
    setBusy(job);
    setResult(null);
    try {
      if (job === "backup") {
        setProgress("Starting…");
        const m = await backupNow((s) => setProgress(s.total ? `Saved ${s.total - s.left} of ${s.total} parts…` : "Working…"));
        const good = isGoodBackup(m);
        setResult({ job, ok: good, text: good ? `Complete: ${num(Object.values(m.counts).reduce((a, n) => a + n, 0))} records saved.` : `${m.stopped ? "Stopped at the read limit. " : ""}Not complete. Missing: ${missingText(m.missing)}.` });
        load(m);
        return;
      }
      const r = await runServerJob(job);
      const text =
        job === "summary" ? `Today: ${r.orders} orders · ₹${Math.round(r.sales)} · ${r.delivered} delivered · ${r.pending} not accepted · ${r.cancelled} cancelled. Sent to ${r.sent} phone(s).`
        : job === "pending" ? (r.skipped ? "Night time (10 PM - 6 AM) - no reminders." : r.waiting ? `${r.waiting} order(s) waiting. Reminder sent to ${r.sent} phone(s).` : "No orders are waiting.")
        : `Checked ${r.checked} new order(s); ${r.warned} with a price warning.`;
      setResult({ job, ok: true, text });
    } catch (e) {
      setResult({ job, ok: false, text: NO_ACCESS.test(e.message) ? "The server cannot open the database yet. In Google Cloud -> IAM, give the service account the role \"Cloud Datastore User\" (free)." : e.message });
    } finally {
      setBusy("");
      setProgress("");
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

  const health = backups && (backups.length || !error) ? backupHealth(backups) : null;
  const limits = server && [
    ["reads", "Database reads used by backups since the last reset", `${num(server.reads)} of ${num(server.readLimit)}`, server.reads >= server.readWarn, "Wait for the reset (about 1:30 PM in winter, 12:30 PM in summer) before another backup."],
    ["storage", "Server storage used by backups", `${num(Math.round(server.storage / 1e6))} MB of 1,000 MB`, server.storage >= 0.8 * GB, "Nearly full. Ask for help before it stops saving."],
    ["saves", "Parts saved today", `${num(server.saves)} of 1,000`, server.saves >= 800, "Do not back up again today."],
  ];

  return (
    <View style={styles.wrap} nativeID="server-panel">
      <Text style={styles.h1}>🖥️ Server & backups</Text>
      <Text style={styles.muted}>Your free Cloudflare server does these jobs by itself. Use a button to run one now.</Text>
      {health ? (
        <View nativeID="backup-status" style={[styles.card, health.ok ? styles.good : styles.warn]}>
          <Text style={[styles.h2, { color: health.ok ? "#1B5E20" : "#B3261E" }]}>{health.ok ? "✅" : "⚠️"} {health.ok ? health.text : "Backup problem"}</Text>
          {health.ok ? <Text style={styles.about}>All collections are saved.</Text> : <Text style={styles.about}>{health.text}{health.why && !health.text.includes(health.why) ? `\n${health.why}` : ""}</Text>}
        </View>
      ) : null}
      {server && !server.phones ? (
        <View nativeID="backup-nophone" style={[styles.card, styles.warn]}>
          <Text style={styles.about}>🔕 No phone has Admin notifications turned on, so nobody is told when a backup fails. On your phone, open Catalogue → Combos & coupons and tap 🔔 Turn on.</Text>
        </View>
      ) : null}
      {JOBS.map(([key, emoji, label, about]) => (
        <View key={key} style={styles.card}>
          <Text style={styles.about}>{emoji} {about}</Text>
          <Pressable nativeID={`job-${key}`} disabled={!!busy} onPress={() => run(key)} style={[styles.btn, busy && busy !== key && { opacity: 0.5 }]}>
            {busy === key ? <ActivityIndicator color="#fff" size="small" /> : <Text style={styles.btnText}>{label}</Text>}
          </Pressable>
          {key === "backup" && progress ? <Text nativeID="backup-progress" style={styles.muted}>{progress}</Text> : null}
          {result?.job === key ? <Text nativeID={`job-result-${key}`} style={[styles.result, !result.ok && styles.bad]}>{result.ok ? "✅ " : "⚠️ "}{result.text}</Text> : null}
        </View>
      ))}

      {limits ? (
        <View style={styles.card} nativeID="backup-limits">
          <Text style={styles.h2}>📏 Free limits</Text>
          {limits.map(([key, label, text, high, help]) => (
            <View key={key} style={styles.limit}>
              <Text style={styles.about}>{label}: <Text style={{ fontWeight: "800" }}>{text}</Text></Text>
              {high ? <Text nativeID={`limit-warn-${key}`} style={styles.bad}>⚠️ {help}</Text> : null}
            </View>
          ))}
          <Text style={styles.muted}>The app itself also uses database reads (50,000 free a day in all). The server cannot count those.</Text>
        </View>
      ) : null}

      <View style={styles.card} nativeID="backup-list">
        <Text style={styles.h2}>💾 Saved backups (last 14 days)</Text>
        {backups === null ? <ActivityIndicator color="#1E3A24" /> : null}
        {error ? <Text style={[styles.result, styles.bad]}>⚠️ {error}</Text> : null}
        {backups && !backups.length && !error ? <Text style={styles.muted}>No backups yet - the next one is made at 11:30 AM, or tap “Back up now”.</Text> : null}
        {(backups || []).map((b) => (
          <View key={b.day} style={styles.row}>
            <Text style={{ flex: 1 }}>
              {isGoodBackup(b) ? "✅" : "⚠️"} {dayText(b.day)} · {(b.collections || []).length} collections{isGoodBackup(b) ? "" : ` · not complete. Missing: ${missingText(b.missing)}`}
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
  good: { backgroundColor: "#F1F8F1", borderColor: "#A5D6A7" },
  warn: { backgroundColor: "#FDECEA", borderColor: "#E6A6A1" },
  limit: { paddingVertical: 6, borderTopWidth: 1, borderTopColor: "#EEF2EC", gap: 4 },
  about: { color: "#1E2A1F", lineHeight: 20 },
  btn: { alignSelf: "flex-start", backgroundColor: "#1E3A24", borderRadius: 10, paddingHorizontal: 16, paddingVertical: 10, minWidth: 120, alignItems: "center" },
  btnText: { color: "#fff", fontWeight: "800" },
  result: { color: "#1B5E20", fontWeight: "700" },
  bad: { color: "#B3261E" },
  row: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 6, borderTopWidth: 1, borderTopColor: "#EEF2EC" },
  btnSm: { borderWidth: 1.5, borderColor: "#1E3A24", borderRadius: 8, paddingHorizontal: 12, paddingVertical: 6 },
  btnSmText: { color: "#1E3A24", fontWeight: "800" },
});
