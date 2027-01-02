import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { showAlert } from "../../lib/alert";
import { deleteForever, fetchBin, restoreFromBin } from "../../lib/bin";
import { KINDS, deleteMaster, loadMasters, refreshCategories, saveMaster, setMasterActive } from "../../lib/masters";
import { BUILTIN_COMBOS, fetchComboDocs, refreshCombos } from "../../lib/combos";
import { BASE_URL, FIREBASE_API_KEY, authFetch } from "../../lib/session";
import { SHOPTYPE_KIND, isStarterType } from "../../lib/shopTypes";
import { deleteSupplier, loadSuppliers, setSupplierActive } from "../../lib/suppliers";

const GREEN = "#1A2E1A";
const when = (iso) => (iso ? new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }) : "");
const ROLE_KIND = { "": "Staff role", shop: "Shop plan", rider: "Rider role", team: "Shop team role" };

/** Sets fields on one document (owner). */
async function patch(path, fields) {
  const mask = Object.keys(fields).map((k) => `updateMask.fieldPaths=${k}`).join("&");
  const res = await authFetch(`${BASE_URL}/${path}?${mask}&key=${FIREBASE_API_KEY}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fields }) });
  if (!res.ok) throw new Error(`Could not change it (${res.status}).`);
}

/**
 * Admin -> 🗑 Bin (owner only). Everything anyone removed: products, shop products, combos, coupons,
 * shops, staff, riders, buyers, orders, master list entries and roles.
 * Restore puts it back; Delete for good removes it (only the owner can).
 * removedProducts / onRestoreProduct / onForgetProduct: the website's built-in products removed in Products.
 */
export default function BinPanel({ removedProducts = [], onRestoreProduct, onForgetProduct }) {
  const [items, setItems] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [kind, setKind] = useState("all");
  const [q, setQ] = useState("");

  const load = useCallback(async () => {
    try {
      setError("");
      const [bin, masters, combos, suppliers] = await Promise.all([fetchBin(), loadMasters().catch(() => []), fetchComboDocs(true).catch(() => []), loadSuppliers().catch(() => [])]);
      const list = bin.map((b) => ({ ...b, key: `bin-${b.id}`, source: "bin" }));
      masters
        .filter((m) => !m.active && !m.gone)
        .forEach((m) =>
          list.push({ key: `m-${m.id}`, source: "master", id: m.id, master: m, kind: m.kind === "role" ? ROLE_KIND[m.parent || ""] || "Role" : m.kind === "gst" ? "GST rate" : m.kind === SHOPTYPE_KIND ? "Shop type" : KINDS.find((k) => k.key === m.kind)?.one.replace(/^./, (c) => c.toUpperCase()) || "Master entry", label: m.kind === "gst" ? `GST rate · ${m.name}%` : m.name, by: "", at: "" }),
        );
      combos
        .filter((c) => c.deleted && !c.gone && BUILTIN_COMBOS.some((b) => b.id === c.baseId))
        .forEach((c) => list.push({ key: `c-${c.docId}`, source: "combo", path: c.path, kind: "Combo", label: BUILTIN_COMBOS.find((b) => b.id === c.baseId)?.name || c.name, by: "", at: "" }));
      suppliers.filter((s) => !s.active).forEach((s) => list.push({ key: `s-${s.id}`, source: "supplier", id: s.id, kind: "Supplier", label: `${s.name} · ${s.phone}`, by: "", at: "" }));
      setItems(list);
    } catch (e) {
      setError(e.message);
      setItems([]);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const all = [
    ...(items || []),
    ...removedProducts.map((p) => ({ key: `p-${p.id}`, source: "product", product: p, kind: "Product", label: p.name, by: "", at: "" })),
  ].sort((a, b) => String(b.at).localeCompare(String(a.at)));
  const kinds = [...new Set(all.map((x) => x.kind))].sort();
  const sq = q.trim().toLowerCase();
  const shown = all.filter((x) => (kind === "all" || x.kind === kind) && (!sq || [x.label, x.kind, x.by].some((v) => String(v || "").toLowerCase().includes(sq))));

  const run = async (x, what, fn) => {
    setBusy(x.key + what);
    try {
      await fn();
      await load();
    } catch (e) {
      showAlert(what === "restore" ? "Could not restore" : "Could not delete", e.message);
    } finally {
      setBusy("");
    }
  };

  const restore = (x) =>
    run(x, "restore", async () => {
      if (x.source === "bin") await restoreFromBin(x);
      else if (x.source === "master") {
        await setMasterActive(x.id, true);
        refreshCategories();
      } else if (x.source === "combo") {
        await patch(x.path.split("/documents/")[1], { deleted: { booleanValue: false } });
        refreshCombos();
      } else if (x.source === "supplier") await setSupplierActive("", x.id, true);
      else await onRestoreProduct?.(x.product);
    });

  const forget = (x) =>
    showAlert("Delete for good?", `"${x.label}" (${x.kind}) will be deleted and cannot be restored.`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete for good",
        style: "destructive",
        onPress: () =>
          run(x, "delete", async () => {
            if (x.source === "bin") await deleteForever(x);
            else if (x.source === "master") {
              // starter roles come back by themselves unless a hidden record says "gone"
              if (x.master.kind === "role") await saveMaster({ id: x.id, gone: true });
              else await deleteMaster(x.id);
            } else if (x.source === "combo") await patch(x.path.split("/documents/")[1], { gone: { booleanValue: true } });
            else if (x.source === "supplier") await deleteSupplier(x.id);
            else await onForgetProduct?.(x.product);
          }),
      },
    ]);

  return (
    <View style={styles.wrap} nativeID="bin-panel">
      <Text style={styles.title}>🗑 Bin</Text>
      <Text style={styles.sub}>Everything you, your staff or shops removed. Restore puts it back. Only you can delete for good.</Text>
      {error ? <Text style={styles.warn}>⚠ {error}</Text> : null}
      {items === null ? <ActivityIndicator color={GREEN} style={{ marginTop: 20 }} /> : null}
      {items !== null ? (
        <>
          <TextInput nativeID="bin-search" value={q} onChangeText={setQ} placeholder="Search name, type or who removed it" placeholderTextColor="#999" style={styles.input} />
          <View style={styles.chips}>
            {["all", ...kinds].map((k) => (
              <Pressable key={k} nativeID={`bin-kind-${k}`} onPress={() => setKind(k)} style={[styles.chip, kind === k && styles.chipOn]}>
                <Text style={[styles.chipText, kind === k && { color: "#fff" }]}>
                  {k === "all" ? "All" : k} ({k === "all" ? all.length : all.filter((x) => x.kind === k).length})
                </Text>
              </Pressable>
            ))}
          </View>
          {!shown.length ? <Text style={[styles.muted, { textAlign: "center", marginTop: 20 }]}>The Bin is empty.</Text> : null}
          {shown.map((x) => (
            <View key={x.key} nativeID={`bin-row-${x.key}`} style={styles.card}>
              <View style={{ flex: 1 }}>
                <Text style={styles.name}>{x.label || "(no name)"}</Text>
                <Text style={styles.muted}>
                  {x.kind}
                  {x.by ? ` · removed by ${x.by}` : ""}
                  {x.at ? ` · ${when(x.at)}` : ""}
                </Text>
              </View>
              <View style={styles.btns}>
                <Pressable nativeID={`bin-restore-${x.key}`} onPress={() => restore(x)} disabled={!!busy} style={styles.restoreBtn}>
                  {busy === x.key + "restore" ? <ActivityIndicator color="#155724" /> : <Text style={styles.restoreText}>↩ Restore</Text>}
                </Pressable>
                {/* the four starting shop types would come back by themselves, so they only stay removed */}
                {x.source === "master" && isStarterType(x.id) ? null : (
                  <Pressable nativeID={`bin-delete-${x.key}`} onPress={() => forget(x)} disabled={!!busy} style={styles.delBtn}>
                    {busy === x.key + "delete" ? <ActivityIndicator color="#721C24" /> : <Text style={styles.delText}>🗑 Delete for good</Text>}
                  </Pressable>
                )}
              </View>
            </View>
          ))}
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingTop: 8, paddingBottom: 30 },
  title: { fontSize: 22, fontWeight: "bold", color: GREEN },
  sub: { fontSize: 13, color: "#777", marginTop: 4, marginBottom: 12, lineHeight: 19 },
  warn: { fontSize: 13, color: "#856404", fontWeight: "700", marginTop: 12, backgroundColor: "#FFF3CD", padding: 10, borderRadius: 10 },
  input: { borderWidth: 1, borderColor: "#ddd", borderRadius: 10, padding: 10, fontSize: 14, color: "#222", backgroundColor: "#fff" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 10 },
  chip: { borderWidth: 1.5, borderColor: "#ddd", borderRadius: 16, paddingHorizontal: 12, paddingVertical: 6, backgroundColor: "#fff" },
  chipOn: { backgroundColor: GREEN, borderColor: GREEN },
  chipText: { fontWeight: "700", color: "#444", fontSize: 12 },
  card: { backgroundColor: "#fff", borderRadius: 12, borderWidth: 1, borderColor: "#eee", padding: 12, marginTop: 10, flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 10 },
  name: { fontSize: 15, fontWeight: "800", color: GREEN },
  muted: { fontSize: 12, color: "#888", marginTop: 2 },
  btns: { flexDirection: "row", gap: 8 },
  restoreBtn: { backgroundColor: "#D4EDDA", borderRadius: 10, paddingVertical: 9, paddingHorizontal: 14, alignItems: "center" },
  restoreText: { color: "#155724", fontWeight: "800" },
  delBtn: { backgroundColor: "#F8D7DA", borderRadius: 10, paddingVertical: 9, paddingHorizontal: 14, alignItems: "center" },
  delText: { color: "#721C24", fontWeight: "800" },
});
