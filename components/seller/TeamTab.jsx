import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { COLORS } from "../../constants/store";
import { showAlert } from "../../lib/alert";
import { useLang } from "../../lib/i18n";
import { ACTS, ALL_SHOP, SHOP_ONLY_TICKS, SHOP_PAGES, expandShopPerms, useRoles } from "../../lib/roles";
import { createMember, fetchTeam, removeMember, saveMember } from "../../lib/shopTeam";

// Shop screen -> Settings -> 👥 My team (shop owner only).
// The owner adds a Manager / Billing person with their own login and ticks. Ticks can never go beyond
// the shop's plan (Kadai Veedhi gives the plan in Admin; firestore.rules checks both).
// Roles (Manager, Billing ...) come from Admin -> Master -> User roles -> Shop team.
const EMPTY = { uid: "", name: "", phone: "", email: "", password: "", role: "", perms: [], active: true };

export default function TeamTab({ shop }) {
  const { t } = useLang();
  const roles = useRoles("team");
  const [list, setList] = useState(null);
  const [error, setError] = useState("");
  const [form, setForm] = useState(null); // null = closed; EMPTY = new; member = edit
  const [busy, setBusy] = useState("");
  const plan = Array.isArray(shop.perms) ? expandShopPerms(shop.perms) : [...ALL_SHOP];
  const inPlan = (k) => plan.includes(k);

  const load = useCallback(async () => {
    try {
      setError("");
      setList(await fetchTeam(shop.id));
    } catch (e) {
      setError(e.message);
      setList([]);
    }
  }, [shop.id]);
  useEffect(() => {
    load();
  }, [load]);

  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));
  const pickRole = (r) => setForm((f) => ({ ...f, role: r.name, perms: r.perms.filter(inPlan) }));
  const toggle = (k) =>
    setForm((f) => {
      const on = f.perms.includes(k);
      if (k.includes(":")) return { ...f, perms: on ? f.perms.filter((x) => x !== k) : [...f.perms, k, k.split(":")[0]] };
      // page off -> its actions off too
      return { ...f, perms: on ? f.perms.filter((x) => x !== k && !x.startsWith(`${k}:`)) : [...f.perms, k] };
    });

  const save = async () => {
    const f = form;
    if (f.name.trim().length < 2) return showAlert(t("Name needed"), t("Type the person's name."));
    if (!f.uid) {
      const mobile = f.phone.replace(/\D/g, "");
      if (!f.email.trim() && !/^[6-9]\d{9}$/.test(mobile)) return showAlert(t("Login needed"), t("Type a 10-digit mobile number or an email - they log in with it."));
      if (f.password.length < 6) return showAlert(t("Password"), t("Password must be at least 6 characters."));
    }
    if (!f.perms.some((k) => SHOP_PAGES.some((p) => p.key === k))) return showAlert(t("Choose access"), t("Tick at least one page."));
    setBusy("save");
    try {
      const data = { ...f, perms: [...new Set(f.perms)].filter(inPlan) };
      if (f.uid) await saveMember({ ...data, shopId: shop.id });
      else await createMember(shop.id, data);
      showAlert("✅", f.uid ? t("Saved.") : t("{name} can now log in at kadaiveedhistore.com/shop-login with the mobile number (or email) and password you gave.", { name: f.name.trim() }));
      setForm(null);
      await load();
    } catch (e) {
      showAlert(t("Not saved"), e.message);
    } finally {
      setBusy("");
    }
  };

  const setActive = async (m, active) => {
    setBusy(m.uid);
    try {
      await saveMember({ ...m, active });
      await load();
    } catch (e) {
      showAlert(t("Not saved"), e.message);
    } finally {
      setBusy("");
    }
  };

  const remove = (m) =>
    showAlert(t("Remove {name}?", { name: m.name }), t("Their login will not open your shop any more."), [
      { text: t("Cancel"), style: "cancel" },
      {
        text: t("Remove"),
        style: "destructive",
        onPress: async () => {
          setBusy(m.uid);
          try {
            await removeMember(m, shop.shopName);
            await load();
          } catch (e) {
            showAlert(t("Not removed"), e.message);
          } finally {
            setBusy("");
          }
        },
      },
    ]);

  const pageLabel = (k) => t(SHOP_PAGES.find((p) => p.key === k)?.label || k);
  const summary = (m) =>
    SHOP_PAGES.filter((p) => m.perms.includes(p.key))
      .map((p) => {
        const a = ACTS.filter((x) => m.perms.includes(`${p.key}:${x.key}`)).map((x) => x.emoji).join("");
        return `${t(p.label)}${a ? ` ${a}` : " 👁"}`;
      })
      .join(" · ");

  return (
    <View style={styles.wrap} nativeID="team-tab">
      <Text style={styles.h1}>👥 {t("My team")}</Text>
      <Text style={styles.muted}>{t("Add your manager or billing person. Each gets their own login and only the pages you tick.")}</Text>
      {error ? <Text style={styles.bad}>⚠️ {error}</Text> : null}

      {form ? (
        <View style={styles.card} nativeID="team-form">
          <Text style={styles.h2}>{form.uid ? `✏️ ${form.name}` : `➕ ${t("Add a person")}`}</Text>
          <TextInput nativeID="team-name" value={form.name} onChangeText={set("name")} placeholder={t("Name")} placeholderTextColor="#999" style={styles.input} />
          {form.uid ? (
            <Text style={styles.muted}>
              {t("Login")}: {form.phone || form.email}
            </Text>
          ) : (
            <>
              <TextInput nativeID="team-phone" value={form.phone} onChangeText={(v) => set("phone")(v.replace(/[^\d]/g, "").slice(0, 10))} keyboardType="phone-pad" placeholder={t("Mobile number")} placeholderTextColor="#999" style={styles.input} />
              <TextInput nativeID="team-email" value={form.email} onChangeText={set("email")} autoCapitalize="none" keyboardType="email-address" placeholder={t("Email (optional)")} placeholderTextColor="#999" style={styles.input} />
              <TextInput nativeID="team-password" value={form.password} onChangeText={set("password")} secureTextEntry placeholder={t("Password (6 or more letters)")} placeholderTextColor="#999" style={styles.input} />
            </>
          )}
          <Text style={styles.label}>{t("Role")}</Text>
          <View style={styles.chips}>
            {roles.map((r) => (
              <Pressable key={r.id} nativeID={`team-role-${r.id}`} onPress={() => pickRole(r)} style={[styles.chip, form.role === r.name && styles.chipOn]}>
                <Text style={[styles.chipText, form.role === r.name && { color: "#fff" }]}>{t(r.name)}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={styles.label}>{t("What they can open and do")}</Text>
          {SHOP_PAGES.filter((p) => inPlan(p.key)).map((p) => {
            const on = form.perms.includes(p.key);
            return (
              <View key={p.key} style={styles.permRow}>
                <Pressable nativeID={`team-perm-${p.key}`} onPress={() => toggle(p.key)} style={styles.permMain}>
                  <View style={[styles.box, on && styles.boxOn]}>{on ? <Text style={styles.tick}>✓</Text> : null}</View>
                  <Text style={styles.permLabel}>{pageLabel(p.key)}</Text>
                </Pressable>
                {on
                  ? p.acts
                      .filter((a) => inPlan(`${p.key}:${a}`) && !SHOP_ONLY_TICKS.includes(`${p.key}:${a}`))
                      .map((a) => {
                        const k = `${p.key}:${a}`;
                        const yes = form.perms.includes(k);
                        const act = ACTS.find((x) => x.key === a);
                        return (
                          <Pressable key={k} nativeID={`team-act-${p.key}-${a}`} onPress={() => toggle(k)} style={[styles.act, yes ? styles.actYes : styles.actNo]}>
                            <Text style={styles.actText}>
                              {yes ? "✓" : "✕"} {act.emoji} {t(act.label)}
                            </Text>
                          </Pressable>
                        );
                      })
                  : null}
              </View>
            );
          })}
          <Text style={[styles.muted, { marginTop: 6 }]}>{t("Only the pages in your shop plan are shown.")}</Text>
          <View style={styles.btnRow}>
            <Pressable nativeID="team-save" disabled={!!busy} onPress={save} style={[styles.btn, styles.btnSolid]}>
              {busy === "save" ? <ActivityIndicator color="#fff" /> : <Text style={[styles.btnText, { color: "#fff" }]}>{form.uid ? t("Save") : t("Add")}</Text>}
            </Pressable>
            <Pressable nativeID="team-cancel" onPress={() => setForm(null)} style={styles.btn}>
              <Text style={styles.btnText}>{t("Cancel")}</Text>
            </Pressable>
          </View>
        </View>
      ) : (
        <Pressable
          nativeID="team-add"
          onPress={() => {
            const first = roles[0];
            setForm({ ...EMPTY, role: first?.name || "", perms: (first?.perms || []).filter(inPlan) });
          }}
          style={[styles.btn, styles.btnSolid, { alignSelf: "flex-start" }]}
        >
          <Text style={[styles.btnText, { color: "#fff" }]}>➕ {t("Add a person")}</Text>
        </Pressable>
      )}

      {list === null ? <ActivityIndicator color={COLORS.green} style={{ marginTop: 20 }} /> : null}
      {list && !list.length ? <Text style={styles.muted}>{t("No one added yet.")}</Text> : null}
      {(list || []).map((m) => (
        <View key={m.uid} nativeID={`team-row-${m.uid}`} style={[styles.card, !m.active && { opacity: 0.6 }]}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <View style={{ flex: 1 }}>
              <Text style={styles.name}>
                {m.name} · {t(m.role || "Team")}
              </Text>
              <Text style={styles.muted}>
                {t("Login")}: {m.phone || m.email}
              </Text>
            </View>
            {busy === m.uid ? (
              <ActivityIndicator color={COLORS.green} />
            ) : (
              <View style={{ alignItems: "center" }}>
                <Switch nativeID={`team-active-${m.uid}`} value={m.active} onValueChange={(v) => setActive(m, v)} />
                <Text style={styles.small}>{m.active ? t("Login on") : t("Login off")}</Text>
              </View>
            )}
          </View>
          <Text style={styles.small}>{summary(m) || "-"}</Text>
          <View style={styles.btnRow}>
            <Pressable nativeID={`team-edit-${m.uid}`} onPress={() => setForm({ ...EMPTY, ...m, password: "" })} style={styles.btn}>
              <Text style={styles.btnText}>✏️ {t("Edit")}</Text>
            </Pressable>
            <Pressable nativeID={`team-remove-${m.uid}`} onPress={() => remove(m)} style={[styles.btn, { borderColor: COLORS.danger }]}>
              <Text style={[styles.btnText, { color: COLORS.danger }]}>🗑 {t("Remove")}</Text>
            </Pressable>
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 12, maxWidth: 820 },
  h1: { fontSize: 22, fontWeight: "800", color: COLORS.green },
  h2: { fontSize: 16, fontWeight: "800", color: COLORS.green, marginBottom: 8 },
  muted: { color: COLORS.muted, fontSize: 13, lineHeight: 19 },
  small: { color: COLORS.muted, fontSize: 12, marginTop: 4 },
  bad: { color: COLORS.danger, fontWeight: "700" },
  card: { backgroundColor: "#fff", borderRadius: 12, padding: 14, borderWidth: 1, borderColor: "#E7E2D6" },
  name: { fontSize: 15, fontWeight: "800", color: COLORS.green },
  label: { fontSize: 13, fontWeight: "700", color: COLORS.green, marginTop: 10, marginBottom: 6 },
  input: { borderWidth: 1, borderColor: "#E7E2D6", borderRadius: 10, padding: 11, fontSize: 15, marginBottom: 8, backgroundColor: "#FAF7F0", color: COLORS.green },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { borderWidth: 1.5, borderColor: "#ddd", borderRadius: 16, paddingHorizontal: 12, paddingVertical: 7, backgroundColor: "#fff" },
  chipOn: { backgroundColor: COLORS.terracotta, borderColor: COLORS.terracotta },
  chipText: { fontWeight: "700", color: "#444", fontSize: 13 },
  permRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: "#f2f2f2" },
  permMain: { flexDirection: "row", alignItems: "center", gap: 10, minWidth: 180, flex: 1 },
  box: { width: 24, height: 24, borderRadius: 6, borderWidth: 2, borderColor: "#bbb", alignItems: "center", justifyContent: "center", backgroundColor: "#fff" },
  boxOn: { backgroundColor: COLORS.green, borderColor: COLORS.green },
  tick: { color: "#fff", fontWeight: "900", fontSize: 14 },
  permLabel: { fontSize: 14, fontWeight: "700", color: "#222" },
  act: { borderWidth: 1.5, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6 },
  actYes: { backgroundColor: "#D4EDDA", borderColor: "#7FB27F" },
  actNo: { backgroundColor: "#F8D7DA", borderColor: "#E8A1A8" },
  actText: { fontWeight: "800", fontSize: 12 },
  btnRow: { flexDirection: "row", gap: 8, marginTop: 10, flexWrap: "wrap" },
  btn: { borderWidth: 1.5, borderColor: COLORS.green, borderRadius: 10, paddingVertical: 10, paddingHorizontal: 16, alignItems: "center", justifyContent: "center" },
  btnSolid: { backgroundColor: COLORS.green },
  btnText: { fontWeight: "800", color: COLORS.green, fontSize: 14 },
});
