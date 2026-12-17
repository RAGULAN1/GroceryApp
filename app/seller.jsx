import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Linking, Pressable, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import DeliveryAreasEditor from "../components/admin/DeliveryAreasEditor";
import BillingTab from "../components/seller/BillingTab";
import SalesTab from "../components/seller/SalesTab";
import { orderBill, printBill, shopHeader } from "../lib/billPrint";
import { RESUME_EVENT } from "../components/store/AppRefresher";
import { useLoggedIn } from "../components/store/LoginGate";
import SelectBox from "../components/store/SelectBox";
import Seo from "../components/store/Seo";
import StorePage from "../components/store/StorePage";
import { COLORS } from "../constants/store";
import { useStoreLayout } from "../hooks/use-store-layout";
import { showAlert } from "../lib/alert";
import { photoFor, useCatalog } from "../lib/catalog";
import { pickPhotoWeb, useProductPhoto } from "../lib/customImages";
import { changeMyPassword } from "../lib/sellerAccounts";
import { enableAlerts, notify, ring, setTitleCount } from "../lib/orderAlerts";
import { enablePush, pushOnFor, pushOrderStatus } from "../lib/push";
import { formatPrice, parsePrice } from "../lib/price";
import { CATEGORIES } from "../lib/products";
import {
  DELIVERY_MODES,
  SHOP_STATUS,
  deleteListing,
  fetchListings,
  fetchMyShop,
  fetchShopOrders,
  saveListing,
  saveListingPhoto,
  CLOSE_TIMES,
  DEFAULT_CLOSE_AT,
  isShopOpen,
  openUntilFor,
  timeLabel,
  shopAreas,
  updateMyShop,
  updateShopOrder,
} from "../lib/shops";

const TABS = [
  ["orders", "📦 Orders"],
  ["billing", "🧾 Billing"],
  ["sales", "📊 Sales"],
  ["products", "🛍️ My products"],
  ["shop", "⚙️ Shop settings"],
];

/** /seller - dashboard for an approved partner shop: orders, products, shop settings. */
export default function SellerScreen() {
  const router = useRouter();
  const loggedIn = useLoggedIn();
  const [shop, setShop] = useState(undefined);
  const [tab, setTab] = useState("orders");
  const [error, setError] = useState("");
  const feed = useShopOrderFeed(shop?.status === "approved" ? shop.id : null);
  const newCount = (feed.orders || []).filter((o) => o.status === "Placed").length;

  useEffect(() => {
    if (!loggedIn) return;
    fetchMyShop()
      .then(setShop)
      .catch((e) => {
        setError(e.message);
        setShop(null);
      });
  }, [loggedIn]);

  let body;
  if (loggedIn === null || (loggedIn && shop === undefined)) body = <ActivityIndicator color={COLORS.green} style={{ marginVertical: 40 }} />;
  else if (!loggedIn)
    body = (
      <Box title="Seller login" text="Log in with the mobile number and password Kadai Veedhi gave you.">
        <Btn solid label="Log in" onPress={() => router.push({ pathname: "/login-screen", params: { returnTo: "/seller" } })} />
      </Box>
    );
  else if (!shop)
    body = (
      <Box title="No shop on this login" text={error || "This is a customer login. Shop owners get their seller login from Kadai Veedhi - please call or WhatsApp us."}>
        <Btn solid label="Contact Kadai Veedhi" onPress={() => router.push("/contact")} />
        <Btn label="🛒 Go shopping" onPress={() => router.push("/")} />
      </Box>
    );
  else if (shop.status !== "approved") {
    const st = SHOP_STATUS[shop.status] || SHOP_STATUS.pending;
    body = (
      <Box title={shop.shopName} text={`${st.emoji} ${st.label}.${shop.adminNote ? ` ${shop.adminNote}` : ""} Please contact Kadai Veedhi.`}>
        <Btn label="Contact Kadai Veedhi" onPress={() => router.push("/contact")} />
      </Box>
    );
  } else if (shop.mustChangePassword === true) {
    body = <SetPassword shop={shop} onDone={setShop} />;
  } else
    body = (
      <>
        <View style={styles.head}>
          <View style={{ flex: 1 }}>
            <Text style={styles.headSmall}>Seller dashboard</Text>
            <Text style={styles.headTitle}>{shop.shopName}</Text>
            <Text style={styles.headSmall}>📍 {[shop.area, shop.district].filter(Boolean).join(", ")}</Text>
          </View>
          <Pressable nativeID="shop-as-customer" onPress={() => router.push("/")} style={styles.headBtn}>
            <Text style={styles.headBtnText}>🛒 Shop as customer</Text>
          </Pressable>
        </View>
        <OpenCloseBar shop={shop} onSaved={setShop} />
        <View style={styles.tabs}>
          {TABS.map(([k, l]) => (
            <Pressable key={k} nativeID={`seller-tab-${k}`} onPress={() => setTab(k)} style={[styles.tab, tab === k && styles.tabOn]}>
              <Text style={[styles.tabText, tab === k && { color: "#fff" }]}>
                {l}
                {k === "orders" && newCount ? ` (${newCount} new)` : ""}
              </Text>
            </Pressable>
          ))}
        </View>
        {tab === "orders" && <OrdersTab shop={shop} feed={feed} />}
        {tab === "billing" && <BillingTab shop={shop} />}
        {tab === "sales" && <SalesTab shop={shop} orders={feed.orders} />}
        {tab === "products" && <ProductsTab shop={shop} />}
        {tab === "shop" && <ShopTab shop={shop} onSaved={setShop} />}
      </>
    );

  return (
    <StorePage showFooter={false}>
      <Seo title="Seller dashboard" path="/seller" noindex />
      <View style={styles.wrap}>{body}</View>
    </StorePage>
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
            fresh.length > 1 ? `🆕 ${fresh.length} new orders` : `🆕 New order #${o.id.slice(-6).toUpperCase()}`,
            fresh.length > 1 ? "Open Kadai Veedhi to see them." : `${o.name} · ₹${o.total} · ${o.items.length} ${o.items.length === 1 ? "item" : "items"} · ${o.selectedSlot}`,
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

/** First login with the temporary password from Kadai Veedhi: the seller sets their own password. */
function SetPassword({ shop, onDone }) {
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const submit = async () => {
    setMsg("");
    if (pw.length < 6) return setMsg("The password must be at least 6 characters.");
    if (pw !== pw2) return setMsg("The two passwords are not the same.");
    setBusy(true);
    try {
      await changeMyPassword(pw);
      onDone(await updateMyShop({ mustChangePassword: false }));
      showAlert("Password saved", "From now on, log in with your mobile number and this new password.");
    } catch (e) {
      setMsg(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={[styles.card, { gap: 10, maxWidth: 460, alignSelf: "center", width: "100%" }]} nativeID="set-password">
      <Text style={styles.h2}>🔑 Welcome, {shop.ownerName || shop.shopName}!</Text>
      <Text style={styles.hint}>You logged in with a temporary password. Please set your own password now - only you will know it.</Text>
      <TextInput nativeID="new-pw" value={pw} onChangeText={setPw} secureTextEntry placeholder="New password (6+ characters)" placeholderTextColor="#9AA096" style={styles.input} />
      <TextInput nativeID="new-pw2" value={pw2} onChangeText={setPw2} secureTextEntry placeholder="Type it again" placeholderTextColor="#9AA096" style={styles.input} onSubmitEditing={submit} />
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
  const [busy, setBusy] = useState(false);
  const [pushOn, setPushOn] = useState(false);
  const [note, setNote] = useState("");
  const [, tick] = useState(0);
  const open = isShopOpen(shop);
  useEffect(() => {
    setPushOn(pushOnFor("shop"));
    const t = setInterval(() => tick((n) => n + 1), 60000); // shows "Closed" by itself at closing time
    return () => clearInterval(t);
  }, []);

  const turnOnAlerts = async () => {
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
      showAlert("Could not open the shop", e.message);
    } finally {
      setBusy(false);
    }
  };
  const closeShop = () =>
    showAlert("Close the shop now?", "Customers cannot order until you tap Open shop again.", [
      { text: "No", style: "cancel" },
      {
        text: "Close",
        onPress: async () => {
          setBusy(true);
          try {
            onSaved(await updateMyShop({ open: false, openUntilMs: 0 }));
          } catch (e) {
            showAlert("Could not close the shop", e.message);
          } finally {
            setBusy(false);
          }
        },
      },
    ]);

  return (
    <View style={[styles.openBar, open ? styles.openBarOn : styles.openBarOff]} nativeID="open-bar">
      <View style={{ flex: 1, minWidth: 220, gap: 3 }}>
        <Text style={styles.openTitle}>{open ? "🟢 Shop is OPEN" : "🔴 Shop is CLOSED"}</Text>
        <Text style={styles.openText}>
          {open
            ? `Taking orders until ${new Date(Number(shop.openUntilMs) || openUntilFor(shop.closeAt)).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })} - it closes by itself, or tap Close shop.`
            : `Tap Open shop to start taking orders today. It closes by itself at ${timeLabel(shop.closeAt)}.`}
        </Text>
        {open ? (
          <Text style={styles.openText}>
            {pushOn ? "🔔 New-order notifications are ON on this phone - even when the app is closed." : "🔕 Notifications are not on for this phone."}
          </Text>
        ) : null}
        {note ? <Text style={[styles.openText, { color: COLORS.danger }]}>{note}</Text> : null}
      </View>
      <View style={{ gap: 8 }}>
        {open ? (
          <>
            {!pushOn ? <Btn solid nativeID="alerts-on" label="🔔 Turn on notifications" onPress={turnOnAlerts} /> : <Btn nativeID="alerts-test" label="🔊 Test sound" onPress={ring} />}
            <Btn danger busy={busy} nativeID="close-shop" label="🔴 Close shop" onPress={closeShop} />
          </>
        ) : (
          <Btn solid busy={busy} nativeID="open-shop" label="🟢 Open shop" onPress={openShop} />
        )}
      </View>
    </View>
  );
}

function OrdersTab({ shop, feed }) {
  const { orders, setOrders, error, load } = feed;
  const [show, setShow] = useState("Placed");
  const [busy, setBusy] = useState("");

  if (orders === null) return <ActivityIndicator color={COLORS.green} style={{ marginVertical: 30 }} />;

  const change = async (o, changes, confirmText) => {
    const run = async () => {
      setBusy(o.id);
      try {
        await updateShopOrder(o.path, changes);
        if (changes.status) pushOrderStatus(o.id);
        setOrders((list) => list.map((x) => (x.id === o.id ? { ...x, ...changes } : x)));
      } catch (e) {
        showAlert("Could not update", e.message);
      } finally {
        setBusy("");
      }
    };
    if (confirmText) showAlert(confirmText, "", [{ text: "No", style: "cancel" }, { text: "Yes", onPress: run }]);
    else run();
  };

  const count = (k) => orders.filter((o) => o.status === k).length;
  const shown = orders.filter((o) => show === "all" || o.status === show);

  return (
    <View style={{ gap: 12 }}>
      <View style={styles.rowBetween}>
        <Text style={styles.h2}>Orders</Text>
        <Btn label="↻ Refresh" onPress={load} />
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <View style={styles.chips}>
        {FILTERS.map(([k, l]) => (
          <Pressable key={k} onPress={() => setShow(k)} style={[styles.chip, show === k && styles.chipOn]}>
            <Text style={[styles.chipText, show === k && { color: "#fff" }]}>
              {l} ({k === "all" ? orders.length : count(k)})
            </Text>
          </Pressable>
        ))}
      </View>
      {shown.length === 0 ? <Text style={styles.muted}>{orders.length ? "No orders here." : "No orders yet. Add your products so customers can order."}</Text> : null}
      {shown.map((o) => {
        const phone = String(o.phone || "").replace(/\D/g, "").slice(-10);
        const live = o.status !== "Delivered" && o.status !== "Cancelled";
        const pickup = o.deliveryBy === "kadai";
        return (
          <View key={o.id} style={styles.card} nativeID={`order-${o.id}`}>
            <View style={styles.rowBetween}>
              <Text style={styles.orderNo}>#{o.id.slice(-6).toUpperCase()}</Text>
              <Text style={styles.muted2}>{when(o.createdAt)}</Text>
            </View>
            <Text style={styles.status}>{FILTERS.find(([k]) => k === o.status)?.[1] || o.status}{o.cancelledBy === "customer" ? " (by customer)" : ""}</Text>
            <Text style={styles.line}>👤 {o.name}   📞 {o.phone}</Text>
            <Text style={styles.line}>📍 {o.address}</Text>
            <Text style={styles.line}>🕒 {o.selectedSlot}   💰 {o.paymentMethod}</Text>
            <View style={styles.items}>
              {o.items.map((it) => (
                <Text key={it.id} style={styles.itemLine}>
                  {it.qty} × {it.name} {it.unit ? `(${it.unit})` : ""} — {formatPrice(parsePrice(it.price) * it.qty)}
                </Text>
              ))}
              <Text style={styles.total}>
                Total {formatPrice(o.total)} {o.deliveryFee ? `(incl. ${formatPrice(o.deliveryFee)} delivery)` : ""}
              </Text>
            </View>

            {o.riderName ? (
              <Text style={styles.line}>
                🛵 Kadai Veedhi delivery person: {o.riderName} · {o.riderPhone}
              </Text>
            ) : null}
            {o.mode === "products" ? (
              <Text style={styles.hint}>
                🚚 Ordered through Kadai Veedhi (all products){o.groupId ? " together with other shops" : ""} - Kadai Veedhi picks up and delivers. Please pack it.
              </Text>
            ) : live ? (
              <>
                <Text style={styles.label}>Who delivers this order?</Text>
                <View style={styles.chips}>
                  {Object.entries(DELIVERY_MODES).map(([k, m]) => (
                    <Pressable
                      key={k}
                      nativeID={`deliver-${o.id}-${k}`}
                      onPress={() => o.deliveryBy !== k && change(o, { deliveryBy: k })}
                      style={[styles.chip, o.deliveryBy === k && styles.chipOn]}
                    >
                      <Text style={[styles.chipText, o.deliveryBy === k && { color: "#fff" }]}>{k === "self" ? "🛵 " : "🚚 "}{m.label}</Text>
                    </Pressable>
                  ))}
                </View>
                {pickup ? <Text style={styles.hint}>Kadai Veedhi will send a delivery person to collect this order from your shop.</Text> : null}
              </>
            ) : null}

            <View style={styles.chips}>
              <Btn label="🧾 Bill" nativeID={`order-bill-${o.id}`} onPress={() => printBill(orderBill(o, shopHeader(shop)))} />
              {phone ? <Btn label="📞 Call" onPress={() => Linking.openURL(`tel:${phone}`)} /> : null}
              {phone ? <Btn label="💬 WhatsApp" onPress={() => Linking.openURL(`https://api.whatsapp.com/send?phone=91${phone}&text=${encodeURIComponent(`Hi ${o.name}, about your ${shop.shopName} order #${o.id.slice(-6).toUpperCase()}: `)}`)} /> : null}
              {o.location ? <Btn label="🗺️ Map" onPress={() => Linking.openURL(`https://www.openstreetmap.org/?mlat=${o.location.split(",")[0]}&mlon=${o.location.split(",")[1]}#map=17/${o.location.replace(",", "/")}`)} /> : null}
              {o.status === "Placed" ? <Btn solid busy={busy === o.id} label="✅ Accept & pack" onPress={() => change(o, { status: "Processing" })} /> : null}
              {o.status === "Processing" ? (
                <Btn solid busy={busy === o.id} label={pickup ? "🚚 Picked up by Kadai Veedhi" : "🛵 Sent for delivery"} onPress={() => change(o, { status: "Out for Delivery" })} />
              ) : null}
              {o.status === "Out for Delivery" ? <Btn solid busy={busy === o.id} label="✅ Delivered" onPress={() => change(o, { status: "Delivered" })} /> : null}
              {o.status === "Placed" || o.status === "Processing" ? (
                <Btn danger label="✕ Cancel" onPress={() => change(o, { status: "Cancelled" }, "Cancel this order? Please call the customer first.")} />
              ) : null}
            </View>
          </View>
        );
      })}
    </View>
  );
}

// ---------------- Products ----------------

function ProductsTab({ shop }) {
  const catalog = useCatalog();
  const [list, setList] = useState(null);
  const [error, setError] = useState("");
  const [mode, setMode] = useState("mine"); // mine | pick | own
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState("");

  const load = useCallback(async () => {
    try {
      setList(await fetchListings(shop.id, { signedIn: true }));
    } catch (e) {
      setError(e.message);
      setList([]);
    }
  }, [shop.id]);
  useEffect(() => {
    load();
  }, [load]);

  const save = async (item) => {
    setBusy(item.id || item.productId || "new");
    try {
      const saved = await saveListing(shop.id, item);
      setList((l) => [...l.filter((x) => x.id !== saved.id), saved].sort((a, b) => String(a.name).localeCompare(String(b.name))));
      return saved;
    } catch (e) {
      showAlert("Could not save", e.message);
      return null;
    } finally {
      setBusy("");
    }
  };
  const remove = (item) =>
    showAlert(`Remove ${item.name}?`, "Customers will not see it any more.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Remove",
        onPress: async () => {
          try {
            await deleteListing(shop.id, item.id);
            setList((l) => l.filter((x) => x.id !== item.id));
          } catch (e) {
            showAlert("Could not remove", e.message);
          }
        },
      },
    ]);

  if (list === null) return <ActivityIndicator color={COLORS.green} style={{ marginVertical: 30 }} />;
  const sq = q.trim().toLowerCase();
  const mine = list.filter((x) => !sq || String(x.name).toLowerCase().includes(sq));
  const added = new Set(list.map((x) => x.productId).filter(Boolean));

  return (
    <View style={{ gap: 12 }}>
      <View style={styles.chips}>
        {[
          ["mine", `🛍️ My products (${list.length})`],
          ["pick", "＋ Add from our list"],
          ["own", "＋ Add my own item"],
        ].map(([k, l]) => (
          <Pressable key={k} nativeID={`prod-${k}`} onPress={() => setMode(k)} style={[styles.chip, mode === k && styles.chipOn]}>
            <Text style={[styles.chipText, mode === k && { color: "#fff" }]}>{l}</Text>
          </Pressable>
        ))}
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {mode !== "own" ? (
        <TextInput value={q} onChangeText={setQ} placeholder={mode === "pick" ? "Search our list, e.g. toor dal, sakthi" : "Search my products"} placeholderTextColor="#9AA096" style={styles.input} />
      ) : null}

      {mode === "mine" ? (
        <>
          {list.length === 0 ? <Text style={styles.muted}>No products yet. Tap &quot;＋ Add from our list&quot; to add products with photos in one tap.</Text> : null}
          {mine.map((x) => (
            <ListingRow key={x.id} shopId={shop.id} item={x} busy={busy === x.id} onSave={save} onRemove={() => remove(x)} onPhoto={(saved) => setList((l) => l.map((y) => (y.id === saved.id ? saved : y)))} />
          ))}
        </>
      ) : null}

      {mode === "pick" ? (
        <PickFromCatalog catalog={catalog} q={sq} added={added} busy={busy} onAdd={(p) => save({ productId: p.id, name: p.name, nameTa: p.nameTa, unit: p.unit, category: p.category, emoji: p.emoji, price: String(parsePrice(p.price)), mrp: p.mrp ? String(parsePrice(p.mrp)) : "", inStock: true, active: true })} />
      ) : null}

      {mode === "own" ? <OwnItemForm busy={busy === "new"} onSave={async (item) => (await save(item)) && setMode("mine")} /> : null}
    </View>
  );
}

function ListingRow({ shopId, item, busy, onSave, onRemove, onPhoto }) {
  const [price, setPrice] = useState(String(item.price || ""));
  const [mrp, setMrp] = useState(String(item.mrp || ""));
  const [photoBusy, setPhotoBusy] = useState(false);
  const changed = price !== String(item.price || "") || mrp !== String(item.mrp || "");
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
      showAlert("Could not add the photo", e.message);
    } finally {
      setPhotoBusy(false);
    }
  };
  const useOurs = async () => {
    setPhotoBusy(true);
    try {
      onPhoto(await saveListingPhoto(shopId, item, null));
    } catch (e) {
      showAlert("Could not change the photo", e.message);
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
        <Pressable nativeID={`photo-${item.id}`} onPress={upload} disabled={photoBusy}>
          <Text style={styles.photoLink}>📷 {item.imageV ? "Change" : "My photo"}</Text>
        </Pressable>
        {item.imageV ? (
          <Pressable nativeID={`photo-reset-${item.id}`} onPress={useOurs} disabled={photoBusy}>
            <Text style={styles.photoLink}>{hasOurPhoto ? "Use our photo" : "Remove"}</Text>
          </Pressable>
        ) : null}
      </View>
      <View style={{ flex: 1, gap: 6, minWidth: 180 }}>
        <Text style={styles.prodName}>{item.name}</Text>
        <Text style={styles.muted2}>
          {item.unit} · {item.category}
        </Text>
        <View style={styles.chips}>
          <View style={styles.priceBox}>
            <Text style={styles.priceLabel}>Price ₹</Text>
            <TextInput value={price} onChangeText={(v) => setPrice(v.replace(/[^\d.]/g, ""))} keyboardType="numeric" style={[styles.priceInput, bad && { borderColor: COLORS.danger }]} />
          </View>
          <View style={styles.priceBox}>
            <Text style={styles.priceLabel}>MRP ₹</Text>
            <TextInput value={mrp} onChangeText={(v) => setMrp(v.replace(/[^\d.]/g, ""))} keyboardType="numeric" placeholder="-" style={styles.priceInput} />
          </View>
          {changed ? <Btn solid busy={busy} label="💾 Save" onPress={() => !bad && onSave({ ...item, price, mrp })} /> : null}
        </View>
        <View style={styles.chips}>
          <Toggle label={item.inStock === false ? "Out of stock" : "In stock"} value={item.inStock !== false} onChange={(v) => onSave({ ...item, price: item.price, inStock: v })} />
          <Toggle label={item.active === false ? "Hidden" : "Shown"} value={item.active !== false} onChange={(v) => onSave({ ...item, active: v })} />
          <Btn danger label="🗑 Remove" onPress={onRemove} />
        </View>
      </View>
    </View>
  );
}

function PickFromCatalog({ catalog, q, added, busy, onAdd }) {
  const results = useMemo(() => {
    const list = q ? catalog.filter((p) => `${p.name} ${p.nameTa || ""} ${p.category}`.toLowerCase().includes(q)) : catalog;
    return list.slice(0, 40);
  }, [catalog, q]);
  return (
    <View style={{ gap: 8 }}>
      <Text style={styles.hint}>Tap Add - it is added with our price. Then change the price to yours in &quot;My products&quot;.</Text>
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
            {has ? <Text style={styles.added}>✓ Added</Text> : <Btn solid busy={busy === p.id} label="＋ Add" nativeID={`pick-${p.id}`} onPress={() => onAdd(p)} />}
          </View>
        );
      })}
      {results.length === 0 ? <Text style={styles.muted}>Not in our list. Use &quot;＋ Add my own item&quot;.</Text> : null}
    </View>
  );
}

function OwnItemForm({ busy, onSave }) {
  const [f, setF] = useState({ name: "", unit: "", price: "", mrp: "", category: "", emoji: "🛒" });
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v }));
  const submit = () => {
    if (f.name.trim().length < 2) return showAlert("Name needed", "Type the product name.");
    if (!(parsePrice(f.price) > 0)) return showAlert("Price needed", "Type the price in rupees.");
    if (!f.category) return showAlert("Category needed", "Choose a category.");
    onSave({ ...f, productId: "", inStock: true, active: true });
  };
  return (
    <View style={[styles.card, { gap: 8 }]}>
      <Text style={styles.h2}>Add my own item</Text>
      <TextInput nativeID="own-name" value={f.name} onChangeText={set("name")} placeholder="Product name *  e.g. Home-made Murukku" placeholderTextColor="#9AA096" style={styles.input} maxLength={80} />
      <TextInput value={f.unit} onChangeText={set("unit")} placeholder="Pack size  e.g. 250 g" placeholderTextColor="#9AA096" style={styles.input} maxLength={30} />
      <View style={styles.chips}>
        <TextInput nativeID="own-price" value={f.price} onChangeText={(v) => set("price")(v.replace(/[^\d.]/g, ""))} placeholder="Price ₹ *" keyboardType="numeric" placeholderTextColor="#9AA096" style={[styles.input, { flex: 1 }]} />
        <TextInput value={f.mrp} onChangeText={(v) => set("mrp")(v.replace(/[^\d.]/g, ""))} placeholder="MRP ₹" keyboardType="numeric" placeholderTextColor="#9AA096" style={[styles.input, { flex: 1 }]} />
        <TextInput value={f.emoji} onChangeText={set("emoji")} placeholder="Emoji" placeholderTextColor="#9AA096" style={[styles.input, { width: 70 }]} maxLength={4} />
      </View>
      <SelectBox nativeID="own-category" title="Category" value={f.category} options={CATEGORIES.map((c) => c.name)} onChange={set("category")} placeholder="Category *" />
      <Btn solid busy={busy} label="Save item" nativeID="own-save" onPress={submit} />
    </View>
  );
}

// ---------------- Shop settings ----------------

function ShopTab({ shop, onSaved }) {
  const { isWide } = useStoreLayout();
  const [f, setF] = useState(() => ({
    shopName: shop.shopName || "",
    ownerName: shop.ownerName || "",
    address: shop.address || "",
    pincode: shop.pincode || "",
    fssai: shop.fssai || "",
    gstin: shop.gstin || "",
    about: shop.about || "",
    closeAt: shop.closeAt || DEFAULT_CLOSE_AT,
    defaultDelivery: shop.defaultDelivery || "self",
    deliveryFee: shop.deliveryFee ?? "30",
    freeDeliveryAbove: shop.freeDeliveryAbove ?? "",
    minOrder: shop.minOrder ?? "",
    deliveryTime: shop.deliveryTime || "",
    deliveryAreas: shopAreas(shop).length ? JSON.stringify(shopAreas(shop)) : "[]",
  }));
  const [busy, setBusy] = useState(false);
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v }));

  const save = async (changes = f) => {
    setBusy(true);
    try {
      const saved = await updateMyShop(changes);
      onSaved(saved);
      showAlert("Saved", "Your shop settings are saved.");
    } catch (e) {
      showAlert("Could not save", e.message);
    } finally {
      setBusy(false);
    }
  };

  const num = (k, label, hint) => (
    <View style={[{ gap: 4 }, isWide && { flex: 1 }]}>
      <Text style={styles.label}>{label}</Text>
      <TextInput value={String(f[k] ?? "")} onChangeText={(v) => set(k)(v.replace(/\D/g, ""))} keyboardType="number-pad" style={styles.input} placeholder="0" placeholderTextColor="#9AA096" />
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );

  return (
    <View style={{ gap: 14 }}>
      <View style={[styles.card, { gap: 8 }]} nativeID="shop-details">
        <Text style={styles.h2}>🏪 Shop details</Text>
        <Text style={styles.hint}>Shown to customers and printed on your bills. Login ID (mobile): {shop.mobile}</Text>
        <View style={[{ gap: 8 }, isWide && { flexDirection: "row" }]}>
          <TextInput nativeID="det-shopName" value={f.shopName} onChangeText={set("shopName")} placeholder="Shop name" placeholderTextColor="#9AA096" style={[styles.input, isWide && { flex: 1 }]} maxLength={80} />
          <TextInput value={f.ownerName} onChangeText={set("ownerName")} placeholder="Owner name" placeholderTextColor="#9AA096" style={[styles.input, isWide && { flex: 1 }]} maxLength={60} />
        </View>
        <TextInput value={f.address} onChangeText={set("address")} placeholder="Shop address" placeholderTextColor="#9AA096" style={styles.input} />
        <View style={[{ gap: 8 }, isWide && { flexDirection: "row" }]}>
          <TextInput value={f.pincode} onChangeText={(v) => set("pincode")(v.replace(/\D/g, ""))} placeholder="Pincode" keyboardType="number-pad" maxLength={6} placeholderTextColor="#9AA096" style={[styles.input, isWide && { flex: 1 }]} />
          <TextInput value={f.fssai} onChangeText={(v) => set("fssai")(v.replace(/\D/g, ""))} placeholder="FSSAI no. (14 digits)" keyboardType="number-pad" maxLength={14} placeholderTextColor="#9AA096" style={[styles.input, isWide && { flex: 1 }]} />
          <TextInput value={f.gstin} onChangeText={(v) => set("gstin")(v.toUpperCase())} placeholder="GSTIN (optional)" maxLength={15} placeholderTextColor="#9AA096" style={[styles.input, isWide && { flex: 1 }]} />
        </View>
        <TextInput value={f.about} onChangeText={set("about")} placeholder="About your shop (shown to customers)" placeholderTextColor="#9AA096" style={styles.input} maxLength={300} />
      </View>

      <View style={[styles.card, { gap: 8 }]}>
        <Text style={styles.h2}>🕗 Closing time</Text>
        <Text style={styles.hint}>After you tap Open shop, the shop closes by itself at this time every day.</Text>
        <View style={styles.chips}>
          {CLOSE_TIMES.map((tm) => (
            <Pressable key={tm} nativeID={`close-${tm}`} onPress={() => set("closeAt")(tm)} style={[styles.chip, f.closeAt === tm && styles.chipOn]}>
              <Text style={[styles.chipText, f.closeAt === tm && { color: "#fff" }]}>{timeLabel(tm)}</Text>
            </Pressable>
          ))}
        </View>
      </View>

      <View style={[styles.card, { gap: 10 }]}>
        <Text style={styles.h2}>Delivery</Text>
        <Text style={styles.label}>Usually, who delivers?</Text>
        <View style={styles.chips}>
          {Object.entries(DELIVERY_MODES).map(([k, m]) => (
            <Pressable key={k} onPress={() => set("defaultDelivery")(k)} style={[styles.chip, f.defaultDelivery === k && styles.chipOn]}>
              <Text style={[styles.chipText, f.defaultDelivery === k && { color: "#fff" }]}>{k === "self" ? "🛵 " : "🚚 "}{m.label}</Text>
            </Pressable>
          ))}
        </View>
        <View style={[{ gap: 10 }, isWide && { flexDirection: "row" }]}>
          {num("deliveryFee", "Delivery charge ₹", "0 = free delivery")}
          {num("freeDeliveryAbove", "Free delivery above ₹", "Empty = never free")}
          {num("minOrder", "Minimum order ₹", "Empty = no minimum")}
        </View>
        <Text style={styles.label}>Delivery time</Text>
        <TextInput value={f.deliveryTime} onChangeText={set("deliveryTime")} placeholder="e.g. Same day / 2 hours" placeholderTextColor="#9AA096" style={styles.input} maxLength={40} />
      </View>

      <View style={[styles.card, { gap: 6 }]}>
        <Text style={styles.h2}>📍 Areas you deliver to</Text>
        <Text style={styles.hint}>Customers in these areas see your shop. If you choose none, only your own area ({shop.area}) is used.</Text>
        <DeliveryAreasEditor form={f} set={set} />
      </View>

      <View style={styles.chips}>
        <Btn solid busy={busy} nativeID="shop-save" label="💾 Save settings" onPress={() => save()} />

      </View>
    </View>
  );
}

// ---------------- small parts ----------------

function Box({ title, text, children }) {
  return (
    <View style={[styles.card, { alignItems: "center", gap: 8, paddingVertical: 26 }]}>
      <Text style={styles.h2}>{title}</Text>
      <Text style={[styles.muted, { marginVertical: 0 }]}>{text}</Text>
      <View style={styles.chips}>{children}</View>
    </View>
  );
}

function Btn({ label, onPress, solid, danger, busy, nativeID }) {
  return (
    <Pressable nativeID={nativeID} onPress={onPress} disabled={busy} style={[styles.btn, solid && styles.btnSolid, danger && styles.btnDanger, busy && { opacity: 0.6 }]}>
      {busy ? <ActivityIndicator size="small" color={solid ? "#fff" : COLORS.green} /> : <Text style={[styles.btnText, solid && { color: "#fff" }, danger && { color: COLORS.danger }]}>{label}</Text>}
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
  photoLink: { color: COLORS.terracotta, fontWeight: "700", fontSize: 12 },
  toggle: { flexDirection: "row", alignItems: "center", gap: 6 },
  toggleText: { color: COLORS.text, fontSize: 13 },
  btn: { borderWidth: 1, borderColor: COLORS.green, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, alignItems: "center", minWidth: 70 },
  btnSolid: { backgroundColor: COLORS.terracotta, borderColor: COLORS.terracotta },
  btnDanger: { borderColor: COLORS.danger },
  btnText: { color: COLORS.green, fontWeight: "700" },
});
