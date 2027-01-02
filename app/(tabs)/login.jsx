import DeliveryCode from "../../components/store/DeliveryCode";
import { EasyModeSwitch } from "../../components/store/EasyMode";
import MyPoints from "../../components/store/MyPoints";
import MyLists from "../../components/store/MyLists";
import MyFunctionOrders from "../../components/store/MyFunctionOrders";
import { MonthlyListBanner, MyMonthlyList } from "../../components/store/MonthlyList";
import MyCreditBook from "../../components/store/MyCreditBook";
import { useCatalog } from "../../lib/catalog";
import { useCart } from "../../lib/CartContext";
import { freshCartItems } from "../../lib/reorder";
import UpiPayBox from "../../components/store/UpiPayBox";
import { upiAmountOf } from "../../lib/upi";
import RateShop from "../../components/store/RateShop";
import { fetchMyShop } from "../../lib/shops";
import { billText, orderBill, orderHeader, printBill } from "../../lib/billPrint";
import { whatsappLink } from "../../lib/orderText";
import { PAY_AT_SHOP, PAY_AT_SHOP_LABEL, useStoreSettings } from "../../lib/storeSettings";
import PushOptIn from "../../components/store/PushOptIn";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Linking, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Chip, ChipRow, SearchBox } from "../../components/store/FilterChips";
import Seo from "../../components/store/Seo";
import StorePage from "../../components/store/StorePage";
import { COLORS } from "../../constants/store";
import { useStoreLayout } from "../../hooks/use-store-layout";
import { showAlert } from "../../lib/alert";
import { useLang } from "../../lib/i18n";
import { formatPrice, parsePrice } from "../../lib/price";
import { changePassword } from "../../lib/phoneAuth";
import { BASE_URL, FIREBASE_API_KEY, authFetch, getIdToken, hasValidSession } from "../../lib/session";

// Order progress shown to the customer.
const TRACK = [
  { key: "Placed", label: "Placed", icon: "✓" },
  { key: "Processing", label: "Packing", icon: "📦" },
  { key: "Out for Delivery", label: "On the way", icon: "🚚" },
  { key: "Delivered", label: "Delivered", icon: "🏠" },
];

const STATUS_COLORS = {
  Placed: ["#FFF3CD", "#856404"],
  Processing: ["#CCE5FF", "#004085"],
  "Out for Delivery": ["#D4EDDA", "#155724"],
  Delivered: ["#D4EDDA", "#155724"],
  Cancelled: ["#F8D7DA", "#721C24"],
};

export default function AccountScreen() {
  const storeSettings = useStoreSettings(); // shop details for bills
  const fullCatalog = useCatalog({ includeHidden: true });
  const { cartItems, replaceCart } = useCart();
  /** 🔁 Order again: today's prices, out-of-stock items left out. */
  const orderAgain = async (order) => {
    const go = async () => {
      const { items, missing } = await freshCartItems(order.items, fullCatalog);
      if (!items.length) return showAlert(t("Not available"), t("These items are not available now."));
      replaceCart(items);
      if (missing.length) showAlert(t("Some items are not available"), `${t("Left out")}: ${missing.join(", ")}`);
      router.push("/cart");
    };
    if (cartItems.length) {
      showAlert(t("Replace your cart?"), t("Your cart will be replaced with the items of this order."), [
        { text: t("Cancel"), style: "cancel" },
        { text: t("Replace"), onPress: go },
      ]);
    } else go();
  };
  // shop owners (seller login) get a button to their dashboard
  const [myShop, setMyShop] = useState(null);
  useEffect(() => {
    fetchMyShop().then(setMyShop).catch(() => {});
  }, []);
  const router = useRouter();
  const { isWide } = useStoreLayout();
  const [user, setUser] = useState(null);
  const [orders, setOrders] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [orderGroup, setOrderGroup] = useState("all");
  const [orderSearch, setOrderSearch] = useState("");
  const [openOrder, setOpenOrder] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [pwOpen, setPwOpen] = useState(false);
  const [newPw, setNewPw] = useState("");
  const [pwMsg, setPwMsg] = useState("");
  const { t } = useLang();

  useEffect(() => {
    loadUser();
  // eslint-disable-next-line react-hooks/exhaustive-deps -- run once on mount
  }, []);

  const loadUser = async () => {
    try {
      const saved = await AsyncStorage.getItem("kadai_user");
      // Logins saved before secure sessions were added have no token: ask them to log in again.
      if (saved && !(await hasValidSession())) {
        await AsyncStorage.removeItem("kadai_user");
      } else if (saved) {
        const userData = JSON.parse(saved);
        setUser(userData);
        await fetchOrders(userData.uid);
      }
    } catch {}
    setLoaded(true);
  };

  const fetchOrders = async (uid) => {
    try {
      // Ask Firestore only for this user's orders (security rules refuse anything wider).
      const res = await authFetch(`${BASE_URL}:runQuery?key=${FIREBASE_API_KEY}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          structuredQuery: {
            from: [{ collectionId: "orders" }],
            where: { fieldFilter: { field: { fieldPath: "userId" }, op: "EQUAL", value: { stringValue: uid } } },
          },
        }),
      });
      const rows = await res.json();
      const docs = Array.isArray(rows) ? rows.map((r) => r.document).filter(Boolean) : [];
      setOrders(docs.map(d => ({
        id: d.name.split("/").pop(),
        status: d.fields?.status?.stringValue || "Placed",
        total: d.fields?.total?.integerValue || 0,
        name: d.fields?.name?.stringValue || "",
        selectedSlot: d.fields?.selectedSlot?.stringValue || "",
        address: d.fields?.address?.stringValue || "",
        createdAt: d.fields?.createdAt?.stringValue || "",
        path: d.name,
        deliveryFee: Number(d.fields?.deliveryFee?.integerValue || 0),
        paymentMethod: d.fields?.paymentMethod?.stringValue || "",
        shopName: d.fields?.shopName?.stringValue || "",
        gstMode: d.fields?.gstMode?.stringValue || "",
        shopGstin: d.fields?.shopGstin?.stringValue || "",
        shopId: d.fields?.shopId?.stringValue || "",
        payUpi: d.fields?.payUpi?.stringValue || "",
        payName: d.fields?.payName?.stringValue || "",
        paymentStatus: d.fields?.paymentStatus?.stringValue || "",
        advanceAmount: Number(d.fields?.advanceAmount?.integerValue || 0),
        balanceStatus: d.fields?.balanceStatus?.stringValue || "",
        balanceUpi: d.fields?.balanceUpi?.stringValue || "",
        fulfilment: d.fields?.fulfilment?.stringValue || "delivery",
        hasCode: d.fields?.hasCode?.booleanValue === true,
        phone: d.fields?.phone?.stringValue || "",
        items: (() => {
          try { return JSON.parse(d.fields?.items?.stringValue || "[]"); } catch { return []; }
        })(),
        itemCount: (() => {
          try { return JSON.parse(d.fields?.items?.stringValue || "[]").reduce((s, i) => s + (i.qty || 1), 0); } catch { return 0; }
        })(),
      })).sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || "")));
    } catch {}
  };

  // While an order is on its way, check for status changes every minute.
  const hasActive = orders.some((o) => ["Placed", "Processing", "Out for Delivery"].includes(o.status));
  useEffect(() => {
    if (!user?.uid || !hasActive) return undefined;
    const id = setInterval(() => fetchOrders(user.uid), 60000);
    return () => clearInterval(id);
  }, [user?.uid, hasActive]);

  const refreshOrders = async () => {
    if (!user?.uid) return;
    setRefreshing(true);
    await fetchOrders(user.uid);
    setRefreshing(false);
  };

  // Customers may cancel only while the order is still "Placed" (firestore.rules checks this too).
  const cancelOrder = (order) => {
    showAlert(t("Cancel this order?"), t("Order #{no} will be cancelled.", { no: order.id.slice(-6).toUpperCase() }), [
      { text: t("Keep order"), style: "cancel" },
      {
        text: t("Cancel order"),
        style: "destructive",
        onPress: async () => {
          try {
            const res = await authFetch(`https://firestore.googleapis.com/v1/${order.path}?key=${FIREBASE_API_KEY}&updateMask.fieldPaths=status&updateMask.fieldPaths=cancelledBy&updateMask.fieldPaths=cancelledAt`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ fields: { status: { stringValue: "Cancelled" }, cancelledBy: { stringValue: "customer" }, cancelledAt: { stringValue: new Date().toISOString() } } }),
            });
            if (!res.ok) throw new Error(String(res.status));
            await fetchOrders(user.uid);
          } catch {
            await fetchOrders(user.uid);
            showAlert(t("Could not cancel"), t("The shop may have started packing this order. Please call us to cancel."));
          }
        },
      },
    ]);
  };

  const handleLogout = () => {
    showAlert("Logout", "Are you sure?", [
      { text: "Cancel", style: "cancel" },
      { text: "Logout", style: "destructive", onPress: async () => {
        await AsyncStorage.removeItem("kadai_user");
        router.replace("/login-screen");
      }},
    ]);
  };

  if (!user) {
    return (
      <StorePage>
        <Seo title="My Account" path="/login" noindex />
        <View style={styles.center}>
          <Text style={{ fontSize: 48 }}>👤</Text>
          <Text style={styles.emptyTitle}>{loaded ? t("You're not logged in") : "…"}</Text>
          {loaded && (
            <Pressable style={styles.primaryBtn} onPress={() => router.replace("/login-screen")}>
              <Text style={styles.primaryText}>{t("Login / Sign up")}</Text>
            </Pressable>
          )}
        </View>
      </StorePage>
    );
  }

  const initial = (user.displayName || user.email || "?").trim().charAt(0).toUpperCase();

  // Set a new password (also used after "Forgot password? -> login with OTP").
  const savePassword = async () => {
    setPwMsg("");
    if (newPw.length < 6) return setPwMsg(t("Password must be at least 6 characters."));
    try {
      const token = await getIdToken();
      const data = await changePassword(token, newPw);
      // Firebase gives new tokens after a password change - keep the session working.
      const raw = await AsyncStorage.getItem("kadai_user");
      if (raw && data.idToken) {
        const s = JSON.parse(raw);
        await AsyncStorage.setItem(
          "kadai_user",
          JSON.stringify({ ...s, idToken: data.idToken, refreshToken: data.refreshToken || s.refreshToken, expiresAt: Date.now() + (parseInt(data.expiresIn, 10) || 3600) * 1000 }),
        );
      }
      setNewPw("");
      setPwOpen(false);
      showAlert(t("Password changed"), t("You can now login with your mobile number and this password."));
    } catch (e) {
      const m = String(e?.message || "");
      setPwMsg(m.includes("CREDENTIAL_TOO_OLD") || m.includes("TOKEN_EXPIRED") ? t("Please logout, login with OTP again, then change the password.") : t("Could not change the password. Please try again."));
    }
  };

  // Filters: status group + order number search
  const GROUPS = [
    { key: "all", label: t("All"), test: () => true },
    { key: "active", label: t("Active"), test: (o) => ["Placed", "Processing", "Out for Delivery"].includes(o.status) },
    { key: "delivered", label: t("Delivered"), test: (o) => o.status === "Delivered" },
    { key: "cancelled", label: t("Cancelled"), test: (o) => o.status === "Cancelled" },
  ];
  const q = orderSearch.trim().toUpperCase().replace(/^#/, "");
  const groupTest = GROUPS.find((g) => g.key === orderGroup)?.test || (() => true);
  const shownOrders = orders.filter((o) => groupTest(o) && (!q || o.id.toUpperCase().includes(q)));

  return (
    <StorePage>
      <Seo title="My Account" path="/login" noindex />
      <View style={[styles.layout, isWide && styles.layoutWide]}>
        <View style={[styles.card, styles.profile, isWide && { width: 300 }]}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{initial}</Text>
          </View>
          <Text style={styles.profileName}>{user.displayName || user.email}</Text>
          {user.phone ? <Text style={styles.profileEmail}>📱 {user.phone.replace(/^\+91/, "+91 ")}</Text> : null}
          {user.email ? <Text style={styles.profileEmail}>{user.email}</Text> : null}
          <View style={styles.statRow}>
            <View style={styles.stat}>
              <Text style={styles.statNum}>{orders.length}</Text>
              <Text style={styles.statLabel}>{t("Orders")}</Text>
            </View>
          </View>
          {pwOpen ? (
            <View style={styles.pwBox}>
              <TextInput
                style={styles.pwInput}
                placeholder={t("New password (6+ characters)")}
                placeholderTextColor="#aaa"
                secureTextEntry
                value={newPw}
                onChangeText={setNewPw}
                autoComplete="new-password"
                onSubmitEditing={savePassword}
              />
              {pwMsg ? <Text style={styles.pwMsg}>{pwMsg}</Text> : null}
              <View style={{ flexDirection: "row", gap: 8 }}>
                <Pressable style={[styles.pwBtn, { backgroundColor: COLORS.green }]} onPress={savePassword}>
                  <Text style={[styles.pwBtnText, { color: "#fff" }]}>{t("Save")}</Text>
                </Pressable>
                <Pressable style={styles.pwBtn} onPress={() => { setPwOpen(false); setNewPw(""); setPwMsg(""); }}>
                  <Text style={styles.pwBtnText}>{t("Cancel")}</Text>
                </Pressable>
              </View>
            </View>
          ) : (
            <Pressable style={styles.pwLink} onPress={() => setPwOpen(true)}>
              <Text style={styles.pwLinkText}>🔑 {t("Change password")}</Text>
            </Pressable>
          )}
          {myShop?.status === "approved" ? (
            <Pressable nativeID="open-seller-dashboard" style={styles.sellerBtn} onPress={() => router.push("/shop")}>
              <Text style={styles.sellerBtnText}>🏪 {myShop.shopName} - Seller dashboard</Text>
            </Pressable>
          ) : null}
          <Pressable style={styles.logoutBtn} onPress={handleLogout}>
            <Text style={styles.logoutText}>{t("Logout")}</Text>
          </Pressable>
        </View>

        <View style={{ flex: 1 }}>
          <View style={styles.titleRow}>
            <Text style={[styles.title, { marginBottom: 0 }]}>{t("My Orders")}</Text>
            {orders.length > 0 ? (
              <Pressable onPress={refreshOrders} style={styles.refreshBtn} disabled={refreshing}>
                <Text style={styles.refreshText}>{refreshing ? t("Checking…") : `🔄 ${t("Refresh")}`}</Text>
              </Pressable>
            ) : null}
          </View>
          {orders.length > 0 ? (
            <View style={{ gap: 10, marginBottom: 14 }}>
              <ChipRow>
                {GROUPS.map((g) => {
                  const n = orders.filter(g.test).length;
                  return <Chip key={g.key} label={`${g.label} (${n})`} active={orderGroup === g.key} onPress={() => setOrderGroup(g.key)} />;
                })}
              </ChipRow>
              {orders.length > 3 ? <SearchBox value={orderSearch} onChange={setOrderSearch} placeholder={t("Search by order number, e.g. 4F2A9C")} /> : null}
            </View>
          ) : null}
          <MyLists />
          <MyFunctionOrders />
          <MonthlyListBanner />
          <MyMonthlyList />
          <MyPoints />
          <EasyModeSwitch style={{ marginBottom: 14 }} />
          <MyCreditBook />
          {orders.length > 0 ? <PushOptIn style={{ marginBottom: 12 }} /> : null}
          {orders.length > 0 && shownOrders.length === 0 ? (
            <Text style={[styles.emptySub, { textAlign: "center", paddingVertical: 24 }]}>{t("No orders match this filter.")}</Text>
          ) : null}
          {orders.length === 0 ? (
            <View style={[styles.card, styles.center, { paddingVertical: 40 }]}>
              <Text style={{ fontSize: 44 }}>📦</Text>
              <Text style={styles.emptyTitle}>{t("No orders yet")}</Text>
              <Text style={styles.emptySub}>{t("Start shopping to see your orders here.")}</Text>
              <Pressable style={styles.primaryBtn} onPress={() => router.push("/products")}>
                <Text style={styles.primaryText}>{t("Shop now")}</Text>
              </Pressable>
            </View>
          ) : (
            shownOrders.map((order) => {
              const [bg, fg] = STATUS_COLORS[order.status] || STATUS_COLORS.Placed;
              return (
                <Pressable key={order.id} onPress={() => setOpenOrder(openOrder === order.id ? null : order.id)} style={[styles.card, { marginBottom: 12 }]}>
                  <View style={styles.orderHeader}>
                    <View>
                      <Text style={styles.orderId}>{t("Order #{no}", { no: order.id.slice(-6).toUpperCase() })}</Text>
                      {order.shopName ? <Text style={styles.orderMeta}>🏪 {order.shopName}</Text> : null}
                      {order.createdAt ? (
                        <Text style={styles.orderMeta}>
                          {new Date(order.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}
                          {order.itemCount ? ` · ${t("{n} items", { n: order.itemCount })}` : ""}
                        </Text>
                      ) : null}
                    </View>
                    <Text style={[styles.status, { backgroundColor: bg, color: fg }]}>{t(order.status)}</Text>
                  </View>

                  {order.status !== "Cancelled" ? (
                    <View style={styles.track}>
                      {TRACK.map((step, i) => {
                        const at = TRACK.findIndex((x) => x.key === order.status);
                        const done = i <= at;
                        return (
                          <View key={step.key} style={styles.trackStep}>
                            <View style={styles.trackTop}>
                              <View style={[styles.trackLine, { opacity: i === 0 ? 0 : 1 }, i <= at && styles.trackLineOn]} />
                              <View style={[styles.trackDot, done && styles.trackDotOn]}>
                                <Text style={{ fontSize: 12 }}>{done ? step.icon : ""}</Text>
                              </View>
                              <View style={[styles.trackLine, { opacity: i === TRACK.length - 1 ? 0 : 1 }, i < at && styles.trackLineOn]} />
                            </View>
                            <Text style={[styles.trackLabel, done && { color: COLORS.text, fontWeight: "800" }]} numberOfLines={2}>{t(step.label)}</Text>
                          </View>
                        );
                      })}
                    </View>
                  ) : null}

                  <View style={styles.orderBody}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.orderMeta}>🕘 {order.selectedSlot}</Text>
                      <Text style={styles.orderMeta} numberOfLines={openOrder === order.id ? 3 : 1}>📍 {order.address}</Text>
                    </View>
                    <Text style={styles.orderTotal}>{formatPrice(order.total)}</Text>
                  </View>

                  {openOrder === order.id ? (
                    <View style={styles.itemsBox}>
                      {order.items.map((it, k) => (
                        <View key={k}>
                          <View style={styles.itemRow}>
                            <Text style={styles.itemName} numberOfLines={2}>{it.qty} × {it.name}</Text>
                            <Text style={styles.itemPrice}>{formatPrice(parsePrice(it.price) * (it.qty || 1))}</Text>
                          </View>
                          {Array.isArray(it.comboItems) ? (
                            <Text style={styles.comboInner} numberOfLines={3}>{it.comboItems.map((c) => `${c.qty} × ${c.name}`).join(", ")}</Text>
                          ) : null}
                        </View>
                      ))}
                      <View style={styles.itemRow}>
                        <Text style={styles.orderMeta}>{t("Delivery")}</Text>
                        <Text style={styles.orderMeta}>{order.deliveryFee ? formatPrice(order.deliveryFee) : t("Free")}</Text>
                      </View>
                      {order.paymentMethod ? <Text style={styles.orderMeta}>💵 {t(order.paymentMethod === PAY_AT_SHOP ? PAY_AT_SHOP_LABEL : order.paymentMethod)}</Text> : null}
                      {order.items.length ? (
                        <Pressable nativeID={`reorder-${order.id}`} onPress={() => orderAgain(order)} style={[styles.billBtn, { backgroundColor: COLORS.green, borderColor: COLORS.green }]}>
                          <Text style={[styles.billText, { color: "#fff" }]}>🔁 {t("Order again")}</Text>
                        </Pressable>
                      ) : null}
                      <Pressable
                        nativeID={`my-bill-${order.id}`}
                        onPress={() =>
                          printBill(orderBill(order, orderHeader(order, storeSettings)))
                        }
                        style={styles.billBtn}
                      >
                        <Text style={styles.billText}>🧾 {t("Bill / Save PDF")}</Text>
                      </Pressable>
                      <Pressable
                        nativeID={`my-wa-bill-${order.id}`}
                        onPress={() =>
                          Linking.openURL(whatsappLink(billText(orderBill(order, orderHeader(order, storeSettings)))))
                        }
                        style={styles.billBtn}
                      >
                        <Text style={styles.billText}>💬 {t("Share bill on WhatsApp")}</Text>
                      </Pressable>
                      {order.hasCode && !["Delivered", "Cancelled"].includes(order.status) ? <DeliveryCode orderId={order.id} pickup={order.fulfilment === "pickup"} /> : null}
                      {order.payUpi && order.status !== "Cancelled" && upiAmountOf(order) < Number(order.total) ? (
                        <Text style={styles.orderMeta} nativeID="my-advance">🌓 {t("Pay now: {a} · At the shop: {b}", { a: formatPrice(upiAmountOf(order)), b: formatPrice(Number(order.total) - upiAmountOf(order)) })}</Text>
                      ) : null}
                      {waitingBalance(order) ? (
                        <Text style={styles.orderMeta} nativeID="my-balance">✅ {t("Advance received")} · {t("{b} to pay at the shop", { b: formatPrice(Number(order.total) - order.advanceAmount) })}</Text>
                      ) : null}
                      {balanceAsked(order) ? (
                        <>
                          <Text style={styles.orderMeta} nativeID="my-balance">⏳ {t("Advance received")} · {t("{b} still to pay. You can pay it now by UPI.", { b: formatPrice(Number(order.total) - order.advanceAmount) })}</Text>
                          <UpiPayBox upiId={order.balanceUpi} payee={order.shopName} amount={Number(order.total) - order.advanceAmount} orderNo={`#${order.id.slice(-6).toUpperCase()}`} style={{ marginTop: 8 }} />
                        </>
                      ) : null}
                      {order.balanceStatus === "credit" ? <Text style={styles.orderMeta} nativeID={`my-credit-${order.id}`}>📒 {t("The rest is in your credit book at the shop. Please pay the shop.")}</Text> : null}
                      {order.balanceStatus === "cash" ? <Text style={styles.orderMeta}>✅ {t("Paid - thank you!")}</Text> : null}
                      {order.payUpi && order.status !== "Cancelled" && !advancePaid(order) && order.balanceStatus !== "cash" ? (
                        <UpiPayBox upiId={order.payUpi} payee={order.payName} amount={upiAmountOf(order)} orderNo={`#${order.id.slice(-6).toUpperCase()}`} paid={order.paymentStatus === "paid"} style={{ marginTop: 8 }} />
                      ) : null}
                      {order.status === "Delivered" && order.shopId ? <RateShop order={order} customerName={order.name} /> : null}
                      {order.status === "Placed" ? (
                        <Pressable onPress={() => cancelOrder(order)} style={styles.cancelBtn}>
                          <Text style={styles.cancelText}>{t("Cancel order")}</Text>
                        </Pressable>
                      ) : null}
                    </View>
                  ) : (
                    <Text style={styles.moreHint}>{t("Tap to see items")} ▾</Text>
                  )}
                </Pressable>
              );
            })
          )}
        </View>
      </View>
    </StorePage>
  );
}

// Tick & Pick "half now" after the shop got the advance: no more UPI payment, the rest is paid at the shop
const advancePaid = (o) => o.advanceAmount > 0 && o.paymentStatus === "advance";
// ... unless the goods are taken and the shop asks for the rest online (lib/pickupBalance.js)
const balanceAsked = (o) => advancePaid(o) && o.balanceStatus === "asked" && o.status === "Delivered";
const waitingBalance = (o) => advancePaid(o) && !["Delivered", "Cancelled"].includes(o.status);

const styles = StyleSheet.create({
  sellerBtn: { marginTop: 14, backgroundColor: COLORS.green, borderRadius: 10, paddingHorizontal: 18, paddingVertical: 10 },
  sellerBtnText: { color: "#fff", fontWeight: "800" },
  billBtn: { alignSelf: "flex-start", borderWidth: 1, borderColor: COLORS.green, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 8, marginTop: 8 },
  billText: { color: COLORS.green, fontWeight: "700" },
  layout: { gap: 20 },
  layoutWide: { flexDirection: "row", alignItems: "flex-start", gap: 28 },
  card: { backgroundColor: COLORS.white, borderRadius: 16, borderWidth: 1, borderColor: COLORS.border, padding: 18 },
  center: { alignItems: "center", justifyContent: "center", gap: 8, paddingVertical: 60 },
  profile: { alignItems: "center" },
  avatar: { width: 72, height: 72, borderRadius: 36, backgroundColor: COLORS.green, alignItems: "center", justifyContent: "center" },
  avatarText: { color: "#fff", fontSize: 30, fontWeight: "800" },
  profileName: { fontSize: 20, fontWeight: "800", color: COLORS.text, marginTop: 12 },
  profileEmail: { fontSize: 13, color: COLORS.muted, marginTop: 2 },
  statRow: { flexDirection: "row", marginTop: 16 },
  stat: { alignItems: "center", paddingHorizontal: 16 },
  statNum: { fontSize: 22, fontWeight: "800", color: COLORS.text },
  statLabel: { fontSize: 12, color: COLORS.muted },
  logoutBtn: { marginTop: 16, borderWidth: 1.5, borderColor: COLORS.terracotta, borderRadius: 10, paddingHorizontal: 28, paddingVertical: 9 },
  logoutText: { color: COLORS.terracotta, fontWeight: "700" },
  title: { fontSize: 24, fontWeight: "800", color: COLORS.text, marginBottom: 12 },
  emptyTitle: { fontSize: 18, fontWeight: "800", color: COLORS.text },
  emptySub: { fontSize: 13, color: COLORS.muted, marginBottom: 8 },
  primaryBtn: { backgroundColor: COLORS.terracotta, borderRadius: 12, paddingHorizontal: 28, paddingVertical: 13, marginTop: 8 },
  primaryText: { color: "#fff", fontWeight: "800", fontSize: 15 },
  orderHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: 12 },
  orderId: { fontSize: 15, fontWeight: "800", color: COLORS.text },
  status: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8, fontSize: 12, fontWeight: "700", overflow: "hidden" },
  orderBody: { flexDirection: "row", alignItems: "flex-end", marginTop: 10, gap: 12 },
  orderMeta: { fontSize: 13, color: COLORS.muted, marginTop: 3 },
  orderTotal: { fontSize: 18, fontWeight: "800", color: COLORS.text },
  pwLink: { marginTop: 14, alignSelf: "center", paddingVertical: 6 },
  pwLinkText: { color: COLORS.terracotta, fontWeight: "700", fontSize: 14 },
  pwBox: { marginTop: 14, gap: 8, alignSelf: "stretch" },
  pwInput: { backgroundColor: COLORS.white, borderRadius: 10, borderWidth: 1, borderColor: COLORS.border, padding: 12, fontSize: 15, color: COLORS.text },
  pwMsg: { color: COLORS.danger, fontSize: 12 },
  pwBtn: { flex: 1, alignItems: "center", paddingVertical: 10, borderRadius: 10, borderWidth: 1, borderColor: COLORS.border },
  pwBtnText: { fontWeight: "800", color: COLORS.text },
  titleRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 12, gap: 10 },
  refreshBtn: { borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.white, borderRadius: 20, paddingHorizontal: 12, paddingVertical: 6 },
  refreshText: { fontSize: 13, fontWeight: "700", color: COLORS.text },
  track: { flexDirection: "row", marginTop: 14 },
  trackStep: { flex: 1, alignItems: "center" },
  trackTop: { flexDirection: "row", alignItems: "center", alignSelf: "stretch" },
  trackLine: { flex: 1, height: 3, backgroundColor: COLORS.border },
  trackLineOn: { backgroundColor: "#2E7D4F" },
  trackDot: { width: 26, height: 26, borderRadius: 13, borderWidth: 2, borderColor: COLORS.border, backgroundColor: COLORS.white, alignItems: "center", justifyContent: "center" },
  trackDotOn: { borderColor: "#2E7D4F", backgroundColor: "#E3F2E8" },
  trackLabel: { fontSize: 11, color: COLORS.muted, marginTop: 4, textAlign: "center" },
  itemsBox: { marginTop: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: COLORS.border, gap: 6 },
  itemRow: { flexDirection: "row", justifyContent: "space-between", gap: 10 },
  itemName: { flex: 1, fontSize: 14, color: COLORS.text },
  itemPrice: { fontSize: 14, fontWeight: "700", color: COLORS.text },
  comboInner: { fontSize: 12, color: COLORS.muted, marginLeft: 14 },
  moreHint: { fontSize: 12, color: COLORS.terracotta, fontWeight: "700", marginTop: 8 },
  cancelBtn: { marginTop: 8, alignSelf: "flex-start", borderWidth: 1.5, borderColor: COLORS.danger, borderRadius: 10, paddingHorizontal: 16, paddingVertical: 8 },
  cancelText: { color: COLORS.danger, fontWeight: "800" },
});
