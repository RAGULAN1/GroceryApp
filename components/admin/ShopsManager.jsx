import { useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Linking, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { showAlert } from "../../lib/alert";
import { SHOP_DELIVERY, SHOP_PLANS, SHOP_STATUS, deleteShop, fetchAllShops, nextPaidUntil, niceDate, planDue, planLine, planState, setShopPlan, setShopStatus, todayYmd } from "../../lib/shops";
import { gstinNow } from "../../lib/gstMode";
import { useRoles } from "../../lib/roles";
import { FSearch, FilterPanel } from "./AdminFilters";
import UserTabs, { daysAgo, timeOf } from "./UserTabs";
import ShopSales from "./ShopSales";
import AddShopForm from "./AddShopForm";
import EditShopForm from "./EditShopForm";
import { hasRealEmail, newTempPasswordForShop, resetSellerPassword } from "../../lib/sellerAccounts";
import { whatsappLink } from "../../lib/orderText";
import FeeInvoiceBox from "./FeeInvoiceBox";
import FeeReminders, { FeeHelp } from "./FeeReminders";
import NoUpiShops from "./NoUpiShops";
import { DEFAULT_TYPE, shopTypeInfo, useShopTypes } from "../../lib/shopTypes";
import { shopUpiId } from "../../lib/upi";

const GREEN = "#1A2E1A";
const ACCENT = "#C4622D";
const typeLabel = (shop, types) => {
  const t = shopTypeInfo(shop, types);
  return `${t.emoji} ${t.name}`;
};
const when = (iso) => (iso ? new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "");

/** Admin -> 👥 Users -> 🏪 Shops (owner only): add partner shops (creates their seller login), plan payment, block / unblock, sales. */
/** superAdmin: the owner - may open any shop's full screen (/admin-shop?id=...). */
export default function ShopsManager({ orders = [], superAdmin = false }) {
  const router = useRouter();
  const types = useShopTypes();
  const [list, setList] = useState(null);
  const [error, setError] = useState("");
  const [show, setShow] = useState("all");
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState("");
  const [notes, setNotes] = useState({});
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState("");
  const [newPw, setNewPw] = useState({}); // shop id -> new temporary password (shown once)
  const [openId, setOpenId] = useState(""); // shop whose full details page is open
  const [menuFor, setMenuFor] = useState(null); // shop whose ⋮ menu is open

  // open the full details page; focus: "edit" | "plan" | "report" scrolls there
  const openShop = (shop, focus = "") => {
    setMenuFor(null);
    setOpenId(shop.id);
    if (focus === "edit") setEditing(shop.id);
    const target = { edit: `shop-full-${shop.id}`, plan: `plan-${shop.id}`, report: "shop-report" }[focus];
    if (Platform.OS === "web") setTimeout(() => (target ? document.getElementById(target) : document.getElementById("shop-back"))?.scrollIntoView({ behavior: "smooth", block: "start" }), 300);
  };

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
    showAlert("Remove this shop?", `"${shop.shopName}" goes to the 🗑 Bin. You can restore it from Admin → Bin.`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Remove",
        style: "destructive",
        onPress: async () => {
          try {
            await deleteShop(shop.id, shop.shopName);
            setList((l) => l.filter((x) => x.id !== shop.id));
          } catch (e) {
            showAlert("Could not remove", e.message);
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
    noupi: (x) => x.status === "approved" && !shopUpiId(x),
    active: (x) => x.status === "approved" && (lastOrder[x.id] || 0) >= month,
    inactive: (x) => x.status === "blocked" || x.status === "rejected" || (x.status === "approved" && (lastOrder[x.id] || 0) < month),
    all: () => true,
  };
  const tabs = [
    { key: "new", label: "🆕 New shops", hint: "Waiting for your check. Approve to make them live." },
    { key: "live", label: "✅ Shops live", hint: "Shown to customers now." },
    { key: "pay", label: "💰 Plan payment pending", hint: "Live shops with no pack, the free trial over, or this month not paid. The shop sees it too. Tap 💰 Paid 1 month when they pay - or block them if you decide." },
    { key: "noupi", label: "📱 No UPI ID", hint: "Live shops with no UPI ID, or a wrong one. Their customers cannot pay by UPI or use Tick & Pick." },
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

  // the full details of one shop (its own page: tap the name, or ⋮ -> Edit / Make payment / Reports)
  const fullCard = (x) => {
        const st = SHOP_STATUS[x.status] || SHOP_STATUS.pending;
        const phone = String(x.mobile || "").replace(/\D/g, "");
        return (
          <View key={x.id} style={styles.card} nativeID={`shop-full-${x.id}`}>
            <View style={styles.cardHead}>
              <Text style={styles.name}>{x.shopName}</Text>
              <View style={[styles.badge, { backgroundColor: st.bg }]}>
                <Text style={[styles.badgeText, { color: st.color }]}>
                  {st.emoji} {st.label}
                </Text>
              </View>
            </View>
            <Text nativeID={`shop-type-${x.id}`} style={styles.line}>
              {typeLabel(x, types)}
              {x.status === "pending" ? " - check this before you approve (✏️ Edit to change)" : ""}
            </Text>
            <Text style={styles.line}>👤 {x.ownerName}   📞 {x.mobile}{x.email ? `   ✉️ ${x.email}` : ""}</Text>
            <Text style={styles.line}>
              📍 {x.address}
              {x.area ? `, ${x.area}` : ""}
              {x.district ? `, ${x.district}` : ""}
              {x.pincode ? ` - ${x.pincode}` : ""}
            </Text>
            <Text style={styles.line}>
              🧾 FSSAI: {x.fssai || "not given"}
              {gstinNow(x) ? `   GSTIN: ${x.gstin}` : "   GST: off"}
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
                        `🔑 ${x.shopName} - new Kadai Veedhi login\n🔗 https://kadaiveedhistore.com/shop-login\n📱 Login ID: ${String(x.mobile || "").slice(-10)}\n🔑 Temporary password: ${newPw[x.id]}\n(You will set your own password when you log in.)`,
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
                        `🏪 ${x.shopName} - Kadai Veedhi seller login\n🔗 https://kadaiveedhistore.com/shop-login\n📱 Login ID: ${phone.slice(-10)}${hasRealEmail(x.email) ? `\nForgot password? Tap "Forgot password?" on the login page (email: ${x.email}).` : ""}`,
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
              {x.status !== "approved" && x.status !== "pending" ? <Btn label="🗑 Remove" danger onPress={() => remove(x)} /> : null}
            </View>
          </View>
        );
        };

  const pay = (x) => {
    setMenuFor(null);
    const plan = planState(x).plan;
    if (x.status !== "approved") return showAlert("Not live", "Make the shop active first.");
    if (!plan || !plan.fee) return openShop(x, "plan"); // choose a paid pack first
    const till = nextPaidUntil(x);
    showAlert("Payment received?", `${x.shopName}: ${plan.label} ₹${plan.fee} for 1 month.\nPaid till ${niceDate(till)}.`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Mark paid",
        onPress: async () => {
          setBusy(x.id + "paid");
          try {
            const saved = await setShopPlan(x.id, { planPaidUntil: till });
            setList((l) => l.map((y) => (y.id === saved.id ? saved : y)));
          } catch (e) {
            showAlert("Could not save", e.message);
          } finally {
            setBusy("");
          }
        },
      },
    ]);
  };
  const toggleLive = (x) => {
    setMenuFor(null);
    if (x.status === "approved")
      return showAlert("Make inactive?", `${x.shopName} will be hidden from customers and cannot take orders. You can make it active again any time.`, [
        { text: "Cancel", style: "cancel" },
        { text: "Make inactive", onPress: () => change(x, "blocked") },
      ]);
    change(x, "approved");
  };
  const menu = menuFor ? (
    <Modal transparent animationType="fade" visible onRequestClose={() => setMenuFor(null)}>
      <Pressable style={styles.backdrop} onPress={() => setMenuFor(null)}>
        <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation?.()} nativeID="shop-menu">
          <Text style={styles.sheetTitle}>{menuFor.shopName}</Text>
          {[
            ["edit", "✏️ Edit", () => openShop(menuFor, "edit")],
            ["live", menuFor.status === "approved" ? "⛔ Make inactive" : menuFor.status === "pending" ? "✅ Approve (make active)" : "✅ Make active", () => toggleLive(menuFor)],
            ["pay", "💰 Make payment", () => pay(menuFor)],
            ["report", "📈 Reports", () => openShop(menuFor, "report")],
            ["full", "📄 Full details", () => openShop(menuFor)],
            ...(superAdmin ? [["screen", "🏪 Open shop screen (all pages)", () => { setMenuFor(null); router.push(`/admin-shop?id=${encodeURIComponent(menuFor.id)}`); }]] : []),
          ].map(([k, label, fn]) => (
            <Pressable key={k} nativeID={`shop-act-${k}`} onPress={fn} style={({ hovered }) => [styles.sheetItem, hovered && { backgroundColor: "#F3F7F0" }]}>
              <Text style={[styles.sheetText, k === "live" && menuFor.status === "approved" && { color: "#B3261E" }]}>{label}</Text>
            </Pressable>
          ))}
        </Pressable>
      </Pressable>
    </Modal>
  ) : null;

  const opened = openId ? list.find((x) => x.id === openId) : null;
  if (opened) {
    return (
      <View style={{ gap: 12 }}>
        <Pressable nativeID="shop-back" onPress={() => { setOpenId(""); setEditing(""); }} style={{ alignSelf: "flex-start", paddingVertical: 6 }}>
          <Text style={styles.refreshText}>← All shops</Text>
        </Pressable>
        {fullCard(opened)}
        <View nativeID="shop-report">
          <ShopSales orders={orders} shops={[opened]} onShopChanged={(saved) => setList((l) => l.map((x) => (x.id === saved.id ? saved : x)))} />
        </View>
      </View>
    );
  }

  return (
    <View style={{ gap: 12 }}>
      {menu}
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
        owner&apos;s seller login (their mobile number). They log in at kadaiveedhistore.com/shop-login. Only live shops are shown to customers.
      </Text>
      {adding ? <AddShopForm onCreated={load} onClose={() => setAdding(false)} /> : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}

      <UserTabs tabs={tabs} active={show} onChange={setShow} />
      <FilterPanel>
        <FSearch value={q} onChange={setQ} placeholder="Search shop, owner, mobile, area" />
      </FilterPanel>

      {show === "pay" ? <FeeHelp /> : null}
      {show === "pay" ? <FeeReminders shops={shown} /> : null}
      {show === "noupi" ? <NoUpiShops shops={shown} /> : null}
      {shown.length === 0 ? <Text style={styles.empty}>{list.length ? "No shops here." : "No shops yet. Tap ➕ Add shop to add the first one."}</Text> : null}

      {shown.length ? (
        <View style={styles.rowHead}>
          <Text style={[styles.colHead, { flex: 2.2 }]}>Shop (tap for full details)</Text>
          <Text style={[styles.colHead, { flex: 2 }]}>Contact</Text>
          <Text style={[styles.colHead, { flex: 2.2 }]}>Plan</Text>
          <Text style={[styles.colHead, { flex: 1.3 }]}>Status</Text>
          <View style={{ width: 40 }} />
        </View>
      ) : null}
      {shown.map((x) => (
        <ShopRow key={x.id} shop={x} types={types} quiet={x.status === "approved" && (lastOrder[x.id] || 0) < month} onOpen={() => openShop(x)} onMenu={() => setMenuFor(x)} />
      ))}

    </View>
  );
}

/** Admin -> 📊 Reports -> 📈 Sales by shop: every partner shop's sales and commission. */
export function ShopSalesReport({ orders = [] }) {
  const [shops, setShops] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    fetchAllShops()
      .then(setShops)
      .catch((e) => {
        setError(e.message);
        setShops([]);
      });
  }, []);
  if (shops === null) return <ActivityIndicator color={GREEN} style={{ marginTop: 30 }} />;
  return (
    <View style={{ gap: 12 }} nativeID="shop-sales-report">
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <ShopSales orders={orders} shops={shops} onShopChanged={(saved) => setShops((l) => l.map((x) => (x.id === saved.id ? saved : x)))} />
    </View>
  );
}

/** One compact line in Users -> Shops: name, contact, plan, status, ⋮. Tap the name for full details. */
function ShopRow({ shop, types, quiet, onOpen, onMenu }) {
  const { plan } = planState(shop);
  const due = planDue(shop);
  const planText = shop.status !== "approved" ? (plan ? plan.label : "-") : planLine(shop);
  const status =
    shop.status === "approved" ? ["● Active", "#155724", "#D4EDDA"] : shop.status === "pending" ? ["🆕 New", "#856404", "#FFF3CD"] : ["○ Inactive", "#721C24", "#F8D7DA"];
  return (
    <View style={styles.row} nativeID={`shop-row-${shop.id}`}>
      <Pressable nativeID={`shop-name-${shop.id}`} onPress={onOpen} style={({ hovered }) => [{ flex: 2.2, minWidth: 150 }, hovered && { opacity: 0.7 }]} accessibilityHint="Opens the full details">
        <Text style={[styles.rowName, styles.link]}>{shop.shopName}</Text>
        <Text style={styles.small}>{[shop.area, shop.district].filter(Boolean).join(", ")}</Text>
        {(shop.shopType || DEFAULT_TYPE) !== DEFAULT_TYPE ? <Text style={styles.small}>{typeLabel(shop, types)}</Text> : null}
      </Pressable>
      <View style={{ flex: 2, minWidth: 130 }}>
        <Text style={styles.rowText}>👤 {shop.ownerName || "-"}</Text>
        <Text style={styles.rowText}>📞 {shop.mobile || "-"}</Text>
      </View>
      <View style={{ flex: 2.2, minWidth: 150 }}>
        <Text nativeID={`shop-plan-${shop.id}`} style={[styles.rowText, { fontWeight: "700", color: shop.status === "approved" && (due || !plan) ? "#B3261E" : "#155724" }]}>{planText}</Text>
      </View>
      <View style={{ flex: 1.3, minWidth: 90 }}>
        <View style={[styles.badge, { backgroundColor: status[2], alignSelf: "flex-start" }]}>
          <Text nativeID={`shop-status-${shop.id}`} style={[styles.badgeText, { color: status[1] }]}>{status[0]}</Text>
        </View>
        {quiet ? <Text style={styles.small}>no order in 30 days</Text> : null}
      </View>
      <Pressable nativeID={`shop-menu-${shop.id}`} onPress={onMenu} hitSlop={8} style={styles.dots} accessibilityLabel="Actions">
        <Text style={styles.dotsText}>⋮</Text>
      </Pressable>
    </View>
  );
}

/** Pack + monthly fee of a live shop: choose the pack (its pages and its fee together), mark a month paid. */
function PlanBox({ shop, busy, setBusy, onSaved }) {
  const roles = useRoles("shop"); // the packs' ticks (Master -> User roles)
  const p = planState(shop);
  const [invOpen, setInvOpen] = useState(false);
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
  const choose = (k) => {
    const pack = SHOP_PLANS[k];
    const role = roles.find((r) => r.name.trim().toLowerCase() === pack.role.toLowerCase());
    if (!role) return showAlert("Pack not found", `"${pack.role}" is not in Master → User roles (Shops). Add it there first.`);
    const change = { plan: k, role: role.name, perms: role.perms };
    if (k === "trial") change.trialStart = shop.trialStart || todayYmd();
    showAlert(
      `Change to ${pack.label}?`,
      `${shop.shopName} gets the ${pack.label} pages${pack.fee ? ` and pays ₹${pack.fee} a month` : ` free for 30 days`}.`,
      [{ text: "Cancel", style: "cancel" }, { text: "Yes, change", onPress: () => save("plan", change) }],
    );
  };
  return (
    <View style={[styles.planBox, p.due && styles.planDue]} nativeID={`plan-${shop.id}`}>
      <Text nativeID={`plan-line-${shop.id}`} style={[styles.planText, p.due && { color: "#B3261E" }]}>{planLine(shop)}</Text>
      <View style={styles.actions}>
        {Object.entries(SHOP_PLANS).map(([k, pk]) => (
          <Pressable key={k} nativeID={`plan-${shop.id}-${k}`} disabled={!!busy || p.key === k} onPress={() => choose(k)} style={[styles.planChip, p.key === k && styles.planChipOn]}>
            <Text style={[styles.planChipText, p.key === k && { color: "#fff" }]}>{pk.fee ? `${pk.label} ₹${pk.fee}` : `${pk.label} (30 days free)`}</Text>
          </Pressable>
        ))}
        {p.plan?.fee ? <Btn label="💰 Paid 1 month" solid busy={busy === shop.id + "paid"} onPress={() => save("paid", { planPaidUntil: nextPaidUntil(shop) })} /> : null}
        <Pressable nativeID={`inv-open-${shop.id}`} onPress={() => setInvOpen((o) => !o)} style={styles.planChip}>
          <Text style={styles.planChipText}>🧾 Fee invoice</Text>
        </Pressable>
      </View>
      {invOpen ? <FeeInvoiceBox shop={shop} onPaid={onSaved} /> : null}
      <Text style={styles.small}>Choosing a pack also changes the shop&apos;s pages. Nothing is blocked by itself - the shop sees the payment note; you decide to block.</Text>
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
  rowHead: { flexDirection: "row", gap: 10, paddingHorizontal: 14 },
  colHead: { fontSize: 12, fontWeight: "800", color: "#888", textTransform: "uppercase" },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 10, backgroundColor: "#fff", borderRadius: 12, paddingVertical: 10, paddingHorizontal: 14, borderWidth: 1, borderColor: "#eee" },
  rowName: { fontSize: 16, fontWeight: "800", color: GREEN },
  link: { textDecorationLine: "underline", textDecorationColor: "#C9D6C3" },
  rowText: { color: "#333", fontSize: 13, lineHeight: 19 },
  dots: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: "#F3F7F0" },
  dotsText: { fontSize: 22, fontWeight: "900", color: GREEN, lineHeight: 24 },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.35)", alignItems: "center", justifyContent: "center", padding: 20 },
  sheet: { backgroundColor: "#fff", borderRadius: 14, paddingVertical: 8, width: "100%", maxWidth: 340 },
  sheetTitle: { fontSize: 16, fontWeight: "800", color: GREEN, paddingHorizontal: 18, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: "#eee" },
  sheetItem: { paddingHorizontal: 18, paddingVertical: 13 },
  sheetText: { fontSize: 15, fontWeight: "700", color: GREEN },
  planBox: { backgroundColor: "#F3F7F0", borderRadius: 8, padding: 10, marginTop: 8 },
  planDue: { backgroundColor: "#FDF0EF" },
  planText: { fontWeight: "800", color: GREEN },
  planChip: { borderWidth: 1, borderColor: "#ccc", borderRadius: 16, paddingHorizontal: 10, paddingVertical: 6, backgroundColor: "#fff" },
  planChipOn: { backgroundColor: GREEN, borderColor: GREEN },
  planChipText: { fontWeight: "700", color: GREEN, fontSize: 13 },
});
