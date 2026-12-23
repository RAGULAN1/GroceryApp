import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { showAlert } from "../../lib/alert";
import { FChip, FRow, FSearch, FilterPanel } from "./AdminFilters";
import { makeTempPassword } from "../../lib/sellerAccounts";
import { resetLoginPassword } from "../../lib/push";
import { ADMIN_LEVEL_PERMS, STAFF_ACTIONS, STAFF_EMAIL_DOMAIN, STAFF_PERMS, createStaff, deleteStaff, fetchStaffList, isRiderOnly, saveStaff, sendStaffPasswordReset } from "../../lib/staff";
import UserTabs, { daysAgo, timeOf } from "./UserTabs";
import { RIDER_KEYS, RIDER_PERMS, useStaffRoles } from "../../lib/roles";
import RolePicker from "./RolePicker";

const GREEN = "#1A2E1A";
const ACCENT = "#C4622D";
const EMPTY = { name: "", email: "", phone: "", password: "", role: "Order packing", perms: ["orders"], active: true };
const EMPTY_RIDER = { ...EMPTY, role: "Delivery rider", perms: ["delivery", ...RIDER_KEYS] };
const DONE = ["Delivered", "Cancelled"];

/**
 * Admin -> 👥 Users -> 🧑‍💼 Staff / 🛵 Delivery riders (owner only): create, edit, turn off and remove logins.
 * kind "rider" = logins with only 🛵 Delivery access; kind "staff" = everyone else. orders = Admin's orders.
 * superAdmin = the owner: only they can make, change or remove Admins (level "admin"). Admins manage staff and riders.
 */
export default function StaffManager({ kind = "", orders = [], superAdmin = false }) {
  const [list, setList] = useState(null);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(null);
  const [busy, setBusy] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [staffSearch, setStaffSearch] = useState("");
  const [staffShow, setStaffShow] = useState("all");
  const [tab, setTab] = useState("all");
  const riders = kind === "rider";
  // job chips: the owner's roles from Master -> User roles (+ the fixed Delivery rider role)
  const staffRoles = useStaffRoles();
  const presets = [...staffRoles.map((r) => ({ role: r.name, perms: r.perms.filter((k) => !STAFF_ACTIONS.some((a) => a.key === k)), actions: r.perms.filter((k) => STAFF_ACTIONS.some((a) => a.key === k)) })), { role: "Delivery rider", perms: ["delivery"], actions: [] }];

  const load = useCallback(async () => {
    try {
      setError("");
      setList(await fetchStaffList());
    } catch (e) {
      setError(e.message);
      setList([]);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const isNew = editing && !editing.uid;
  const sq = staffSearch.trim().toLowerCase();
  // rider work from the orders: on the way now, cash collected but not handed over yet
  const work = {};
  for (const o of orders) {
    const f = o.fields || {};
    const uid = f.riderUid?.stringValue;
    if (!uid) continue;
    const w = (work[uid] ||= { onWay: 0, cash: 0, cashOrders: 0 });
    if (!DONE.includes(f.status?.stringValue)) w.onWay += 1;
    const cash = Number(f.cashCollected?.integerValue || f.cashCollected?.stringValue || 0);
    if (cash > 0 && f.cashSettled?.stringValue !== "yes") {
      w.cash += cash;
      w.cashOrders += 1;
    }
  }
  const mine = (list || []).filter((s) => !kind || (riders ? isRiderOnly(s.perms) : !isRiderOnly(s.perms)));
  const week = daysAgo(7);
  const TESTS = {
    new: (s) => timeOf(s.createdAt) >= week,
    live: (s) => s.active && (work[s.uid]?.onWay || 0) > 0,
    pay: (s) => (work[s.uid]?.cash || 0) > 0,
    active: (s) => s.active,
    inactive: (s) => !s.active,
    all: () => true,
  };
  const word = riders ? "riders" : "staff";
  const tabs = [
    { key: "new", label: `🆕 New ${word}`, hint: "Added in the last 7 days." },
    ...(riders
      ? [
          { key: "live", label: "🛵 Riders on delivery", hint: "Riders with an order on the way now." },
          { key: "pay", label: "💵 Cash to collect", hint: "Cash-on-delivery money the rider collected and has not handed over. Mark it received in Orders → Deliveries / pickups." },
        ]
      : []),
    { key: "active", label: `● Active ${word}`, hint: "Can log in." },
    { key: "inactive", label: `○ Inactive ${word}`, hint: "Turned off - cannot log in." },
    { key: "all", label: `All ${word}` },
  ].map((t) => ({ ...t, count: mine.filter(TESTS[t.key]).length }));
  const shownStaff = mine.filter((s) => {
    if (kind && !(TESTS[tab] || TESTS.all)(s)) return false;
    if (staffShow === "active" && !s.active) return false;
    if (staffShow === "blocked" && s.active) return false;
    if (staffShow === "edit" && !s.perms.includes("edit")) return false;
    if (staffShow === "view" && (s.perms.includes("edit") || s.perms.includes("delete"))) return false;
    return !sq || [s.name, s.email, s.phone, s.role].some((v) => (v || "").toLowerCase().includes(sq));
  });
  const change = (k, v) => setEditing((e) => ({ ...e, [k]: v }));
  const togglePerm = (k) =>
    setEditing((e) => ({ ...e, perms: e.perms.includes(k) ? e.perms.filter((x) => x !== k) : [...e.perms, k] }));
  // a role sets its tabs and its "can edit / can delete" (a role with no actions keeps what the owner ticked)
  const applyPreset = (p) =>
    setEditing((e) => ({ ...e, role: p.role, perms: [...p.perms, ...(p.actions.length ? p.actions : e.perms.filter((k) => STAFF_ACTIONS.some((a) => a.key === k)))] }));

  const save = async () => {
    const e = editing.level === "admin" ? { ...editing, role: "Admin", perms: [...ADMIN_LEVEL_PERMS] } : { ...editing, level: "" };
    if (!e.name.trim()) return showAlert("Name needed", "Please type the staff member's name.");
    const mob = String(e.phone || "").replace(/\D/g, "").slice(-10);
    if (isNew && !e.email.trim() && !/^[6-9]\d{9}$/.test(mob)) return showAlert("Login needed", "Type an email, or a 10-digit mobile number - they log in with it.");
    if (e.email.trim() && !e.email.includes("@")) return showAlert("Email", "That email address is not valid.");
    if (isNew && (e.password || "").length < 6) return showAlert("Password", "Password must be at least 6 characters.");
    if (!e.perms.some((k) => STAFF_PERMS.some((p) => p.key === k))) return showAlert("Choose access", "Tick at least one tab this person can use.");
    setBusy("save");
    try {
      if (isNew) {
        await createStaff(e);
        showAlert(
          e.level === "admin" ? "Admin login created ✓" : "Staff login created ✓",
          `${e.name} can now log in at kadaiveedhistore.com${e.level === "admin" ? "/admin-login" : isRiderOnly(e.perms) ? "/rider-login" : "/staff-login"}\n\nLogin: ${e.email.trim() || mob}\nPassword: the one you typed\n\nPlease give them the password privately.`,
        );
      } else {
        await saveStaff(e);
        showAlert("Saved ✓", `${e.name}'s access is updated. It applies the next time they open Admin.`);
      }
      setEditing(null);
      setShowPw(false);
      load();
    } catch (err) {
      showAlert("Could not save", err.message);
    } finally {
      setBusy("");
    }
  };

  const toggleActive = async (s) => {
    setBusy(s.uid);
    try {
      await saveStaff({ ...s, active: !s.active });
      await load();
    } catch (err) {
      showAlert("Error", err.message);
    } finally {
      setBusy("");
    }
  };

  const resetPassword = (s) =>
    showAlert("Reset password", `Send a "set new password" email to ${s.email}?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Send email",
        onPress: async () => {
          try {
            await sendStaffPasswordReset(s.email);
            showAlert("Email sent ✓", `${s.name} will get an email to set a new password.`);
          } catch (err) {
            showAlert("Error", err.message);
          }
        },
      },
    ]);

  // no email (e.g. riders): the owner sets a new temporary password and gives it to them
  const [tempPw, setTempPw] = useState("");
  const newTempPassword = (s) =>
    showAlert("New temporary password?", `${s.name}'s old password stops working.`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Set new password",
        onPress: async () => {
          try {
            const pw = makeTempPassword();
            await resetLoginPassword(s.uid, pw);
            setTempPw(pw);
          } catch (err) {
            showAlert("Could not reset", err.message);
          }
        },
      },
    ]);

  const remove = (s) =>
    showAlert(`Remove ${s.name}?`, "They will not be able to log in any more. It goes to the 🗑 Bin - you can restore it from Admin → Bin.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Remove",
        style: "destructive",
        onPress: async () => {
          setBusy(s.uid);
          try {
            await deleteStaff(s);
            setEditing(null);
            await load();
          } catch (err) {
            showAlert("Error", err.message);
          } finally {
            setBusy("");
          }
        },
      },
    ]);

  // ---------- editor ----------
  if (editing) {
    return (
      <View style={styles.wrap}>
        <Text style={styles.title}>{isNew ? (editing.level === "admin" ? "➕ New Admin login" : "➕ New staff login") : `✏️ ${editing.name}`}</Text>
        {superAdmin && !riders ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Login type</Text>
            <View style={styles.chips}>
              {[["", "🧑‍💼 Staff"], ["admin", "🛡️ Admin"]].map(([k, l]) => (
                <Pressable key={k || "staff"} nativeID={`level-${k || "staff"}`} onPress={() => change("level", k)} style={[styles.chip, (editing.level || "") === k && styles.chipOn]}>
                  <Text style={[styles.chipText, (editing.level || "") === k && { color: "#fff" }]}>{l}</Text>
                </Pressable>
              ))}
            </View>
            <Text style={styles.muted}>
              {editing.level === "admin"
                ? "🛡️ Admin: opens every Admin page, can add / edit / remove staff and riders and change store settings. Only you (Super Admin) keep the 🗑 Bin and 🖥️ Server, and only you can make or change Admins. Logs in at kadaiveedhistore.com/admin-login."
                : "🧑‍💼 Staff: only the pages and actions you tick below."}
            </Text>
          </View>
        ) : null}

        <View style={styles.card}>
          <Label>Name *</Label>
          <TextInput style={styles.input} value={editing.name} onChangeText={(v) => change("name", v)} placeholder="e.g. Murugan" placeholderTextColor="#aaa" />
          <Label>Login email (or leave empty - the mobile number below becomes the login)</Label>
          <TextInput
            style={[styles.input, !isNew && styles.inputLocked]}
            value={editing.email}
            onChangeText={(v) => change("email", v)}
            editable={isNew}
            autoCapitalize="none"
            keyboardType="email-address"
            placeholder="e.g. murugan.kadaiveedhi@gmail.com"
            placeholderTextColor="#aaa"
          />
          {!isNew ? <Text style={styles.muted}>The email can&apos;t be changed. To use a different email, remove this staff member and create a new login.</Text> : null}
          {isNew ? (
            <>
              <Label>Password * (at least 6 characters)</Label>
              <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
                <TextInput
                  style={[styles.input, { flex: 1 }]}
                  value={editing.password}
                  onChangeText={(v) => change("password", v)}
                  secureTextEntry={!showPw}
                  autoCapitalize="none"
                  placeholder="Password for this person"
                  placeholderTextColor="#aaa"
                />
                <Pressable onPress={() => setShowPw(!showPw)} style={[styles.smallBtn, { marginTop: 6 }]}>
                  <Text style={styles.smallBtnText}>{showPw ? "Hide" : "Show"}</Text>
                </Pressable>
              </View>
            </>
          ) : null}
          <Label>Phone</Label>
          <TextInput style={styles.input} value={editing.phone} onChangeText={(v) => change("phone", v)} keyboardType="phone-pad" placeholder="e.g. 98765 43210" placeholderTextColor="#aaa" />
        </View>

        {riders ? (
          <View style={styles.card}>
            <RolePicker
              type="rider"
              idPrefix="rider"
              role={editing.role}
              // older riders without rider ticks can do everything
              perms={editing.perms.some((k) => RIDER_KEYS.includes(k)) ? editing.perms.filter((k) => k !== "delivery") : [...RIDER_KEYS]}
              onChange={({ role, perms }) => setEditing((e) => ({ ...e, role, perms: ["delivery", ...perms] }))}
            />
            <View style={styles.activeRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.cardTitle}>Login allowed</Text>
                <Text style={styles.muted}>Turn off to block this rider (e.g. on leave).</Text>
              </View>
              <Switch value={editing.active !== false} onValueChange={(v) => change("active", v)} trackColor={{ true: "#7FB27F" }} thumbColor={editing.active !== false ? GREEN : "#ccc"} />
            </View>
          </View>
        ) : editing.level === "admin" ? (
          <View style={styles.activeRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.cardTitle}>Login allowed</Text>
              <Text style={styles.muted}>Turn off to block this Admin without deleting.</Text>
            </View>
            <Switch value={editing.active !== false} onValueChange={(v) => change("active", v)} trackColor={{ true: "#7FB27F" }} thumbColor={editing.active !== false ? GREEN : "#ccc"} />
          </View>
        ) : (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Job / role</Text>
          <View style={styles.chips}>
            {presets.map((p) => (
              <Pressable key={p.role} onPress={() => applyPreset(p)} style={[styles.chip, editing.role === p.role && styles.chipOn]}>
                <Text style={[styles.chipText, editing.role === p.role && { color: "#fff" }]}>{p.role}</Text>
              </Pressable>
            ))}
          </View>
          <TextInput style={styles.input} value={editing.role} onChangeText={(v) => change("role", v)} placeholder="Or type a role, e.g. Delivery boy" placeholderTextColor="#aaa" />

          <Text style={[styles.cardTitle, { marginTop: 14 }]}>What can they open in Admin?</Text>
          {STAFF_PERMS.map((p) => {
            const on = editing.perms.includes(p.key);
            return (
              <Pressable key={p.key} onPress={() => togglePerm(p.key)} style={styles.permRow}>
                <View style={[styles.box, on && styles.boxOn]}>{on ? <Text style={styles.tick}>✓</Text> : null}</View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.permLabel}>{p.label}</Text>
                  <Text style={styles.muted}>{p.help}</Text>
                </View>
              </Pressable>
            );
          })}
          <Text style={[styles.muted, { marginTop: 8 }]}>🔒 Store settings, Staff and Shops are only for the owner and Admins.</Text>

          <Text style={[styles.cardTitle, { marginTop: 16 }]}>What can they change?</Text>
          <Text style={styles.muted}>Leave both off for &quot;view only&quot; - they can look but not change anything.</Text>
          {STAFF_ACTIONS.map((p) => {
            const on = editing.perms.includes(p.key);
            return (
              <Pressable key={p.key} onPress={() => togglePerm(p.key)} style={styles.permRow}>
                <View style={[styles.box, on && styles.boxOn, on && p.key === "delete" && { backgroundColor: "#B3261E", borderColor: "#B3261E" }]}>
                  {on ? <Text style={styles.tick}>✓</Text> : null}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.permLabel}>{p.label}</Text>
                  <Text style={styles.muted}>{p.help}</Text>
                </View>
              </Pressable>
            );
          })}

          <View style={styles.activeRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.cardTitle}>Login allowed</Text>
              <Text style={styles.muted}>Turn off to block this person (e.g. on leave) without deleting.</Text>
            </View>
            <Switch value={editing.active !== false} onValueChange={(v) => change("active", v)} trackColor={{ true: "#7FB27F" }} thumbColor={editing.active !== false ? GREEN : "#ccc"} />
          </View>
        </View>
        )}

        <View style={styles.btnRow}>
          <Pressable style={styles.cancelBtn} onPress={() => { setEditing(null); setShowPw(false); }} disabled={busy === "save"}>
            <Text style={styles.cancelText}>Cancel</Text>
          </Pressable>
          <Pressable style={[styles.saveBtn, busy === "save" && { opacity: 0.6 }]} onPress={save} disabled={busy === "save"}>
            {busy === "save" ? <ActivityIndicator color="#fff" /> : <Text style={styles.saveText}>{isNew ? "➕ Create login" : "💾 Save"}</Text>}
          </Pressable>
        </View>
        {!isNew ? (
          <View style={styles.btnRow}>
            {!String(editing.email).endsWith(`@${STAFF_EMAIL_DOMAIN}`) ? (
              <Pressable style={styles.editBtn} onPress={() => resetPassword(editing)}>
                <Text style={styles.editText}>✉️ Send password reset email</Text>
              </Pressable>
            ) : null}
            <Pressable nativeID="staff-newpw" style={styles.editBtn} onPress={() => newTempPassword(editing)}>
              <Text style={styles.editText}>🔑 New temporary password</Text>
            </Pressable>
            {tempPw ? <Text style={{ fontWeight: "800", color: "#1A2E1A", alignSelf: "center" }}>New password: {tempPw} (give it to them now)</Text> : null}
            <Pressable style={styles.delBtn} onPress={() => remove(editing)}>
              <Text style={styles.delText}>🗑 Remove</Text>
            </Pressable>
          </View>
        ) : null}
        <View style={{ height: 120 }} />
      </View>
    );
  }

  // ---------- list ----------
  return (
    <View style={styles.wrap}>
      <Text style={styles.title}>{riders ? "🛵 Delivery riders" : "🧑‍💼 Staff logins"}</Text>
      {riders ? (
        <Text style={styles.sub}>
          Each rider logs in at kadaiveedhistore.com/rider-login with their mobile number (or email) and password and sees only the orders you give them.
        </Text>
      ) : (
      <Text style={styles.sub}>
        Create logins for workers, office staff and delivery riders. Staff log in at kadaiveedhistore.com/staff-login and riders at kadaiveedhistore.com/rider-login with their email (or
        mobile number) and password, and sees only the Admin tabs you tick. Riders (only &quot;🛵 Delivery rider&quot; ticked) get the rider screen.
      </Text>
      )}
      <Pressable nativeID="add-login" style={styles.createBtn} onPress={() => setEditing(riders ? { ...EMPTY_RIDER, perms: [...EMPTY_RIDER.perms] } : { ...EMPTY, perms: [...EMPTY.perms] })}>
        <Text style={styles.createText}>{riders ? "➕ Add new rider" : "➕ Create staff login"}</Text>
      </Pressable>
      {kind && list ? (
        <View style={{ marginTop: 12 }}>
          <UserTabs tabs={tabs} active={tab} onChange={setTab} />
        </View>
      ) : null}

      {error ? <Text style={styles.warn}>⚠ {error}</Text> : null}
      {list === null ? <ActivityIndicator color={GREEN} style={{ marginTop: 20 }} /> : null}
      {list && mine.length > 1 ? (
        <View style={{ marginTop: 12 }}>
          <FilterPanel active={!!staffSearch || staffShow !== "all"} onClear={() => { setStaffSearch(""); setStaffShow("all"); }} count={shownStaff.length} noun="staff">
            <FSearch value={staffSearch} onChange={setStaffSearch} placeholder="Search name, email, phone or role" />
            <FRow label="Show:">
              {(kind ? [["all", "All"], ["edit", "✏️ Can edit"], ["view", "👁 View only"]] : [["all", "All"], ["active", "● Active"], ["blocked", "○ Blocked"], ["edit", "✏️ Can edit"], ["view", "👁 View only"]]).map(([k, l]) => (
                <FChip key={k} label={l} active={staffShow === k} onPress={() => setStaffShow(k)} />
              ))}
            </FRow>
          </FilterPanel>
        </View>
      ) : null}
      {list && mine.length === 0 && !error ? <Text style={[styles.muted, { textAlign: "center", marginTop: 20 }]}>{riders ? "No riders yet." : "No staff yet."}</Text> : null}
      {list && mine.length > 0 && shownStaff.length === 0 ? <Text style={[styles.muted, { textAlign: "center", marginTop: 20 }]}>Nobody here.</Text> : null}

      {shownStaff.map((s) => (
        <Pressable
          key={s.uid}
          nativeID={`staff-row-${s.uid}`}
          onPress={() =>
            s.level === "admin" && !superAdmin
              ? showAlert("🛡️ Admin", `${s.name} is an Admin. Only the Super Admin (owner) can change or remove an Admin.`)
              : setEditing({ ...s, perms: [...s.perms] })
          }
          style={[styles.card, !s.active && { opacity: 0.6 }]}
        >
          <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 10 }}>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>{(s.name || "?").charAt(0).toUpperCase()}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.name}>{s.name}</Text>
              <Text style={styles.muted}>
                {s.role || "Staff"} · {s.email}
                {s.phone ? ` · ${s.phone}` : ""}
              </Text>
              {work[s.uid]?.onWay ? <Text style={[styles.permsLine, { color: "#155724" }]}>🛵 {work[s.uid].onWay} order(s) on the way</Text> : null}
              {work[s.uid]?.cash ? (
                <Text nativeID={`rider-cash-${s.uid}`} style={[styles.permsLine, { color: "#B3261E", fontWeight: "800" }]}>
                  💵 ₹{work[s.uid].cash} cash to collect ({work[s.uid].cashOrders} orders)
                </Text>
              ) : null}
              {s.level === "admin" ? (
                <Text style={[styles.permsLine, { color: "#004085", fontWeight: "800" }]}>🛡️ Admin · every page except Bin and Server</Text>
              ) : riders ? (
                <Text style={styles.permsLine}>
                  Can: {s.perms.some((k) => RIDER_KEYS.includes(k)) ? RIDER_PERMS.filter((p) => s.perms.includes(p.key)).map((p) => p.label).join(", ") : "everything (no role yet)"}
                </Text>
              ) : (
              <Text style={styles.permsLine}>
                Can open: {s.perms.map((k) => STAFF_PERMS.find((p) => p.key === k)?.label).filter(Boolean).join(", ") || "nothing"}
              </Text>
              )}
              {riders || s.level === "admin" ? null : <Text style={[styles.permsLine, { color: s.perms.includes("edit") || s.perms.includes("delete") ? "#856404" : "#555" }]}>
                {s.perms.includes("edit") && s.perms.includes("delete")
                  ? "✏️ Can edit · 🗑 Can delete"
                  : s.perms.includes("edit")
                    ? "✏️ Can edit · no delete"
                    : s.perms.includes("delete")
                      ? "🗑 Can delete · no edit"
                      : "👁 View only"}
              </Text>}
            </View>
            <Pressable
              onPress={() => toggleActive(s)}
              disabled={busy === s.uid}
              style={[styles.pill, s.active ? styles.pillOn : styles.pillOff, busy === s.uid && { opacity: 0.5 }]}
            >
              <Text style={[styles.pillText, { color: s.active ? "#155724" : "#721C24" }]}>{busy === s.uid ? "..." : s.active ? "● Active" : "○ Inactive"}</Text>
            </Pressable>
          </View>
          <Text style={[styles.muted, { marginTop: 6 }]}>Tap to edit access →</Text>
        </Pressable>
      ))}
      <View style={{ height: 120 }} />
    </View>
  );
}

const Label = ({ children }) => <Text style={styles.label}>{children}</Text>;

const styles = StyleSheet.create({
  wrap: { paddingTop: 8 },
  title: { fontSize: 22, fontWeight: "bold", color: GREEN },
  sub: { fontSize: 13, color: "#777", marginTop: 4, marginBottom: 12, lineHeight: 19 },
  card: { backgroundColor: "#fff", borderRadius: 14, borderWidth: 1, borderColor: "#eee", padding: 14, marginTop: 12 },
  cardTitle: { fontSize: 15, fontWeight: "800", color: GREEN },
  label: { fontSize: 12, fontWeight: "700", color: "#555", marginTop: 10 },
  input: { borderWidth: 1, borderColor: "#ddd", borderRadius: 10, padding: 10, marginTop: 6, fontSize: 14, color: "#222", backgroundColor: "#FAFAF7" },
  inputLocked: { backgroundColor: "#EEE", color: "#777" },
  muted: { fontSize: 12, color: "#888" },
  warn: { fontSize: 13, color: "#856404", fontWeight: "700", marginTop: 12, backgroundColor: "#FFF3CD", padding: 10, borderRadius: 10 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 8 },
  chip: { borderWidth: 1.5, borderColor: "#ddd", borderRadius: 16, paddingHorizontal: 12, paddingVertical: 7 },
  chipOn: { backgroundColor: ACCENT, borderColor: ACCENT },
  chipText: { fontWeight: "700", color: "#444", fontSize: 13 },
  permRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: "#f2f2f2" },
  box: { width: 24, height: 24, borderRadius: 6, borderWidth: 2, borderColor: "#bbb", alignItems: "center", justifyContent: "center" },
  boxOn: { backgroundColor: GREEN, borderColor: GREEN },
  tick: { color: "#fff", fontWeight: "900", fontSize: 14 },
  permLabel: { fontSize: 14, fontWeight: "700", color: "#222" },
  activeRow: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 16 },
  btnRow: { flexDirection: "row", gap: 10, marginTop: 12 },
  cancelBtn: { borderWidth: 1.5, borderColor: "#ccc", borderRadius: 12, paddingHorizontal: 18, justifyContent: "center" },
  cancelText: { color: "#555", fontWeight: "700" },
  saveBtn: { flex: 1, backgroundColor: ACCENT, borderRadius: 12, paddingVertical: 14, alignItems: "center" },
  saveText: { color: "#fff", fontWeight: "bold", fontSize: 15 },
  smallBtn: { borderWidth: 1, borderColor: "#ccc", borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10 },
  smallBtnText: { fontWeight: "700", color: "#444" },
  createBtn: { backgroundColor: GREEN, borderRadius: 12, paddingVertical: 14, alignItems: "center" },
  createText: { color: "#fff", fontWeight: "bold", fontSize: 15 },
  avatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: "#FFE5CC", alignItems: "center", justifyContent: "center" },
  avatarText: { fontSize: 18, fontWeight: "900", color: ACCENT },
  name: { fontSize: 16, fontWeight: "900", color: GREEN },
  permsLine: { fontSize: 12, color: "#155724", marginTop: 4, fontWeight: "600" },
  pill: { borderRadius: 20, paddingHorizontal: 12, paddingVertical: 6, borderWidth: 1.5 },
  pillOn: { backgroundColor: "#D4EDDA", borderColor: "#7FB27F" },
  pillOff: { backgroundColor: "#F8D7DA", borderColor: "#E8A1A8" },
  pillText: { fontSize: 12, fontWeight: "800" },
  editBtn: { flex: 1, backgroundColor: "#CCE5FF", borderRadius: 10, paddingVertical: 10, alignItems: "center" },
  editText: { color: "#004085", fontWeight: "700" },
  delBtn: { backgroundColor: "#F8D7DA", borderRadius: 10, paddingVertical: 10, paddingHorizontal: 16, alignItems: "center" },
  delText: { color: "#721C24", fontWeight: "700" },
});
