import { Pressable, StyleSheet, Text, View } from "react-native";
import { ACTS, ROLE_TYPES, useRoles } from "../../lib/roles";

const GREEN = "#1A2E1A";
const ACCENT = "#C4622D";

/**
 * Role buttons + tick boxes for one shop or rider (roles from Admin -> Master -> 🔑 User roles).
 * Tapping a role sets its ticks; the owner can still tick / untick boxes just for this person.
 * type "shop" | "rider"; perms = their ticks; onChange({ role, perms }).
 */
/**
 * The tick list of one role type. Shops: one row per page with its own ➕ Add / ✏️ Edit / 🗑 Remove
 * buttons - green = allowed, red = not allowed, grey = not used on that page.
 */
export function PermList({ type, perms, onChange, idPrefix = "role" }) {
  const def = ROLE_TYPES[type];
  const toggle = (k) => {
    if (!def.perPage) return onChange(perms.includes(k) ? perms.filter((x) => x !== k) : [...perms, k]);
    const [page, act] = k.split(":");
    if (!act) return onChange(perms.includes(page) ? perms.filter((x) => x !== page && !x.startsWith(`${page}:`)) : [...perms, page]);
    // giving an action also opens its page
    return onChange(perms.includes(k) ? perms.filter((x) => x !== k) : [...new Set([...perms, page, k])]);
  };
  const row = (p) => {
    const on = perms.includes(p.key);
    return (
      <View key={p.key} style={styles.permRow}>
        <Pressable nativeID={`${idPrefix}-perm-${p.key}`} onPress={() => toggle(p.key)} style={styles.permMain}>
          <View style={[styles.box, on && styles.boxOn]}>{on ? <Text style={styles.tick}>✓</Text> : null}</View>
          <View style={{ flex: 1 }}>
            <Text style={styles.permLabel}>{p.label}</Text>
            <Text style={styles.muted}>{p.help}</Text>
          </View>
        </Pressable>
        {def.perPage ? (
          <View style={styles.acts}>
            {ACTS.map((a) => {
              const used = p.acts.includes(a.key);
              const yes = used && on && perms.includes(`${p.key}:${a.key}`);
              return (
                <Pressable
                  key={a.key}
                  nativeID={`${idPrefix}-act-${p.key}-${a.key}`}
                  disabled={!used}
                  onPress={() => toggle(`${p.key}:${a.key}`)}
                  style={[styles.act, !used ? styles.actNone : yes ? styles.actYes : styles.actNo]}
                >
                  <Text style={[styles.actText, !used ? { color: "#aaa" } : yes ? { color: "#155724" } : { color: "#B3261E" }]}>
                    {!used ? "–" : yes ? "✓" : "✕"} {a.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        ) : null}
      </View>
    );
  };
  return (
    <View>
      <Text style={styles.label}>{def.pagesTitle}</Text>
      {def.perPage ? <Text style={styles.muted}>Green ✓ = the shop can do it. Red ✕ = it cannot. Tap to change.</Text> : null}
      {def.pages.map(row)}
      {def.actions.length ? <Text style={styles.label}>{def.actionsTitle}</Text> : null}
      {def.actions.map(row)}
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
  permRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 10, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: "#f2f2f2" },
  permMain: { flexDirection: "row", alignItems: "center", gap: 12, flex: 1, minWidth: 220 },
  acts: { flexDirection: "row", gap: 6 },
  act: { borderWidth: 1.5, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6, minWidth: 78, alignItems: "center" },
  actYes: { backgroundColor: "#D4EDDA", borderColor: "#7FB27F" },
  actNo: { backgroundColor: "#F8D7DA", borderColor: "#E8A1A8" },
  actNone: { backgroundColor: "#f4f4f4", borderColor: "#e5e5e5" },
  actText: { fontWeight: "800", fontSize: 12 },
  box: { width: 24, height: 24, borderRadius: 6, borderWidth: 2, borderColor: "#bbb", alignItems: "center", justifyContent: "center", backgroundColor: "#fff" },
  boxOn: { backgroundColor: GREEN, borderColor: GREEN },
  tick: { color: "#fff", fontWeight: "900", fontSize: 14 },
  permLabel: { fontSize: 14, fontWeight: "700", color: "#222" },
});
