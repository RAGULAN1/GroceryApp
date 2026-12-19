import { Pressable, StyleSheet, Text, View } from "react-native";
import { ROLE_TYPES, useRoles } from "../../lib/roles";

const GREEN = "#1A2E1A";
const ACCENT = "#C4622D";

/**
 * Role buttons + tick boxes for one shop or rider (roles from Admin -> Master -> 🔑 User roles).
 * Tapping a role sets its ticks; the owner can still tick / untick boxes just for this person.
 * type "shop" | "rider"; perms = their ticks; onChange({ role, perms }).
 */
export default function RolePicker({ type, role, perms, onChange, idPrefix = "rp" }) {
  const roles = useRoles(type);
  const def = ROLE_TYPES[type];
  const toggle = (k) => onChange({ role, perms: perms.includes(k) ? perms.filter((x) => x !== k) : [...perms, k] });
  const box = (p) => {
    const on = perms.includes(p.key);
    return (
      <Pressable key={p.key} nativeID={`${idPrefix}-perm-${p.key}`} onPress={() => toggle(p.key)} style={styles.permRow}>
        <View style={[styles.box, on && styles.boxOn]}>{on ? <Text style={styles.tick}>✓</Text> : null}</View>
        <View style={{ flex: 1 }}>
          <Text style={styles.permLabel}>{p.label}</Text>
          <Text style={styles.muted}>{p.help}</Text>
        </View>
      </Pressable>
    );
  };
  return (
    <View nativeID={`${idPrefix}-roles`}>
      <Text style={styles.title}>🔑 Role</Text>
      <View style={styles.chips}>
        {roles.map((r) => (
          <Pressable key={r.id} nativeID={`${idPrefix}-role-${r.id}`} onPress={() => onChange({ role: r.name, perms: [...r.perms] })} style={[styles.chip, role === r.name && styles.chipOn]}>
            <Text style={[styles.chipText, role === r.name && { color: "#fff" }]}>{r.name}</Text>
          </Pressable>
        ))}
      </View>
      <Text style={styles.label}>{def.pagesTitle}</Text>
      {def.pages.map(box)}
      {def.actions.length ? <Text style={styles.label}>{def.actionsTitle}</Text> : null}
      {def.actions.map(box)}
      <Text style={[styles.muted, { marginTop: 6 }]}>Change roles in Master → User roles. Ticks here are just for this {type === "shop" ? "shop" : "rider"}.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 15, fontWeight: "800", color: GREEN, marginTop: 6 },
  label: { fontSize: 12, fontWeight: "700", color: "#555", marginTop: 12 },
  muted: { fontSize: 12, color: "#888" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 8 },
  chip: { borderWidth: 1.5, borderColor: "#ddd", borderRadius: 16, paddingHorizontal: 12, paddingVertical: 7, backgroundColor: "#fff" },
  chipOn: { backgroundColor: ACCENT, borderColor: ACCENT },
  chipText: { fontWeight: "700", color: "#444", fontSize: 13 },
  permRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: "#f2f2f2" },
  box: { width: 24, height: 24, borderRadius: 6, borderWidth: 2, borderColor: "#bbb", alignItems: "center", justifyContent: "center", backgroundColor: "#fff" },
  boxOn: { backgroundColor: GREEN, borderColor: GREEN },
  tick: { color: "#fff", fontWeight: "900", fontSize: 14 },
  permLabel: { fontSize: 14, fontWeight: "700", color: "#222" },
});
