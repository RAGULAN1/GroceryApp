import { useEffect, useState } from "react";
import { Linking, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useLang } from "../../lib/i18n";
import { whatsappLink } from "../../lib/orderText";
import { cleanPhone, isMobile, loadSuppliers, saveSupplier, supplierProblem } from "../../lib/suppliers";

const PHONE_KEY = "kv_distributor_phone";
const readPhone = (k) => {
  try {
    return localStorage.getItem(k) || "";
  } catch {
    return "";
  }
};

/** The WhatsApp message: shop name, then "1. Toor Dal (per kg) - 20". Tamil + English. */
export function purchaseText(shopName, rows) {
  const lines = rows.map((r, i) => `${i + 1}. ${r.name}${r.unit ? ` (${r.unit})` : ""} - ${r.qty}`);
  return [`🧾 Purchase order / வாங்கும் பட்டியல் - ${shopName}`, "", ...lines, "", "Please send these items. / இந்தப் பொருட்களை அனுப்பவும்.", "Thank you / நன்றி"].join("\n");
}

/**
 * Low-stock purchase list (PLAN.md): tick the items, change how many, type the distributor's number once,
 * then one tap opens WhatsApp with the list typed (free wa.me link). Used in Admin -> Dashboard and the seller page.
 * items: [{ id, name, unit, stock, qty }] - qty = suggested amount to buy.
 * Suppliers (Master -> Suppliers; lib/suppliers.js): pick one to fill the number. shopId "" = Kadai Veedhi's list.
 * canAddSupplier: may save the number kept on this phone as the first supplier.
 */
export default function DistributorOrder({ items, shopName, storageKey = PHONE_KEY, shopId = "", canAddSupplier = false }) {
  const { t } = useLang();
  const [phone, setPhone] = useState("");
  const [qty, setQty] = useState({});
  const [off, setOff] = useState({});
  const [suppliers, setSuppliers] = useState([]);
  const [picked, setPicked] = useState("");
  const [oldPhone, setOldPhone] = useState("");
  const [newName, setNewName] = useState("");
  const [saveMsg, setSaveMsg] = useState("");
  useEffect(() => {
    const kept = readPhone(storageKey);
    setPhone(kept);
    setOldPhone(kept);
  }, [storageKey]);
  useEffect(() => {
    let alive = true;
    loadSuppliers(shopId)
      .then((l) => alive && setSuppliers(l.filter((x) => x.active)))
      .catch(() => alive && setSuppliers([]));
    return () => {
      alive = false;
    };
  }, [shopId]);
  if (!items.length) return null;
  // a number kept on this phone (old way) that is not a supplier yet -> offer to save it
  const offerSave = canAddSupplier && isMobile(oldPhone) && !suppliers.some((x) => x.phone === cleanPhone(oldPhone));
  const saveOld = async () => {
    const problem = supplierProblem({ name: newName, phone: oldPhone }, suppliers);
    if (problem) return setSaveMsg(t(problem.replace(/"[^"]*"/, '"{name}"'), { name: (problem.match(/"([^"]*)"/) || [])[1] || "" }));
    try {
      const s = await saveSupplier(shopId, { name: newName, phone: oldPhone });
      setSuppliers((l) => [...l, s]);
      setPicked(s.id);
      setSaveMsg(`✅ ${t("Saved as a supplier.")}`);
    } catch (e) {
      setSaveMsg(e.message);
    }
  };
  const rows = items.filter((i) => !off[i.id]).map((i) => ({ ...i, qty: qty[i.id] ?? String(i.qty) })).filter((r) => Number(r.qty) > 0);
  const digits = phone.replace(/\D/g, "").slice(-10);
  const send = () => {
    try {
      localStorage.setItem(storageKey, phone);
    } catch {
      // ignore
    }
    Linking.openURL(whatsappLink(purchaseText(shopName, rows), digits.length === 10 ? digits : ""));
  };
  return (
    <View style={styles.box} nativeID="distributor-order">
      <Text style={styles.title}>📦 {t("Order from distributor")}</Text>
      {items.map((i) => (
        <View key={i.id} style={styles.row}>
          <Pressable onPress={() => setOff((o) => ({ ...o, [i.id]: !o[i.id] }))} style={{ flex: 1 }}>
            <Text style={[styles.name, off[i.id] && styles.offText]} numberOfLines={1}>
              {off[i.id] ? "☐" : "☑"} {i.name}
              {i.unit ? ` · ${i.unit}` : ""} <Text style={styles.small}>({t("{n} left", { n: i.stock })})</Text>
            </Text>
          </Pressable>
          <TextInput
            nativeID={`dist-qty-${i.id}`}
            value={qty[i.id] ?? String(i.qty)}
            onChangeText={(v) => setQty((q) => ({ ...q, [i.id]: v.replace(/[^\d.]/g, "") }))}
            keyboardType="numeric"
            style={styles.input}
          />
        </View>
      ))}
      {suppliers.length ? (
        <View style={styles.row} nativeID="dist-suppliers">
          <Text style={styles.small}>{t("Supplier")}:</Text>
          {suppliers.map((s) => (
            <Pressable
              key={s.id}
              nativeID={`dist-sup-${s.id}`}
              onPress={() => {
                setPicked(s.id);
                setPhone(s.phone);
              }}
              style={[styles.chip, picked === s.id && styles.chipOn]}
            >
              <Text style={[styles.chipText, picked === s.id && { color: "#fff" }]}>{s.name}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      <View style={styles.row}>
        <TextInput
          nativeID="dist-phone"
          value={phone}
          onChangeText={(v) => {
            setPhone(v);
            setPicked("");
          }}
          keyboardType="phone-pad"
          placeholder={t("Distributor's WhatsApp number")}
          placeholderTextColor="#999"
          style={[styles.input, { flex: 1, textAlign: "left" }]}
        />
        <Pressable nativeID="dist-send" disabled={!rows.length} onPress={send} style={[styles.send, !rows.length && { opacity: 0.4 }]}>
          <Text style={styles.sendText}>💬 {t("Send on WhatsApp")} ({rows.length})</Text>
        </Pressable>
      </View>
      <Text style={styles.small}>{t("Pick a supplier, or type a number. A typed number is kept on this phone for next time.")}</Text>
      {offerSave ? (
        <View style={styles.row} nativeID="dist-save-old">
          <Text style={styles.small}>{t("Save {phone} as a supplier?", { phone: cleanPhone(oldPhone) })}</Text>
          <TextInput nativeID="dist-old-name" value={newName} onChangeText={setNewName} placeholder={t("Supplier name")} placeholderTextColor="#999" style={[styles.input, { width: 160, textAlign: "left" }]} />
          <Pressable nativeID="dist-old-save" onPress={saveOld} style={[styles.chip, styles.chipOn]}>
            <Text style={[styles.chipText, { color: "#fff" }]}>💾 {t("Save")}</Text>
          </Pressable>
        </View>
      ) : null}
      {saveMsg ? <Text style={styles.small}>{saveMsg}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderWidth: 1, borderColor: "#cfe3cf", backgroundColor: "#F3FAF3", borderRadius: 10, padding: 10, gap: 6, marginTop: 6 },
  title: { fontWeight: "800", color: "#1A2E1A", fontSize: 15 },
  row: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  name: { color: "#333", fontWeight: "600" },
  offText: { color: "#999", textDecorationLine: "line-through" },
  small: { color: "#777", fontSize: 12, fontWeight: "400" },
  input: { width: 64, borderWidth: 1, borderColor: "#ccc", borderRadius: 6, paddingHorizontal: 8, paddingVertical: 6, backgroundColor: "#fff", textAlign: "center", color: "#222" },
  send: { backgroundColor: "#1FA855", borderRadius: 8, paddingHorizontal: 12, paddingVertical: 9 },
  sendText: { color: "#fff", fontWeight: "800" },
  chip: { borderWidth: 1.5, borderColor: "#cfe3cf", borderRadius: 16, paddingHorizontal: 10, paddingVertical: 6, backgroundColor: "#fff" },
  chipOn: { backgroundColor: "#1A2E1A", borderColor: "#1A2E1A" },
  chipText: { fontWeight: "700", color: "#1A2E1A", fontSize: 13 },
});
