import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { showAlert } from "../../lib/alert";
import { STAFF_ACTIONS, fetchStaffList, isRiderOnly } from "../../lib/staff";
import { SITE_ROLES, STAFF_ROLE_TABS, loadRoles, roleId, saveRole, setRoleActive } from "../../lib/roles";

const GREEN = "#1A2E1A";
const ACCENT = "#C4622D";
const label = (k) => [...STAFF_ROLE_TABS, ...STAFF_ACTIONS].find((p) => p.key === k)?.label || k;

/**
 * Admin -> Master -> 🔑 User roles (owner only).
 * Shop / Buyer / Delivery rider: what they can and cannot do (fixed by the website).
 * Staff: roles the owner creates and edits; staff with a role get its ticks.
 */
export default function RolesPanel() {
  const [tab, setTab] = useState("staff");
  const [roles, setRoles] = useState(null);
  const [staff, setStaff] = useState([]);
  const [editing, setEditing] = useState(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      setError("");
      const [r, s] = await Promise.all([loadRoles(), fetchStaffList().catch(() => [])]);
      setRoles(r);
      setStaff(s.filter((x) => !isRiderOnly(x.perms)));
    } catch (e) {
      setError(e.message);
      setRoles([]);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const countOf = (name) => staff.filter((s) => (s.role || "").trim().toLowerCase() === name.trim().toLowerCase()).length;
  const toggle = (k) => setEditing((e) => ({ ...e, perms: e.perms.includes(k) ? e.perms.filter((x) => x !== k) : [...e.perms, k] }));

  const save = async () => {
    const e = editing;
    const name = e.name.trim();
    if (!name) return showAlert("Name needed", "Type the role name, e.g. Billing staff.");
    if (!e.perms.some((k) => STAFF_ROLE_TABS.some((p) => p.key === k))) return showAlert("Choose access", "Tick at least one page this role can open.");
    if ((roles || []).some((r) => r.id !== e.id && r.name.trim().toLowerCase() === name.toLowerCase())) return showAlert("Already there", `A role named "${name}" is already in the list.`);
    const n = e.id ? countOf(e.oldName || name) : 0;
    const go = async () => {
      setBusy("save");
      try {
        const updated = await saveRole({ ...e, id: e.id || roleId(name) }, { oldName: e.oldName || "" });
        setEditing(null);
        await load();
        showAlert("Saved ✅", updated ? `Role saved. ${updated} staff with this role got the new access.` : "Role saved.");
      } catch (err) {
        showAlert("Could not save", err.message);
      } finally {
        setBusy("");
      }
    };
    if (n) showAlert("Update staff?", `${n} staff have the role "${e.oldName || name}". They will get this new access.`, [{ text: "Cancel", style: "cancel" }, { text: "Save", onPress: go }]);
    else go();
  };

  const toggleActive = async (r) => {
    setBusy(r.id);
    try {
      await setRoleActive(r, !r.active);
      await load();
    } catch (err) {
      showAlert("Could not change", err.message);
    } finally {
      setBusy("");
    }
  };

  return (
    <View style={styles.wrap}>
      <Text style={styles.title}>🔑 User roles</Text>
      <Text style={styles.sub}>Who can do what on the website. Staff roles can be changed here; Shop, Buyer and Delivery rider access is set by the website.</Text>

      <View style={styles.tabs}>
        {[...SITE_ROLES, { key: "staff", emoji: "🧑‍💼", label: "Staff" }].map((r) => (
          <Pressable key={r.key} nativeID={`role-tab-${r.key}`} onPress={() => setTab(r.key)} style={[styles.tabPill, tab === r.key && styles.tabOn]}>
            <Text style={[styles.tabText, tab === r.key && { color: "#fff" }]}>
              {r.emoji} {r.label}
            </Text>
          </Pressable>
        ))}
      </View>

      {SITE_ROLES.filter((r) => r.key === tab).map((r) => (
        <View key={r.key} nativeID={`role-${r.key}`} style={styles.card}>
          <Text style={styles.cardTitle}>
            {r.emoji} {r.label} role
          </Text>
          <Text style={styles.muted}>{r.who}</Text>
          <Text style={[styles.muted, { marginTop: 4 }]}>🔐 {r.login}</Text>
          <Text style={styles.head}>✅ Can</Text>
          {r.can.map((c) => (
            <Text key={c} style={styles.line}>
              • {c}
            </Text>
          ))}
          <Text style={styles.head}>🚫 Cannot</Text>
          {r.cannot.map((c) => (
            <Text key={c} style={[styles.line, { color: "#721C24" }]}>
              • {c}
            </Text>
          ))}
          <Text style={[styles.muted, { marginTop: 10 }]}>🔒 This access is fixed and checked by the security rules, so it cannot be changed here.</Text>
        </View>
      ))}

      {tab === "staff" ? (
        <View nativeID="role-staff">
          <View style={styles.card}>
            <Text style={styles.cardTitle}>👑 Admin (you)</Text>
            <Text style={styles.line}>Everything: all pages, Store settings, Users, Staff, Credit, Shops, Reports, User roles.</Text>
          </View>

          {editing ? (
            <View nativeID="role-form" style={styles.card}>
              <Text style={styles.cardTitle}>{editing.id ? `Edit role: ${editing.oldName}` : "➕ New staff role"}</Text>
              <Text style={styles.label}>Role name</Text>
              <TextInput nativeID="role-name" style={styles.input} value={editing.name} onChangeText={(v) => setEditing((e) => ({ ...e, name: v }))} placeholder="e.g. Billing staff" placeholderTextColor="#aaa" />
              <Text style={styles.label}>Pages they can open in Admin</Text>
              {[...STAFF_ROLE_TABS, ...STAFF_ACTIONS].map((p, i) => {
                const on = editing.perms.includes(p.key);
                return (
                  <View key={p.key}>
                    {i === STAFF_ROLE_TABS.length ? <Text style={styles.label}>What they can do there</Text> : null}
                    <Pressable nativeID={`role-perm-${p.key}`} onPress={() => toggle(p.key)} style={styles.permRow}>
                      <View style={[styles.box, on && styles.boxOn]}>{on ? <Text style={styles.tick}>✓</Text> : null}</View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.permLabel}>{p.label}</Text>
                        <Text style={styles.muted}>{p.help}</Text>
                      </View>
                    </Pressable>
                  </View>
                );
              })}
              <Text style={[styles.muted, { marginTop: 8 }]}>Without &quot;Can add &amp; edit&quot; they can only look. Store settings, Staff, Credit and Shops stay only for you.</Text>
              <View style={styles.btnRow}>
                <Pressable onPress={() => setEditing(null)} style={styles.cancelBtn}>
                  <Text style={styles.cancelText}>Cancel</Text>
                </Pressable>
                <Pressable nativeID="role-save" onPress={save} disabled={busy === "save"} style={styles.saveBtn}>
                  {busy === "save" ? <ActivityIndicator color="#fff" /> : <Text style={styles.saveText}>Save role</Text>}
                </Pressable>
              </View>
            </View>
          ) : (
            <Pressable nativeID="role-add" onPress={() => setEditing({ id: "", name: "", oldName: "", perms: ["orders"], saved: false })} style={[styles.createBtn, { marginTop: 12 }]}>
              <Text style={styles.createText}>➕ Add new staff role</Text>
            </Pressable>
          )}

          {error ? <Text style={styles.warn}>{error}</Text> : null}
          {roles === null ? <ActivityIndicator color={GREEN} style={{ marginTop: 20 }} /> : null}
          {(roles || []).map((r) => (
            <View key={r.id} nativeID={`role-row-${r.id}`} style={[styles.card, !r.active && { opacity: 0.55 }]}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Text style={[styles.cardTitle, { flex: 1 }]}>
                  🧑‍💼 {r.name}
                  {!r.active ? "  (removed)" : ""}
                </Text>
                <Text style={styles.muted}>{countOf(r.name)} staff</Text>
              </View>
              <View style={styles.chips}>
                {r.perms.map((k) => (
                  <Text key={k} style={[styles.chip, STAFF_ACTIONS.some((a) => a.key === k) && styles.chipAction]}>
                    {label(k)}
                  </Text>
                ))}
                {!r.perms.some((k) => STAFF_ACTIONS.some((a) => a.key === k)) ? <Text style={[styles.chip, styles.chipView]}>👁 View only</Text> : null}
              </View>
              <View style={styles.btnRow}>
                {r.active ? (
                  <Pressable nativeID={`role-edit-${r.id}`} onPress={() => setEditing({ ...r, oldName: r.name })} style={styles.editBtn}>
                    <Text style={styles.editText}>✏️ Edit</Text>
                  </Pressable>
                ) : null}
                <Pressable nativeID={`role-active-${r.id}`} onPress={() => toggleActive(r)} disabled={busy === r.id} style={r.active ? styles.delBtn : styles.editBtn}>
                  <Text style={r.active ? styles.delText : styles.editText}>{busy === r.id ? "..." : r.active ? "Remove" : "Restore"}</Text>
                </Pressable>
              </View>
            </View>
          ))}
          <Text style={[styles.muted, { marginTop: 10 }]}>Use these roles in Users → Staff when you add a staff member. Removing a role does not change staff who already have it.</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingTop: 8, paddingBottom: 30 },
  title: { fontSize: 22, fontWeight: "bold", color: GREEN },
  sub: { fontSize: 13, color: "#777", marginTop: 4, marginBottom: 12, lineHeight: 19 },
  tabs: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  tabPill: { borderWidth: 1.5, borderColor: "#ddd", borderRadius: 20, paddingHorizontal: 14, paddingVertical: 8, backgroundColor: "#fff" },
  tabOn: { backgroundColor: GREEN, borderColor: GREEN },
  tabText: { fontWeight: "800", color: "#444", fontSize: 13 },
  card: { backgroundColor: "#fff", borderRadius: 14, borderWidth: 1, borderColor: "#eee", padding: 14, marginTop: 12 },
  cardTitle: { fontSize: 16, fontWeight: "800", color: GREEN, marginBottom: 4 },
  head: { fontSize: 14, fontWeight: "800", color: GREEN, marginTop: 12, marginBottom: 4 },
  line: { fontSize: 13, color: "#333", lineHeight: 21 },
  label: { fontSize: 12, fontWeight: "700", color: "#555", marginTop: 12 },
  input: { borderWidth: 1, borderColor: "#ddd", borderRadius: 10, padding: 10, marginTop: 6, fontSize: 14, color: "#222", backgroundColor: "#FAFAF7" },
  muted: { fontSize: 12, color: "#888" },
  warn: { fontSize: 13, color: "#856404", fontWeight: "700", marginTop: 12, backgroundColor: "#FFF3CD", padding: 10, borderRadius: 10 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 8 },
  chip: { backgroundColor: "#E8F3E8", color: "#155724", borderRadius: 12, paddingHorizontal: 10, paddingVertical: 4, fontSize: 12, fontWeight: "700", overflow: "hidden" },
  chipAction: { backgroundColor: "#FFE5CC", color: ACCENT },
  chipView: { backgroundColor: "#eee", color: "#555" },
  permRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: "#f2f2f2" },
  box: { width: 24, height: 24, borderRadius: 6, borderWidth: 2, borderColor: "#bbb", alignItems: "center", justifyContent: "center" },
  boxOn: { backgroundColor: GREEN, borderColor: GREEN },
  tick: { color: "#fff", fontWeight: "900", fontSize: 14 },
  permLabel: { fontSize: 14, fontWeight: "700", color: "#222" },
  btnRow: { flexDirection: "row", gap: 10, marginTop: 12 },
  cancelBtn: { borderWidth: 1.5, borderColor: "#ccc", borderRadius: 12, paddingHorizontal: 18, justifyContent: "center" },
  cancelText: { color: "#555", fontWeight: "700" },
  saveBtn: { flex: 1, backgroundColor: ACCENT, borderRadius: 12, paddingVertical: 14, alignItems: "center" },
  saveText: { color: "#fff", fontWeight: "bold", fontSize: 15 },
  createBtn: { backgroundColor: GREEN, borderRadius: 12, paddingVertical: 14, alignItems: "center" },
  createText: { color: "#fff", fontWeight: "bold", fontSize: 15 },
  editBtn: { flex: 1, backgroundColor: "#CCE5FF", borderRadius: 10, paddingVertical: 10, alignItems: "center" },
  editText: { color: "#004085", fontWeight: "700" },
  delBtn: { backgroundColor: "#F8D7DA", borderRadius: 10, paddingVertical: 10, paddingHorizontal: 16, alignItems: "center" },
  delText: { color: "#721C24", fontWeight: "700" },
});
