import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import SelectBox from "../store/SelectBox";
import DeliveryAreasEditor from "./DeliveryAreasEditor";
import { showAlert } from "../../lib/alert";
import { DISTRICT_AREAS, TN_DISTRICTS } from "../../lib/deliveryAreas";
import GstSettings from "../seller/GstSettings";
import RolePicker from "./RolePicker";
import { ALL_SHOP, SHOP_PAGES, expandShopPerms } from "../../lib/roles";
import { CLOSE_TIMES, SHOP_DELIVERY, DEFAULT_CLOSE_AT, adminUpdateShop, shopAreas, timeLabel } from "../../lib/shops";
import { DEFAULT_TYPE, useShopTypes } from "../../lib/shopTypes";
import ShopTypePicker from "../store/ShopTypePicker";
import { badNewUpiId } from "../../lib/upi";

const GREEN = "#1A2E1A";
const ACCENT = "#C4622D";

/** Admin -> 🏪 Shops -> ✏️ Edit: change a shop's details, delivery rules and areas. */
export default function EditShopForm({ shop, onSaved, onClose }) {
  const [f, setF] = useState(() => ({
    shopName: shop.shopName || "",
    ownerName: shop.ownerName || "",
    mobile: shop.mobile || "",
    email: shop.email || "",
    address: shop.address || "",
    district: shop.district || "Erode",
    area: shop.area || "",
    pincode: shop.pincode || "",
    fssai: shop.fssai || "",
    about: shop.about || "",
    upiId: shop.upiId || "",
    defaultDelivery: shop.defaultDelivery || "self",
    deliveryFee: shop.deliveryFee ?? "30",
    freeDeliveryAbove: shop.freeDeliveryAbove ?? "",
    minOrder: shop.minOrder ?? "",
    deliveryTime: shop.deliveryTime || "",
    closeAt: shop.closeAt || DEFAULT_CLOSE_AT,
    deliveryAreas: shopAreas(shop).length ? JSON.stringify(shopAreas(shop)) : "[]",
    // Master -> User roles: older shops without ticks have everything ("Full shop")
    role: shop.role || "Full shop",
    perms: Array.isArray(shop.perms) ? expandShopPerms(shop.perms) : [...ALL_SHOP],
  }));
  const types = useShopTypes();
  const oldType = shop.shopType || DEFAULT_TYPE;
  const [shopType, setShopType] = useState(oldType);
  const [busy, setBusy] = useState(false);
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v }));
  const areas = DISTRICT_AREAS[f.district] || [];

  const save = async () => {
    if (f.shopName.trim().length < 2) return showAlert("Shop name", "Please type the shop name.");
    if (f.fssai && !/^\d{14}$/.test(f.fssai)) return showAlert("FSSAI", "FSSAI number has 14 digits (or leave it empty).");
    if (badNewUpiId(f.upiId, shop.upiId)) return showAlert("Shop UPI ID", "This UPI ID is not correct. It looks like shopname@okaxis (or leave it empty).");
    if (!f.perms.some((k) => SHOP_PAGES.some((p) => p.key === k))) return showAlert("Choose access", "Tick at least one page this shop can open.");
    setBusy(true);
    try {
      onSaved(await adminUpdateShop(shop.id, shopType === oldType ? f : { ...f, shopType }));
      onClose();
    } catch (e) {
      showAlert("Could not save", e.message);
    } finally {
      setBusy(false);
    }
  };

  const field = (k, label, extra = {}) => (
    <View style={[{ gap: 3, flexGrow: 1, minWidth: extra.minWidth || 160 }]}>
      <Text style={styles.label}>{label}</Text>
      <TextInput nativeID={`edit-${k}`} value={String(f[k] ?? "")} onChangeText={set(k)} placeholderTextColor="#999" style={styles.input} {...extra} />
    </View>
  );

  return (
    <View style={styles.box} nativeID={`edit-shop-${shop.id}`}>
      <Text style={styles.title}>✏️ Edit {shop.shopName}</Text>
      <View style={styles.row}>
        {field("shopName", "Shop name", { maxLength: 80 })}
        {field("ownerName", "Owner name", { maxLength: 60 })}
      </View>
      <Text style={styles.label}>Shop type (only you can change it)</Text>
      <ShopTypePicker types={types} value={shopType} onChange={setShopType} />
      <Text style={styles.small}>Each type has its own categories and brands (Master). Everything else works like Grocery for now.</Text>
      <View style={styles.row}>
        {field("mobile", "Shop phone (shown to customers)", { keyboardType: "phone-pad", maxLength: 14 })}
        {field("email", "Email", { keyboardType: "email-address", autoCapitalize: "none" })}
      </View>
      <Text style={styles.small}>Changing the phone here does not change the seller&apos;s Login ID.</Text>
      {field("address", "Address")}
      <View style={styles.row}>
        <View style={{ flexGrow: 1, minWidth: 160, gap: 3 }}>
          <Text style={styles.label}>District</Text>
          <SelectBox title="District" value={f.district} options={TN_DISTRICTS} onChange={(v) => setF((x) => ({ ...x, district: v }))} placeholder="District" />
        </View>
        <View style={{ flexGrow: 1, minWidth: 160, gap: 3 }}>
          <Text style={styles.label}>Area</Text>
          {areas.length ? <SelectBox title="Area" value={f.area} options={[...new Set([...areas, f.area].filter(Boolean))]} onChange={set("area")} placeholder="Area" /> : <TextInput value={f.area} onChangeText={set("area")} style={styles.input} />}
        </View>
        {field("pincode", "Pincode", { keyboardType: "number-pad", maxLength: 6, minWidth: 100 })}
      </View>
      <View style={styles.row}>
        {field("fssai", "FSSAI (14 digits)", { keyboardType: "number-pad", maxLength: 14 })}
      </View>
      <GstSettings shop={shop} onSaved={onSaved} canEdit by="owner" />
      {field("about", "About the shop", { maxLength: 300 })}
      {field("upiId", "Shop UPI ID (customers 'Pay now by UPI' to this)", { autoCapitalize: "none" })}
      <Text style={styles.label}>Who usually delivers?</Text>
      <View style={styles.row}>
        {Object.entries(SHOP_DELIVERY).map(([k, m]) => (
          <Pressable key={k} onPress={() => set("defaultDelivery")(k)} style={[styles.chip, f.defaultDelivery === k && styles.chipOn]}>
            <Text style={[styles.chipText, f.defaultDelivery === k && { color: "#fff" }]}>{m.emoji} {m.label}</Text>
          </Pressable>
        ))}
      </View>
      <View style={styles.row}>
        {field("deliveryFee", "Delivery ₹", { keyboardType: "number-pad", minWidth: 100 })}
        {field("freeDeliveryAbove", "Free above ₹", { keyboardType: "number-pad", minWidth: 100 })}
        {field("minOrder", "Min order ₹", { keyboardType: "number-pad", minWidth: 100 })}
        {field("deliveryTime", "Delivery time", { minWidth: 140 })}
      </View>
      <Text style={styles.label}>Closes by itself at</Text>
      <View style={styles.row}>
        {CLOSE_TIMES.map((tm) => (
          <Pressable key={tm} onPress={() => set("closeAt")(tm)} style={[styles.chip, f.closeAt === tm && styles.chipOn]}>
            <Text style={[styles.chipText, f.closeAt === tm && { color: "#fff" }]}>{timeLabel(tm)}</Text>
          </Pressable>
        ))}
      </View>
      <DeliveryAreasEditor form={f} set={set} />
      <RolePicker type="shop" idPrefix="shop" role={f.role} perms={f.perms} onChange={({ role, perms }) => setF((x) => ({ ...x, role, perms }))} />
      <View style={styles.row}>
        <Pressable nativeID="edit-save" onPress={save} disabled={busy} style={[styles.btn, styles.solid, busy && { opacity: 0.6 }]}>
          {busy ? <ActivityIndicator color="#fff" /> : <Text style={[styles.btnText, { color: "#fff" }]}>💾 Save shop</Text>}
        </Pressable>
        <Pressable onPress={onClose} style={styles.btn}>
          <Text style={styles.btnText}>Cancel</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { backgroundColor: "#FAFAF7", borderRadius: 10, padding: 12, gap: 8, borderWidth: 1, borderColor: "#e5e5e5", marginTop: 8 },
  title: { fontSize: 16, fontWeight: "800", color: GREEN },
  label: { fontSize: 12, fontWeight: "700", color: "#555" },
  small: { fontSize: 12, color: "#777" },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "flex-end" },
  input: { borderWidth: 1, borderColor: "#ddd", borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8, color: "#222", backgroundColor: "#fff" },
  chip: { borderWidth: 1, borderColor: "#ddd", borderRadius: 16, paddingHorizontal: 12, paddingVertical: 7, backgroundColor: "#fff" },
  chipOn: { backgroundColor: GREEN, borderColor: GREEN },
  chipText: { color: GREEN, fontWeight: "600" },
  btn: { borderWidth: 1, borderColor: GREEN, borderRadius: 8, paddingHorizontal: 14, paddingVertical: 9, alignItems: "center" },
  solid: { backgroundColor: ACCENT, borderColor: ACCENT },
  btnText: { color: GREEN, fontWeight: "700" },
});
