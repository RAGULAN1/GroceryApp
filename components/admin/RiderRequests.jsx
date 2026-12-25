import { useCallback, useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { showAlert } from "../../lib/alert";
import { approveRiderRequest, fetchRiderRequests, rejectRiderRequest } from "../../lib/selfSignup";

/**
 * Admin -> Users -> 🛵 Delivery riders: riders who signed up themselves at /rider-login.
 * ✅ Approve makes their rider login work (staff record, Delivery rider, every rider tick); ✋ Reject refuses.
 * onApproved: reload the riders list.
 */
export default function RiderRequests({ onApproved }) {
  const [list, setList] = useState([]);
  const [busy, setBusy] = useState("");

  const load = useCallback(async () => {
    try {
      setList(await fetchRiderRequests());
    } catch {
      setList([]);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const act = async (r, approve) => {
    setBusy(r.uid + (approve ? "a" : "r"));
    try {
      if (approve) {
        await approveRiderRequest(r);
        showAlert("Rider approved", `${r.name} can now log in at kadaiveedhistore.com/rider-login with their mobile number ${r.phone} and the password they chose.`);
        onApproved?.();
      } else await rejectRiderRequest(r);
      await load();
    } catch (e) {
      showAlert("Could not save", e.message);
    } finally {
      setBusy("");
    }
  };

  const waiting = list.filter((r) => r.status === "pending");
  if (!waiting.length) return null;
  return (
    <View nativeID="rider-requests" style={styles.box}>
      <Text style={styles.title}>🆕 New rider requests ({waiting.length})</Text>
      <Text style={styles.muted}>These riders signed up at kadaiveedhistore.com/rider-login. Call them, then approve or reject.</Text>
      {waiting.map((r) => (
        <View key={r.uid} nativeID={`rreq-${r.uid}`} style={styles.card}>
          <Text style={styles.name}>{r.name}</Text>
          <Text style={styles.muted}>
            📱 {r.phone}
            {r.area ? ` · 📍 ${r.area}` : ""}
            {r.vehicle ? ` · 🛵 ${r.vehicle}` : ""}
            {r.createdAt ? ` · ${new Date(r.createdAt).toLocaleDateString("en-IN")}` : ""}
          </Text>
          <View style={styles.row}>
            <Pressable nativeID={`rreq-approve-${r.uid}`} disabled={!!busy} onPress={() => act(r, true)} style={[styles.btn, styles.ok]}>
              <Text style={styles.okText}>{busy === r.uid + "a" ? "Please wait..." : "✅ Approve"}</Text>
            </Pressable>
            <Pressable nativeID={`rreq-reject-${r.uid}`} disabled={!!busy} onPress={() => act(r, false)} style={styles.btn}>
              <Text style={styles.btnText}>{busy === r.uid + "r" ? "Please wait..." : "✋ Reject"}</Text>
            </Pressable>
            <Pressable onPress={() => globalThis.open?.(`tel:+91${r.phone}`)} style={styles.btn}>
              <Text style={styles.btnText}>📞 Call</Text>
            </Pressable>
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { marginTop: 12, backgroundColor: "#FFF8E1", borderRadius: 12, borderWidth: 1, borderColor: "#FFE08A", padding: 12, gap: 8 },
  title: { fontSize: 15, fontWeight: "800", color: "#1A2E1A" },
  muted: { fontSize: 13, color: "#6B7468" },
  card: { backgroundColor: "#fff", borderRadius: 10, borderWidth: 1, borderColor: "#E7E2D6", padding: 10, gap: 4 },
  name: { fontSize: 15, fontWeight: "800", color: "#1A2E1A" },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 4 },
  btn: { paddingVertical: 8, paddingHorizontal: 12, borderRadius: 8, borderWidth: 1, borderColor: "#D5D9D0", backgroundColor: "#fff" },
  btnText: { fontSize: 13, fontWeight: "700", color: "#1A2E1A" },
  ok: { backgroundColor: "#1A2E1A", borderColor: "#1A2E1A" },
  okText: { fontSize: 13, fontWeight: "800", color: "#fff" },
});
