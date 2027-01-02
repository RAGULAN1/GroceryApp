import { useState } from "react";
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import SelectBox from "../store/SelectBox";
import { showAlert } from "../../lib/alert";
import { DISTRICT_AREAS, TN_DISTRICTS } from "../../lib/deliveryAreas";
import { validGstin } from "../../lib/gstMode";
import { whatsappLink } from "../../lib/orderText";
import { SIGNIN_LINK, createSellerAccount, loginMessage, makeTempPassword } from "../../lib/sellerAccounts";
import { SHOP_DELIVERY } from "../../lib/shops";
import { DEFAULT_TYPE, useShopTypes } from "../../lib/shopTypes";
import ShopTypePicker from "../store/ShopTypePicker";

const GREEN = "#1A2E1A";
const ACCENT = "#C4622D";
const EMPTY = () => ({
  shopName: "",
  shopType: DEFAULT_TYPE,
  ownerName: "",
  mobile: "",
  email: "",
  address: "",
  district: "Erode",
  area: "",
  pincode: "",
  fssai: "",
  gstin: "",
  defaultDelivery: "self",
  password: makeTempPassword(),
});

/** Admin -> 🏪 Shops -> ➕ Add shop: creates the seller's login (mobile number + temporary password) and the approved shop. */
export default function AddShopForm({ onCreated, onClose }) {
  const [f, setF] = useState(EMPTY);
  const types = useShopTypes();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null); // { shop, login }
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v }));
  const areas = DISTRICT_AREAS[f.district] || [];

  const create = async () => {
    if (f.shopName.trim().length < 2) return showAlert("Shop name", "Please type the shop name.");
    if (!f.ownerName.trim()) return showAlert("Owner name", "Please type the owner's name.");
    if (!/^[6-9]\d{9}$/.test(f.mobile.replace(/\D/g, "").slice(-10))) return showAlert("Mobile number", "Type the owner's 10-digit mobile number - it is their Login ID.");
    if (f.address.trim().length < 5) return showAlert("Address", "Please type the shop address.");
    if (!f.area.trim()) return showAlert("Area", "Please choose or type the shop's area.");
    if (f.fssai && !/^\d{14}$/.test(f.fssai.replace(/\s/g, ""))) return showAlert("FSSAI", "FSSAI number has 14 digits (or leave it empty).");
    if (f.gstin.trim() && !validGstin(f.gstin.trim().toUpperCase())) return showAlert("GSTIN", "This GSTIN is not correct. It has 15 letters and numbers, like 33ABCDE1234F1Z5 (or leave it empty).");
    setBusy(true);
    try {
      const form = { ...f, mobile: f.mobile.replace(/\D/g, "").slice(-10), fssai: f.fssai.replace(/\s/g, ""), gstin: f.gstin.trim().toUpperCase() };
      const login = await createSellerAccount(form);
      setDone({ shop: form, login });
      onCreated?.();
    } catch (e) {
      showAlert("Could not create the shop", e.message);
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    const msg = loginMessage(done.shop, done.login);
    return (
      <View style={[styles.card, { borderColor: "#4CAF50", borderWidth: 2 }]} nativeID="shop-created">
        <Text style={styles.title}>✅ {done.shop.shopName} is created</Text>
        {done.login.linked ? (
          <Text style={styles.text}>This mobile number already had a customer account. It is now also the seller login - the owner uses the same password they already have.</Text>
        ) : null}
        <View style={styles.loginBox}>
          <Text style={styles.loginLine}>🔗 {SIGNIN_LINK}</Text>
          <Text style={styles.loginLine} nativeID="new-login-id">
            📱 Login ID: {done.login.loginId}
          </Text>
          {done.login.password ? (
            <Text style={styles.loginLine} nativeID="new-login-pw">
              🔑 Temporary password: {done.login.password}
            </Text>
          ) : null}
        </View>
        <Text style={styles.small}>Send these to the owner now - the password is not shown again. They set their own password at first login.</Text>
        <View style={styles.row}>
          <Pressable nativeID="send-login" style={[styles.btn, styles.solid]} onPress={() => Linking.openURL(whatsappLink(msg, done.shop.mobile))}>
            <Text style={[styles.btnText, { color: "#fff" }]}>💬 Send login on WhatsApp</Text>
          </Pressable>
          <Pressable
            style={styles.btn}
            onPress={() => {
              setDone(null);
              setF(EMPTY());
            }}
          >
            <Text style={styles.btnText}>＋ Add another shop</Text>
          </Pressable>
          <Pressable style={styles.btn} onPress={onClose}>
            <Text style={styles.btnText}>Close</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  const input = (k, placeholder, extra = {}) => (
    <TextInput nativeID={`add-${k}`} value={f[k]} onChangeText={set(k)} placeholder={placeholder} placeholderTextColor="#999" style={[styles.input, extra.style]} {...extra} />
  );

  return (
    <View style={styles.card} nativeID="add-shop-form">
      <View style={styles.rowBetween}>
        <Text style={styles.title}>➕ Add a shop</Text>
        <Pressable onPress={onClose} hitSlop={8}>
          <Text style={{ fontSize: 18, color: "#777" }}>✕</Text>
        </Pressable>
      </View>
      <Text style={styles.small}>Creates the shop (already approved) and its seller login. The owner&apos;s mobile number is the Login ID.</Text>
      <View style={styles.row}>
        {input("shopName", "Shop name *", { style: { flex: 1, minWidth: 180 }, maxLength: 80 })}
        {input("ownerName", "Owner name *", { style: { flex: 1, minWidth: 160 }, maxLength: 60 })}
      </View>
      <Text style={styles.label}>Shop type</Text>
      <ShopTypePicker types={types} value={f.shopType} onChange={set("shopType")} />
      <View style={styles.row}>
        {input("mobile", "Owner mobile * (Login ID)", { style: { flex: 1, minWidth: 160 }, keyboardType: "phone-pad", maxLength: 14 })}
        {input("email", "Email (optional - for 'Forgot password')", { style: { flex: 1.4, minWidth: 200 }, keyboardType: "email-address", autoCapitalize: "none" })}
      </View>
      {input("address", "Shop address * (door no, street, landmark)")}
      <View style={styles.row}>
        <View style={{ flex: 1, minWidth: 160 }}>
          <SelectBox nativeID="add-district" title="District" value={f.district} options={TN_DISTRICTS} onChange={(v) => setF((x) => ({ ...x, district: v, area: "" }))} placeholder="District" />
        </View>
        <View style={{ flex: 1, minWidth: 160 }}>
          {areas.length ? (
            <SelectBox nativeID="add-area" title="Area" value={f.area} options={areas} onChange={set("area")} placeholder="Area *" />
          ) : (
            input("area", "Area / town *")
          )}
        </View>
        {input("pincode", "Pincode", { style: { width: 110 }, keyboardType: "number-pad", maxLength: 6 })}
      </View>
      <View style={styles.row}>
        {input("fssai", "FSSAI no. (14 digits)", { style: { flex: 1, minWidth: 160 }, keyboardType: "number-pad", maxLength: 17 })}
        {input("gstin", "GSTIN (optional)", { style: { flex: 1, minWidth: 160 }, autoCapitalize: "characters", maxLength: 15 })}
      </View>
      <Text style={styles.label}>Who usually delivers?</Text>
      <View style={styles.row}>
        {Object.entries(SHOP_DELIVERY).map(([k, m]) => (
          <Pressable key={k} onPress={() => set("defaultDelivery")(k)} style={[styles.chip, f.defaultDelivery === k && styles.chipOn]}>
            <Text style={[styles.chipText, f.defaultDelivery === k && { color: "#fff" }]}>{m.emoji} {m.label}</Text>
          </Pressable>
        ))}
      </View>
      <Text style={styles.label}>Temporary password</Text>
      <View style={styles.row}>
        {input("password", "Temporary password", { style: { width: 170 }, autoCapitalize: "none" })}
        <Pressable style={styles.btn} onPress={() => set("password")(makeTempPassword())}>
          <Text style={styles.btnText}>🔄 New</Text>
        </Pressable>
      </View>
      <Pressable nativeID="add-create" onPress={create} disabled={busy} style={[styles.btn, styles.solid, { alignSelf: "flex-start", marginTop: 6 }, busy && { opacity: 0.6 }]}>
        {busy ? <ActivityIndicator color="#fff" /> : <Text style={[styles.btnText, { color: "#fff" }]}>✅ Create shop &amp; login</Text>}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: "#fff", borderRadius: 12, padding: 14, borderWidth: 1, borderColor: "#eee", gap: 8 },
  title: { fontSize: 18, fontWeight: "800", color: GREEN },
  text: { color: "#333", lineHeight: 20 },
  small: { color: "#666", fontSize: 12, lineHeight: 17 },
  label: { fontWeight: "700", color: GREEN, marginTop: 4 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "center" },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  input: { borderWidth: 1, borderColor: "#ddd", borderRadius: 8, paddingHorizontal: 10, paddingVertical: 9, color: "#222" },
  chip: { borderWidth: 1, borderColor: "#ddd", borderRadius: 16, paddingHorizontal: 12, paddingVertical: 7 },
  chipOn: { backgroundColor: GREEN, borderColor: GREEN },
  chipText: { color: GREEN, fontWeight: "600" },
  btn: { borderWidth: 1, borderColor: GREEN, borderRadius: 8, paddingHorizontal: 14, paddingVertical: 9, alignItems: "center" },
  solid: { backgroundColor: ACCENT, borderColor: ACCENT },
  btnText: { color: GREEN, fontWeight: "700" },
  loginBox: { backgroundColor: "#F3F7F0", borderRadius: 10, padding: 12, gap: 4 },
  loginLine: { fontSize: 16, fontWeight: "700", color: GREEN },
});
