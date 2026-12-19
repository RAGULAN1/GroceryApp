import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { showAlert } from "../../lib/alert";
import { SHOP_DELIVERY, SHOP_PLANS, SHOP_STATUS, deleteShop, fetchAllShops, nextPaidUntil, planDue, setShopPlan, setShopStatus } from "../../lib/shops";
import { FSearch, FilterPanel } from "./AdminFilters";
import UserTabs, { daysAgo, timeOf } from "./UserTabs";
import ShopSales from "./ShopSales";
import AddShopForm from "./AddShopForm";
import EditShopForm from "./EditShopForm";
import { hasRealEmail, newTempPasswordForShop, resetSellerPassword } from "../../lib/sellerAccounts";
import { whatsappLink } from "../../lib/orderText";

const GREEN = "#1A2E1A";
const ACCENT = "#C4622D";
const when = (iso) => (iso ? new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "");

/** Admin -> 👥 Users -> 🏪 Shops (owner only): add partner shops (creates their seller login), plan payment, block / unblock, sales. */
export default function ShopsManager({ orders = [] }) {
  const [list, setList] = useState(null);
  const [error, setError] = useState("");
  const [show, setShow] = useState("all");
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState("");
  const [notes, setNotes] = useState({});
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState("");
  const [newPw, setNewPw] = useState({}); // shop id -> new temporary password (shown once)

  const load = useCallback(async () => {
    try {
      setError("");
      const all = await fetchAllShops();
      setList(all);
      // open on "New shops" when something is waiting
      setShow((cur) => (cur === "all" && all.some((x) => x.status === "pending") ? "new" : cur));
    } catch (e) {
      setError(e.message);
      setList([]);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const change = async (shop, status) => {
    const note = (notes[shop.id] ?? shop.adminNote ?? "").trim();
    setBusy(shop.id + status);
    try {
      const saved = await setShopStatus(shop.id, status, note);
      setList((l) => l.map((x) => (x.id === shop.id ? saved : x)));
    } catch (e) {
      showAlert("Could not change", e.message);
    } finally {
      setBusy("");
    }
  };

  const remove = (shop) =>
    showAlert("Delete this application?", `"${shop.shopName}" will be removed. The owner can apply again.`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          try {
            await deleteShop(shop.id);
            setList((l) => l.filter((x) => x.id !== shop.id));
          } catch (e) {
            showAlert("Could not delete", e.message);
          }
        },
      },
    ]);

  if (list === null) return <ActivityIndicator color={GREEN} style={{ marginTop: 30 }} />;

  // last order of each shop (Active = an order in the last 30 days)
  const lastOrder = {};
  for (const o of orders) {
    const f = o.fields || {};
    const id = f.shopId?.stringValue;
    const t = timeOf(f.createdAt?.stringValue || o.createTime);
    if (id && t > (lastOrder[id] || 0)) lastOrder[id] = t;
  }
  const month = daysAgo(30);
  const TESTS = {
    new: (x) => x.status === "pending",
    live: (x) => x.status === "approved",
    pay: (x) => planDue(x),
    active: (x) => x.status === "approved" && (lastOrder[x.id] || 0) >= month,
    inactive: (x) => x.status === "blocked" || x.status === "rejected" || (x.status === "approved" && (lastOrder[x.id] || 0) < month),
    all: () => true,
  };
  const tabs = [
    { key: "new", label: "🆕 New shops", hint: "Waiting for your check. Approve to make them live." },
    { key: "live", label: "✅ Shops live", hint: "Shown to customers now." },
    { key: "pay", label: "💰 Plan payment pending", hint: "Live shops whose monthly plan is not paid (or no plan chosen). Tap 💰 Paid 1 month when they pay." },
    { key: "active", label: "● Active shops", hint: "Live shops with an order in the last 30 days." },
    { key: "inactive", label: "○ Inactive shops", hint: "Blocked, not approved, or no order for 30 days." },
    { key: "all", label: "All shops" },
  ].map((t) => ({ ...t, count: list.filter(TESTS[t.key]).length }));
  const sq = q.trim().toLowerCase();
  const shown = list.filter(
    (x) =>
      (TESTS[show] || TESTS.all)(x) &&
      (!sq || [x.shopName, x.ownerName, x.mobile, x.area, x.district, x.email].some((v) => String(v || "").toLowerCase().includes(sq))),
  );

  return (
    <View style={{ gap: 12 }}>
      <View style={styles.head}>
        <Text style={styles.title}>🏪 Partner shops</Text>
        <View style={{ flexDirection: "row", gap: 8 }}>
          {!adding ? (
            <Pressable nativeID="add-shop" onPress={() => setAdding(true)} style={[styles.refresh, { backgroundColor: ACCENT, borderColor: ACCENT }]}>
              <Text style={[styles.refreshText, { color: "#fff" }]}>➕ Add shop</Text>
            </Pressable>
          ) : null}
          <Pressable onPress={load} style={styles.refresh}>
            <Text style={styles.refreshText}>↻ Refresh</Text>
          </Pressable>
        </View>
      </View>
      <Text style={styles.help}>
        Shop owners contact you by phone / WhatsApp. Visit or check the shop and its FSSAI number, then tap ➕ Add shop - it creates the shop and the
        owner&apos;s seller login (their mobile number). They log in at kadaiveedhistore.com/signin. Only live shops are shown to customers.
      </Text>
      {adding ? <AddShopForm onCreated={load} onClose={() => setAdding(false)} /> : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}

      <UserTabs tabs={tabs} active={show} onChange={setShow} />
      <FilterPanel>
        <FSearch value={q} onChange={setQ} placeholder="Search shop, owner, mobile, area" />
      </FilterPanel>

      {shown.length === 0 ? <Text style={styles.empty}>{list.length ? "No shops here." : "No shops yet. Tap ➕ Add shop to add the first one."}</Text> : null}

      {shown.map((x) => {
        const st = SHOP_STATUS[x.status] || SHOP_STATUS.pending;
        const phone = String(x.mobile || "").replace(/\D/g, "");
        return (
          <View key={x.id} style={styles.card}>
            <View style={styles.cardHead}>
              <Text style={styles.name}>{x.shopName}</Text>
              <View style={[styles.badge, { backgroundColor: st.bg }]}>
                <Text style={[styles.badgeText, { color: st.color }]}>
                  {st.emoji} {st.label}
                </Text>
              </View>
            </View>
            <Text style={styles.line}>👤 {x.ownerName}   📞 {x.mobile}{x.email ? `   ✉️ ${x.email}` : ""}</Text>
            <Text style={styles.line}>
              📍 {x.address}
              {x.area ? `, ${x.area}` : ""}
              {x.district ? `, ${x.district}` : ""}
              {x.pincode ? ` - ${x.pincode}` : ""}
            </Text>
            <Text style={styles.line}>
              🧾 FSSAI: {x.fssai || "not given"}
              {x.gstin ? `   GSTIN: ${x.gstin}` : ""}
            </Text>
            <Text style={styles.line}>🚚 {SHOP_DELIVERY[x.defaultDelivery || "self"]?.label || "-"}</Text>
            {x.about ? <Text style={styles.line}>💬 {x.about}</Text> : null}
            <Text style={styles.small}>
              Applied {when(x.createdAt)}
              {x.approvedAt ? ` · Approved ${when(x.approvedAt)}` : ""}
              {lastOrder[x.id] ? ` · Last order ${when(new Date(lastOrder[x.id]).toISOString())}` : x.status === "approved" ? " · No orders yet" : ""}
            </Text>
            {x.status === "approved" ? <PlanBox shop={x} busy={busy} setBusy={setBusy} onSaved={(saved) => setList((l) => l.map((y) => (y.id === saved.id ? saved : y)))} /> : null}

            <TextInput
              value={notes[x.id] ?? x.adminNote ?? ""}
              onChangeText={(v) => setNotes((n) => ({ ...n, [x.id]: v }))}
              placeholder="Note for the shop owner (optional), e.g. Please add your FSSAI number"
              placeholderTextColor="#9AA096"
              style={styles.input}
              maxLength={300}
            />

            {newPw[x.id] ? (
              <View style={styles.pwBox} nativeID={`newpw-${x.id}`}>
                <Text style={styles.pwText}>🔑 New temporary password: {newPw[x.id]}</Text>
                <Text style={styles.small}>Login ID: {String(x.mobile || "").slice(-10)} · send it to the owner now (not shown again).</Text>
                <Btn
                  label="💬 Send on WhatsApp"
                  onPress={() =>
                    Linking.openURL(
                      whatsappLink(
                        `🔑 ${x.shopName} - new Kadai Veedhi login\n🔗 https://kadaiveedhistore.com/signin\n📱 Login ID: ${String(x.mobile || "").slice(-10)}\n🔑 Temporary password: ${newPw[x.id]}\n(You will set your own password when you log in.)`,
                        x.mobile,
                      ),
                    )
                  }
                />
              </View>
            ) : null}
            {editing === x.id ? (
              <EditShopForm shop={x} onSaved={(saved) => setList((l) => l.map((y) => (y.id === saved.id ? saved : y)))} onClose={() => setEditing("")} />
            ) : null}
            <View style={styles.actions}>
              {editing !== x.id ? <Btn label="✏️ Edit" onPress={() => setEditing(x.id)} /> : null}
              {phone ? (
                <>
                  <Btn label="📞 Call" onPress={() => Linking.openURL(`tel:${phone}`)} />
                  <Btn label="💬 WhatsApp" onPress={() => Linking.openURL(`https://wa.me/91${phone.slice(-10)}`)} />
                </>
              ) : null}
              {x.status === "approved" ? (
                <Btn
                  label="🔑 New temporary password"
                  busy={busy === x.id + "pw"}
                  onPress={() =>
                    showAlert("New temporary password?", `${x.shopName}'s old password stops working. They choose their own password at the next login.`, [
                      { text: "Cancel", style: "cancel" },
                      {
                        text: "Set new password",
                        onPress: async () => {
                          setBusy(x.id + "pw");
                          try {
                            const pw = await newTempPasswordForShop(x);
                            setNewPw((m) => ({ ...m, [x.id]: pw }));
                          } catch (e) {
                            showAlert("Could not reset", e.message);
                          } finally {
                            setBusy("");
                          }
                        },
                      },
                    ])
                  }
                />
              ) : null}
              {x.status === "approved" && hasRealEmail(x.email) ? (
                <Btn
                  label="✉️ Reset by email"
                  onPress={async () => {
                    try {
                      await resetSellerPassword(x);
                      showAlert("Email sent", `A "reset password" email was sent to ${x.email}.`);
                    } catch (e) {
                      showAlert("Password reset", e.message);
                    }
                  }}
                />
              ) : null}
              {x.status === "approved" && phone ? (
                <Btn
                  label="🔗 Send login link"
                  onPress={() =>
                    Linking.openURL(
                      whatsappLink(
                        `🏪 ${x.shopName} - Kadai Veedhi seller login\n🔗 https://kadaiveedhistore.com/signin\n📱 Login ID: ${phone.slice(-10)}${hasRealEmail(x.email) ? `\nForgot password? Tap "Forgot password?" on the login page (email: ${x.email}).` : ""}`,
                        phone,
                      ),
                    )
                  }
                />
              ) : null}
              {x.status !== "approved" ? <Btn label="✅ Approve" solid busy={busy === x.id + "approved"} onPress={() => change(x, "approved")} /> : null}
              {x.status === "pending" ? <Btn label="✋ Reject" busy={busy === x.id + "rejected"} onPress={() => change(x, "rejected")} /> : null}
              {x.status === "approved" ? <Btn label="⛔ Block" danger busy={busy === x.id + "blocked"} onPress={() => change(x, "blocked")} /> : null}
              {x.status === "approved" && (notes[x.id] ?? x.adminNote ?? "") !== (x.adminNote ?? "") ? (
                <Btn label="💾 Save note" busy={busy === x.id + "approved"} onPress={() => change(x, "approved")} />
              ) : null}
              {x.status !== "approved" && x.status !== "pending" ? <Btn label="🗑 Delete" danger onPress={() => remove(x)} /> : null}
            </View>
          </View>
        );
      })}

      <ShopSales orders={orders} shops={list} onShopChanged={(saved) => setList((l) => l.map((x) => (x.id === saved.id ? saved : x)))} />
    </View>
  );
}

/** Monthly plan of a live shop: choose the plan, mark a month paid. */
function PlanBox({ shop, busy, setBusy, onSaved }) {
  const due = planDue(shop);
  const plan = SHOP_PLANS[shop.plan];
  const save = async (key, change) => {
    setBusy(shop.id + key);
    try {
      onSaved(await setShopPlan(shop.id, change));
    } catch (e) {
      showAlert("Could not save", e.message);
    } finally {
      setBusy("");
    }
  };
  const paidTill = shop.planPaidUntil ? new Date(`${shop.planPaidUntil}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "";
  return (
    <View style={[styles.planBox, due && styles.planDue]} nativeID={`plan-${shop.id}`}>
      <Text style={[styles.planText, due && { color: "#B3261E" }]}>
        {!plan
          ? "💰 No plan chosen yet"
          : !plan.fee
            ? `📋 ${plan.label} (free)`
            : `📋 ${plan.label} ₹${plan.fee}/month · ${due ? (paidTill ? `⚠️ payment pending (paid till ${paidTill})` : "⚠️ payment pending") : `paid till ${paidTill}`}`}
      </Text>
      <View style={styles.actions}>
        {Object.entries(SHOP_PLANS).map(([k, p]) => (
          <Pressable key={k} nativeID={`plan-${shop.id}-${k}`} disabled={!!busy} onPress={() => save("plan", { plan: k })} style={[styles.planChip, shop.plan === k && styles.planChipOn]}>
            <Text style={[styles.planChipText, shop.plan === k && { color: "#fff" }]}>{p.fee ? `${p.label} ₹${p.fee}` : p.label}</Text>
          </Pressable>
        ))}
        {plan?.fee ? <Btn label="💰 Paid 1 month" solid busy={busy === shop.id + "paid"} onPress={() => save("paid", { planPaidUntil: nextPaidUntil(shop) })} /> : null}
      </View>
    </View>
  );
}

function Btn({ label, onPress, solid, danger, busy }) {
  return (
    <Pressable onPress={onPress} disabled={busy} style={[styles.btn, solid && styles.btnSolid, danger && styles.btnDanger, busy && { opacity: 0.6 }]}>
      {busy ? <ActivityIndicator size="small" color={solid ? "#fff" : GREEN} /> : <Text style={[styles.btnText, solid && { color: "#fff" }, danger && { color: "#B3261E" }]}>{label}</Text>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  title: { fontSize: 20, fontWeight: "800", color: GREEN },
  refresh: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, borderWidth: 1, borderColor: "#ddd" },
  refreshText: { color: GREEN, fontWeight: "700" },
  help: { color: "#555", lineHeight: 19 },
  error: { color: "#B3261E" },
  empty: { color: "#777", textAlign: "center", marginVertical: 20 },
  card: { backgroundColor: "#fff", borderRadius: 12, padding: 14, borderWidth: 1, borderColor: "#eee", gap: 4 },
  cardHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" },
  name: { fontSize: 17, fontWeight: "800", color: GREEN, flexShrink: 1 },
  badge: { borderRadius: 14, paddingHorizontal: 10, paddingVertical: 3 },
  badgeText: { fontWeight: "700", fontSize: 12 },
  line: { color: "#333", lineHeight: 20 },
  small: { color: "#888", fontSize: 12, marginTop: 2 },
  input: { borderWidth: 1, borderColor: "#ddd", borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8, marginTop: 8, color: "#222" },
  pwBox: { backgroundColor: "#F3F7F0", borderRadius: 8, padding: 10, gap: 6, marginTop: 8 },
  pwText: { fontSize: 16, fontWeight: "800", color: GREEN },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 8 },
  btn: { borderWidth: 1, borderColor: GREEN, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8, minWidth: 70, alignItems: "center" },
  btnSolid: { backgroundColor: ACCENT, borderColor: ACCENT },
  btnDanger: { borderColor: "#B3261E" },
  btnText: { color: GREEN, fontWeight: "700" },
  planBox: { backgroundColor: "#F3F7F0", borderRadius: 8, padding: 10, marginTop: 8 },
  planDue: { backgroundColor: "#FDF0EF" },
  planText: { fontWeight: "800", color: GREEN },
  planChip: { borderWidth: 1, borderColor: "#ccc", borderRadius: 16, paddingHorizontal: 10, paddingVertical: 6, backgroundColor: "#fff" },
  planChipOn: { backgroundColor: GREEN, borderColor: GREEN },
  planChipText: { fontWeight: "700", color: GREEN, fontSize: 13 },
});
