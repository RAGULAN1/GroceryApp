import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Location from "expo-location";
import Seo from "../components/store/Seo";
import StorePage from "../components/store/StorePage";
import { COLORS } from "../constants/store";
import { deliveryQuote, kmForPincode, kmFromShop, deliversToPincode, paymentMethodsOf, pincodesOf, slotsOf, useStoreSettings } from "../lib/storeSettings";
import { useStoreLayout } from "../hooks/use-store-layout";
import { showAlert } from "../lib/alert";
import { useCart } from "../lib/CartContext";
import { formatPrice, parsePrice } from "../lib/price";
import { useLang } from "../lib/i18n";
import { useToast } from "../lib/toast";

import { BASE_URL, FIREBASE_API_KEY, authFetch, hasValidSession } from "../lib/session";

export default function CheckoutScreen() {
  const router = useRouter();
  const { isWide } = useStoreLayout();
  const { showToast } = useToast();
  const { cartItems, cartTotal, cartCount, clearCart } = useCart();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [pincode, setPincode] = useState("");
  const [selectedSlot, setSelectedSlot] = useState("");
  const settings = useStoreSettings();
  const { t, pName } = useLang();
  const slots = slotsOf(settings);
  const paymentMethods = paymentMethodsOf(settings);
  const [chosenPayment, setPaymentMethod] = useState("");
  // The chosen method, or the first one the shop accepts.
  const paymentMethod = paymentMethods.some((m) => m.id === chosenPayment) ? chosenPayment : paymentMethods[0].id;
  const [loading, setLoading] = useState(false);
  const [savedAddresses, setSavedAddresses] = useState([]);
  const [showAddresses, setShowAddresses] = useState(false);
  const [showAddNew, setShowAddNew] = useState(false);
  const [newAddr, setNewAddr] = useState({ name: "", phone: "", address: "", pincode: "", label: "Home" });
  // Customer's GPS point (from "Use my location"); distance falls back to the pincode table.
  const [coords, setCoords] = useState(null);
  const gpsKm = coords ? kmFromShop(settings, coords.lat, coords.lng) : null;
  const km = gpsKm ?? kmForPincode(settings, pincode);
  const kmSource = gpsKm != null ? "gps" : km != null ? "pincode" : null;
  const quote = deliveryQuote(settings, cartTotal, km);
  const delivery = quote.fee ?? 0;
  const total = cartTotal + delivery;

  useEffect(() => {
    loadAddresses();
  }, []);

  const loadAddresses = async () => {
    try {
      const saved = await AsyncStorage.getItem("kadai_addresses");
      if (saved) {
        const addrs = JSON.parse(saved);
        setSavedAddresses(addrs);
        if (addrs.length > 0) {
          setName(addrs[0].name);
          setPhone(addrs[0].phone);
          setAddress(addrs[0].address);
          setPincode(addrs[0].pincode);
        }
      }
    } catch {}
  };

  const openSaveCurrent = () => {
    // Pre-fill the "save address" form with what is already typed.
    setNewAddr({ name, phone, address, pincode, label: "Home" });
    setShowAddNew(true);
  };

  const saveAddress = async () => {
    if (!newAddr.name || !newAddr.phone || !newAddr.address || !newAddr.pincode) {
      showAlert("Error", "Please fill all fields!");
      return;
    }
    try {
      const existing = await AsyncStorage.getItem("kadai_addresses");
      const addrs = existing ? JSON.parse(existing) : [];
      const updated = [newAddr, ...addrs].slice(0, 5);
      await AsyncStorage.setItem("kadai_addresses", JSON.stringify(updated));
      setSavedAddresses(updated);
      setName(newAddr.name);
      setPhone(newAddr.phone);
      setAddress(newAddr.address);
      setPincode(newAddr.pincode);
      setShowAddNew(false);
      setShowAddresses(false);
      setNewAddr({ name: "", phone: "", address: "", pincode: "", label: "Home" });
      showToast("Address saved");
    } catch {}
  };

  const selectAddress = (addr) => {
    setName(addr.name);
    setPhone(addr.phone);
    setAddress(addr.address);
    setPincode(addr.pincode);
    setShowAddresses(false);
  };

  const deleteAddress = async (index) => {
    showAlert("Delete", "Remove this address?", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: async () => {
        const updated = savedAddresses.filter((_, i) => i !== index);
        await AsyncStorage.setItem("kadai_addresses", JSON.stringify(updated));
        setSavedAddresses(updated);
      }},
    ]);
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
          if (fullAddress) setAddress(fullAddress);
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

  const placeOrder = async () => {
    if (!name || !phone || !address || !pincode || !selectedSlot) {
      showAlert("Missing Fields", "Please fill in all fields and choose a delivery slot!");
      return;
    }
    const cleanPhone = phone.replace(/\D/g, "").slice(-10);
    if (cleanPhone.length !== 10) {
      showAlert("Check phone number", "Please enter a 10-digit mobile number.");
      return;
    }
    if (!/^\d{6}$/.test(pincode.trim())) {
      showAlert("Check pincode", "Please enter a 6-digit pincode.");
      return;
    }
    if (!deliversToPincode(settings, pincode)) {
      showAlert("Sorry, we don't deliver there yet", `We currently deliver to pincodes: ${pincodesOf(settings).join(", ")}.`);
      return;
    }
    if (quote.mode === "tooFar") {
      showAlert("Too far for delivery", `Sorry, we deliver only up to ${settings.maxDeliveryKm} km. Your address is about ${km} km away.`);
      return;
    }
    if (quote.mode === "unknown") {
      showAlert("Delivery distance needed", "Tap '📍 Use my location' so we can work out the delivery charge, or contact the shop.");
      return;
    }
    if (settings.minOrder > 0 && cartTotal < settings.minOrder) {
      showAlert("Minimum order", `The minimum order is ${formatPrice(settings.minOrder)}. Please add ${formatPrice(settings.minOrder - cartTotal)} more.`);
      return;
    }
    if (!slots.includes(selectedSlot)) {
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

      const orderData = {
        fields: {
          name: { stringValue: name },
          phone: { stringValue: cleanPhone },
          address: { stringValue: address },
          pincode: { stringValue: pincode.trim() },
          paymentMethod: { stringValue: paymentMethod },
          selectedSlot: { stringValue: selectedSlot },
          total: { integerValue: total },
          deliveryFee: { integerValue: delivery },
          ...(km != null ? { deliveryKm: { doubleValue: km }, deliveryKmSource: { stringValue: kmSource } } : {}),
          ...(coords ? { location: { stringValue: `${coords.lat.toFixed(6)},${coords.lng.toFixed(6)}` } } : {}),
          status: { stringValue: "Placed" },
          createdAt: { stringValue: new Date().toISOString() },
          userId: { stringValue: user.uid || "" },
          items: { stringValue: JSON.stringify(cartItems) },
        }
      };

      const res = await authFetch(
        `${BASE_URL}/orders?key=${FIREBASE_API_KEY}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(orderData),
        }
      );

      if (res.ok) {
        const created = await res.json().catch(() => ({}));
        const orderId = String(created.name || "").split("/").pop();
        const itemCount = cartCount;
        clearCart();
        router.replace({
          pathname: "/order-confirmed",
          params: { id: orderId, total: String(total), slot: selectedSlot, payment: paymentMethod, items: String(itemCount), name },
        });
      } else {
        showAlert("Error", "Failed to place order!");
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

  const addressSection = (
    <View style={styles.section}>
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}><Text style={styles.step}>1 </Text> {t("Delivery address")}</Text>
        {savedAddresses.length > 0 && (
          <TouchableOpacity onPress={() => setShowAddresses(true)}>
            <Text style={styles.changeBtn}>{t("Saved addresses")}</Text>
          </TouchableOpacity>
        )}
      </View>

      {savedAddresses.length > 0 && name ? (
        <TouchableOpacity style={styles.savedAddrBtn} onPress={() => setShowAddresses(true)}>
          <Text style={styles.savedAddrIcon}>📍</Text>
          <View style={{ flex: 1 }}>
            <Text style={styles.savedAddrName}>{name}</Text>
            <Text style={styles.savedAddrText} numberOfLines={1}>{address}</Text>
          </View>
          <Text style={styles.savedAddrArrow}>›</Text>
        </TouchableOpacity>
      ) : null}

      <View style={[styles.fieldRow, isWide && { flexDirection: "row" }]}>
        <View style={{ flex: 1 }}>
          <Text style={styles.label}>{t("Full name *")}</Text>
          <TextInput style={styles.input} placeholder="Enter your full name" placeholderTextColor="#aaa" value={name} onChangeText={setName} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.label}>{t("Phone number *")}</Text>
          <TextInput style={styles.input} placeholder="10-digit mobile number" placeholderTextColor="#aaa" value={phone} onChangeText={setPhone} keyboardType="phone-pad" maxLength={10} />
        </View>
      </View>

      <View style={styles.addressLabelRow}>
        <Text style={[styles.label, { marginTop: 0, marginBottom: 0 }]}>{t("Street address *")}</Text>
        <TouchableOpacity style={styles.locationBtn} onPress={getLocation}>
          <Text style={styles.locationBtnText}>{t("📍 Use my location")}</Text>
        </TouchableOpacity>
      </View>
      <TextInput style={[styles.input, { height: 80 }]} placeholder="Door no, Street, Landmark" placeholderTextColor="#aaa" value={address} onChangeText={setAddress} multiline textAlignVertical="top" />

      <Text style={styles.label}>{t("Pincode *")}</Text>
      <TextInput style={[styles.input, isWide && { maxWidth: 220 }]} placeholder="6-digit pincode" placeholderTextColor="#aaa" value={pincode} onChangeText={setPincode} keyboardType="numeric" maxLength={6} />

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

      <TouchableOpacity style={styles.addAddrBtn} onPress={openSaveCurrent}>
        <Text style={styles.addAddrBtnText}>{t("+ Save this address for next time")}</Text>
      </TouchableOpacity>
    </View>
  );

  const slotSection = (
    <View style={styles.section}>
      <Text style={[styles.sectionTitle, { marginBottom: 12 }]}><Text style={styles.step}>2 </Text> {t("Delivery slot")}</Text>
      <View style={styles.slotsGrid}>
        {slots.map((slot) => (
          <TouchableOpacity key={slot} style={[styles.slotBtn, selectedSlot === slot && styles.slotBtnActive]} onPress={() => setSelectedSlot(slot)}>
            <Text style={[styles.slotText, selectedSlot === slot && styles.slotTextActive]}>{slot}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );

  const paymentSection = (
    <View style={styles.section}>
      <Text style={[styles.sectionTitle, { marginBottom: 12 }]}><Text style={styles.step}>3 </Text> {t("Payment")}</Text>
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
      <Text style={styles.payFootnote}>{t("No online payment needed. You pay only when your groceries arrive.")}</Text>
    </View>
  );

  const summarySection = (
    <View style={[styles.section, isWide && styles.summaryWide]}>
      <Text style={[styles.sectionTitle, { marginBottom: 12 }]}>{t("Order summary")} · {t(cartCount > 1 ? "{n} items" : "{n} item", { n: cartCount })}</Text>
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
          {quote.mode === "unknown" ? t("Use location") : quote.mode === "tooFar" ? t("Too far") : quote.fee === 0 ? t("FREE") : formatPrice(delivery)}
        </Text>
      </View>
      <View style={[styles.summaryRow, styles.totalRow]}>
        <Text style={styles.totalLabel}>{t("Total")}</Text>
        <Text style={styles.totalValue}>{formatPrice(total)}</Text>
      </View>
      {selectedSlot ? <Text style={styles.slotNote}>{t("Delivery slot: {slot}", { slot: selectedSlot })}</Text> : null}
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
            {addressSection}
            {slotSection}
            {paymentSection}
          </View>
          {summarySection}
        </View>
      ) : (
        <>
          {addressSection}
          {slotSection}
          {paymentSection}
          {summarySection}
        </>
      )}

      <Modal visible={showAddresses} animationType="slide" transparent onRequestClose={() => setShowAddresses(false)}>
        <View style={[styles.modalOverlay, isWide && styles.modalOverlayWide]}>
          <View style={[styles.modal, isWide && styles.modalWide]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{t("Saved addresses")}</Text>
              <TouchableOpacity onPress={() => setShowAddresses(false)}>
                <Text style={styles.modalClose}>✕</Text>
              </TouchableOpacity>
            </View>
            <ScrollView>
              {savedAddresses.map((addr, index) => (
                <TouchableOpacity key={index} style={styles.addrCard} onPress={() => selectAddress(addr)}>
                  <View style={styles.addrCardHeader}>
                    <Text style={styles.addrLabel}>{addr.label || "Home"}</Text>
                    <TouchableOpacity onPress={() => deleteAddress(index)}>
                      <Text style={styles.addrDelete}>🗑️</Text>
                    </TouchableOpacity>
                  </View>
                  <Text style={styles.addrName}>{addr.name} | {addr.phone}</Text>
                  <Text style={styles.addrText}>{addr.address}, {addr.pincode}</Text>
                </TouchableOpacity>
              ))}
              <TouchableOpacity style={styles.addNewAddrBtn} onPress={() => { setShowAddresses(false); setShowAddNew(true); }}>
                <Text style={styles.addNewAddrBtnText}>+ Add new address</Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>

      <Modal visible={showAddNew} animationType="slide" transparent onRequestClose={() => setShowAddNew(false)}>
        <View style={[styles.modalOverlay, isWide && styles.modalOverlayWide]}>
          <View style={[styles.modal, isWide && styles.modalWide]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Save address</Text>
              <TouchableOpacity onPress={() => setShowAddNew(false)}>
                <Text style={styles.modalClose}>✕</Text>
              </TouchableOpacity>
            </View>
            <ScrollView>
              <Text style={styles.label}>Label</Text>
              <View style={styles.labelRow}>
                {["Home", "Work", "Other"].map(l => (
                  <TouchableOpacity key={l} style={[styles.labelBtn, newAddr.label === l && styles.labelBtnActive]} onPress={() => setNewAddr({ ...newAddr, label: l })}>
                    <Text style={[styles.labelBtnText, newAddr.label === l && styles.labelBtnTextActive]}>
                      {l === "Home" ? "🏠 Home" : l === "Work" ? "🏢 Work" : "📍 Other"}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
              <Text style={styles.label}>{t("Full name *")}</Text>
              <TextInput style={styles.input} placeholder="Enter name" value={newAddr.name} onChangeText={t => setNewAddr({ ...newAddr, name: t })} placeholderTextColor="#aaa" />
              <Text style={styles.label}>Phone *</Text>
              <TextInput style={styles.input} placeholder="Phone number" value={newAddr.phone} onChangeText={t => setNewAddr({ ...newAddr, phone: t })} keyboardType="phone-pad" placeholderTextColor="#aaa" />
              <Text style={styles.label}>Address *</Text>
              <TextInput style={[styles.input, { height: 80 }]} placeholder="Door no, Street, Landmark" value={newAddr.address} onChangeText={t => setNewAddr({ ...newAddr, address: t })} multiline textAlignVertical="top" placeholderTextColor="#aaa" />
              <Text style={styles.label}>{t("Pincode *")}</Text>
              <TextInput style={styles.input} placeholder="6-digit pincode" value={newAddr.pincode} onChangeText={t => setNewAddr({ ...newAddr, pincode: t })} keyboardType="numeric" maxLength={6} placeholderTextColor="#aaa" />
            </ScrollView>
            <View style={styles.modalBtns}>
              <TouchableOpacity style={[styles.modalBtn, { backgroundColor: "#eee" }]} onPress={() => setShowAddNew(false)}>
                <Text style={{ color: "#333", fontWeight: "600" }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.modalBtn, { backgroundColor: COLORS.green }]} onPress={saveAddress}>
                <Text style={{ color: "#fff", fontWeight: "600" }}>Save address</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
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
  slotsGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  slotBtn: { flexGrow: 1, flexBasis: "45%", borderWidth: 1.5, borderColor: COLORS.border, borderRadius: 12, padding: 14, alignItems: "center" },
  slotBtnActive: { borderColor: COLORS.green, backgroundColor: COLORS.greenSoft },
  slotText: { fontSize: 13, color: "#555", fontWeight: "500" },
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
  modalOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "flex-end" },
  modalOverlayWide: { justifyContent: "center", alignItems: "center" },
  modal: { backgroundColor: "#fff", borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 24, maxHeight: "80%" },
  modalWide: { width: 520, borderRadius: 20 },
  modalHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 16 },
  modalTitle: { fontSize: 20, fontWeight: "bold", color: COLORS.text },
  modalClose: { fontSize: 18, color: "#888" },
  addrCard: { backgroundColor: COLORS.cream, borderRadius: 12, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: COLORS.border },
  addrCardHeader: { flexDirection: "row", justifyContent: "space-between", marginBottom: 6 },
  addrLabel: { backgroundColor: COLORS.green, color: "#fff", paddingHorizontal: 10, paddingVertical: 3, borderRadius: 6, fontSize: 11, fontWeight: "600", overflow: "hidden" },
  addrDelete: { fontSize: 16 },
  addrName: { fontSize: 14, fontWeight: "600", color: COLORS.text },
  addrText: { fontSize: 12, color: COLORS.muted, marginTop: 2 },
  addNewAddrBtn: { backgroundColor: COLORS.green, borderRadius: 12, padding: 14, alignItems: "center", marginTop: 8 },
  addNewAddrBtnText: { color: "#fff", fontWeight: "bold" },
  labelRow: { flexDirection: "row", gap: 8, marginBottom: 8 },
  labelBtn: { flex: 1, paddingVertical: 8, borderRadius: 10, alignItems: "center", backgroundColor: "#f0f0f0", borderWidth: 1, borderColor: "#eee" },
  labelBtnActive: { backgroundColor: COLORS.green, borderColor: COLORS.green },
  labelBtnText: { fontSize: 12, color: "#888", fontWeight: "600" },
  labelBtnTextActive: { color: "#fff" },
  modalBtns: { flexDirection: "row", gap: 12, marginTop: 8 },
  modalBtn: { flex: 1, borderRadius: 12, padding: 14, alignItems: "center" },
});
