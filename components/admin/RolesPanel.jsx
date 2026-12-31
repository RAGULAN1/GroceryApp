import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { showAlert } from "../../lib/alert";
import { fetchStaffList, isRiderOnly } from "../../lib/staff";
import { fetchAllShops } from "../../lib/shops";
import { fetchAllTeam } from "../../lib/shopTeam";
import { PermList } from "./RolePicker";
import { BUYER_ROLE, SHOP_PAGES, ACTS, ROLE_TYPES, loadAllRoles, roleId, roleOf, saveRole, setRoleActive } from "../../lib/roles";

const GREEN = "#1A2E1A";
const ACCENT = "#C4622D";
const TABS = [
  { key: "shop", emoji: "🏪", label: "Shop plans" },
  { key: "buyer", emoji: "🛒", label: "Buyer" },
  { key: "rider", emoji: "🛵", label: "Delivery rider" },
  { key: "staff", emoji: "🧑‍💼", label: "Staff" },
  { key: "team", emoji: "👥", label: "Shop team" },
];
const NOUN = { shop: "shops", rider: "riders", staff: "staff", team: "shop team members" };
// shops get a "pack" (Trial, Billing Pack, Full Pack); riders and staff get a "role"
const WORD = { shop: "plan", rider: "role", staff: "role", team: "role" };
const EXAMPLE = { team: "e.g. Manager", shop: "e.g. Billing Pack", rider: "e.g. Bike rider", staff: "e.g. Billing staff" };
const INTRO = {
  staff: 'Make staff roles such as "Order packing" and tick what each can do. Everyone with the role gets the new ticks when you save.',
  shop: 'Make shop plans such as "Billing Pack" and tick what shops on that plan can do. Every shop on the plan gets the new ticks when you save.',
  rider: 'Make rider roles such as "Bike rider" and tick what each can do. Everyone with the role gets the new ticks when you save.',
  team: 'Shop owners give these roles to their own people. Tick what each can do - never more than their shop\'s plan. Everyone with the role gets the new ticks when you save.',
};
const NOUN_ROLE = { staff: "staff roles", shop: "shop plans", rider: "rider roles", team: "shop team roles" };
const WHERE = { team: "the shop screen → Settings → My team (each shop owner picks one for their people; they never get more than the shop's plan)", shop: "Users → Shops → ⋮ → Edit", rider: "Users → Delivery riders", staff: "Users → Staff" };

/**
 * Admin -> Master -> 🔑 User roles (owner only).
 * Shop, Delivery rider and Staff roles: the owner ticks what each role can do; everyone with that role gets it.
 * Buyer: fixed by the website (shown only). Removed roles go to the 🗑 Bin.
 */
export default function RolesPanel() {
  const [tab, setTab] = useState("shop");
  const [roles, setRoles] = useState(null);
  const [people, setPeople] = useState({ staff: [], rider: [], shop: [] });
  const [editing, setEditing] = useState(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      setError("");
      const [r, s, shops, team] = await Promise.all([loadAllRoles(), fetchStaffList().catch(() => []), fetchAllShops().catch(() => []), fetchAllTeam().catch(() => [])]);
      setRoles(r);
      setPeople({ staff: s.filter((x) => !isRiderOnly(x.perms)), rider: s.filter((x) => isRiderOnly(x.perms)), shop: shops, team });
    } catch (e) {
      setError(e.message);
      setRoles({ staff: [], rider: [], shop: [], team: [] });
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const type = tab;
  const def = ROLE_TYPES[type];
  const list = (roles?.[type] || []).filter((r) => r.active);
  const removedRoles = (roles?.[type] || []).filter((r) => !r.active);
  const countOf = (name) => (people[type] || []).filter((p) => roleOf(type, p).toLowerCase() === name.trim().toLowerCase()).length;
  const label = (k) => [...(def?.pages || []), ...(def?.actions || [])].find((p) => p.key === k)?.label || k;

  const save = async () => {
    const e = editing;
    const name = e.name.trim();
    if (!name) return showAlert("Name needed", `Type the ${WORD[type]} name, ${EXAMPLE[type]}.`);
    if (!e.perms.some((k) => def.pages.some((p) => p.key === k))) return showAlert("Choose access", "Tick at least one box.");
    if ((roles?.[type] || []).some((r) => r.id !== e.id && r.name.trim().toLowerCase() === name.toLowerCase())) return showAlert("Already there", `A ${WORD[type]} named "${name}" is already in the list.`);
    const n = e.id ? countOf(e.oldName || name) : 0;
    const go = async () => {
      setBusy("save");
      try {
        const updated = await saveRole(type, { ...e, id: e.id || roleId(type, name) }, { oldName: e.oldName || "" });
        setEditing(null);
        await load();
        const W = WORD[type].replace(/^./, (c) => c.toUpperCase());
        showAlert("Saved ✅", updated ? `${W} saved. ${updated} ${NOUN[type]} with this ${WORD[type]} got the new access.` : `${W} saved.`);
      } catch (err) {
        showAlert("Could not save", err.message);
      } finally {
        setBusy("");
      }
    };
    if (n) showAlert(`Update ${NOUN[type]}?`, `${n} ${NOUN[type]} have the ${WORD[type]} "${e.oldName || name}". They will get this new access.`, [{ text: "Cancel", style: "cancel" }, { text: "Save", onPress: go }]);
    else go();
  };

  // the form sits under the list - bring it into view
  const openForm = (e) => {
    setEditing(e);
    if (Platform.OS === "web") setTimeout(() => document.getElementById("role-form")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  };

  const remove = (r) =>
    showAlert(`Remove ${WORD[type]}?`, `"${r.name}" goes to the 🗑 Bin. ${NOUN[type].replace(/^./, (c) => c.toUpperCase())} who already have it keep their ticks.`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Remove",
        onPress: async () => {
          setBusy(r.id);
          try {
            await setRoleActive(r, false);
            await load();
          } catch (err) {
            showAlert("Could not remove", err.message);
          } finally {
            setBusy("");
          }
        },
      },
    ]);

  const restore = async (r) => {
    setBusy(r.id);
    try {
      await setRoleActive(r, true);
      await load();
    } catch (err) {
      showAlert("Could not restore", err.message);
    } finally {
      setBusy("");
    }
  };

  return (
    <View style={styles.wrap}>
      <Text style={styles.title}>🔑 User roles</Text>
      <Text style={styles.sub}>Make roles and tick what each one can do. Then give a role to each shop, rider or staff member - you can still change ticks just for one person.</Text>

      <View style={styles.tabs}>
        {TABS.map((r) => (
          <Pressable key={r.key} nativeID={`role-tab-${r.key}`} onPress={() => { setTab(r.key); setEditing(null); }} style={[styles.tabPill, tab === r.key && styles.tabOn]}>
            <Text style={[styles.tabText, tab === r.key && { color: "#fff" }]}>
              {r.emoji} {r.label}
            </Text>
          </Pressable>
        ))}
      </View>

      {tab === "buyer" ? (
        <View nativeID="role-buyer" style={styles.card}>
          <Text style={styles.cardTitle}>🛒 Buyer</Text>
          <Text style={styles.muted}>{BUYER_ROLE.who}</Text>
          <Text style={styles.head}>✅ Can</Text>
          {BUYER_ROLE.can.map((c) => (
            <Text key={c} style={styles.line}>
              • {c}
            </Text>
          ))}
          <Text style={styles.head}>🚫 Cannot</Text>
          {BUYER_ROLE.cannot.map((c) => (
            <Text key={c} style={[styles.line, { color: "#721C24" }]}>
              • {c}
            </Text>
          ))}
          <Text style={[styles.muted, { marginTop: 10 }]}>🔒 Every buyer has the same access.</Text>
        </View>
      ) : (
        <View nativeID={`role-${type}`}>
          {type === "staff" ? (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>👑 Admin (you)</Text>
              <Text style={styles.line}>Everything: all pages, Store settings, Users, Staff, Credit, Shops, Reports, User roles, 🗑 Bin (only you can delete for good).</Text>
            </View>
          ) : null}

          <Text style={styles.intro}>{INTRO[type]}</Text>
          {roles !== null && !list.length ? <Text style={styles.intro}>No {NOUN_ROLE[type]} yet.</Text> : null}
          {error ? <Text style={styles.warn}>{error}</Text> : null}
          {roles === null ? <ActivityIndicator color={GREEN} style={{ marginTop: 20 }} /> : null}
          {list.map((r) => (
            <View key={r.id} nativeID={`role-row-${r.id}`} style={styles.card}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Text style={[styles.cardTitle, { flex: 1 }]}>
                  {def.emoji} {r.name}
                </Text>
                <Text style={styles.muted}>
                  {countOf(r.name)} {NOUN[type]}
                </Text>
              </View>
              <View style={styles.chips}>
                {def.perPage
                  ? SHOP_PAGES.filter((p) => r.perms.includes(p.key)).map((p) => {
                      const a = ACTS.filter((x) => r.perms.includes(`${p.key}:${x.key}`));
                      return (
                        <Text key={p.key} style={[styles.chip, a.length && styles.chipAction]}>
                          {p.label}
                          {a.length ? ` · ${a.map((x) => x.emoji).join("")}` : " · 👁"}
                        </Text>
                      );
                    })
                  : null}
                {def.perPage ? null : r.perms.map((k) => (
                  <Text key={k} style={[styles.chip, def.actions.some((a) => a.key === k) && styles.chipAction]}>
                    {label(k)}
                  </Text>
                ))}
                {!def.perPage && def.actions.length && !r.perms.some((k) => def.actions.some((a) => a.key === k)) ? <Text style={[styles.chip, styles.chipView]}>👁 View only</Text> : null}
              </View>
              <View style={styles.btnRow}>
                <Pressable nativeID={`role-edit-${r.id}`} onPress={() => openForm({ ...r, oldName: r.name })} style={styles.editBtn}>
                  <Text style={styles.editText}>✏️ Edit</Text>
                </Pressable>
                <Pressable nativeID={`role-remove-${r.id}`} onPress={() => remove(r)} disabled={busy === r.id} style={styles.delBtn}>
                  <Text style={styles.delText}>{busy === r.id ? "..." : "🗑 Remove"}</Text>
                </Pressable>
              </View>
            </View>
          ))}
          {removedRoles.length ? (
            <View nativeID="role-removed" style={styles.card}>
              <Text style={styles.cardTitle}>🗑 Removed ({removedRoles.length})</Text>
              {removedRoles.map((r) => (
                <View key={r.id} nativeID={`role-removed-${r.id}`} style={[styles.btnRow, { alignItems: "center", marginTop: 8 }]}>
                  <Text style={[styles.muted, { flex: 1 }]}>
                    {def.emoji} {r.name}
                  </Text>
                  <Pressable nativeID={`role-restore-${r.id}`} onPress={() => restore(r)} disabled={busy === r.id} style={styles.editBtn}>
                    <Text style={styles.editText}>{busy === r.id ? "..." : "↩️ Restore"}</Text>
                  </Pressable>
                </View>
              ))}
              <Text style={[styles.muted, { marginTop: 8 }]}>Only the owner can delete them for good (Admin → Bin).</Text>
            </View>
          ) : null}
          {editing ? (
            <View nativeID="role-form" style={styles.formCard}>
              <Text style={styles.formTitle}>{editing.id ? `✏️ Edit ${WORD[type]}: ${editing.oldName}` : type === "shop" ? "➕ New plan" : "➕ New role"}</Text>
              <Text style={styles.formLabel}>{type === "shop" ? "Plan name" : "Role name"}</Text>
              <TextInput nativeID="role-name" style={styles.formInput} value={editing.name} onChangeText={(v) => setEditing((e) => ({ ...e, name: v }))} placeholder={EXAMPLE[type]} placeholderTextColor="#888" />
              <PermList type={type} perms={editing.perms} onChange={(perms) => setEditing((e) => ({ ...e, perms }))} />
              <View style={styles.formBtns}>
                <Pressable nativeID="role-save" onPress={save} disabled={busy === "save"} style={styles.formSave}>
                  {busy === "save" ? <ActivityIndicator color="#fff" /> : <Text style={styles.formSaveText}>Save {WORD[type]}</Text>}
                </Pressable>
                <Pressable nativeID="role-cancel" onPress={() => setEditing(null)} style={styles.formCancel}>
                  <Text style={styles.formCancelText}>Cancel</Text>
                </Pressable>
              </View>
            </View>
          ) : (
            <Pressable nativeID="role-add" onPress={() => openForm({ id: "", name: "", oldName: "", perms: [def.pages[0].key], saved: false })} style={[styles.createBtn, { marginTop: 12 }]}>
              <Text style={styles.createText}>{type === "shop" ? "➕ Add new shop plan" : `➕ Add new ${def.label.toLowerCase()} role`}</Text>
            </Pressable>
          )}
          <Text style={[styles.muted, { marginTop: 10 }]}>Give these {WORD[type]}s in {WHERE[type]}.{type === "shop" ? " Shops you already have keep their own ticks until you give them a plan." : ""}</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingTop: 8, paddingBottom: 30 },
  intro: { fontSize: 15, color: "#222", marginTop: 14, lineHeight: 22 },
  formCard: { backgroundColor: "#EFF5E6", borderRadius: 16, padding: 20, marginTop: 16, maxWidth: 880 },
  formTitle: { fontSize: 20, fontWeight: "800", color: "#1A2E1A" },
  formLabel: { fontSize: 15, fontWeight: "800", color: "#1A2E1A", marginTop: 16 },
  formInput: { borderWidth: 1, borderColor: "#ddd", borderRadius: 12, paddingHorizontal: 14, paddingVertical: 14, marginTop: 8, fontSize: 15, color: "#222", backgroundColor: "#fff" },
  formBtns: { flexDirection: "row", gap: 10, marginTop: 16 },
  formSave: { backgroundColor: "#0B5A35", borderRadius: 12, paddingVertical: 16, paddingHorizontal: 22, alignItems: "center", justifyContent: "center", minWidth: 120 },
  formSaveText: { color: "#fff", fontWeight: "800", fontSize: 16 },
  formCancel: { backgroundColor: "#fff", borderWidth: 1, borderColor: "#ddd", borderRadius: 12, paddingVertical: 16, paddingHorizontal: 22, alignItems: "center", justifyContent: "center" },
  formCancelText: { color: "#0B5A35", fontWeight: "800", fontSize: 16 },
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
