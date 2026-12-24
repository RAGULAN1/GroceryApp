import { Pressable, StyleSheet, Text, View } from "react-native";
import { ROLE_TYPES, tickList, useRoles } from "../../lib/roles";

const GREEN = "#1A2E1A";
const ACCENT = "#C4622D";

/**
 * Role buttons + tick boxes for one shop or rider (roles from Admin -> Master -> 🔑 User roles).
 * Tapping a role sets its ticks; the owner can still tick / untick boxes just for this person.
 * type "shop" | "rider"; perms = their ticks; onChange({ role, perms }).
 */
/** The tick list of one role type: one plain sentence per tick box (lib/roles.js PLAIN). */
export function PermList({ type, perms, onChange, idPrefix = "role" }) {
  const def = ROLE_TYPES[type];
  const toggle = (k) => {
    if (!def.perPage) return onChange(perms.includes(k) ? perms.filter((x) => x !== k) : [...perms, k]);
    const [page, act] = k.split(":");
    if (!act) return onChange(perms.includes(page) ? perms.filter((x) => x !== page && !x.startsWith(`${page}:`)) : [...perms, page]);
    // giving an action also opens its page
    return onChange(perms.includes(k) ? perms.filter((x) => x !== k) : [...new Set([...perms, page, k])]);
  };
  return (
    <View style={{ marginTop: 6 }}>
      {tickList(type).map(({ key, label }) => {
        const on = perms.includes(key);
        const [page, act] = key.split(":");
        return (
          <Pressable key={key} nativeID={act ? `${idPrefix}-act-${page}-${act}` : `${idPrefix}-perm-${key}`} onPress={() => toggle(key)} style={styles.tickRow} accessibilityRole="checkbox" accessibilityState={{ checked: on }}>
            <View style={[styles.box, on && styles.boxOn]}>{on ? <Text style={styles.tick}>✓</Text> : null}</View>
            <Text style={styles.tickLabel}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export default function RolePicker({ type, role, perms, onChange, idPrefix = "rp" }) {
  const roles = useRoles(type);
  return (
    <View nativeID={`${idPrefix}-roles`}>
      <Text style={styles.title}>{type === "shop" ? "📦 Plan" : "🔑 Role"}</Text>
      <View style={styles.chips}>
        {roles.map((r) => (
          <Pressable key={r.id} nativeID={`${idPrefix}-role-${r.id}`} onPress={() => onChange({ role: r.name, perms: [...r.perms] })} style={[styles.chip, role === r.name && styles.chipOn]}>
            <Text style={[styles.chipText, role === r.name && { color: "#fff" }]}>{r.name}</Text>
          </Pressable>
        ))}
      </View>
      <PermList type={type} perms={perms} idPrefix={idPrefix} onChange={(next) => onChange({ role, perms: next })} />
      <Text style={[styles.muted, { marginTop: 6 }]}>{type === "shop" ? "Change plans in Master → User roles → Shop plans. Ticks here are just for this shop." : "Change roles in Master → User roles. Ticks here are just for this rider."}</Text>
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
  tickRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 8 },
  box: { width: 26, height: 26, borderRadius: 6, borderWidth: 2, borderColor: "#888", alignItems: "center", justifyContent: "center", backgroundColor: "#fff" },
  boxOn: { backgroundColor: "#0B5A35", borderColor: "#0B5A35" },
  tick: { color: "#fff", fontWeight: "900", fontSize: 15 },
  tickLabel: { fontSize: 15, color: "#222", flex: 1 },
});
