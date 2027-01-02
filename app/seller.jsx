import { Image } from "expo-image";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Redirect, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Linking, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import AppShell from "../components/admin/AppShell";
import DateField from "../components/DateField";
import { LanguageToggle } from "../components/store/SiteHeader";
import DeliveryAreasEditor from "../components/admin/DeliveryAreasEditor";
import BillingTab from "../components/seller/BillingTab";
import StockInTab from "../components/seller/StockInTab";
import SalesTab from "../components/seller/SalesTab";
import TeamTab from "../components/seller/TeamTab";
import DashboardTab from "../components/seller/DashboardTab";
import UpiNotice from "../components/seller/UpiNotice";
import { PAY_AT_SHOP } from "../lib/storeSettings";
import { askBalanceText, balanceOf, balanceOpen, balanceUnpaid, collectedChanges, notCollected } from "../lib/pickupBalance";
import { whatsappLink } from "../lib/orderText";
import { badNewUpiId, shopUpiId } from "../lib/upi";
import CreditBookTab from "../components/seller/CreditBookTab";
import ProfitTab from "../components/seller/ProfitTab";
import PickupCodeBox from "../components/seller/PickupCodeBox";
import SupplierDues from "../components/seller/SupplierDues";
import DayCloseTab from "../components/seller/DayCloseTab";
import PurchaseTab from "../components/seller/PurchaseTab";
import StockOutTab from "../components/seller/StockOutTab";
import CustomersTab from "../components/seller/CustomersTab";
import LabelsTab from "../components/seller/LabelsTab";
import PricesTab from "../components/seller/PricesTab";
import AttendanceTab from "../components/seller/AttendanceTab";
import HelpTab from "../components/seller/HelpTab";
import PosterTab from "../components/seller/PosterTab";
import ImportProducts from "../components/seller/ImportProducts";
import { gstModeOf } from "../lib/gstMode";
import GstRatesBox from "../components/seller/GstRatesBox";
import GstSettings from "../components/seller/GstSettings";
import { gstSuggestion } from "../lib/gstSuggest";
import { exitDemo, isDemo } from "../lib/demo";
import PlanNotice from "../components/seller/PlanNotice";
import StockReport from "../components/seller/StockReport";
import { orderBill, printBill, shopHeader } from "../lib/billPrint";
import { statusWhatsApp } from "../lib/statusMessage";
import { RESUME_EVENT } from "../components/store/AppRefresher";
import { useLoggedIn } from "../components/store/LoginGate";
import SelectBox from "../components/store/SelectBox";
import Seo from "../components/store/Seo";
import { COLORS } from "../constants/store";
import { useStoreLayout } from "../hooks/use-store-layout";
import { useLang } from "../lib/i18n";
import { shopTypeInfo, typeKey, useShopTypes } from "../lib/shopTypes";
import { showAlert } from "../lib/alert";
import { photoFor, useCatalog } from "../lib/catalog";
import { pickPhotoWeb, useProductPhoto } from "../lib/customImages";
import { changeMyPassword } from "../lib/sellerAccounts";
import { scanBarcode } from "../lib/barcode";
import { cleanCode, ensureCodes, nextCode, showCode } from "../lib/productCodes";
import { checkOrderGst, checkShopOrder } from "../lib/orderCheck";
import { acceptShopOrder, cancelShopOrder, needsStockBack } from "../lib/orderStock";
import { balanceToCredit, cleanMobile, creditBookOf } from "../lib/shopBooks";
import { fetchShopCombos } from "../lib/shopCombos";
import CombosTab from "../components/seller/CombosTab";
import { useShopRating } from "../lib/shopRatings";
import { enableAlerts, notify, ring, setTitleCount } from "../lib/orderAlerts";
import { enablePush, pushOnFor, pushOrderStatus } from "../lib/push";
import { formatPrice, parsePrice } from "../lib/price";
import CouponsPanel from "../components/admin/CouponsPanel";
import DistributorOrder from "../components/admin/DistributorOrder";
import SupplierPanel from "../components/admin/SupplierPanel";
import MasterPanel, { withTa } from "../components/admin/MasterPanel";
import { cleanDate, daysLeft, expiringSoon, EXPIRY_WARN_DAYS } from "../lib/expiry";
import { forType, loadMasters, useCategories } from "../lib/masters";
import { cleanRate, useGstRates } from "../lib/gst";
import { shopCan } from "../lib/roles";
import {
  DELIVERY_MODES,
  SHOP_DELIVERY,
  SHOP_STATUS,
  deleteListing,
  fetchListings,
  fetchMyShop,
  openShopAs,
  fetchShopOrders,
  saveListing,
  saveListingPhoto,
  stockOf,
  CLOSE_TIMES,
  DEFAULT_CLOSE_AT,
  isShopOpen,
  openUntilFor,
  timeLabel,
  shopAreas,
  updateMyShop,
  updateShopOrder,
} from "../lib/shops";

/** The Super Admin (Kadai Veedhi owner) is logged in on this browser (kadai_admin, not staff). */
function useSuperAdmin(on) {
  const [ok, setOk] = useState(null);
  useEffect(() => {
    if (!on) return;
    AsyncStorage.getItem("kadai_admin")
      .then((raw) => {
        const a = JSON.parse(raw || "null");
        setOk(!!a && a.isAdmin === true && !a.isStaff && a.email === "kadaiveedhi.admin@gmail.com");
      })
      .catch(() => setOk(false));
  }, [on]);
  return ok;
}

/** Old address /seller -> the Shop app /shop. */
export default function SellerRedirect() {
  return <Redirect href="/shop" />;
}

/**
 * The Shop app (kadaiveedhistore.com/shop): an approved partner shop's orders, billing, products, settings - with a side menu.
 * viewShopId: the Super Admin opens this shop's screen (/admin-shop?id=...) with every page, using the Admin login.
 */
export function SellerScreen({ viewShopId = "" }) {
  const router = useRouter();
  const { t } = useLang();
  const customerLoggedIn = useLoggedIn();
  const superOk = useSuperAdmin(!!viewShopId);
  const loggedIn = viewShopId ? superOk : customerLoggedIn;
  const [shop, setShop] = useState(undefined);
  const [tab, setTab] = useState("dashboard");
  const [profitBack, setProfitBack] = useState(0); // Expenses & profit opens on last month from the Dashboard reminder
  const [supKey, setSupKey] = useState(0); // Supplier dues reloads after a supplier is added / changed
  const [error, setError] = useState("");
  const feed = useShopOrderFeed(shop?.status === "approved" ? shop.id : null);
  const [orderShow, setOrderShow] = useState("Placed"); // the order list a Dashboard card opens
  const newCount = (feed.orders || []).filter((o) => o.status === "Placed").length;

  useEffect(() => {
    if (!loggedIn) return;
    (viewShopId ? openShopAs(viewShopId) : fetchMyShop())
      .then(setShop)
      .catch((e) => {
        setError(e.message);
        setShop(null);
      });
  }, [loggedIn, viewShopId]);

  // Master -> User roles: the shop sees only the pages its role ticks ("shop" = Shop settings)
  // "suppliers" (the shop's own distributors) comes with the My products tick
  // "profit" (Expenses & profit) comes with Sales & bills, "credit" (Credit book) with Counter billing
  const pageOf = (k) => (k === "shop" ? "settings" : k === "suppliers" ? "products" : k === "profit" || k === "dayclose" ? "sales" : k === "credit" ? "billing" : k === "stockout" || k === "purchase" ? "stock" : k === "labels" ? "products" : k === "attendance" ? "sales" : k === "poster" ? "products" : k === "prices" ? "products:edit" : k);
  // the Stock report opens with the "Add stock", "My products" or "Sales & bills" tick
  // "team" (Settings -> My team) is for the shop owner only, never for a team member (shop.team)
  // 🏠 Dashboard: everyone (its cards follow the ticks)
  const allowedTabs = ["dashboard", "orders", "billing", "credit", "stock", "purchase", "stockout", "labels", "sales", "profit", "dayclose", "customers", "stockreport", "products", "prices", "combos", "coupons", "suppliers", "master", "shop", "team", "attendance", "poster", "help"].filter((k) =>
    k === "dashboard" || k === "help" ? true : ["team", "coupons", "combos"].includes(k) ? !!shop && !shop.team : k === "customers" ? ["billing", "sales"].some((x) => shopCan(shop, x)) : k === "stockreport" ? ["stock", "products", "sales"].some((x) => shopCan(shop, x)) : shopCan(shop, pageOf(k)),
  );
  const curTab = allowedTabs.includes(tab) ? tab : allowedTabs[0];

  let body;
  if (loggedIn === null || (loggedIn && shop === undefined)) body = <ActivityIndicator color={COLORS.green} style={{ marginVertical: 40 }} />;
  else if (!loggedIn && viewShopId)
    body = (
      <Box title="Super Admin only" text="Log in as the Kadai Veedhi owner to open a shop's screen.">
        <Btn solid label="Admin login" nativeID="super-login" onPress={() => router.push("/admin-login")} />
      </Box>
    );
  else if (!loggedIn)
    body = (
      <Box title="Seller login" text="Log in with the mobile number and password Kadai Veedhi gave you.">
        <Btn solid label="Log in" nativeID="shop-login" onPress={() => router.push("/shop-login")} />
      </Box>
    );
  else if (!shop)
    body = (
      <Box title="No shop on this login" text={error || "This is a customer login. Shop owners get their seller login from Kadai Veedhi - please call or WhatsApp us."}>
        <Btn solid label="Contact Kadai Veedhi" onPress={() => router.push("/contact")} />
        <Btn label="🛒 Go shopping" onPress={() => router.push("/")} />
      </Box>
    );
  else if (shop.status !== "approved" && !shop.superView) {
    const st = SHOP_STATUS[shop.status] || SHOP_STATUS.pending;
    body = (
      <Box title={shop.shopName} text={`${st.emoji} ${t(st.label)}.${shop.adminNote ? ` ${shop.adminNote}` : ""} ${shop.status === "pending" ? t("Kadai Veedhi will check your shop and approve it soon. We will call you on your mobile number.") : t("Please contact Kadai Veedhi.")}`}>
        <Btn label="Contact Kadai Veedhi" onPress={() => router.push("/contact")} />
      </Box>
    );
  } else if (shop.mustChangePassword === true && !shop.team && !shop.superView) {
    body = <SetPassword shop={shop} onDone={setShop} />;
  } else
    body = (
      <>
        <View style={styles.head}>
          <View style={{ flex: 1 }}>
            <Text style={styles.headSmall}>{t("Seller dashboard")}</Text>
            <Text style={styles.headTitle}>{shop.shopName}</Text>
            <Text style={styles.headSmall}>📍 {[shop.area, shop.district].filter(Boolean).join(", ")}</Text>
            <MyRating shopId={shop.id} />
            {shop.superView ? (
              <Text style={styles.headSmall} nativeID="super-view">
                👑 Super Admin view - every page, changes are saved for this shop
              </Text>
            ) : null}
            {shop.team ? (
              <Text style={styles.headSmall} nativeID="team-me">
                👤 {shop.team.name} · {t(shop.team.role || "Team")}
              </Text>
            ) : null}
          </View>
          {isDemo() ? null : (
            <Pressable nativeID="shop-as-customer" onPress={() => router.push("/")} style={styles.headBtn}>
              <Text style={styles.headBtnText}>🛒 {t("Shop as customer")}</Text>
            </Pressable>
          )}
        </View>
        {isDemo() ? (
          <View nativeID="demo-bar" style={styles.demoBar}>
            <Text style={styles.demoText}>🎓 {t("DEMO shop - sample data. Nothing is saved; try anything.")}</Text>
            <Pressable nativeID="demo-exit" onPress={exitDemo} style={styles.demoBtn}>
              <Text style={styles.demoBtnText}>{t("Exit demo")}</Text>
            </Pressable>
          </View>
        ) : null}
        {!shop.team || shopCan(shop, "orders") ? <OpenCloseBar shop={shop} onSaved={(s) => setShop({ ...shop, ...s })} /> : null}
        <PlanNotice shop={shop} full={curTab === "dashboard"} />
        {!curTab ? <Text style={styles.muted}>{t("Your shop plan does not include this page. Please contact Kadai Veedhi.")}</Text> : null}
        {curTab === "dashboard" && <DashboardTab shop={shop} orders={feed.orders} onOpen={(k) => (k === "profit-last" ? (setProfitBack(-1), setTab("profit")) : k.startsWith("orders-") ? (setOrderShow(k.slice(7)), setTab("orders")) : setTab(k))} />}
        {curTab === "orders" && <OrdersTab shop={shop} feed={feed} startShow={orderShow} canEdit={shopCan(shop, "orders:edit")} />}
        {curTab === "billing" && <BillingTab shop={shop} />}
        {curTab === "credit" && <CreditBookTab shop={shop} />}
        {curTab === "stock" && <StockInTab shop={shop} />}
        {curTab === "stockout" && <StockOutTab shop={shop} />}
        {curTab === "purchase" && <PurchaseTab shop={shop} />}
        {curTab === "customers" && <CustomersTab shop={shop} />}
        {curTab === "labels" && <LabelsTab shop={shop} />}
        {curTab === "prices" && <PricesTab shop={shop} />}
        {curTab === "combos" && <CombosTab shop={shop} />}
        {curTab === "coupons" && <CouponsPanel shop={shop} />}
        {curTab === "attendance" && <AttendanceTab shop={shop} />}
        {curTab === "poster" && <PosterTab shop={shop} />}
        {curTab === "help" && <HelpTab allowed={allowedTabs} onOpen={setTab} />}
        {curTab === "profit" && <ProfitTab key={profitBack} shop={shop} orders={feed.orders} startBack={profitBack} />}
        {curTab === "dayclose" && <DayCloseTab shop={shop} orders={feed.orders} />}
        {curTab === "sales" && <SalesTab shop={shop} orders={feed.orders} />}
        {curTab === "stockreport" && <StockReport shop={shop} orders={feed.orders} />}
        {curTab === "products" && <ProductsTab shop={shop} can={(k) => shopCan(shop, `products:${k}`)} />}
        {curTab === "suppliers" && (
          <>
            <SupplierPanel shopMode shopId={shop.id} onChange={() => setSupKey((k) => k + 1)} canAdd={shopCan(shop, "products:edit")} canEdit={shopCan(shop, "products:edit")} canRemove={shopCan(shop, "products:remove")} />
            <SupplierDues key={supKey} shop={shop} />
          </>
        )}
        {curTab === "master" && (
          <MasterPanel shopMode shopType={shop.shopType} kinds={["category", "type", "brand", "size"]} canAdd={shopCan(shop, "master:add")} canEdit={shopCan(shop, "master:edit")} canRemove={shopCan(shop, "master:remove")} />
        )}
        {curTab === "shop" && <ShopTab shop={shop} onSaved={(s) => setShop({ ...shop, ...s })} canEdit={shopCan(shop, "settings:edit")} />}
        {curTab === "team" && <TeamTab shop={shop} />}
      </>
    );

  const logout = () =>
    showAlert(t("Logout"), t("Are you sure?"), [
      { text: t("Cancel"), style: "cancel" },
      {
        text: t("Logout"),
        style: "destructive",
        onPress: async () => {
          await AsyncStorage.removeItem("kadai_user");
          router.replace("/shop-login");
        },
      },
    ]);
  const ready = shop && (shop.status === "approved" || shop.superView) && (shop.mustChangePassword !== true || !!shop.team || shop.superView);
  // side menu (groups open like a dropdown)
  const MENU = [
    { key: "dashboard", label: t("Dashboard"), icon: "home-outline" },
    { key: "orders", label: t("Orders"), icon: "receipt-outline", badge: newCount || null },
    {
      key: "g-billing",
      label: t("Billing"),
      icon: "calculator-outline",
      items: [
        { key: "billing", label: t("Counter billing"), icon: "cash-outline" },
        { key: "credit", label: t("Credit book"), icon: "book-outline" },
        { key: "stock", label: t("Add stock"), icon: "cube-outline" },
        { key: "purchase", label: t("Order from supplier"), icon: "cart-outline" },
        { key: "stockout", label: t("Stock out"), icon: "trash-outline" },
        { key: "labels", label: t("Labels"), icon: "pricetag-outline" },
      ],
    },
    {
      key: "g-reports",
      label: t("Reports"),
      icon: "stats-chart-outline",
      items: [
        { key: "sales", label: t("Sales & bills"), icon: "document-text-outline" },
        { key: "dayclose", label: t("Day closing"), icon: "moon-outline" },
        { key: "customers", label: t("Counter customers"), icon: "people-circle-outline" },
        { key: "profit", label: t("Expenses & profit"), icon: "wallet-outline" },
        { key: "stockreport", label: t("Stock report"), icon: "cube-outline" },
      ],
    },
    { key: "products", label: t("My products"), icon: "bag-handle-outline" },
    { key: "prices", label: t("Today's prices"), icon: "flash-outline" },
    { key: "combos", label: t("Combos"), icon: "gift-outline" },
    { key: "coupons", label: t("Coupons"), icon: "ticket-outline" },
    { key: "suppliers", label: t("Suppliers"), icon: "call-outline" },
    { key: "master", label: t("Master"), icon: "albums-outline" },
    {
      key: "g-settings",
      label: t("Settings"),
      icon: "settings-outline",
      items: [
        { key: "shop", label: t("Shop settings"), icon: "storefront-outline" },
        { key: "team", label: t("My team"), icon: "people-outline" },
        { key: "attendance", label: t("Staff attendance"), icon: "calendar-outline" },
        { key: "poster", label: t("QR poster"), icon: "qr-code-outline" },
        { key: "help", label: t("Help"), icon: "help-circle-outline" },
        { key: "as-customer", label: t("Shop as customer"), icon: "cart-outline" },
        shop?.superView ? { key: "back-admin", label: "Back to Admin", icon: "arrow-back-outline" } : { key: "logout", label: t("Logout"), icon: "log-out-outline" },
      ],
    },
  ];
  const menu = MENU.map((m) => (m.items ? { ...m, items: m.items.filter((i) => !["billing", "credit", "stock", "purchase", "stockout", "labels", "sales", "profit", "dayclose", "customers", "stockreport", "shop", "team", "attendance", "poster"].includes(i.key) || allowedTabs.includes(i.key)) } : m)).filter((m) => (m.items ? m.items.length : !["orders", "products", "prices", "combos", "coupons", "suppliers", "master"].includes(m.key) || allowedTabs.includes(m.key)));
  const onMenu = (item) => {
    if (item.key === "as-customer") return router.push("/");
    if (item.key === "logout") return logout();
    if (item.key === "back-admin") return router.push("/admin");
    setProfitBack(0);
    setTab(item.key);
  };
  return (
    <View style={{ flex: 1 }}>
      <Seo title="Shop - Kadai Veedhi" path="/shop" noindex />
      {ready ? (
        <AppShell title={shop.shopName} subtitle={t("Seller dashboard")} menu={menu} active={curTab} onSelect={onMenu} right={<LanguageToggle compact />}>
          <ScrollView contentContainerStyle={styles.wrap}>{body}</ScrollView>
        </AppShell>
      ) : (
        <ScrollView contentContainerStyle={[styles.wrap, { paddingTop: 30 }]}>
          <View style={styles.plainHead}>
            <Text style={styles.plainTitle}>
              🏪 Kadai Veedhi <Text style={{ color: COLORS.terracotta }}>{t("Shop")}</Text>
            </Text>
            <LanguageToggle compact />
          </View>
          {body}
        </ScrollView>
      )}
    </View>
  );
}

// ---------------- Orders ----------------

const FILTERS = [
  ["Placed", "🆕 New"],
  ["Processing", "📦 Packing"],
  ["Out for Delivery", "🚚 On the way"],
  ["Delivered", "✅ Delivered"],
  ["Cancelled", "❌ Cancelled"],
  ["all", "All"],
];
const when = (iso) => (iso ? new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "");

/**
 * Orders of the shop, checked every 30 seconds while the dashboard is open (any tab).
 * A new order rings, vibrates and shows a phone notification (lib/orderAlerts.js).
 */
function useShopOrderFeed(shopId) {
  const { t } = useLang();
  const [orders, setOrders] = useState(null);
  const [error, setError] = useState("");
  const seen = useRef(null); // ids already known (null until the first load)

  const load = useCallback(async () => {
    if (!shopId) return;
    try {
      setError("");
      const list = await fetchShopOrders(shopId);
      if (seen.current) {
        const fresh = list.filter((o) => o.status === "Placed" && !seen.current.has(o.id));
        if (fresh.length) {
          ring();
          const o = fresh[0];
          if (!pushOnFor("shop"))
            notify(
            fresh.length > 1 ? `🆕 ${t("{n} new orders", { n: fresh.length })}` : `🆕 ${t("New order")} #${o.id.slice(-6).toUpperCase()}`,
            fresh.length > 1 ? t("Open Kadai Veedhi to see them.") : `₹${o.total} · ${t(o.items.length === 1 ? "{n} item" : "{n} items", { n: o.items.length })} · ${o.selectedSlot}`,
          );
        }
      }
      seen.current = new Set(list.map((o) => o.id));
      setTitleCount(list.filter((o) => o.status === "Placed").length);
      setOrders(list);
    } catch (e) {
      setError(e.message);
      setOrders((o) => o || []);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- t changes with the language only
  }, [shopId]);

  useEffect(() => {
    if (!shopId) return undefined;
    load();
    const timer = setInterval(load, 30000);
    // check at once when the seller comes back to the app (see AppRefresher)
    const again = () => load();
    if (typeof window !== "undefined") window.addEventListener(RESUME_EVENT, again);
    return () => {
      clearInterval(timer);
      if (typeof window !== "undefined") window.removeEventListener(RESUME_EVENT, again);
      setTitleCount(0);
    };
  }, [shopId, load]);

  return { orders, setOrders, error, load };
}

/** "⭐ 4.5 (12 ratings)" in the dashboard header. */
function MyRating({ shopId }) {
  const { t } = useLang();
  const r = useShopRating(shopId);
  if (!r.count) return null;
  return <Text style={styles.headSmall}>⭐ {r.average} · {t("{n} customer ratings", { n: r.count })}</Text>;
}

/** First login with the temporary password from Kadai Veedhi: the seller sets their own password. */
function SetPassword({ shop, onDone }) {
  const { t } = useLang();
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const submit = async () => {
    setMsg("");
    if (pw.length < 6) return setMsg(t("The password must be at least 6 characters."));
    if (pw !== pw2) return setMsg(t("The two passwords are not the same."));
    setBusy(true);
    try {
      await changeMyPassword(pw);
      onDone(await updateMyShop({ mustChangePassword: false }));
      showAlert(t("Password saved"), t("From now on, log in with your mobile number and this new password."));
    } catch (e) {
      setMsg(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={[styles.card, { gap: 10, maxWidth: 460, alignSelf: "center", width: "100%" }]} nativeID="set-password">
      <Text style={styles.h2}>🔑 {t("Welcome, {name}!", { name: shop.ownerName || shop.shopName })}</Text>
      <Text style={styles.hint}>{t("You logged in with a temporary password. Please set your own password now - only you will know it.")}</Text>
      <TextInput nativeID="new-pw" value={pw} onChangeText={setPw} secureTextEntry placeholder={t("New password (6+ characters)")} placeholderTextColor="#9AA096" style={styles.input} />
      <TextInput nativeID="new-pw2" value={pw2} onChangeText={setPw2} secureTextEntry placeholder={t("Type it again")} placeholderTextColor="#9AA096" style={styles.input} onSubmitEditing={submit} />
      {msg ? <Text style={styles.error}>{msg}</Text> : null}
      <Btn solid busy={busy} nativeID="save-pw" label="✅ Save my password" onPress={submit} />
    </View>
  );
}

/**
 * Big "Open shop" / "Close shop" button. Opening also turns on new-order notifications on this phone
 * (they arrive even when the app is closed). The shop closes by itself at its closing time (default 8 PM).
 */
function OpenCloseBar({ shop, onSaved }) {
  const { t } = useLang();
  const [busy, setBusy] = useState(false);
  const [pushOn, setPushOn] = useState(false);
  const [note, setNote] = useState("");
  const [, tick] = useState(0);
  const open = isShopOpen(shop);
  useEffect(() => {
    setPushOn(pushOnFor("shop"));
    const timer = setInterval(() => tick((n) => n + 1), 60000); // shows "Closed" by itself at closing time
    return () => clearInterval(timer);
  }, []);

  const turnOnAlerts = async () => {
    if (shop.superView) return; // the Super Admin's phone must not get this shop's order alerts
    try {
      await enableAlerts(); // unlocks the ring sound for when the app is open
      await enablePush("shop");
      setPushOn(true);
      setNote("");
    } catch (e) {
      setNote(e.message);
    }
  };
  const openShop = async () => {
    setBusy(true);
    try {
      onSaved(await updateMyShop({ open: true, openUntilMs: openUntilFor(shop.closeAt || DEFAULT_CLOSE_AT) }));
      await turnOnAlerts();
    } catch (e) {
      showAlert(t("Could not open the shop"), e.message);
    } finally {
      setBusy(false);
    }
  };
  const closeShop = () =>
    showAlert(t("Close the shop now?"), t("Customers cannot order until you tap Open shop again."), [
      { text: t("No"), style: "cancel" },
      {
        text: t("Close"),
        onPress: async () => {
          setBusy(true);
          try {
            onSaved(await updateMyShop({ open: false, openUntilMs: 0 }));
          } catch (e) {
            showAlert(t("Could not close the shop"), e.message);
          } finally {
            setBusy(false);
          }
        },
      },
    ]);

  return (
    <View style={[styles.openBar, open ? styles.openBarOn : styles.openBarOff]} nativeID="open-bar">
      <View style={{ flex: 1, minWidth: 220, gap: 3 }}>
        <Text style={styles.openTitle}>{open ? `🟢 ${t("Shop is OPEN")}` : `🔴 ${t("Shop is CLOSED")}`}</Text>
        <Text style={styles.openText}>
          {open
            ? t("Taking orders until {time} - it closes by itself, or tap Close shop.", { time: new Date(Number(shop.openUntilMs) || openUntilFor(shop.closeAt)).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" }) })
            : t("Tap Open shop to start taking orders today. It closes by itself at {time}.", { time: timeLabel(shop.closeAt) })}
        </Text>
        {open && !shop.superView ? (
          <Text style={styles.openText}>
            {pushOn ? `🔔 ${t("New-order notifications are ON on this phone - even when the app is closed.")}` : `🔕 ${t("Notifications are not on for this phone.")}`}
          </Text>
        ) : null}
        {note ? <Text style={[styles.openText, { color: COLORS.danger }]}>{note}</Text> : null}
      </View>
      <View style={{ gap: 8 }}>
        {open ? (
          <>
            {shop.superView || isDemo() ? null : !pushOn ? <Btn solid nativeID="alerts-on" label="🔔 Turn on notifications" onPress={turnOnAlerts} /> : <Btn nativeID="alerts-test" label="🔊 Test sound" onPress={ring} />}
            <Btn danger busy={busy} nativeID="close-shop" label="🔴 Close shop" onPress={closeShop} />
          </>
        ) : (
          <Btn solid busy={busy} nativeID="open-shop" label="🟢 Open shop" onPress={openShop} />
        )}
      </View>
    </View>
  );
}

function OrdersTab({ shop, feed, canEdit = true, startShow = "Placed" }) {
  const { t } = useLang();
  const { orders, setOrders, error, load } = feed;
  const [show, setShow] = useState(startShow);
  const [busy, setBusy] = useState("");
  const [prices, setPrices] = useState(null); // the shop's own price list, for the instant price check
  const [combos, setCombos] = useState([]);
  useEffect(() => {
    fetchShopCombos(shop.id).then(setCombos, () => {});
    fetchListings(shop.id, { signedIn: true }).then(setPrices, () => setPrices([]));
  }, [shop.id]);

  if (orders === null) return <ActivityIndicator color={COLORS.green} style={{ marginVertical: 30 }} />;

  const change = async (o, changes, confirmText, then) => {
    const run = async () => {
      setBusy(o.id);
      try {
        // accept: the stock goes down; cancel: it comes back - in the same save, once (lib/orderStock.js)
        const saved = changes.status === "Processing" ? await acceptShopOrder(shop.id, o) : changes.status === "Cancelled" ? await cancelShopOrder(o) : await updateShopOrder(o.path, changes);
        changes = { ...changes, ...saved };
        if (changes.status && o.status !== changes.status) pushOrderStatus(o.id);
        // accepted before this was built: nobody knows what was taken off
        if (changes.status === "Cancelled" && o.status !== "Placed" && !o.stockTaken) showAlert(t("Check the stock of these items"), o.items.map((i) => `${i.qty} × ${i.name}`).join("\n"));
        setOrders((list) => list.map((x) => (x.id === o.id ? { ...x, ...changes } : x)));
        then?.();
      } catch (e) {
        showAlert(t("Could not update"), e.status === 403 && changes.deliveryCode ? t("This code is not right. Look at the customer's phone again.") : e.status === 403 ? t("This order was changed on another phone. Please look at it again.") : e.message);
        if (e.status === 403) load();
      } finally {
        setBusy("");
      }
    };
    if (confirmText) showAlert(t(confirmText), "", [{ text: t("No"), style: "cancel" }, { text: t("Yes"), onPress: run }]);
    else run();
  };

  const count = (k) => orders.filter((o) => o.status === k).length;
  // Tick & Pick, pickup day over (shown only when there are some): the rest not paid / not collected
  const late = { balance: orders.filter((o) => balanceUnpaid(o, shop.closeAt)), left: orders.filter((o) => notCollected(o, shop.closeAt)) };
  const filters = [...FILTERS, ["balance", "⏳ Balance not paid"], ["left", "📦 Not collected"]].filter(([k]) => !late[k] || late[k].length || show === k);
  const shown = late[show] || orders.filter((o) => show === "all" || o.status === show);
  // the rest of a half-now order is paid
  const gotBalance = (o, how) =>
    change(o, { balanceStatus: how, balanceAt: new Date().toISOString(), paymentStatus: "paid", paidAt: new Date().toISOString() }, how === "cash" ? "Did you get the rest in cash? This cannot be changed later." : "Has the rest reached your UPI? This cannot be changed later.");
  // ... or it goes in the customer's credit book (shop owner only)
  const toCredit = async (o) => {
    setBusy(o.id);
    try {
      const book = await creditBookOf(shop.id, o.phone);
      if (book?.active === false) return showAlert(t("Credit book"), t("This customer's credit book is closed."));
      const a = formatPrice(balanceOf(o));
      const run = async () => {
        setBusy(o.id);
        try {
          await balanceToCredit(shop.id, o);
          setOrders((list) => list.map((x) => (x.id === o.id ? { ...x, balanceStatus: "credit" } : x)));
        } catch (e) {
          showAlert(t("Could not save"), e.text ? t(e.text) : e.message);
        } finally {
          setBusy("");
        }
      };
      showAlert(t("Add {a} to {name}'s credit book?", { a, name: o.name }), `${o.phone}\n${book ? t("Balance now: {a}", { a: formatPrice(book.balance) }) : t("This customer has no credit book. A new one will be opened.")}`, [{ text: t("No"), style: "cancel" }, { text: t("Yes"), onPress: run }]);
    } catch (e) {
      showAlert(t("Could not load"), e.message);
    } finally {
      setBusy("");
    }
  };
  const sendBalance = (o) => Linking.openURL(whatsappLink(askBalanceText(o, shop), o.phone));

  return (
    <View style={{ gap: 12 }}>
      <View style={styles.rowBetween}>
        <Text style={styles.h2}>{t("Orders")}</Text>
        <Btn label="↻ Refresh" onPress={load} />
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <View style={styles.chips}>
        {filters.map(([k, l]) => (
          <Pressable key={k} nativeID={`orders-show-${k}`} onPress={() => setShow(k)} style={[styles.chip, show === k && styles.chipOn]}>
            <Text style={[styles.chipText, show === k && { color: "#fff" }]}>
              {t(l)} ({late[k] ? late[k].length : k === "all" ? orders.length : count(k)})
            </Text>
          </Pressable>
        ))}
      </View>
      {shown.length === 0 ? <Text style={styles.muted}>{orders.length ? t("No orders here.") : t("No orders yet. Add your products so customers can order.")}</Text> : null}
      {shown.map((o) => {
        const phone = String(o.phone || "").replace(/\D/g, "").slice(-10);
        const live = o.status !== "Delivered" && o.status !== "Cancelled";
        const pickup = o.deliveryBy === "kadai";
        const selfPickup = o.fulfilment === "pickup"; // the customer collects from the shop
        const needsCode = selfPickup && o.hasCode; // orders placed before the pickup code have none
        const payAtShop = o.paymentMethod === PAY_AT_SHOP; // counted as cash in Day closing, unless marked as paid by UPI
        // price check: at once against the shop's price list + the Kadai Veedhi server's check (MASTER_CRUD section 6)
        const quick = live && prices ? checkShopOrder(o, prices, combos) : { ok: true, notes: [] };
        const gstNotes = live && prices ? checkOrderGst(o, prices) : [];
        const priceNotes = [...quick.notes, ...(o.priceCheck === "warn" && o.priceNote ? [o.priceNote] : [])];
        return (
          <View key={o.id} style={styles.card} nativeID={`order-${o.id}`}>
            <View style={styles.rowBetween}>
              <Text style={styles.orderNo}>#{o.id.slice(-6).toUpperCase()}</Text>
              <Text style={styles.muted2}>{when(o.createdAt)}</Text>
            </View>
            <Text style={styles.status}>{t(FILTERS.find(([k]) => k === o.status)?.[1] || o.status)}{o.cancelledBy === "customer" ? ` (${t("by customer")})` : ""}</Text>
            <Text style={styles.line}>👤 {o.name}   📞 {o.phone}</Text>
            <Text style={styles.line}>📍 {o.address}</Text>
            <Text style={styles.line}>
              🕒 {o.selectedSlot}   💰 {o.paymentMethod}
              {o.paymentStatus === "paid" ? <Text style={{ color: "#1B5E20", fontWeight: "800" }}>  ✅ {t("Paid")}</Text> : null}
              {o.paymentStatus === "advance" ? <Text style={{ color: "#1B5E20", fontWeight: "800" }}>  ✅ {t("Advance received")}</Text> : null}
            </Text>
            <View style={styles.items}>
              {o.items.map((it) => (
                <Text key={it.id} style={styles.itemLine}>
                  {it.qty} × {it.name} {it.unit ? `(${it.unit})` : ""} — {formatPrice(parsePrice(it.price) * it.qty)}
                  {Array.isArray(it.comboItems) ? it.comboItems.map((c) => `\n      • ${c.qty * it.qty} × ${c.name}${c.unit ? ` (${c.unit})` : ""}`).join("") : ""}
                </Text>
              ))}
              <Text style={styles.total}>
                {t("Total")} {formatPrice(o.total)} {o.deliveryFee ? `(${t("incl. {fee} delivery", { fee: formatPrice(o.deliveryFee) })})` : ""}
              </Text>
            </View>

            {live && priceNotes.length ? (
              <Text nativeID={`shop-price-warn-${o.id}`} style={styles.priceWarn}>
                ⚠️ {t("Price check: this order's prices or total do not match your price list. Call the customer before packing.")} {priceNotes.join(" | ")}
              </Text>
            ) : live && prices ? (
              <Text nativeID={`shop-price-ok-${o.id}`} style={styles.priceOk}>
                ✓ {t("Prices checked")}
              </Text>
            ) : null}
            {gstNotes.length ? (
              <Text nativeID={`shop-gst-warn-${o.id}`} style={styles.gstWarn}>
                🧾 {t("Check the GST rate. The bill shows the rate saved in the order.")}{" "}
                {gstNotes.map((x) => `${x.name}: ${x.got ? `${x.got}%` : t("no rate")}${x.got === x.want ? "" : ` (${t("your rate now")}: ${x.want ? `${x.want}%` : t("no rate")})`}`).join(" | ")}
              </Text>
            ) : null}
            {selfPickup ? <Text style={styles.pickupTag}>🛍️ {t("Tick & Pick - the customer collects from your shop. Pack it before the pickup time.")}</Text> : null}
            {o.couponCode ? <Text style={styles.hint} nativeID={`coupon-${o.id}`}>🎟️ {t("Coupon {code}: {a} off", { code: o.couponCode, a: formatPrice(o.couponDiscount) })}</Text> : null}
            {o.advanceAmount > 0 ? (
              <Text style={styles.hint} nativeID={`advance-${o.id}`}>
                🌓 {t("Advance {a} by UPI, {b} to collect at the shop.", { a: formatPrice(o.advanceAmount), b: formatPrice(o.total - o.advanceAmount) })}
                {o.paymentStatus !== "advance" && o.paymentStatus !== "paid" ? ` ${t("Check the advance has reached you before packing.")}` : ""}
              </Text>
            ) : null}
            {payAtShop && live && o.paymentStatus !== "paid" ? <Text style={styles.hint} nativeID={`collect-${o.id}`}>🏪 {t("Collect {a} at the shop. Nothing is paid yet.", { a: formatPrice(o.total) })}</Text> : null}
            {balanceOpen(o) && canEdit ? (
              <View style={styles.balanceBox} nativeID={`balance-${o.id}`}>
                <Text style={styles.balanceTitle}>
                  {o.status !== "Delivered" ? `🌓 ${t("{a} to collect at the shop", { a: formatPrice(balanceOf(o)) })}`
                    : o.balanceStatus === "asked" ? `⏳ ${t("You asked to pay {a} online. Check that it has reached your UPI.", { a: formatPrice(balanceOf(o)) })}`
                    : `⏳ ${t("Balance not paid: {a}. What do you want to do?", { a: formatPrice(balanceOf(o)) })}`}
                </Text>
                <View style={styles.chips}>
                  {o.balanceStatus === "due" && shopUpiId(shop) ? <Btn solid busy={busy === o.id} label="💬 Ask to pay online now" nativeID={`bal-ask-${o.id}`} onPress={() => change(o, { balanceStatus: "asked", balanceUpi: shopUpiId(shop), balanceAt: new Date().toISOString() }, "", () => sendBalance(o))} /> : null}
                  {o.balanceStatus === "asked" ? <Btn label="💬 Send the bill again" nativeID={`bal-send-${o.id}`} onPress={() => sendBalance(o)} /> : null}
                  {o.status === "Delivered" && !shop.team && shopCan(shop, "billing:add") && cleanMobile(o.phone) ? <Btn label="📒 Add to credit book" busy={busy === o.id} nativeID={`bal-credit-${o.id}`} onPress={() => toCredit(o)} /> : null}
                  <Btn label="💵 Rest paid in cash" nativeID={`bal-cash-${o.id}`} onPress={() => gotBalance(o, "cash")} />
                  {shopUpiId(shop) || o.balanceStatus === "asked" ? <Btn label="📱 Rest received by UPI" nativeID={`bal-upi-${o.id}`} onPress={() => gotBalance(o, "upi")} /> : null}
                </View>
              </View>
            ) : null}
            {o.balanceStatus === "credit" ? <Text style={styles.hint} nativeID={`in-credit-${o.id}`}>📒 {t("The rest, {a}, is in the customer's credit book.", { a: formatPrice(balanceOf(o)) })}</Text> : null}
            {notCollected(o, shop.closeAt) ? (
              <Text style={styles.priceWarn} nativeID={`notcollected-${o.id}`}>
                📦 {t("Not collected. The pickup day is over. Call the customer or cancel.")}
                {o.paymentStatus === "advance" ? ` ${t("You have their advance of {a}. Tell them if you return it.", { a: formatPrice(o.advanceAmount) })}` : ""}
              </Text>
            ) : null}
            {o.riderName ? (
              <Text style={styles.line}>
                🛵 {t("Kadai Veedhi delivery person")}: {o.riderName} · {o.riderPhone}
              </Text>
            ) : null}
            {selfPickup ? null : o.mode === "products" ? (
              <Text style={styles.hint}>
                🚚 {t(o.groupId ? "Ordered through Kadai Veedhi (all products) together with other shops - Kadai Veedhi picks up and delivers. Please pack it." : "Ordered through Kadai Veedhi (all products) - Kadai Veedhi picks up and delivers. Please pack it.")}
              </Text>
            ) : live && !selfPickup && shop.defaultDelivery !== "both" ? (
              // fixed setting: only the shop, or only Kadai Veedhi (change it in Shop settings -> Delivery)
              <Text style={styles.hint}>{pickup ? `🚚 ${t("Kadai Veedhi will send a delivery person to collect this order from your shop.")}` : `🛵 ${t("Your delivery boy delivers this order.")}`}</Text>
            ) : live && !selfPickup && canEdit ? (
              <>
                <Text style={styles.label}>{t("Who delivers this order?")}</Text>
                <View style={styles.chips}>
                  {Object.entries(DELIVERY_MODES).map(([k, m]) => (
                    <Pressable
                      key={k}
                      nativeID={`deliver-${o.id}-${k}`}
                      onPress={() => o.deliveryBy !== k && change(o, { deliveryBy: k })}
                      style={[styles.chip, o.deliveryBy === k && styles.chipOn]}
                    >
                      <Text style={[styles.chipText, o.deliveryBy === k && { color: "#fff" }]}>{k === "self" ? "🛵 " : "🚚 "}{t(m.label)}</Text>
                    </Pressable>
                  ))}
                </View>
                {pickup ? <Text style={styles.hint}>{t("Kadai Veedhi will send a delivery person to collect this order from your shop.")}</Text> : null}
              </>
            ) : null}

            {canEdit && needsCode && o.status === "Out for Delivery" ? <PickupCodeBox order={o} owner={!shop.team} busy={busy === o.id} onFinish={(proof) => change(o, { ...collectedChanges(o), ...proof })} /> : null}
            {o.noCodeReason ? <Text style={styles.hint} nativeID={`no-code-why-${o.id}`}>🔓 {t("Given without the pickup code")}: {o.noCodeReason}</Text> : null}
            {o.status === "Cancelled" && o.stockBack ? <Text style={styles.hint} nativeID={`stock-is-back-${o.id}`}>📦 {t("The stock was put back.")}</Text> : null}
            <View style={styles.chips}>
              {canEdit && needsStockBack(o) ? <Btn solid busy={busy === o.id} label="📦 Put stock back" nativeID={`stock-back-${o.id}`} onPress={() => change(o, { status: "Cancelled" })} /> : null}
              {canEdit && o.advanceAmount > 0 && !o.paymentStatus?.match(/^(advance|paid)$/) && o.status !== "Cancelled" ? <Btn label="✅ Advance received" nativeID={`adv-${o.id}`} onPress={() => change(o, { paymentStatus: "advance", paidAt: new Date().toISOString() })} /> : null}
              {canEdit && o.paymentStatus !== "paid" && o.status !== "Cancelled" && !balanceOpen(o) && o.balanceStatus !== "credit" ? <Btn label={payAtShop ? "📱 Paid by UPI, not cash" : "✅ Mark as paid"} nativeID={`paid-${o.id}`} onPress={() => change(o, { paymentStatus: "paid", paidAt: new Date().toISOString() })} /> : null}
              <Btn label="🧾 Bill" nativeID={`order-bill-${o.id}`} onPress={() => printBill(orderBill(o, shopHeader(shop, null, o)))} />
              {phone ? <Btn label="📞 Call" onPress={() => Linking.openURL(`tel:${phone}`)} /> : null}
              {phone ? <Btn label="💬 Status on WhatsApp" nativeID={`wa-status-${o.id}`} onPress={() => Linking.openURL(statusWhatsApp(o, shop.shopName))} /> : null}
              {o.location ? <Btn label="🗺️ Map" onPress={() => Linking.openURL(`https://www.openstreetmap.org/?mlat=${o.location.split(",")[0]}&mlon=${o.location.split(",")[1]}#map=17/${o.location.replace(",", "/")}`)} /> : null}
              {canEdit && o.status === "Placed" ? <Btn solid busy={busy === o.id} label="✅ Accept & pack" onPress={() => change(o, { status: "Processing" }, priceNotes.length ? "Prices do not match your price list. Accept this order anyway?" : "")} /> : null}
              {canEdit && o.status === "Processing" ? (
                <Btn solid busy={busy === o.id} label={selfPickup ? "📦 Ready for pickup" : pickup ? "🚚 Picked up by Kadai Veedhi" : "🛵 Sent for delivery"} onPress={() => change(o, { status: "Out for Delivery" })} />
              ) : null}
              {canEdit && o.status === "Out for Delivery" && !needsCode ? <Btn solid busy={busy === o.id} label={selfPickup ? "✅ Collected by customer" : "✅ Delivered"} onPress={() => change(o, collectedChanges(o))} /> : null}
              {canEdit && (o.status === "Placed" || o.status === "Processing" || notCollected(o, shop.closeAt)) ? (
                <Btn danger label="✕ Cancel" nativeID={`cancel-${o.id}`} onPress={() => change(o, { status: "Cancelled" }, "Cancel this order? Please call the customer first.")} />
              ) : null}
            </View>
          </View>
        );
      })}
    </View>
  );
}

// ---------------- Products ----------------

function ProductsTab({ shop, can = () => true }) {
  const { t } = useLang();
  const catalog = useCatalog();
  const [list, setList] = useState(null);
  const [error, setError] = useState("");
  const [mode, setMode] = useState("mine"); // mine | pick | own
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState("");
  const [showLow, setShowLow] = useState(false);

  const load = useCallback(async () => {
    try {
      // every product gets its short code (#MA01) the first time
      setList(await ensureCodes(shop.id, await fetchListings(shop.id, { signedIn: true })));
    } catch (e) {
      setError(e.message);
      setList([]);
    }
  }, [shop.id]);
  useEffect(() => {
    load();
  }, [load]);

  const save = async (item) => {
    // only what was changed is sent (lib/shops.js saveListing), never an old stock count
    const old = list.find((x) => x.id === (item.id || item.productId));
    if (old && !item.id) return old; // tapped twice in "Add from our list"
    setBusy(item.id || item.productId || "new");
    try {
      // a new product gets the next code of its category (#MA01, #MA02 ...)
      const code = item.code || old?.code || nextCode(list, item.category);
      const saved = await saveListing(shop.id, { ...item, code, createdAt: item.createdAt || old?.createdAt || new Date().toISOString() }, old);
      setList((l) => [...l.filter((x) => x.id !== saved.id), saved].sort((a, b) => String(a.name).localeCompare(String(b.name))));
      return saved;
    } catch (e) {
      showAlert(t("Could not save"), t(e.message));
      return null;
    } finally {
      setBusy("");
    }
  };
  const remove = (item) =>
    showAlert(t("Remove {name}?", { name: item.name }), t("Customers will not see it any more."), [
      { text: t("Cancel"), style: "cancel" },
      {
        text: t("Remove"),
        onPress: async () => {
          try {
            await deleteListing(shop.id, item.id, `${item.name} · ${shop.shopName}`);
            setList((l) => l.filter((x) => x.id !== item.id));
          } catch (e) {
            showAlert(t("Could not remove"), e.message);
          }
        },
      },
    ]);

  if (list === null) return <ActivityIndicator color={COLORS.green} style={{ marginVertical: 30 }} />;
  const sq = q.trim().toLowerCase();
  const sqCode = cleanCode(sq);
  const mine = list.filter((x) => !sq || String(x.name).toLowerCase().includes(sq) || (sqCode && x.code === sqCode) || String(x.barcode || "") === sq);
  const added = new Set(list.map((x) => x.productId).filter(Boolean));
  // stock 5 or less (only items whose stock is counted) -> purchase list for the distributor
  const lowItems = list.filter((x) => x.active !== false && stockOf(x) !== null && stockOf(x) <= 5);
  const gstOn = gstModeOf(shop) === "regular";

  return (
    <View style={{ gap: 12 }}>
      <View style={styles.chips}>
        {[
          ["mine", `🛍️ ${t("My products")} (${list.length})`],
          ["pick", "＋ Add from our list"],
          ["own", "＋ Add my own item"],
          ["import", "⬆️ From Excel"],
        ].filter(([k]) => k === "mine" || can("add") || (k === "import" && can("edit"))).map(([k, l]) => (
          <Pressable key={k} nativeID={`prod-${k}`} onPress={() => setMode(k)} style={[styles.chip, mode === k && styles.chipOn]}>
            <Text style={[styles.chipText, mode === k && { color: "#fff" }]}>{t(l)}</Text>
          </Pressable>
        ))}
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {mode !== "own" && mode !== "import" ? (
        <TextInput value={q} onChangeText={setQ} placeholder={mode === "pick" ? t("Search our list, e.g. toor dal, sakthi") : t("Search my products")} placeholderTextColor="#9AA096" style={styles.input} />
      ) : null}

      {mode === "mine" ? (
        <>
          {lowItems.length ? (
            <View style={styles.lowBox} nativeID="seller-low">
              <Pressable onPress={() => setShowLow(!showLow)}>
                <Text style={styles.expiryTitle}>
                  ⚠️ {t("{n} items low on stock", { n: lowItems.length })} {showLow ? "▴" : "▾"}
                </Text>
              </Pressable>
              {showLow ? (
                <DistributorOrder
                  shopName={shop.shopName || ""}
                  storageKey={`kv_distributor_phone_${shop.id}`}
                  shopId={shop.id}
                  canAddSupplier={can("edit")}
                  items={lowItems.map((x) => ({ id: x.id, name: x.name, unit: x.unit, stock: stockOf(x), qty: 10 }))}
                />
              ) : (
                <Text style={styles.expiryLine}>{lowItems.slice(0, 4).map((x) => `${x.name} (${stockOf(x)})`).join(", ")}</Text>
              )}
            </View>
          ) : null}
          {expiringSoon(list.filter((x) => x.active !== false)).length ? (
            <View style={styles.expiryBox} nativeID="seller-expiry">
              <Text style={styles.expiryTitle}>
                ⏳ {t("{n} items expire within {d} days", { n: expiringSoon(list.filter((x) => x.active !== false)).length, d: EXPIRY_WARN_DAYS })}
              </Text>
              {expiringSoon(list.filter((x) => x.active !== false)).map(({ item: x, left }) => (
                <Text key={x.id} style={[styles.expiryLine, left < 0 && { color: COLORS.danger }]}>
                  • {x.name} - {x.expiry.split("-").reverse().join("-")} ({left < 0 ? t("expired") : t("{n} days left", { n: left })})
                </Text>
              ))}
            </View>
          ) : null}
          {gstOn && can("edit") ? <GstRatesBox shop={shop} list={list} onSaved={(saved) => setList((l) => l.map((y) => (y.id === saved.id ? saved : y)))} /> : null}
          {list.length === 0 ? <Text style={styles.muted}>{t("No products yet. Tap \"＋ Add from our list\" to add products with photos in one tap.")}</Text> : null}
          {mine.map((x) => (
            <ListingRow key={x.id} shopId={shop.id} item={x} gstOn={gstOn} busy={busy === x.id} canEdit={can("edit")} canRemove={can("remove")} onSave={save} onRemove={() => remove(x)} onPhoto={(saved) => setList((l) => l.map((y) => (y.id === saved.id ? saved : y)))} />
          ))}
        </>
      ) : null}

      {mode === "pick" ? (
        <PickFromCatalog shopType={shop.shopType} catalog={catalog} q={sq} added={added} busy={busy} onAdd={(p) => save({ productId: p.id, name: p.name, nameTa: p.nameTa, unit: p.unit, category: p.category, emoji: p.emoji, price: String(parsePrice(p.price)), mrp: p.mrp ? String(parsePrice(p.mrp)) : "", inStock: true, active: true })} />
      ) : null}

      {mode === "import" ? (
        <ImportProducts shop={shop} list={list} canAdd={can("add")} canEdit={can("edit")} onDone={(all) => setList([...all].sort((a, b) => String(a.name).localeCompare(String(b.name))))} />
      ) : null}
      {mode === "own" ? <OwnItemForm shopType={shop.shopType} busy={busy === "new"} onSave={async (item) => (await save(item)) && setMode("mine")} /> : null}
    </View>
  );
}

function ListingRow({ shopId, item, busy, canEdit = true, canRemove = true, onSave, onRemove, onPhoto, gstOn = false }) {
  const { t } = useLang();
  const [price, setPrice] = useState(String(item.price || ""));
  const [mrp, setMrp] = useState(String(item.mrp || ""));
  const [photoBusy, setPhotoBusy] = useState(false);
  // stock count / barcode / GST (under "⋯ More")
  const [more, setMore] = useState(false);
  const [stockQty, setStockQty] = useState(item.stockQty === "" || item.stockQty == null ? "" : String(item.stockQty));
  const [barcode, setBarcode] = useState(String(item.barcode || ""));
  const [gstRate, setGstRate] = useState(String(item.gstRate || ""));
  const [hsn, setHsn] = useState(String(item.hsn || ""));
  // GST chips come from Admin -> Master -> GST rates; an old rate (e.g. 12 / 28) stays until the shop picks one
  const gstRates = useGstRates();
  const oldGst = item.gstRate && !gstRates.includes(cleanRate(item.gstRate)) ? String(item.gstRate) : "";
  const gstChips = ["", ...gstRates, ...(oldGst ? [oldGst] : [])];
  // changed outside this row (the "no GST rate" box, a bill, another phone): show the new values, or Save would bring back the old ones
  useEffect(() => setPrice(String(item.price || "")), [item.price]);
  useEffect(() => setMrp(String(item.mrp || "")), [item.mrp]);
  useEffect(() => setBarcode(String(item.barcode || "")), [item.barcode]);
  useEffect(() => setExpiry(item.expiry ? item.expiry.split("-").reverse().join("-") : ""), [item.expiry]);
  useEffect(() => {
    setGstRate(String(item.gstRate || ""));
    setHsn(String(item.hsn || ""));
  }, [item.gstRate, item.hsn]);
  useEffect(() => setStockQty(item.stockQty === "" || item.stockQty == null ? "" : String(item.stockQty)), [item.stockQty]);
  const showDate = (d) => (d ? d.split("-").reverse().join("-") : "");
  const [expiry, setExpiry] = useState(showDate(item.expiry));
  const expLeft = daysLeft(item.expiry);
  const stockNow = stockOf(item);
  const changed =
    price !== String(item.price || "") ||
    mrp !== String(item.mrp || "") ||
    stockQty !== (item.stockQty === "" || item.stockQty == null ? "" : String(item.stockQty)) ||
    barcode !== String(item.barcode || "") ||
    gstRate !== String(item.gstRate || "") ||
    hsn !== String(item.hsn || "") ||
    expiry !== showDate(item.expiry);
  const scan = async () => {
    try {
      const code = await scanBarcode({ title: t("Point the camera at the barcode"), close: t("Close") });
      if (code) setBarcode(code);
    } catch {
      showAlert(t("Camera scan not available"), t("This browser cannot scan with the camera. Type the barcode number, or use a barcode scanner gun."));
    }
  };
  // the shop's own photo if uploaded, else our catalogue photo, else the emoji
  const photo = useProductPhoto({
    id: item.productId || item.id,
    productId: item.productId,
    ...(item.imageV ? { photoPath: `shops/${shopId}/images`, photoId: item.id, imageV: item.imageV } : {}),
  });
  const hasOurPhoto = !!(item.productId && photoFor({ id: item.productId }));
  const bad = !(parsePrice(price) > 0);

  const upload = async () => {
    try {
      const data = await pickPhotoWeb();
      if (!data) return;
      setPhotoBusy(true);
      onPhoto(await saveListingPhoto(shopId, item, data));
    } catch (e) {
      showAlert(t("Could not add the photo"), e.message);
    } finally {
      setPhotoBusy(false);
    }
  };
  const useOurs = async () => {
    setPhotoBusy(true);
    try {
      onPhoto(await saveListingPhoto(shopId, item, null));
    } catch (e) {
      showAlert(t("Could not change the photo"), e.message);
    } finally {
      setPhotoBusy(false);
    }
  };

  return (
    <View style={[styles.card, styles.prodRow, item.active === false && { opacity: 0.6 }]} nativeID={`listing-${item.id}`}>
      <View style={{ alignItems: "center", gap: 4 }}>
        <View style={styles.thumb}>
          {photoBusy ? <ActivityIndicator color={COLORS.green} /> : photo ? <Image source={photo} style={{ width: 52, height: 52, borderRadius: 8 }} /> : <Text style={{ fontSize: 28 }}>{item.emoji || "🛒"}</Text>}
        </View>
        {canEdit ? (
          <Pressable nativeID={`photo-${item.id}`} onPress={upload} disabled={photoBusy}>
            <Text style={styles.photoLink}>📷 {t(item.imageV ? "Change" : "My photo")}</Text>
          </Pressable>
        ) : null}
        {canEdit && item.imageV ? (
          <Pressable nativeID={`photo-reset-${item.id}`} onPress={useOurs} disabled={photoBusy}>
            <Text style={styles.photoLink}>{t(hasOurPhoto ? "Use our photo" : "Remove")}</Text>
          </Pressable>
        ) : null}
      </View>
      <View style={{ flex: 1, gap: 6, minWidth: 180 }}>
        <Text style={styles.prodName}>
          {item.code ? <Text style={styles.codeTag} nativeID={`code-${item.id}`}>{showCode(item.code)} </Text> : null}
          {item.name}
        </Text>
        <Text style={styles.muted2}>
          {item.unit} · {item.category}
          {stockNow !== null ? (
            <Text style={stockNow <= 5 ? { color: COLORS.danger, fontWeight: "800" } : null}> · {t("Stock")}: {stockNow}</Text>
          ) : null}
          {expLeft !== null && expLeft <= EXPIRY_WARN_DAYS ? (
            <Text style={{ color: expLeft < 0 ? COLORS.danger : "#B26A00", fontWeight: "800" }}> · ⏳ {expLeft < 0 ? t("expired") : t("{n} days left", { n: expLeft })}</Text>
          ) : null}
        </Text>
        {gstOn && oldGst ? (
          <Text nativeID={`gst-old-${item.id}`} style={styles.gstWarn}>
            ⚠️ GST {oldGst}%: {t("This GST rate is no longer in the list. Choose the correct rate.")}
          </Text>
        ) : null}
        <View style={styles.chips}>
          <View style={styles.priceBox}>
            <Text style={styles.priceLabel}>{t("Price")} ₹</Text>
            <TextInput value={price} onChangeText={(v) => setPrice(v.replace(/[^\d.]/g, ""))} keyboardType="numeric" style={[styles.priceInput, bad && { borderColor: COLORS.danger }]} />
          </View>
          <View style={styles.priceBox}>
            <Text style={styles.priceLabel}>MRP ₹</Text>
            <TextInput value={mrp} onChangeText={(v) => setMrp(v.replace(/[^\d.]/g, ""))} keyboardType="numeric" placeholder="-" style={styles.priceInput} />
          </View>
          {changed && canEdit ? <Btn solid busy={busy} label="💾 Save" nativeID={`save-${item.id}`} onPress={() => {
                if (bad) return;
                const exp = expiry.trim() ? cleanDate(expiry) : "";
                if (expiry.trim() && !exp) return showAlert(t("Check the date"), t("Type the date like 31-12-2026."));
                onSave({ ...item, price, mrp, stockQty, barcode: barcode.trim(), gstRate, hsn: hsn.trim(), expiry: exp });
              }}
            /> : null}
        </View>
        <View style={styles.chips}>
          {canEdit ? <Toggle label={t(item.inStock === false ? "Out of stock" : "In stock")} value={item.inStock !== false} onChange={(v) => onSave({ ...item, price: item.price, inStock: v })} /> : null}
          {canEdit ? <Toggle label={t(item.active === false ? "Hidden" : "Shown")} value={item.active !== false} onChange={(v) => onSave({ ...item, active: v })} /> : null}
          {canRemove ? <Btn danger label="🗑 Remove" onPress={onRemove} /> : null}
          <Pressable nativeID={`more-${item.id}`} onPress={() => setMore(!more)}>
            <Text style={styles.photoLink}>⋯ {t(gstOn ? "Stock, expiry, barcode, GST" : "Stock, expiry, barcode")}</Text>
          </Pressable>
        </View>
        {more ? (
          <View style={styles.moreBox}>
            <View style={styles.chips}>
              <View style={styles.priceBox}>
                <Text style={styles.priceLabel}>{t("Stock")}</Text>
                <TextInput nativeID={`stock-${item.id}`} value={stockQty} onChangeText={(v) => setStockQty(v.replace(/[^\d.]/g, ""))} keyboardType="number-pad" placeholder={t("not counted")} placeholderTextColor="#aaa" style={[styles.priceInput, { width: 110 }]} />
              </View>
              <View style={styles.priceBox}>
                <Text style={styles.priceLabel}>⏳ {t("Expiry date")}</Text>
                <DateField nativeID={`expiry-${item.id}`} value={expiry} onChange={setExpiry} inputStyle={[styles.priceInput, { width: 120, flex: 0 }]} />
              </View>
              <View style={styles.priceBox}>
                <Text style={styles.priceLabel}>{t("Barcode")}</Text>
                <TextInput nativeID={`barcode-${item.id}`} value={barcode} onChangeText={setBarcode} keyboardType="number-pad" placeholder="890..." placeholderTextColor="#aaa" style={[styles.priceInput, { width: 150 }]} />
                <Pressable onPress={scan}>
                  <Text style={styles.photoLink}>📷</Text>
                </Pressable>
              </View>
            </View>
            {gstOn ? <View style={styles.chips}>
              <Text style={styles.priceLabel}>GST %</Text>
              {gstChips.map((r) => (
                <Pressable key={r || "none"} nativeID={`gst-${item.id}-${r || "none"}`} onPress={() => setGstRate(r)} style={[styles.chipSm, gstRate === r && styles.chipOn, r && r === oldGst && styles.chipOld]}>
                  <Text style={[styles.chipSmText, gstRate === r && { color: "#fff" }]}>{r === "" ? t("No GST") : `${r}%${r === oldGst ? " ⚠️" : ""}`}</Text>
                </Pressable>
              ))}
              {gstRate ? <TextInput value={hsn} onChangeText={setHsn} placeholder="HSN" placeholderTextColor="#aaa" style={[styles.priceInput, { width: 90 }]} maxLength={8} /> : null}
            </View> : null}
            {gstOn && gstSuggestion(item.category) ? (
              <View style={styles.chips} nativeID={`gst-hint-${item.id}`}>
                <Text style={styles.hint}>
                  💡 {t("Suggested")}: {gstSuggestion(item.category).rate}% · HSN {gstSuggestion(item.category).hsn}
                  {gstSuggestion(item.category).note ? ` · ${t(gstSuggestion(item.category).note)}` : ""} · {t("Please check")}
                </Text>
                {canEdit && (gstRate !== gstSuggestion(item.category).rate || hsn !== gstSuggestion(item.category).hsn) ? (
                  <Pressable nativeID={`gst-use-${item.id}`} onPress={() => { setGstRate(gstSuggestion(item.category).rate); setHsn(gstSuggestion(item.category).hsn); }}>
                    <Text style={styles.photoLink}>{t("Use this")}</Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null}
            <Text style={styles.hint}>{t("Stock: leave empty if you don't count stock. It goes down by itself with every bill and accepted order.")}</Text>
          </View>
        ) : null}
      </View>
    </View>
  );
}

function PickFromCatalog({ shopType, catalog, q, added, busy, onAdd }) {
  const { t } = useLang();
  const cats = useCategories(shopType || undefined);
  const results = useMemo(() => {
    // our list is groceries; another shop type sees only what is in its own categories
    const forMe = typeKey(shopType) === "grocery" ? catalog : catalog.filter((p) => cats.some((c) => c.name === p.category));
    const list = q ? forMe.filter((p) => `${p.name} ${p.nameTa || ""} ${p.category}`.toLowerCase().includes(q)) : forMe;
    return list.slice(0, 40);
  }, [catalog, q, cats, shopType]);
  return (
    <View style={{ gap: 8 }}>
      <Text style={styles.hint}>{t("Tap Add - it is added with our price. Then change the price to yours in \"My products\".")}</Text>
      {results.map((p) => {
        const photo = photoFor(p);
        const has = added.has(p.id);
        return (
          <View key={p.id} style={[styles.card, styles.prodRow]}>
            <View style={styles.thumb}>{photo ? <Image source={photo} style={{ width: 52, height: 52, borderRadius: 8 }} /> : <Text style={{ fontSize: 28 }}>{p.emoji || "🛒"}</Text>}</View>
            <View style={{ flex: 1 }}>
              <Text style={styles.prodName}>{p.name}</Text>
              <Text style={styles.muted2}>
                {p.unit} · {formatPrice(p.price)}
              </Text>
            </View>
            {has ? <Text style={styles.added}>✓ {t("Added")}</Text> : <Btn solid busy={busy === p.id} label="＋ Add" nativeID={`pick-${p.id}`} onPress={() => onAdd(p)} />}
          </View>
        );
      })}
      {results.length === 0 ? <Text style={styles.muted}>{t("Not in our list. Use \"＋ Add my own item\".")}</Text> : null}
    </View>
  );
}

function OwnItemForm({ shopType, busy, onSave }) {
  const { t } = useLang();
  const CATEGORIES = useCategories(shopType || undefined); // this shop type's categories (Admin -> Master)
  const [f, setF] = useState({ name: "", unit: "", price: "", mrp: "", category: "", emoji: "🛒", type: "", brand: "" });
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v }));
  // Master lists (categories -> types, quantities; brands) - the shop can add missing ones in its Master page
  const [masters, setMasters] = useState([]);
  useEffect(() => {
    loadMasters().then(setMasters).catch(() => {});
  }, []);
  const cat = masters.find((m) => m.kind === "category" && m.active && m.name === f.category);
  const typeList = cat ? masters.filter((m) => m.kind === "type" && m.active && m.parent === cat.id) : [];
  const sizeList = cat ? masters.filter((m) => m.kind === "size" && m.active && m.parent === cat.id) : [];
  const brandList = masters.filter((m) => m.kind === "brand" && m.active && forType(m, shopType));
  const pick = (k, list) => (v) => {
    const e = list.find((x) => withTa(x) === v);
    setF((x) => {
      const next = { ...x, [k]: e?.name || "" };
      // name = Brand + Type until the shop types its own
      if ((k === "type" || k === "brand") && (!x.name.trim() || x.name === [x.brand, x.type].filter(Boolean).join(" "))) next.name = [next.brand, next.type].filter(Boolean).join(" ");
      if (k === "unit") next.unit = e?.name || "";
      return next;
    });
  };
  const submit = () => {
    if (f.name.trim().length < 2) return showAlert(t("Name needed"), t("Type the product name."));
    if (!(parsePrice(f.price) > 0)) return showAlert(t("Price needed"), t("Type the price in rupees."));
    if (!f.category) return showAlert(t("Category needed"), t("Choose a category."));
    onSave({ ...f, productId: "", inStock: true, active: true });
  };
  return (
    <View style={[styles.card, { gap: 8 }]}>
      <Text style={styles.h2}>{t("Add my own item")}</Text>
      <TextInput nativeID="own-name" value={f.name} onChangeText={set("name")} placeholder={t("Product name *  e.g. Home-made Murukku")} placeholderTextColor="#9AA096" style={styles.input} maxLength={80} />
      <TextInput value={f.unit} onChangeText={set("unit")} placeholder={t("Pack size  e.g. 250 g")} placeholderTextColor="#9AA096" style={styles.input} maxLength={30} />
      <View style={styles.chips}>
        <TextInput nativeID="own-price" value={f.price} onChangeText={(v) => set("price")(v.replace(/[^\d.]/g, ""))} placeholder={`${t("Price")} ₹ *`} keyboardType="numeric" placeholderTextColor="#9AA096" style={[styles.input, { flex: 1 }]} />
        <TextInput value={f.mrp} onChangeText={(v) => set("mrp")(v.replace(/[^\d.]/g, ""))} placeholder="MRP ₹" keyboardType="numeric" placeholderTextColor="#9AA096" style={[styles.input, { flex: 1 }]} />
        <TextInput value={f.emoji} onChangeText={set("emoji")} placeholder="Emoji" placeholderTextColor="#9AA096" style={[styles.input, { width: 70 }]} maxLength={4} />
      </View>
      <SelectBox nativeID="own-category" title={t("Category")} value={f.category} options={CATEGORIES.map((c) => c.name)} onChange={(v) => setF((x) => ({ ...x, category: v, type: "" }))} placeholder={`${t("Category")} *`} />
      {typeList.length ? <SelectBox nativeID="own-type" title={t("Type")} value={withTa(typeList.find((x) => x.name === f.type))} options={typeList.map(withTa)} onChange={pick("type", typeList)} placeholder={t("Choose type (optional)")} /> : null}
      {brandList.length ? <SelectBox nativeID="own-brand" title={t("Brand")} value={withTa(brandList.find((x) => x.name === f.brand))} options={brandList.map(withTa)} onChange={pick("brand", brandList)} placeholder={t("Choose brand (optional)")} /> : null}
      {sizeList.length ? <SelectBox nativeID="own-size" title={t("Quantity")} value={withTa(sizeList.find((x) => x.name === f.unit))} options={sizeList.map(withTa)} onChange={pick("unit", sizeList)} placeholder={t("Choose quantity (optional)")} /> : null}
      <Text style={styles.hint}>{t("Missing one? Add it in Master.")}</Text>
      <Btn solid busy={busy} label="Save item" nativeID="own-save" onPress={submit} />
    </View>
  );
}

// ---------------- Shop settings ----------------

function ShopTab({ shop, onSaved, canEdit = true }) {
  const { t, lang } = useLang();
  const type = shopTypeInfo(shop, useShopTypes());
  const { isWide } = useStoreLayout();
  const [f, setF] = useState(() => ({
    shopName: shop.shopName || "",
    ownerName: shop.ownerName || "",
    address: shop.address || "",
    pincode: shop.pincode || "",
    fssai: shop.fssai || "",
    about: shop.about || "",
    upiId: shop.upiId || "",
    closeAt: shop.closeAt || DEFAULT_CLOSE_AT,
    defaultDelivery: shop.defaultDelivery || "self",
    deliveryFee: shop.deliveryFee ?? "30",
    freeDeliveryAbove: shop.freeDeliveryAbove ?? "",
    minOrder: shop.minOrder ?? "",
    deliveryTime: shop.deliveryTime || "",
    deliveryAreas: shopAreas(shop).length ? JSON.stringify(shopAreas(shop)) : "[]",
    loyaltyPer100: shop.loyaltyPer100 ?? "",
    pointValue: shop.pointValue ?? "",
    pickupCash: shop.pickupCash === true,
  }));
  const [busy, setBusy] = useState(false);
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v }));

  const save = async ({ pickupCash, ...changes } = f) => {
    // only the shop admin may change this one (firestore.rules), so it is sent only when they changed it
    if (!shop.team && pickupCash !== (shop.pickupCash === true)) changes.pickupCash = pickupCash;
    if (badNewUpiId(changes.upiId, shop.upiId)) return showAlert(t("Check the UPI ID"), t("This UPI ID is not correct. It looks like shopname@okaxis."));
    setBusy(true);
    try {
      const saved = await updateMyShop(changes);
      onSaved(saved);
      showAlert(t("Saved"), t("Your shop settings are saved."));
    } catch (e) {
      showAlert(t("Could not save"), e.message);
    } finally {
      setBusy(false);
    }
  };

  const num = (k, label, hint) => (
    <View style={[{ gap: 4 }, isWide && { flex: 1 }]}>
      <Text style={styles.label}>{t(label)}</Text>
      <TextInput value={String(f[k] ?? "")} onChangeText={(v) => set(k)(v.replace(/\D/g, ""))} keyboardType="number-pad" style={styles.input} placeholder="0" placeholderTextColor="#9AA096" />
      {hint ? <Text style={styles.hint}>{t(hint)}</Text> : null}
    </View>
  );

  return (
    <View style={{ gap: 14 }}>
      <View style={[styles.card, { gap: 8 }]} nativeID="shop-details">
        <Text style={styles.h2}>🏪 {t("Shop details")}</Text>
        <Text style={styles.hint}>{t("Shown to customers and printed on your bills. Login ID (mobile): {mobile}", { mobile: shop.mobile })}</Text>
        <Text nativeID="det-type" style={styles.hint}>{type.emoji} {t("Shop type: {type}. To change it, please contact Kadai Veedhi.", { type: (lang === "ta" && type.nameTa) || type.name })}</Text>
        <View style={[{ gap: 8 }, isWide && { flexDirection: "row" }]}>
          <TextInput nativeID="det-shopName" value={f.shopName} onChangeText={set("shopName")} placeholder={t("Shop name")} placeholderTextColor="#9AA096" style={[styles.input, isWide && { flex: 1 }]} maxLength={80} />
          <TextInput value={f.ownerName} onChangeText={set("ownerName")} placeholder={t("Owner name")} placeholderTextColor="#9AA096" style={[styles.input, isWide && { flex: 1 }]} maxLength={60} />
        </View>
        <TextInput value={f.address} onChangeText={set("address")} placeholder={t("Shop address")} placeholderTextColor="#9AA096" style={styles.input} />
        <View style={[{ gap: 8 }, isWide && { flexDirection: "row" }]}>
          <TextInput value={f.pincode} onChangeText={(v) => set("pincode")(v.replace(/\D/g, ""))} placeholder={t("Pincode")} keyboardType="number-pad" maxLength={6} placeholderTextColor="#9AA096" style={[styles.input, isWide && { flex: 1 }]} />
          <TextInput value={f.fssai} onChangeText={(v) => set("fssai")(v.replace(/\D/g, ""))} placeholder={t("FSSAI no. (14 digits)")} keyboardType="number-pad" maxLength={14} placeholderTextColor="#9AA096" style={[styles.input, isWide && { flex: 1 }]} />
        </View>
        <UpiNotice shop={shop} />
        <TextInput nativeID="det-upi" value={f.upiId} onChangeText={(v) => set("upiId")(v.trim())} placeholder={t("Your UPI ID for 'Pay now by UPI' (e.g. shopname@okaxis)")} placeholderTextColor="#9AA096" autoCapitalize="none" style={styles.input} />
        <TextInput value={f.about} onChangeText={set("about")} placeholder={t("About your shop (shown to customers)")} placeholderTextColor="#9AA096" style={styles.input} maxLength={300} />
      </View>

      <GstSettings shop={shop} onSaved={onSaved} canEdit={canEdit && !shop.team} by={shop.superView ? "owner" : "shop"} />

      <View style={[styles.card, { gap: 8 }]}>
        <Text style={styles.h2}>🕗 {t("Closing time")}</Text>
        <Text style={styles.hint}>{t("After you tap Open shop, the shop closes by itself at this time every day.")}</Text>
        <View style={styles.chips}>
          {CLOSE_TIMES.map((tm) => (
            <Pressable key={tm} nativeID={`close-${tm}`} onPress={() => set("closeAt")(tm)} style={[styles.chip, f.closeAt === tm && styles.chipOn]}>
              <Text style={[styles.chipText, f.closeAt === tm && { color: "#fff" }]}>{timeLabel(tm)}</Text>
            </Pressable>
          ))}
        </View>
      </View>

      <View style={[styles.card, { gap: 10 }]}>
        <Text style={styles.h2}>{t("Delivery")}</Text>
        <Text style={styles.label}>{t("Usually, who delivers?")}</Text>
        <View style={styles.chips}>
          {Object.entries(SHOP_DELIVERY).map(([k, m]) => (
            <Pressable key={k} nativeID={`default-delivery-${k}`} onPress={() => set("defaultDelivery")(k)} style={[styles.chip, f.defaultDelivery === k && styles.chipOn]}>
              <Text style={[styles.chipText, f.defaultDelivery === k && { color: "#fff" }]}>{m.emoji} {t(m.label)}</Text>
            </Pressable>
          ))}
        </View>
        <View style={[{ gap: 10 }, isWide && { flexDirection: "row" }]}>
          {num("deliveryFee", "Delivery charge ₹", "0 = free delivery")}
          {num("freeDeliveryAbove", "Free delivery above ₹", "Empty = never free")}
          {num("minOrder", "Minimum order ₹", "Empty = no minimum")}
        </View>
        <Text style={styles.label}>{t("Delivery time")}</Text>
        <TextInput value={f.deliveryTime} onChangeText={set("deliveryTime")} placeholder={t("e.g. Same day / 2 hours")} placeholderTextColor="#9AA096" style={styles.input} maxLength={40} />
      </View>

      {shop.team ? null : (
        <View style={[styles.card, { gap: 8 }]} nativeID="pickup-cash">
          <Text style={styles.h2}>🛍️ {t("Tick & Pick")}</Text>
          <Text style={styles.label}>{t("Allow full payment at the shop?")}</Text>
          <View style={styles.chips}>
            {[[false, "off", "No"], [true, "on", "Yes, allow"]].map(([v, k, l]) => (
              <Pressable key={k} nativeID={`pickup-cash-${k}`} onPress={() => set("pickupCash")(v)} style={[styles.chip, f.pickupCash === v && styles.chipOn]}>
                <Text style={[styles.chipText, f.pickupCash === v && { color: "#fff" }]}>{t(l)}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={styles.hint}>{t(f.pickupCash ? "Customers can pay everything when they collect. Some may not come after you pack the order." : "Customers pay online first: the full amount, or half now and the rest at the shop.")}</Text>
          <Text style={styles.hint}>{t("Only the shop admin can change this.")}</Text>
        </View>
      )}

      <View style={[styles.card, { gap: 8 }]} nativeID="shop-loyalty">
        <Text style={styles.h2}>⭐ {t("Loyalty points (counter bills)")}</Text>
        <Text style={styles.hint}>{t("Customers who give their mobile number at the counter get points on every bill and use them as a discount later. Empty = off.")}</Text>
        <View style={[{ gap: 10 }, isWide && { flexDirection: "row" }]}>
          <View style={[{ gap: 4 }, isWide && { flex: 1 }]}>
            <Text style={styles.label}>{t("Points for every ₹100")}</Text>
            <TextInput nativeID="det-loy-per" value={String(f.loyaltyPer100 ?? "")} onChangeText={(v) => set("loyaltyPer100")(v.replace(/[^\d.]/g, "").slice(0, 5))} keyboardType="numeric" placeholder={t("e.g. 1")} placeholderTextColor="#9AA096" style={styles.input} />
          </View>
          <View style={[{ gap: 4 }, isWide && { flex: 1 }]}>
            <Text style={styles.label}>{t("Value of 1 point ₹")}</Text>
            <TextInput nativeID="det-loy-value" value={String(f.pointValue ?? "")} onChangeText={(v) => set("pointValue")(v.replace(/[^\d.]/g, "").slice(0, 5))} keyboardType="numeric" placeholder={t("e.g. 1")} placeholderTextColor="#9AA096" style={styles.input} />
          </View>
        </View>
        {Number(f.loyaltyPer100) > 0 ? (
          <Text style={styles.hint} nativeID="det-loy-example">
            {t("Example: a ₹500 bill earns {p} points = ₹{v} off next time.", { p: Math.floor(5 * Number(f.loyaltyPer100)), v: Math.round(Math.floor(5 * Number(f.loyaltyPer100)) * (Number(f.pointValue) || 1) * 100) / 100 })}
          </Text>
        ) : null}
      </View>

      <View style={[styles.card, { gap: 6 }]}>
        <Text style={styles.h2}>📍 {t("Areas you deliver to")}</Text>
        <Text style={styles.hint}>{t("Customers in these areas see your shop. If you choose none, only your own area ({area}) is used.", { area: shop.area })}</Text>
        <DeliveryAreasEditor form={f} set={set} />
      </View>

      <View style={styles.chips}>
        {canEdit ? <Btn solid busy={busy} nativeID="shop-save" label="💾 Save settings" onPress={() => save()} /> : null}

      </View>
    </View>
  );
}

// ---------------- small parts ----------------

function Box({ title, text, children }) {
  const { t } = useLang();
  return (
    <View style={[styles.card, { alignItems: "center", gap: 8, paddingVertical: 26 }]}>
      <Text style={styles.h2}>{t(title)}</Text>
      <Text style={[styles.muted, { marginVertical: 0 }]}>{t(text)}</Text>
      <View style={styles.chips}>{children}</View>
    </View>
  );
}

function Btn({ label, onPress, solid, danger, busy, nativeID }) {
  const { t } = useLang();
  return (
    <Pressable nativeID={nativeID} onPress={onPress} disabled={busy} style={[styles.btn, solid && styles.btnSolid, danger && styles.btnDanger, busy && { opacity: 0.6 }]}>
      {busy ? <ActivityIndicator size="small" color={solid ? "#fff" : COLORS.green} /> : <Text style={[styles.btnText, solid && { color: "#fff" }, danger && { color: COLORS.danger }]}>{t(label)}</Text>}
    </Pressable>
  );
}

function Toggle({ label, value, onChange }) {
  return (
    <View style={styles.toggle}>
      <Switch value={value} onValueChange={onChange} trackColor={{ true: "#7FB27F" }} thumbColor={value ? COLORS.green : "#ccc"} />
      <Text style={styles.toggleText}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  demoBar: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8, backgroundColor: "#FFF3CD", borderColor: "#E0B400", borderWidth: 1.5, borderRadius: 12, padding: 10 },
  demoText: { flex: 1, minWidth: 200, fontWeight: "800", color: "#856404" },
  demoBtn: { backgroundColor: "#856404", borderRadius: 8, paddingHorizontal: 12, paddingVertical: 7 },
  demoBtnText: { color: "#fff", fontWeight: "800" },
  priceWarn: { color: "#B3261E", fontWeight: "800", backgroundColor: "#FDF0EF", borderRadius: 8, padding: 8, lineHeight: 19 },
  priceOk: { color: "#2E7D32", fontSize: 12, fontWeight: "700" },
  codeTag: { color: COLORS.terracotta, fontWeight: "900" },
  plainHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 12 },
  plainTitle: { fontSize: 22, fontWeight: "900", color: COLORS.green },
  lowBox: { backgroundColor: "#FFF3CD", borderColor: "#F0D78C", borderWidth: 1, borderRadius: 12, padding: 10, gap: 3 },
  expiryBox: { backgroundColor: "#FDECEA", borderColor: "#F5B7B1", borderWidth: 1, borderRadius: 12, padding: 10, gap: 3 },
  expiryTitle: { fontWeight: "800", color: "#8A2A1E", fontSize: 15 },
  expiryLine: { color: "#8A5A00", fontWeight: "600" },
  wrap: { paddingVertical: 12, gap: 14, maxWidth: 980, width: "100%", alignSelf: "center" },
  head: { backgroundColor: COLORS.green, borderRadius: 16, padding: 16, flexDirection: "row", alignItems: "center", gap: 10 },
  headSmall: { color: "#CFE0C8", fontSize: 13 },
  headTitle: { color: "#fff", fontSize: 22, fontWeight: "800" },
  openPill: { borderRadius: 16, paddingHorizontal: 12, paddingVertical: 6 },
  tabs: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  tab: { borderWidth: 1, borderColor: COLORS.green, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 9, backgroundColor: COLORS.white },
  tabOn: { backgroundColor: COLORS.green },
  tabText: { color: COLORS.green, fontWeight: "800" },
  h2: { fontSize: 18, fontWeight: "800", color: COLORS.text },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  card: { backgroundColor: COLORS.white, borderRadius: 14, borderWidth: 1, borderColor: COLORS.border, padding: 14, gap: 4 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "center" },
  chip: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 18, paddingHorizontal: 12, paddingVertical: 7, backgroundColor: COLORS.white },
  chipOn: { backgroundColor: COLORS.green, borderColor: COLORS.green },
  chipText: { color: COLORS.text, fontWeight: "600" },
  muted: { color: COLORS.muted, textAlign: "center", marginVertical: 14 },
  muted2: { color: COLORS.muted, fontSize: 13 },
  error: { color: COLORS.danger },
  hint: { color: COLORS.muted, fontSize: 12 },
  gstWarn: { color: "#B26A00", fontSize: 12, fontWeight: "700" },
  chipOld: { borderColor: "#B26A00" },
  label: { fontWeight: "700", color: COLORS.text, marginTop: 4 },
  orderNo: { fontWeight: "800", fontSize: 16, color: COLORS.text },
  status: { fontWeight: "800", color: COLORS.terracotta },
  line: { color: COLORS.text, lineHeight: 20 },
  items: { backgroundColor: COLORS.cream, borderRadius: 10, padding: 10, marginTop: 6, gap: 2 },
  itemLine: { color: COLORS.text },
  total: { fontWeight: "800", color: COLORS.text, marginTop: 4 },
  input: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, fontSize: 15, backgroundColor: "#FFFDF8", color: COLORS.text },
  prodRow: { flexDirection: "row", alignItems: "center", gap: 12, flexWrap: "wrap" },
  thumb: { width: 56, height: 56, borderRadius: 10, backgroundColor: COLORS.greenSoft, alignItems: "center", justifyContent: "center" },
  prodName: { fontWeight: "800", color: COLORS.text, fontSize: 15 },
  priceBox: { flexDirection: "row", alignItems: "center", gap: 4 },
  priceLabel: { color: COLORS.muted, fontSize: 13 },
  priceInput: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 6, width: 80, fontSize: 15, color: COLORS.text },
  added: { color: "#155724", fontWeight: "800" },
  headBtn: { borderWidth: 1, borderColor: "#CFE0C8", borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 },
  headBtnText: { color: "#fff", fontWeight: "700" },
  openBar: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 12, borderRadius: 14, borderWidth: 2, padding: 14 },
  openBarOn: { backgroundColor: "#E8F5E9", borderColor: "#4CAF50" },
  openBarOff: { backgroundColor: "#FDECEA", borderColor: "#E57373" },
  openTitle: { fontSize: 18, fontWeight: "800", color: COLORS.text },
  openText: { color: COLORS.text, lineHeight: 19 },
  alertBar: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 10, backgroundColor: "#FFF3CD", borderWidth: 1, borderColor: "#F0D78C", borderRadius: 12, padding: 12 },
  alertText: { flex: 1, minWidth: 220, color: COLORS.text, lineHeight: 19 },
  balanceBox: { backgroundColor: "#FFF8E1", borderColor: "#FFE08A", borderWidth: 1, borderRadius: 10, padding: 10, gap: 8, marginTop: 6 },
  balanceTitle: { fontWeight: "800", color: "#1A2E1A" },
  pickupTag: { backgroundColor: "#FFF3CD", color: "#8A5A00", fontWeight: "800", borderRadius: 8, padding: 8 },
  moreBox: { backgroundColor: COLORS.cream, borderRadius: 10, padding: 10, gap: 8 },
  chipSm: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 14, paddingHorizontal: 9, paddingVertical: 4, backgroundColor: "#fff" },
  chipSmText: { color: COLORS.text, fontSize: 12, fontWeight: "600" },
  photoLink: { color: COLORS.terracotta, fontWeight: "700", fontSize: 12 },
  toggle: { flexDirection: "row", alignItems: "center", gap: 6 },
  toggleText: { color: COLORS.text, fontSize: 13 },
  btn: { borderWidth: 1, borderColor: COLORS.green, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, alignItems: "center", minWidth: 70 },
  btnSolid: { backgroundColor: COLORS.terracotta, borderColor: COLORS.terracotta },
  btnDanger: { borderColor: COLORS.danger },
  btnText: { color: COLORS.green, fontWeight: "700" },
});
