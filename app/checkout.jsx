import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import {
  Linking,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Location from "expo-location";
import MapPicker from "../components/store/MapPicker";
import Seo from "../components/store/Seo";
import StorePage from "../components/store/StorePage";
import { COLORS } from "../constants/store";
import SelectBox from "../components/store/SelectBox";
import { partsOf, useOrderShop } from "../lib/orderShop";
import { deliveryDays, shortDate, ymd } from "../lib/deliveryDay";
import { NOT_ONLINE, checkoutPay } from "../lib/checkoutPay";
import { CREDIT_METHOD, fetchBook } from "../lib/credit";
import { pointsToUse, useMyPoints } from "../lib/loyalty";
import { checkCoupon } from "../lib/coupons";
import { newDeliveryCode, saveMyCodes } from "../lib/deliveryProof";
import { pushOrderPlaced } from "../lib/push";
import { gstStamp } from "../lib/gstMode";
import { fetchShop, isPartnerShop } from "../lib/shops";
import { inAllShops } from "../lib/shopTypes";
import { useMyLocation } from "../lib/location";
import { deliveryAreasOf, deliversToArea, findAreaInText, usesDeliveryAreas } from "../lib/deliveryAreas";
import { PAY_AT_SHOP, UPI_ADVANCE, advanceOf, deliveryQuote, kmForPincode, kmFromShop, deliversToPincode, fetchStoreSettings, pincodesOf } from "../lib/storeSettings";
import { useStoreLayout } from "../hooks/use-store-layout";
import { showAlert } from "../lib/alert";
import { useCart } from "../lib/CartContext";
import { formatPrice, parsePrice } from "../lib/price";
import { useLang } from "../lib/i18n";
import { useToast } from "../lib/toast";
import { googleMapsLink, loadAddresses, rememberAddress, saveAddresses } from "../lib/addresses";

import { BASE_URL, FIREBASE_API_KEY, authFetch, hasValidSession } from "../lib/session";

export default function CheckoutScreen() {
  const router = useRouter();
  const { isWide } = useStoreLayout();
  const { showToast } = useToast();
  const { cartItems, cartTotal, cartCount, clearCart } = useCart();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  // Address parts: house/flat no + street & area are required, landmark is optional.
  const [house, setHouse] = useState("");
  const [street, setStreet] = useState("");
  const [landmark, setLandmark] = useState("");
  // District -> Area (only when the shop has set delivery areas in Admin -> Store).
  const [district, setDistrict] = useState("");
  const [area, setArea] = useState("");
  const address = [house.trim(), street.trim(), area, district].filter(Boolean).join(", ") + (landmark.trim() ? ` (Landmark: ${landmark.trim()})` : "");
  // Fields left empty when "Place order" was pressed - shown with a red border.
  const [missing, setMissing] = useState({});
  const [pinAsked, setPinAsked] = useState(false);
  const [pincode, setPincode] = useState("");
  const [selectedSlot, setSelectedSlot] = useState("");
  // "delivery" or "pickup" (collect from the shop), and the day: today (before the cut-off) or tomorrow
  const [fulfil, setFulfil] = useState("delivery");
  const [dayKey, setDayKey] = useState("");
  // Kadai Veedhi's own cart uses settings/store; a partner shop's cart uses that shop's delivery rules.
  const orderShop = useOrderShop();
  const settings = orderShop.settings;
  const myLoc = useMyLocation();
  const areaMode = usesDeliveryAreas(settings);
  const areaList = deliveryAreasOf(settings);
  const districtNames = areaList.map((d) => d.district);
  const areaNames = areaList.find((d) => d.district === district)?.areas || [];
  // Fill District / Area from the location chosen on the Shops page (if this shop delivers there).
  useEffect(() => {
    if (!myLoc || district || area) return;
    if (areaList.some((d) => d.district === myLoc.district && d.areas.includes(myLoc.area))) {
      setDistrict(myLoc.district);
      setArea(myLoc.area);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [myLoc, areaList.length]);
  const { t, pName } = useLang();
  // Today (before the cut-off, slots not yet over) or tomorrow - PLAN.md same-day rule
  const days = deliveryDays(settings);
  const day = days.find((d) => d.key === dayKey) || days[0];
  const daySlots = day.slots;
  const dayName = (d) => (d.key === "today" ? t("Today") : t("Tomorrow"));
  const slotText = selectedSlot ? `${selectedSlot} · ${dayName(day)} ${shortDate(day.date)}` : "";
  // 🛍️ Tick & Pick: only from a partner shop (Kadai Veedhi is online only, no shop to collect from).
  // The whole cart must be from one shop - a shop's own cart, or an all-products cart with one shop's items.
  // lib/checkoutPay.js decides how this cart can be paid, and whose UPI ID gets the money.
  const pay = checkoutPay(orderShop, cartItems, fulfil);
  const { pickupShop, tickWhy, noDelivery, pickup } = pay;
  const canPickup = settings.allowPickup !== false;
  const pickupPlace = pickupShop
    ? { name: pickupShop.shopName, address: [pickupShop.address, pickupShop.area, pickupShop.district].filter(Boolean).join(", "), phone: pickupShop.mobile }
    : { name: "", address: "", phone: "" };
  // 📒 Credit book (pay later): only for families the owner approved, Kadai Veedhi's own orders, within the limit
  const [book, setBook] = useState(null);
  useEffect(() => {
    AsyncStorage.getItem("kadai_user")
      .then((raw) => JSON.parse(raw || "{}").uid)
      .then((uid) => (uid ? fetchBook(uid) : null))
      .then(setBook)
      .catch(() => setBook(null));
  }, []);
  const creditRoom = book?.active ? book.limit - book.balance : 0;
  const paymentMethods = pickup ? pay.methods : [
    ...pay.methods,
    ...(book?.active && !orderShop.partner && !orderShop.mixed
      ? [{ id: CREDIT_METHOD, label: "Credit book (pay later)", icon: "📒", note: `${t("Balance")} ₹${book.balance} · ${t("Limit")} ₹${book.limit}` }]
      : []),
  ];
  const [chosenPayment, setPaymentMethod] = useState("");
  // The chosen method, or the first one the shop accepts.
  const paymentMethod = paymentMethods.some((m) => m.id === chosenPayment) ? chosenPayment : paymentMethods[0].id;
  const [loading, setLoading] = useState(false);
  const [savedAddresses, setSavedAddresses] = useState([]);
  // id of the chosen saved address, "new" while typing a new one, "edit" while changing the chosen one
  const [selectedId, setSelectedId] = useState("new");
  const [editingId, setEditingId] = useState(null);
  const [label, setLabel] = useState("Home");
  const [showMap, setShowMap] = useState(false);
  // Customer's GPS point (from "Use my location"); distance falls back to the pincode table.
  const [coords, setCoords] = useState(null);
  const gpsKm = coords ? kmFromShop(settings, coords.lat, coords.lng) : null;
  const km = gpsKm ?? kmForPincode(settings, pincode);
  const kmSource = gpsKm != null ? "gps" : km != null ? "pincode" : null;
  const quote = deliveryQuote(settings, cartTotal, km);
  const delivery = pickup ? 0 : (quote.fee ?? 0);
  // ⭐ loyalty points as a discount (Kadai Veedhi's own orders)
  const myPoints = useMyPoints();
  const [usePts, setUsePts] = useState(false);
  const pts = settings.loyaltyOn !== false && !orderShop.partner && !orderShop.mixed ? pointsToUse(myPoints, cartTotal, settings) : { points: 0, discount: 0 };
  const ptsDiscount = usePts ? pts.discount : 0;
  // 🎟️ coupon: Kadai Veedhi's own orders, or the shop's own coupon in that shop's cart (never in an All shops cart)
  const [couponInput, setCouponInput] = useState("");
  const [coupon, setCoupon] = useState(null); // { coupon, discount }
  const [couponMsg, setCouponMsg] = useState("");
  const couponOk = !orderShop.mixed;
  const couponShop = orderShop.partner ? orderShop.shopId : "";
  const couponOff = coupon && couponOk ? Math.min(coupon.discount, cartTotal - ptsDiscount) : 0;
  const applyCoupon = async () => {
    setCouponMsg("");
    try {
      setCoupon(await checkCoupon(couponInput, cartTotal, couponShop));
    } catch (e) {
      setCoupon(null);
      setCouponMsg(e.text ? t(e.text, e.vars) : e.message);
    }
  };
  const total = Math.max(0, cartTotal + delivery - ptsDiscount - couponOff);
  // Tick & Pick "half now": the advance paid by UPI to confirm; the rest is paid at the shop
  const advance = pickup && paymentMethod === UPI_ADVANCE ? advanceOf(total) : 0;

  useEffect(() => {
    loadSaved();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once on mount
  }, []);

  const fillFrom = (addr) => {
    setName(addr.name || "");
    setPhone(addr.phone || "");
    // Older saved addresses have only one address line - it goes into "Street & area".
    setHouse(addr.house || "");
    setStreet(addr.house || addr.street ? addr.street || "" : addr.address || "");
    setLandmark(addr.landmark || "");
    setDistrict(addr.district || "");
    setArea(addr.area || "");
    setMissing({});
    setPincode(addr.pincode || "");
    setLabel(addr.label || "Home");
    setCoords(Number.isFinite(addr.lat) && Number.isFinite(addr.lng) ? { lat: addr.lat, lng: addr.lng } : null);
  };

  const loadSaved = async () => {
    try {
      const list = await loadAddresses();
      setSavedAddresses(list);
      if (list.length > 0) {
        fillFrom(list[0]);
        setSelectedId(list[0].id);
        return;
      }
      // No saved address yet: start with the name and mobile from the customer's account.
      const u = JSON.parse((await AsyncStorage.getItem("kadai_user")) || "{}");
      if (u.displayName && !String(u.displayName).includes("@") && !String(u.displayName).startsWith("+91")) setName((v) => v || u.displayName);
      if (u.phone) setPhone((v) => v || String(u.phone).replace(/^\+91/, ""));
    } catch {}
  };

  const chooseAddress = (addr) => {
    fillFrom(addr);
    setSelectedId(addr.id);
    setEditingId(null);
  };

  const startNewAddress = () => {
    const keepName = name;
    const keepPhone = phone;
    setSelectedId("new");
    setEditingId(null);
    setHouse("");
    setStreet("");
    setLandmark("");
    setDistrict("");
    setArea("");
    setPincode("");
    setCoords(null);
    setLabel(savedAddresses.some((a) => a.label === "Home") ? "Work" : "Home");
    setName(keepName);
    setPhone(keepPhone);
  };

  const deleteAddress = (addr) => {
    showAlert(t("Remove address?"), `${addr.label}: ${addr.address}`, [
      { text: t("Cancel"), style: "cancel" },
      {
        text: t("Remove"),
        style: "destructive",
        onPress: async () => {
          const updated = await saveAddresses(savedAddresses.filter((a) => a.id !== addr.id));
          setSavedAddresses(updated);
          if (selectedId === addr.id) {
            if (updated[0]) chooseAddress(updated[0]);
            else startNewAddress();
          }
        },
      },
    ]);
  };

  // From the map: exact point + (if the boxes are empty) the address OpenStreetMap found.
  const onMapConfirm = ({ lat, lng, address: found, pincode: pin }) => {
    const match = findAreaInText(settings, found);
    if (match && !area) {
      setDistrict(match.district);
      setArea(match.area);
    }
    setShowMap(false);
    setCoords({ lat, lng });
    if (found && !street.trim()) setStreet(found);
    if (/^\d{6}$/.test(pin || "") && !pincode.trim()) setPincode(pin);
    showToast(t("Exact location saved ✓"));
  };

  const getLocation = async () => {
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") {
        showAlert("Permission Denied", "Please allow location access!");
        return;
      }
      showToast("Getting your location…");
      const location = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      setCoords({ lat: location.coords.latitude, lng: location.coords.longitude });
      try {
        const geocode = await Location.reverseGeocodeAsync({ latitude: location.coords.latitude, longitude: location.coords.longitude });
        if (geocode.length > 0) {
          const place = geocode[0];
          const fullAddress = [place.name, place.street, place.district, place.city].filter(Boolean).join(", ");
          if (fullAddress && !street.trim()) setStreet(fullAddress);
          if (place.postalCode) setPincode(place.postalCode);
          showToast(t("Location filled in"));
          return;
        }
      } catch {
        // address lookup isn't available everywhere (e.g. some browsers) - the distance still works
      }
      showToast(t("Location found - please type your door no. and street"));
    } catch {
      showAlert("Error", "Could not get your location. Please type your address and pincode.");
    }
  };

  const payTo = pay.payTo(paymentMethod); // { upi, name } of the one who gets the UPI payment, or null
  const placeOrder = async () => {
    if (pay.notOnline) return showAlert(t("Shop not taking orders"), t(NOT_ONLINE));
    if (noDelivery && !pickup) return showAlert(t("Tick & Pick only"), t("This shop takes Tick & Pick orders only (collect from the shop), and Tick & Pick is not available right now."));
    const cleanPhone = phone.replace(/\D/g, "").slice(-10);
    // Required: name, 10-digit mobile, house/flat no, street & area, 6-digit pincode, slot.
    const need = pickup
      ? { name: !name.trim(), phone: cleanPhone.length !== 10 || !/^[6-9]/.test(cleanPhone), slot: !selectedSlot }
      : {
          name: !name.trim(),
          phone: cleanPhone.length !== 10 || !/^[6-9]/.test(cleanPhone),
          house: !house.trim(),
          street: !street.trim(),
          ...(areaMode ? { district: !district, area: !area } : {}),
          pincode: !/^\d{6}$/.test(pincode.trim()),
          slot: !selectedSlot,
        };
    setMissing(need);
    const labels = { name: t("Full name"), phone: t("Mobile number (10 digits)"), house: t("House / flat no."), street: t("Street & area"), district: t("District"), area: t("Area"), pincode: t("Pincode (6 digits)"), slot: t("Delivery slot") };
    const missingList = Object.keys(need).filter((k) => need[k]);
    if (missingList.length) {
      if (chosen && editingId !== chosen.id && (need.house || need.street || need.name || need.phone || need.pincode || need.district || need.area)) setEditingId(chosen.id);
      showAlert(t("Please fill these"), missingList.map((k) => `• ${labels[k]}`).join("\n"));
      return;
    }
    // The map pin helps the delivery person a lot - ask once if it is missing.
    if (!pickup && !coords && !pinAsked) {
      setPinAsked(true);
      showAlert(t("Add your exact location?"), t("A map pin helps us reach your door quickly. Add it now?"), [
        { text: t("Continue without pin"), style: "cancel" },
        { text: t("🗺️ Add pin"), onPress: () => setShowMap(true) },
      ]);
      return;
    }
    if (paymentMethod === CREDIT_METHOD && total > creditRoom) {
      showAlert(t("Credit limit"), t("This order is more than your credit limit allows (₹{room} left). Please choose another payment.", { room: Math.max(0, creditRoom) }));
      return;
    }
    if (orderShop.loading) {
      showAlert(t("One moment"), t("Loading the shop's details. Please try again."));
      return;
    }
    if (orderShop.unavailable || orderShop.closed) {
      showAlert(t("Shop not taking orders"), t("{shop} is not taking orders right now. Please try again later or order from another shop.", { shop: (orderShop.notTakingNames.length ? orderShop.notTakingNames.join(", ") : orderShop.shopName) || t("This shop") }));
      return;
    }
    if (!pickup && areaMode && !deliversToArea(settings, district, area)) {
      setMissing((m) => ({ ...m, area: true }));
      showAlert(t("Please choose your area again"), t("We don't deliver to this area now. Please pick an area from the list."));
      return;
    }
    if (!pickup && !areaMode && !deliversToPincode(settings, pincode)) {
      showAlert("Sorry, we don't deliver there yet", `We currently deliver to pincodes: ${pincodesOf(settings).join(", ")}.`);
      return;
    }
    if (!pickup && quote.mode === "tooFar") {
      showAlert("Too far for delivery", `Sorry, we deliver only up to ${settings.maxDeliveryKm} km. Your address is about ${km} km away.`);
      return;
    }
    if (!pickup && quote.mode === "unknown") {
      showAlert("Delivery distance needed", "Tap '📍 Use my location' so we can work out the delivery charge, or contact the shop.");
      return;
    }
    if (settings.minOrder > 0 && cartTotal < settings.minOrder) {
      showAlert("Minimum order", `The minimum order is ${formatPrice(settings.minOrder)}. Please add ${formatPrice(settings.minOrder - cartTotal)} more.`);
      return;
    }
    if (!daySlots.includes(selectedSlot)) {
      showAlert("Choose a delivery slot", "Please pick one of the delivery slots.");
      return;
    }
    const userStr = await AsyncStorage.getItem("kadai_user");
    const user = userStr ? JSON.parse(userStr) : {};
    // Orders are saved under the signed-in customer's account (required by Firestore rules).
    if (!user.uid || !(await hasValidSession())) {
      showAlert("Please log in", "Log in or create an account to place your order.", [
        { text: "OK", onPress: () => router.push({ pathname: "/login-screen", params: { returnTo: "/checkout" } }) },
      ]);
      return;
    }
    setLoading(true);
    try {
      // the coupon may have changed while the buyer was on this page
      if (couponOff > 0) {
        const now = await checkCoupon(coupon.coupon.code, cartTotal, couponShop).catch((e) => e);
        if (now.discount !== coupon.discount) {
          const why = now.text ? t(now.text, now.vars) : t("The coupon has changed. Please apply it again.");
          setCoupon(null);
          setCouponMsg(why);
          showAlert(t("Coupon"), `${why}\n${t("Please check the new total, then place the order.")}`);
          return;
        }
      }

      const common = {
          name: { stringValue: name },
          phone: { stringValue: cleanPhone },
          address: { stringValue: pickup ? `PICKUP at ${pickupPlace.name}` : address },
          fulfilment: { stringValue: pickup ? "pickup" : "delivery" },
          ...(pickup ? {} : { hasCode: { booleanValue: true } }),
          ...(couponOff > 0 ? { couponCode: { stringValue: coupon.coupon.code }, couponDiscount: { integerValue: String(couponOff) } } : {}),
          ...(ptsDiscount > 0 ? { pointsUsed: { integerValue: String(pts.points) }, pointsDiscount: { integerValue: String(ptsDiscount) } } : {}),
          ...(payTo ? { payUpi: { stringValue: payTo.upi }, payName: { stringValue: payTo.name }, paymentStatus: { stringValue: "unpaid" } } : {}),
          // Tick & Pick "half now": advance by UPI to confirm, the rest at the shop
          ...(advance ? { advanceAmount: { integerValue: String(advance) }, balanceDue: { integerValue: String(total - advance) } } : {}),
          deliveryDate: { stringValue: ymd(day.date) },
          house: { stringValue: house.trim() },
          street: { stringValue: street.trim() },
          ...(landmark.trim() ? { landmark: { stringValue: landmark.trim() } } : {}),
          ...(district ? { district: { stringValue: district } } : {}),
          ...(area ? { area: { stringValue: area } } : {}),
          pincode: { stringValue: pincode.trim() },
          paymentMethod: { stringValue: paymentMethod },
          selectedSlot: { stringValue: slotText },
          ...(km != null ? { deliveryKm: { doubleValue: km }, deliveryKmSource: { stringValue: kmSource } } : {}),
          ...(coords ? { location: { stringValue: `${coords.lat.toFixed(6)},${coords.lng.toFixed(6)}` } } : {}),
          status: { stringValue: "Placed" },
          createdAt: { stringValue: new Date().toISOString() },
          userId: { stringValue: user.uid || "" },
      };
      // One order normally. A Kadai Veedhi cart with items from other shops is saved as one part per
      // shop (each shop sees only its own items), linked by groupId; the delivery charge is on the first part.
      const parts = orderShop.mixed ? partsOf(cartItems) : [{ shopId: orderShop.shopId, shopName: orderShop.shopName, items: cartItems }];
      const groupId = parts.length > 1 ? `G${Date.now().toString(36).toUpperCase()}` : "";
      // each shop's GST details now, kept on the order for its bill (read fresh: firestore.rules compares them with the shop)
      const sellers = await Promise.all(parts.map((p) => (isPartnerShop(p.shopId) ? fetchShop(p.shopId) : fetchStoreSettings()).catch(() => null)));
      const stamps = sellers.map((s) => (s ? gstStamp(s) : {}));
      // an All shops cart is groceries only. Checked before anything is saved, so an order is never placed in part.
      const notHere = orderShop.partner ? -1 : parts.findIndex((p, i) => isPartnerShop(p.shopId) && sellers[i] && !inAllShops(sellers[i]));
      if (notHere >= 0)
        return showAlert(t("Please change your cart"), t("{shop} is not in \"Kadai Veedhi - All shops\" now. Remove its items from this cart, then buy them on the shop's own page.", { shop: parts[notHere].shopName || sellers[notHere].shopName }));
      const orderBodies = parts.map((part, i) => {
        const subtotal = part.items.reduce((sum, it) => sum + parsePrice(it.price) * it.qty, 0);
        const fee = i === 0 ? delivery : 0;
        return {
          fields: {
            ...common,
            total: { integerValue: parts.length > 1 ? Math.round(subtotal + fee) : total },
            deliveryFee: { integerValue: fee },
            items: { stringValue: JSON.stringify(part.items) },
            ...Object.fromEntries(Object.entries(stamps[i]).map(([k, v]) => [k, { stringValue: v }])),
            ...(isPartnerShop(part.shopId)
              ? {
                  ...(pickup ? { hasCode: { booleanValue: true } } : {}), // pickup code: the shop types it at the counter
                  shopId: { stringValue: part.shopId },
                  shopName: { stringValue: part.shopName },
                  // the shop's own cart: the shop's usual choice; Kadai Veedhi's cart: always Kadai Veedhi
                  // (Tick & Pick: nobody delivers - the customer collects from the shop)
                  deliveryBy: { stringValue: pickup ? "self" : orderShop.partner ? (orderShop.shop?.defaultDelivery === "kadai" ? "kadai" : "self") : "kadai" },
                  ...(orderShop.partner ? {} : { mode: { stringValue: "products" } }),
                }
              : {}),
            ...(groupId ? { groupId: { stringValue: groupId }, groupSize: { integerValue: parts.length }, groupTotal: { integerValue: total } } : {}),
          },
        };
      });

      let res = null;
      const createdIds = [];
      for (const body of orderBodies) {
        res = await authFetch(`${BASE_URL}/orders?key=${FIREBASE_API_KEY}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        if (!res.ok) break;
        createdIds.push(String((await res.json().catch(() => ({}))).name || "").split("/").pop());
      }

      if (res.ok) {
        // Remember this address for next time (on this device and in the account).
        if (!pickup) await rememberAddress(
          {
            id: selectedId !== "new" ? selectedId : undefined,
            label,
            name,
            phone: cleanPhone,
            address,
            house: house.trim(),
            street: street.trim(),
            landmark: landmark.trim(),
            district,
            area,
            pincode: pincode.trim(),
            ...(coords ? { lat: coords.lat, lng: coords.lng } : {}),
          },
          savedAddresses,
        ).catch(() => {});
        const orderId = createdIds[0] || "";
        // the customer's private 4-digit code: the rider asks for it at the door, the shop when it is collected
        const hasCode = !pickup || isPartnerShop(parts[0].shopId);
        if (hasCode && createdIds.length) await saveMyCodes(user.uid, createdIds, newDeliveryCode());
        // phone notifications to the shop(s), the owner and the customer (free push sender; never blocks)
        pushOrderPlaced(createdIds);
        const itemCount = cartCount;
        // Kept for the "order copy on WhatsApp" button on the next page.
        await AsyncStorage.setItem(
          "kadai_last_order",
          JSON.stringify({
            id: orderId, name, phone: cleanPhone, address: pickup ? `PICKUP at ${pickupPlace.name}` : address, pincode: pincode.trim(), slot: slotText,
            payment: paymentMethods.find((m) => m.id === paymentMethod)?.label || paymentMethod,
            total, deliveryFee: delivery, items: cartItems,
            location: coords ? `${coords.lat.toFixed(6)},${coords.lng.toFixed(6)}` : "",
          }),
        ).catch(() => {});
        clearCart();
        router.replace({
          pathname: "/order-confirmed",
          params: { id: orderId, total: String(total), slot: slotText, ...(pickup ? { pickup: pickupPlace.name } : {}), ...(pickup && hasCode ? { code: "1" } : {}), ...(payTo ? { upi: payTo.upi, payee: payTo.name } : {}), ...(advance ? { advance: String(advance) } : {}), payment: paymentMethod, items: String(itemCount), name, ...(createdIds.length > 1 ? { parts: String(createdIds.length) } : {}) },
        });
      } else {
        showAlert(
          "Error",
          createdIds.length
            ? `Only part of your order was placed (order #${createdIds[0].slice(-6).toUpperCase()}). Please contact us so we can complete it.`
            : "Failed to place order!",
        );
      }
    } catch (error) {
      showAlert("Error", "Failed: " + error.message);
    } finally {
      setLoading(false);
    }
  };

  if (cartItems.length === 0) {
    return (
      <StorePage>
        <Seo title="Checkout" path="/checkout" noindex />
        <View style={styles.empty}>
          <Text style={{ fontSize: 56 }}>🛒</Text>
          <Text style={styles.emptyTitle}>{t("Your cart is empty")}</Text>
          <Pressable style={styles.placeOrderBtn} onPress={() => router.replace("/products")}>
            <Text style={styles.placeOrderText}>{t("Start shopping →")}</Text>
          </Pressable>
        </View>
      </StorePage>
    );
  }

  const chosen = savedAddresses.find((a) => a.id === selectedId);
  const showForm = !chosen || editingId === chosen.id;

  const addressSection = (
    <View style={styles.section}>
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}><Text style={styles.step}>1 </Text> {t("Delivery address")}</Text>
      </View>

      {savedAddresses.length > 0 ? (
        <View style={{ gap: 8, marginBottom: 10 }}>
          {savedAddresses.map((addr) => {
            const on = addr.id === selectedId;
            return (
              <TouchableOpacity key={addr.id} style={[styles.addrCard, on && styles.addrCardOn]} onPress={() => chooseAddress(addr)}>
                <View style={[styles.radio, on && styles.radioActive, { marginTop: 2 }]}>{on ? <View style={styles.radioDot} /> : null}</View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.addrLabel}>
                    {addr.label === "Work" ? "🏢" : addr.label === "Other" ? "📍" : "🏠"} {t(addr.label)}
                    {Number.isFinite(addr.lat) ? <Text style={styles.addrPinned}>  · {t("map pin ✓")}</Text> : null}
                  </Text>
                  <Text style={styles.addrName}>{addr.name} · {addr.phone}</Text>
                  <Text style={styles.addrText} numberOfLines={2}>{addr.address}, {addr.pincode}</Text>
                  {on && editingId !== addr.id ? (
                    <View style={styles.addrActions}>
                      <Text style={styles.addrAction} onPress={() => setEditingId(addr.id)}>✏️ {t("Edit")}</Text>
                      <Text style={[styles.addrAction, { color: COLORS.danger }]} onPress={() => deleteAddress(addr)}>🗑️ {t("Remove")}</Text>
                    </View>
                  ) : null}
                </View>
              </TouchableOpacity>
            );
          })}
          {selectedId !== "new" ? (
            <TouchableOpacity style={styles.addAddrBtn} onPress={startNewAddress}>
              <Text style={styles.addAddrBtnText}>{t("+ Add a new address")}</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      ) : null}

      {showForm ? (
        <View>
          {savedAddresses.length > 0 ? (
            <Text style={styles.formTitle}>{selectedId === "new" ? t("New address") : t("Edit address")}</Text>
          ) : null}
          <View style={styles.labelRow}>
            {["Home", "Work", "Other"].map((l) => (
              <TouchableOpacity key={l} style={[styles.labelBtn, label === l && styles.labelBtnActive]} onPress={() => setLabel(l)}>
                <Text style={[styles.labelBtnText, label === l && styles.labelBtnTextActive]}>
                  {l === "Home" ? "🏠 " : l === "Work" ? "🏢 " : "📍 "}{t(l)}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <View style={[styles.fieldRow, isWide && { flexDirection: "row" }]}>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>{t("Full name *")}</Text>
              <TextInput style={[styles.input, missing.name && styles.inputBad]} placeholder="Enter your full name" placeholderTextColor="#aaa" value={name} onChangeText={(v) => { setName(v); setMissing((m) => ({ ...m, name: false })); }} autoComplete="name" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>{t("Phone number *")}</Text>
              <TextInput style={[styles.input, missing.phone && styles.inputBad]} placeholder="10-digit mobile number" placeholderTextColor="#aaa" value={phone} onChangeText={(v) => { setPhone(v.replace(/\D/g, "")); setMissing((m) => ({ ...m, phone: false })); }} keyboardType="phone-pad" maxLength={10} autoComplete="tel-national" />
            </View>
          </View>

          <View style={[styles.fieldRow, isWide && { flexDirection: "row" }]}>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>{t("House / flat no. *")}</Text>
              <TextInput style={[styles.input, missing.house && styles.inputBad]} placeholder={t("e.g. 12B, 2nd floor")} placeholderTextColor="#aaa" value={house} onChangeText={(v) => { setHouse(v); setMissing((m) => ({ ...m, house: false })); }} />
            </View>
            <View style={{ flex: 2 }}>
              <Text style={styles.label}>{t(areaMode ? "Street / colony *" : "Street & area *")}</Text>
              <TextInput style={[styles.input, missing.street && styles.inputBad]} placeholder={t("e.g. Gandhi Street, Anna Nagar")} placeholderTextColor="#aaa" value={street} onChangeText={(v) => { setStreet(v); setMissing((m) => ({ ...m, street: false })); }} />
            </View>
          </View>

          {areaMode ? (
            <View style={[styles.fieldRow, isWide && { flexDirection: "row" }]}>
              <View style={{ flex: 1 }}>
                <Text style={styles.label}>{t("District *")}</Text>
                <SelectBox
                  nativeID="pick-district"
                  title={t("Choose your district")}
                  placeholder={t("Select district")}
                  value={district}
                  options={districtNames}
                  bad={missing.district}
                  onChange={(d) => {
                    setDistrict(d);
                    if (d !== district) setArea("");
                    setMissing((m) => ({ ...m, district: false }));
                  }}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.label}>{t("Area *")}</Text>
                <SelectBox
                  nativeID="pick-area"
                  title={t("Choose your area")}
                  placeholder={district ? t("Select area") : t("Choose district first")}
                  value={area}
                  options={areaNames}
                  disabled={!district}
                  bad={missing.area}
                  onChange={(a) => {
                    setArea(a);
                    setMissing((m) => ({ ...m, area: false }));
                  }}
                />
              </View>
            </View>
          ) : null}
          {areaMode ? (
            <Text style={styles.areaHint}>
              {t("We deliver to: {list}", { list: areaList.map((d) => `${d.district} (${d.areas.length})`).join(", ") })}
            </Text>
          ) : null}

          <View style={[styles.fieldRow, isWide && { flexDirection: "row" }]}>
            <View style={{ flex: 2 }}>
              <Text style={styles.label}>{t("Landmark (optional)")}</Text>
              <TextInput style={styles.input} placeholder={t("e.g. Near Murugan temple")} placeholderTextColor="#aaa" value={landmark} onChangeText={setLandmark} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>{t("Pincode *")}</Text>
              <TextInput style={[styles.input, missing.pincode && styles.inputBad]} placeholder="6-digit pincode" placeholderTextColor="#aaa" value={pincode} onChangeText={(v) => { setPincode(v.replace(/\D/g, "")); setMissing((m) => ({ ...m, pincode: false })); }} keyboardType="numeric" maxLength={6} />
            </View>
          </View>

          {chosen && editingId === chosen.id ? (
            <TouchableOpacity style={styles.addAddrBtn} onPress={() => { setEditingId(null); }}>
              <Text style={styles.addAddrBtnText}>{t("Done - changes are saved when you place the order")}</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      ) : null}

      {/* exact location */}
      <View style={styles.pinBox}>
        {coords ? (
          <View style={{ flex: 1 }}>
            <Text style={styles.pinTitle}>✅ {t("Exact location set")}</Text>
            <Text style={styles.pinSub} onPress={() => Linking.openURL(googleMapsLink(coords.lat, coords.lng))}>
              {t("Check it in Google Maps")} ↗
            </Text>
          </View>
        ) : (
          <View style={{ flex: 1 }}>
            <Text style={styles.pinTitle}>📍 {t("Help us find your door")}</Text>
            <Text style={styles.pinSub}>{t("Put a pin on the map - our delivery person goes straight to it.")}</Text>
          </View>
        )}
        <View style={{ gap: 6 }}>
          <TouchableOpacity style={styles.locationBtn} onPress={() => setShowMap(true)}>
            <Text style={styles.locationBtnText}>{coords ? t("Change pin") : t("🗺️ Pick on map")}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.locationBtn, { backgroundColor: COLORS.white, borderWidth: 1, borderColor: COLORS.green }]} onPress={getLocation}>
            <Text style={[styles.locationBtnText, { color: COLORS.green }]}>{t("🎯 Use GPS")}</Text>
          </TouchableOpacity>
        </View>
      </View>

      {settings.distanceDelivery ? (
        <View style={[styles.kmBox, quote.mode === "tooFar" && styles.kmBoxBad, quote.mode === "unknown" && styles.kmBoxWarn]}>
          <Text style={styles.kmText}>
            {quote.mode === "unknown"
              ? t("📍 Tap 'Use my location' to calculate the delivery charge by distance.")
              : quote.mode === "tooFar"
                ? t("Sorry, about {km} km away - we deliver only up to {max} km.", { km, max: settings.maxDeliveryKm })
                : t("📍 About {km} km away ({source}) · Delivery {fee}", {
                    km,
                    source: kmSource === "gps" ? t("GPS") : t("pincode"),
                    fee: quote.fee === 0 ? t("FREE") : formatPrice(quote.fee),
                  })}
          </Text>
        </View>
      ) : null}
      {savedAddresses.length === 0 ? <Text style={styles.saveNote}>{t("We'll save this address for your next order.")}</Text> : null}
    </View>
  );

  // 🚚 Deliver my order or 🛍️ Tick & Pick (order now, collect from the shop at the chosen time, pay online)
  // (the shop has no UPI ID: Tick & Pick can't be paid, so the choice is not shown)
  const tickNote = { shop: "Tick & Pick works when all items are from one shop near you." }[tickWhy];
  const fulfilSection = canPickup && tickWhy !== "pay" ? (
    <View style={styles.section} nativeID="fulfil-choice">
      <View style={{ flexDirection: "row", gap: 10, flexWrap: "wrap" }}>
        {[
          ["delivery", "🚚", t("Deliver my order"), ""],
          ["pickup", "🛍️", t("Tick & Pick"), t("Collect from the shop. No delivery charge.")],
        ].map(([k, e, l, sub]) => {
          const on = k === "pickup" ? pickup : !pickup;
          const off = (k === "pickup" && !!tickWhy) || (k === "delivery" && noDelivery);
          return (
            <TouchableOpacity key={k} nativeID={`fulfil-${k}`} disabled={off} onPress={() => setFulfil(k)} style={[styles.fulfilBtn, on && styles.fulfilBtnOn, off && { opacity: 0.5 }]}>
              <Text style={{ fontSize: 22 }}>{e}</Text>
              <Text style={[styles.fulfilText, on && { color: "#fff" }]}>{l}</Text>
              {sub ? <Text style={[styles.fulfilSub, on && { color: "#E3EBDD" }]}>{sub}</Text> : null}
            </TouchableOpacity>
          );
        })}
      </View>
      {tickNote ? <Text style={[styles.fulfilSub, { marginTop: 8 }]} nativeID="tick-note">ℹ️ {t(tickNote)}</Text> : null}
      {noDelivery ? <Text style={[styles.fulfilSub, { marginTop: 8 }]} nativeID="no-delivery-note">ℹ️ {t("This shop does not home-deliver. Order now and collect from the shop (Tick & Pick).")}</Text> : null}
    </View>
  ) : null;

  const pickupSection = (
    <View style={styles.section} nativeID="pickup-section">
      <Text style={styles.sectionTitle}><Text style={styles.step}>1 </Text> {t("Your details")}</Text>
      <View style={[styles.fieldRow, isWide && { flexDirection: "row" }, { marginTop: 10 }]}>
        <View style={{ flex: 1 }}>
          <Text style={styles.label}>{t("Full name *")}</Text>
          <TextInput style={[styles.input, missing.name && styles.inputBad]} placeholder="Enter your full name" placeholderTextColor="#aaa" value={name} onChangeText={(v) => { setName(v); setMissing((m) => ({ ...m, name: false })); }} autoComplete="name" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.label}>{t("Phone number *")}</Text>
          <TextInput style={[styles.input, missing.phone && styles.inputBad]} placeholder="10-digit mobile number" placeholderTextColor="#aaa" value={phone} onChangeText={(v) => { setPhone(v.replace(/\D/g, "")); setMissing((m) => ({ ...m, phone: false })); }} keyboardType="phone-pad" maxLength={10} autoComplete="tel-national" />
        </View>
      </View>
      <View style={styles.pickupBox}>
        <Text style={styles.pickupHead}>🏬 {t("Pick up from")}</Text>
        <Text style={styles.pickupName}>{pickupPlace.name}</Text>
        {pickupPlace.address ? <Text style={styles.pickupLine}>{pickupPlace.address}</Text> : null}
        {pickupPlace.phone ? <Text style={styles.pickupLine}>📞 {pickupPlace.phone}</Text> : null}
        <Text style={styles.pickupLine}>{t("The shop packs your order - collect it at the time you choose. No waiting at the counter.")}</Text>
      </View>
    </View>
  );

  const slotSection = (
    <View style={styles.section}>
      <Text style={[styles.sectionTitle, { marginBottom: 12 }]}><Text style={styles.step}>2 </Text> {pickup ? t("Pickup time") : t("Delivery slot")} <Text style={{ color: COLORS.danger }}>*</Text></Text>
      {missing.slot && !selectedSlot ? <Text style={styles.badText}>{t("Please choose a delivery slot")}</Text> : null}
      <View style={[styles.slotsGrid, { marginBottom: 10 }]} nativeID="day-choice">
        {days.map((d) => (
          <TouchableOpacity
            key={d.key}
            nativeID={`day-${d.key}`}
            style={[styles.slotBtn, day.key === d.key && styles.slotBtnActive]}
            onPress={() => {
              setDayKey(d.key);
              if (!d.slots.includes(selectedSlot)) setSelectedSlot("");
            }}
          >
            <Text style={[styles.slotText, day.key === d.key && styles.slotTextActive]}>
              {dayName(d)} · {shortDate(d.date)}
            </Text>
          </TouchableOpacity>
        ))}
      </View>
      {days[0].key === "tomorrow" ? <Text style={styles.slotNote}>{t("Orders after {time} are delivered tomorrow.", { time: settings.sameDayCutoff || "18:00" })}</Text> : null}
      <View style={styles.slotsGrid}>
        {daySlots.map((slot) => (
          <TouchableOpacity key={slot} style={[styles.slotBtn, selectedSlot === slot && styles.slotBtnActive]} onPress={() => setSelectedSlot(slot)}>
            <Text style={[styles.slotText, selectedSlot === slot && styles.slotTextActive]}>{slot}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );

  const paymentSection = pay.notOnline ? (
    <View style={styles.section}>
      <Text style={styles.badText} nativeID="not-online">⚠️ {t(NOT_ONLINE)}</Text>
    </View>
  ) : (
    <View style={styles.section}>
      <Text style={[styles.sectionTitle, { marginBottom: 12 }]}><Text style={styles.step}>3 </Text> {t("Payment")}</Text>
      {pts.points > 0 ? (
        <TouchableOpacity nativeID="use-points" onPress={() => setUsePts(!usePts)} style={[styles.pointsBox, usePts && styles.pointsBoxOn]}>
          <Text style={styles.pointsText}>
            {usePts ? "☑" : "☐"} ⭐ {t("Use {p} points - save {rs}", { p: pts.points, rs: formatPrice(pts.discount) })}
          </Text>
          <Text style={styles.pointsSub}>{t("You have {p} points", { p: myPoints })}</Text>
        </TouchableOpacity>
      ) : null}
      {paymentMethods.map((m) => {
        const active = paymentMethod === m.id;
        return (
          <TouchableOpacity key={m.id} style={[styles.payOption, active && styles.payOptionActive]} onPress={() => setPaymentMethod(m.id)}>
            <View style={[styles.radio, active && styles.radioActive]}>{active ? <View style={styles.radioDot} /> : null}</View>
            <Text style={styles.payIcon}>{m.icon}</Text>
            <View style={{ flex: 1 }}>
              <Text style={[styles.payLabel, active && { color: COLORS.green }]}>{t(m.label)}</Text>
              <Text style={styles.payNote}>{t(m.note)}</Text>
            </View>
          </TouchableOpacity>
        );
      })}
      {advance ? <Text style={styles.payNote} nativeID="advance-line">🌓 {t("Pay now: {a} · At the shop: {b}", { a: formatPrice(advance), b: formatPrice(total - advance) })}</Text> : null}
      <Text style={styles.payFootnote}>{t(pickup && paymentMethod === PAY_AT_SHOP ? "Please collect your order at the pickup time. The shop packs it for you." : pickup ? "Tick & Pick needs online payment. The shop packs your order once the payment reaches them." : "No online payment needed. You pay only when your groceries arrive.")}</Text>
    </View>
  );

  const summarySection = (
    <View style={[styles.section, isWide && styles.summaryWide]}>
      <Text style={[styles.sectionTitle, { marginBottom: 12 }]}>{t("Order summary")} · {t(cartCount > 1 ? "{n} items" : "{n} item", { n: cartCount })}</Text>
      {orderShop.partner ? <Text style={{ color: COLORS.muted, marginTop: -8, marginBottom: 10 }}>🏪 {t("From")} {orderShop.shopName}</Text> : null}
      {cartItems.map((item) => (
        <View key={item.id} style={styles.summaryItem}>
          <Text style={styles.itemEmoji}>{item.emoji || "🛒"}</Text>
          <Text style={styles.itemName} numberOfLines={1}>{pName(item)}</Text>
          <Text style={styles.itemQty}>×{item.qty}</Text>
          <Text style={styles.itemPrice}>{formatPrice(parsePrice(item.price) * item.qty)}</Text>
        </View>
      ))}
      <View style={styles.divider} />
      <View style={styles.summaryRow}>
        <Text style={styles.summaryLabel}>{t("Subtotal")}</Text>
        <Text style={styles.summaryValue}>{formatPrice(cartTotal)}</Text>
      </View>
      <View style={styles.summaryRow}>
        <Text style={styles.summaryLabel}>
          {t("Delivery fee")}
          {quote.mode === "distance" ? ` (${km} km × ₹${quote.rate})` : ""}
        </Text>
        <Text style={styles.summaryValue}>
          {pickup ? t("Pickup - free") : quote.mode === "unknown" ? t("Use location") : quote.mode === "tooFar" ? t("Too far") : quote.fee === 0 ? t("FREE") : formatPrice(delivery)}
        </Text>
      </View>
      {couponOk ? (
        <View style={styles.couponRow} nativeID="coupon-box">
          <TextInput nativeID="coupon-input" value={couponInput} onChangeText={(v) => setCouponInput(v.toUpperCase())} placeholder={t("Have a coupon? Type the code")} placeholderTextColor="#aaa" autoCapitalize="characters" style={[styles.input, { flex: 1 }]} />
          <TouchableOpacity nativeID="coupon-apply" onPress={applyCoupon} style={styles.couponBtn}>
            <Text style={styles.couponBtnText}>{t("Apply")}</Text>
          </TouchableOpacity>
        </View>
      ) : null}
      {couponMsg ? <Text style={styles.badText} nativeID="coupon-msg">{couponMsg}</Text> : null}
      {couponOff > 0 ? (
        <View style={styles.summaryRow}>
          <Text style={styles.summaryLabel}>🎟️ {coupon.coupon.code}</Text>
          <Text style={[styles.summaryValue, { color: "#1B5E20" }]}>- {formatPrice(couponOff)}</Text>
        </View>
      ) : null}
      {ptsDiscount > 0 ? (
        <View style={styles.summaryRow}>
          <Text style={styles.summaryLabel}>⭐ {t("Points ({p})", { p: pts.points })}</Text>
          <Text style={[styles.summaryValue, { color: "#1B5E20" }]}>- {formatPrice(ptsDiscount)}</Text>
        </View>
      ) : null}
      <View style={[styles.summaryRow, styles.totalRow]}>
        <Text style={styles.totalLabel}>{t("Total")}</Text>
        <Text style={styles.totalValue}>{formatPrice(total)}</Text>
      </View>
      {selectedSlot ? <Text style={styles.slotNote}>{pickup ? t("Pickup time: {slot}", { slot: slotText }) : t("Delivery slot: {slot}", { slot: slotText })}</Text> : null}
      <Text style={styles.slotNote}>{t("Payment: {method}", { method: t(paymentMethods.find((m) => m.id === paymentMethod)?.label || "") })}</Text>

      <TouchableOpacity style={[styles.placeOrderBtn, loading && styles.btnDisabled]} onPress={placeOrder} disabled={loading}>
        <Text style={styles.placeOrderText}>{loading ? t("Placing order...") : t("Place order · {total}", { total: formatPrice(total) })}</Text>
      </TouchableOpacity>
    </View>
  );

  return (
    <StorePage>
      <Seo title="Checkout" path="/checkout" noindex />
      <Text style={styles.title}>{t("Checkout")}</Text>
      {isWide ? (
        <View style={styles.wideRow}>
          <View style={{ flex: 1 }}>
            {fulfilSection}
            {pickup ? pickupSection : addressSection}
            {slotSection}
            {paymentSection}
          </View>
          {summarySection}
        </View>
      ) : (
        <>
          {fulfilSection}
          {pickup ? pickupSection : addressSection}
          {slotSection}
          {paymentSection}
          {summarySection}
        </>
      )}

      <MapPicker
        visible={showMap}
        initial={coords}
        fallbackCenter={settings.shopLat && settings.shopLng ? { lat: Number(settings.shopLat), lng: Number(settings.shopLng) } : null}
        onClose={() => setShowMap(false)}
        onConfirm={onMapConfirm}
      />
    </StorePage>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 28, fontWeight: "800", color: COLORS.text, marginBottom: 16 },
  wideRow: { flexDirection: "row", gap: 24, alignItems: "flex-start" },
  section: { backgroundColor: COLORS.white, marginBottom: 16, borderRadius: 16, padding: 18, borderWidth: 1, borderColor: COLORS.border },
  summaryWide: { width: 380 },
  sectionHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 12 },
  sectionTitle: { fontSize: 17, fontWeight: "800", color: COLORS.text },
  step: { color: COLORS.terracotta },
  changeBtn: { color: COLORS.terracotta, fontWeight: "700", fontSize: 13 },
  savedAddrBtn: { flexDirection: "row", alignItems: "center", backgroundColor: COLORS.greenSoft, borderRadius: 12, padding: 12, marginBottom: 12, borderWidth: 1, borderColor: "#C4E0C4" },
  savedAddrIcon: { fontSize: 20, marginRight: 8 },
  savedAddrName: { fontSize: 14, fontWeight: "600", color: COLORS.text },
  savedAddrText: { fontSize: 12, color: COLORS.muted, marginTop: 2 },
  savedAddrArrow: { fontSize: 20, color: COLORS.muted },
  fieldRow: { gap: 12 },
  label: { fontSize: 13, fontWeight: "700", color: "#444", marginBottom: 6, marginTop: 8 },
  areaHint: { fontSize: 12, color: COLORS.muted, marginTop: 6, marginBottom: 2 },
  input: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 10, padding: 12, marginBottom: 8, fontSize: 14, color: "#222", backgroundColor: COLORS.cream },
  addressLabelRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 8, marginBottom: 6 },
  locationBtn: { backgroundColor: COLORS.green, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6 },
  locationBtnText: { color: "#fff", fontSize: 12, fontWeight: "600" },
  kmBox: { backgroundColor: COLORS.greenSoft, borderRadius: 10, padding: 10, marginTop: 6, borderWidth: 1, borderColor: "#C4E0C4" },
  kmBoxWarn: { backgroundColor: "#FFF3CD", borderColor: "#F0D98A" },
  kmBoxBad: { backgroundColor: "#F8D7DA", borderColor: "#E8A1A8" },
  kmText: { fontSize: 13, color: COLORS.text, fontWeight: "600" },
  addAddrBtn: { backgroundColor: COLORS.greenSoft, borderRadius: 10, padding: 10, alignItems: "center", marginTop: 8, borderWidth: 1, borderColor: "#C4E0C4" },
  addAddrBtnText: { color: COLORS.green, fontWeight: "600", fontSize: 13 },
  addrCard: { flexDirection: "row", gap: 10, borderWidth: 1.5, borderColor: COLORS.border, borderRadius: 12, padding: 12, backgroundColor: COLORS.white },
  addrCardOn: { borderColor: COLORS.green, backgroundColor: COLORS.greenSoft },
  addrLabel: { fontSize: 14, fontWeight: "800", color: COLORS.text },
  addrPinned: { fontSize: 12, color: "#2E7D4F", fontWeight: "700" },
  addrName: { fontSize: 13, color: COLORS.text, marginTop: 2 },
  addrText: { fontSize: 13, color: COLORS.muted, marginTop: 2 },
  addrActions: { flexDirection: "row", gap: 18, marginTop: 8 },
  addrAction: { fontSize: 13, fontWeight: "700", color: COLORS.terracotta },
  formTitle: { fontSize: 15, fontWeight: "800", color: COLORS.text, marginBottom: 6 },
  labelRow: { flexDirection: "row", gap: 8, marginBottom: 4 },
  labelBtn: { borderWidth: 1.5, borderColor: COLORS.border, borderRadius: 20, paddingHorizontal: 14, paddingVertical: 7, backgroundColor: COLORS.white },
  labelBtnActive: { borderColor: COLORS.green, backgroundColor: COLORS.greenSoft },
  labelBtnText: { fontSize: 13, color: COLORS.muted, fontWeight: "700" },
  labelBtnTextActive: { color: COLORS.green },
  pinBox: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 10, padding: 12, borderRadius: 12, backgroundColor: "#FBF3E4", borderWidth: 1, borderColor: "#EAD9B5" },
  pinTitle: { fontSize: 14, fontWeight: "800", color: COLORS.text },
  pinSub: { fontSize: 12, color: COLORS.muted, marginTop: 2 },
  saveNote: { fontSize: 12, color: COLORS.muted, marginTop: 8, textAlign: "center" },
  inputBad: { borderColor: COLORS.danger, borderWidth: 1.5, backgroundColor: "#FDF1F0" },
  badText: { color: COLORS.danger, fontSize: 13, fontWeight: "700", marginBottom: 8 },
  slotsGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  slotBtn: { flexGrow: 1, flexBasis: "45%", borderWidth: 1.5, borderColor: COLORS.border, borderRadius: 12, padding: 14, alignItems: "center" },
  slotBtnActive: { borderColor: COLORS.green, backgroundColor: COLORS.greenSoft },
  slotText: { fontSize: 13, color: "#555", fontWeight: "500" },
  couponRow: { flexDirection: "row", gap: 8, alignItems: "center", marginVertical: 8 },
  couponBtn: { backgroundColor: COLORS.green, borderRadius: 10, paddingHorizontal: 16, paddingVertical: 11 },
  couponBtnText: { color: "#fff", fontWeight: "800" },
  pointsBox: { borderWidth: 1.5, borderColor: "#E8A317", borderRadius: 12, padding: 12, marginBottom: 10, backgroundColor: "#FFFBEF" },
  pointsBoxOn: { backgroundColor: "#FFF3CD" },
  pointsText: { fontWeight: "800", color: "#8A5A00" },
  pointsSub: { color: COLORS.muted, fontSize: 12, marginTop: 2 },
  fulfilBtn: { flex: 1, minWidth: 140, borderWidth: 1.5, borderColor: COLORS.border, borderRadius: 12, padding: 12, alignItems: "center", gap: 2, backgroundColor: COLORS.white },
  fulfilBtnOn: { backgroundColor: COLORS.green, borderColor: COLORS.green },
  fulfilText: { fontWeight: "800", color: COLORS.text, fontSize: 15 },
  fulfilSub: { color: COLORS.muted, fontSize: 12 },
  pickupBox: { backgroundColor: "#F6FAF3", borderRadius: 12, padding: 12, gap: 3, marginTop: 12, borderWidth: 1, borderColor: "#CFE0C8" },
  pickupHead: { color: COLORS.muted, fontWeight: "800", fontSize: 12 },
  pickupName: { fontSize: 17, fontWeight: "800", color: COLORS.text },
  pickupLine: { color: COLORS.text, lineHeight: 19 },
  slotTextActive: { color: COLORS.green, fontWeight: "800" },
  summaryItem: { flexDirection: "row", alignItems: "center", marginBottom: 8, gap: 8 },
  itemEmoji: { fontSize: 18 },
  itemName: { flex: 1, fontSize: 13, color: COLORS.text },
  itemQty: { fontSize: 12, color: COLORS.muted },
  itemPrice: { fontSize: 13, fontWeight: "700", color: COLORS.text, minWidth: 60, textAlign: "right" },
  divider: { height: 1, backgroundColor: COLORS.border, marginVertical: 8 },
  summaryRow: { flexDirection: "row", justifyContent: "space-between", marginBottom: 6 },
  summaryLabel: { fontSize: 14, color: COLORS.muted },
  summaryValue: { fontSize: 14, color: COLORS.text, fontWeight: "600" },
  totalRow: { borderTopWidth: 1, borderTopColor: COLORS.border, paddingTop: 10, marginTop: 4 },
  totalLabel: { fontSize: 17, fontWeight: "800", color: COLORS.text },
  totalValue: { fontSize: 17, fontWeight: "800", color: COLORS.text },
  payOption: { flexDirection: "row", alignItems: "center", gap: 12, borderWidth: 1.5, borderColor: COLORS.border, borderRadius: 12, padding: 14, marginBottom: 10 },
  payOptionActive: { borderColor: COLORS.green, backgroundColor: COLORS.greenSoft },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: "#B8B2A4", alignItems: "center", justifyContent: "center" },
  radioActive: { borderColor: COLORS.green },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: COLORS.green },
  payIcon: { fontSize: 22 },
  payLabel: { fontSize: 15, fontWeight: "700", color: COLORS.text },
  payNote: { fontSize: 12, color: COLORS.muted, marginTop: 2 },
  payFootnote: { fontSize: 12, color: COLORS.muted, marginTop: 2 },
  slotNote: { fontSize: 12, color: COLORS.green, fontWeight: "600", marginTop: 4 },
  placeOrderBtn: { backgroundColor: COLORS.terracotta, borderRadius: 12, padding: 16, alignItems: "center", marginTop: 16 },
  btnDisabled: { opacity: 0.6 },
  placeOrderText: { color: "#fff", fontSize: 16, fontWeight: "800" },
  empty: { alignItems: "center", paddingVertical: 80, gap: 12 },
  emptyTitle: { fontSize: 20, fontWeight: "800", color: COLORS.text },
});
