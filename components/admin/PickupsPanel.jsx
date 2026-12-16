import { useEffect, useState } from "react";
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { showAlert } from "../../lib/alert";
import { pushOrderStatus } from "../../lib/push";
import { FIREBASE_API_KEY, authFetch } from "../../lib/session";
import { fetchAllShops } from "../../lib/shops";
import { saveStoreSettings, useStoreSettings } from "../../lib/storeSettings";
import { FChip, FRow, FilterPanel } from "./AdminFilters";

const GREEN = "#1A2E1A";
const ACCENT = "#C4622D";
const v = (f, k) => f?.[k]?.stringValue ?? f?.[k]?.integerValue ?? f?.[k]?.doubleValue ?? "";
const when = (iso) => (iso ? new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "");

export function parsePeople(raw) {
  try {
    const list = JSON.parse(raw || "[]");
    return Array.isArray(list) ? list.filter((p) => p && p.name) : [];
  } catch {
    return [];
  }
}

/**
 * Admin -> 🚚 Pickups: partner-shop orders that Kadai Veedhi delivers.
 * Assign a delivery person, send them the pickup + drop details on WhatsApp, mark picked up / delivered.
 */
export default function PickupsPanel({ orders, onRefresh, canEdit = true, canEditPeople = true }) {
  const settings = useStoreSettings();
  const people = parsePeople(settings.deliveryPeople);
  const [shops, setShops] = useState({});
  const [show, setShow] = useState("open");
  const [busy, setBusy] = useState("");
  const [local, setLocal] = useState({}); // order name -> changed fields (until the next refresh)
  const [newName, setNewName] = useState("");
  const [newPhone, setNewPhone] = useState("");

  useEffect(() => {
    fetchAllShops()
      .then((list) => setShops(Object.fromEntries(list.map((s) => [s.id, s]))))
      .catch(() => {});
  }, []);

  const pickups = orders
    .filter((o) => v(o.fields, "shopId") && (v(o.fields, "deliveryBy") || "self") === "kadai")
    .map((o) => ({ ...o, f: { ...o.fields, ...(local[o.name] || {}) } }));
  const isOpen = (o) => !["Delivered", "Cancelled"].includes(v(o.f, "status"));
  const shown = pickups.filter((o) =>
    show === "open" ? isOpen(o) : show === "unassigned" ? isOpen(o) && !v(o.f, "riderName") : show === "done" ? !isOpen(o) : true,
  );

  const patch = async (o, fields) => {
    setBusy(o.name);
    try {
      const body = Object.fromEntries(Object.entries(fields).map(([k, val]) => [k, { stringValue: String(val) }]));
      const mask = Object.keys(fields).map((k) => `updateMask.fieldPaths=${k}`).join("&");
      const res = await authFetch(`https://firestore.googleapis.com/v1/${o.name}?${mask}&key=${FIREBASE_API_KEY}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fields: body }),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => ({})))?.error?.message || `Error ${res.status}`);
      setLocal((l) => ({ ...l, [o.name]: { ...(l[o.name] || {}), ...body } }));
      if (fields.status) pushOrderStatus(o.name); // tell the customer
    } catch (e) {
      showAlert("Could not update", e.message);
    } finally {
      setBusy("");
    }
  };

  const savePeople = async (list) => {
    try {
      await saveStoreSettings({ ...settings, deliveryPeople: JSON.stringify(list) });
    } catch (e) {
      showAlert("Could not save", e.message);
    }
  };
  const addPerson = () => {
    const phone = newPhone.replace(/\D/g, "").slice(-10);
    if (!newName.trim()) return showAlert("Name needed", "Type the delivery person's name.");
    if (!/^[6-9]\d{9}$/.test(phone)) return showAlert("Mobile number", "Type a 10-digit mobile number.");
    savePeople([...people, { name: newName.trim(), phone }]);
    setNewName("");
    setNewPhone("");
  };

  const riderText = (o, shop) => {
    const f = o.f;
    let items = [];
    try {
      items = JSON.parse(v(f, "items") || "[]");
    } catch {}
    const cod = /cash/i.test(v(f, "paymentMethod"));
    return [
      `🚚 Kadai Veedhi pickup - Order #${o.name.split("/").pop().slice(-6).toUpperCase()}`,
      "",
      `📦 PICK UP from: ${v(f, "shopName")}`,
      shop ? `${shop.address}, ${shop.area}, ${shop.district}` : "",
      shop?.mobile ? `Shop phone: ${shop.mobile}` : "",
      "",
      `🏠 DELIVER to: ${v(f, "name")} - ${v(f, "phone")}`,
      v(f, "address"),
      v(f, "location") ? `Map: https://www.google.com/maps?q=${v(f, "location")}` : "",
      `Slot: ${v(f, "selectedSlot")}`,
      "",
      `Items: ${items.map((i) => `${i.qty} x ${i.name}`).join(", ")}`,
      cod ? `💰 Collect cash: ₹${v(f, "total")}` : `Payment: ${v(f, "paymentMethod")} - ₹${v(f, "total")}`,
      v(f, "groupId") ? `⚠️ This customer's order has ${v(f, "groupSize")} parts from different shops (group ${v(f, "groupId")}). Deliver together.` : "",
    ]
      .filter((l, i, a) => l !== "" || (a[i - 1] !== "" && i > 0))
      .join("\n");
  };

  return (
    <View style={{ gap: 12 }}>
      <View style={styles.head}>
        <Text style={styles.title}>🚚 Pickups from shops</Text>
        <Pressable onPress={onRefresh} style={styles.btn}>
          <Text style={styles.btnText}>↻ Refresh</Text>
        </Pressable>
      </View>
      <Text style={styles.help}>
        Orders from partner shops that Kadai Veedhi delivers: the shop chose &quot;Kadai Veedhi picks up&quot;, or the customer ordered in &quot;Kadai Veedhi - all products&quot;.
        Choose a delivery person, send them the details on WhatsApp, then mark Picked up and Delivered.
      </Text>

      <View style={styles.card}>
        <Text style={styles.sub}>Delivery people</Text>
        <View style={styles.wrapRow}>
          {people.length === 0 ? <Text style={styles.muted}>None yet - add your delivery people below.</Text> : null}
          {people.map((p, i) => (
            <View key={p.phone + i} style={styles.person}>
              <Text style={styles.personText}>
                🛵 {p.name} · {p.phone}
              </Text>
              {canEditPeople ? (
                <Pressable onPress={() => savePeople(people.filter((_, j) => j !== i))} hitSlop={6}>
                  <Text style={{ color: "#B3261E", fontWeight: "800" }}>✕</Text>
                </Pressable>
              ) : null}
            </View>
          ))}
        </View>
        {canEditPeople ? (
          <View style={styles.wrapRow}>
            <TextInput nativeID="rider-name" value={newName} onChangeText={setNewName} placeholder="Name" placeholderTextColor="#999" style={[styles.input, { minWidth: 140 }]} />
            <TextInput nativeID="rider-phone" value={newPhone} onChangeText={setNewPhone} placeholder="Mobile" keyboardType="phone-pad" placeholderTextColor="#999" style={[styles.input, { minWidth: 130 }]} />
            <Pressable nativeID="rider-add" onPress={addPerson} style={[styles.btn, styles.solid]}>
              <Text style={[styles.btnText, { color: "#fff" }]}>＋ Add</Text>
            </Pressable>
          </View>
        ) : null}
      </View>

      <FilterPanel>
        <FRow label="Show:">
          {[
            ["open", `To do (${pickups.filter(isOpen).length})`],
            ["unassigned", `No delivery person (${pickups.filter((o) => isOpen(o) && !v(o.f, "riderName")).length})`],
            ["done", "Delivered / cancelled"],
            ["all", `All (${pickups.length})`],
          ].map(([k, l]) => (
            <FChip key={k} label={l} active={show === k} onPress={() => setShow(k)} />
          ))}
        </FRow>
      </FilterPanel>

      {shown.length === 0 ? <Text style={styles.empty}>No pickups here.</Text> : null}
      {shown.map((o) => {
        const f = o.f;
        const shop = shops[v(f, "shopId")];
        const status = v(f, "status") || "Placed";
        const rider = v(f, "riderName");
        const riderPhone = v(f, "riderPhone");
        const msg = riderText(o, shop);
        return (
          <View key={o.name} style={styles.card} nativeID={`pickup-${o.name.split("/").pop()}`}>
            <View style={styles.head}>
              <Text style={styles.orderNo}>#{o.name.split("/").pop().slice(-6).toUpperCase()}</Text>
              <Text style={styles.status}>{status}</Text>
            </View>
            <Text style={styles.muted}>
              {when(v(f, "createdAt"))} · Slot {v(f, "selectedSlot")}
              {v(f, "mode") === "products" ? " · ordered in Kadai Veedhi - all products" : ""}
            </Text>
            <Text style={styles.line}>
              📦 <Text style={{ fontWeight: "800" }}>Pick up:</Text> {v(f, "shopName")}
              {shop ? ` - ${shop.address}, ${shop.area}, ${shop.district} · 📞 ${shop.mobile}` : ""}
            </Text>
            <Text style={styles.line}>
              🏠 <Text style={{ fontWeight: "800" }}>Deliver:</Text> {v(f, "name")} · {v(f, "phone")} - {v(f, "address")}
            </Text>
            <Text style={styles.line}>
              💰 ₹{v(f, "total")} · {v(f, "paymentMethod")}
            </Text>
            {v(f, "groupId") ? <Text style={styles.group}>🧺 Part of a {v(f, "groupSize")}-shop order (group {v(f, "groupId")}) - deliver all parts together</Text> : null}
            <Text style={[styles.line, { marginTop: 4 }]}>🛵 Delivery person: {rider ? `${rider} (${riderPhone})` : "not chosen"}</Text>

            {canEdit && status !== "Delivered" && status !== "Cancelled" ? (
              <View style={styles.wrapRow}>
                {people.map((p) => (
                  <FChip key={p.phone} label={`🛵 ${p.name}`} active={rider === p.name && riderPhone === p.phone} onPress={() => patch(o, { riderName: p.name, riderPhone: p.phone, assignedAt: new Date().toISOString() })} />
                ))}
              </View>
            ) : null}
            <View style={styles.wrapRow}>
              {busy === o.name ? <ActivityIndicator color={GREEN} /> : null}
              {riderPhone ? (
                <Pressable style={styles.btn} onPress={() => Linking.openURL(`https://api.whatsapp.com/send?phone=91${riderPhone}&text=${encodeURIComponent(msg)}`)}>
                  <Text style={styles.btnText}>💬 Send to delivery person</Text>
                </Pressable>
              ) : null}
              {shop?.mobile ? (
                <Pressable style={styles.btn} onPress={() => Linking.openURL(`tel:${shop.mobile}`)}>
                  <Text style={styles.btnText}>📞 Call shop</Text>
                </Pressable>
              ) : null}
              {canEdit && (status === "Placed" || status === "Processing") ? (
                <Pressable style={[styles.btn, styles.solid]} onPress={() => patch(o, { status: "Out for Delivery" })}>
                  <Text style={[styles.btnText, { color: "#fff" }]}>📦 Picked up</Text>
                </Pressable>
              ) : null}
              {canEdit && status === "Out for Delivery" ? (
                <Pressable style={[styles.btn, styles.solid]} onPress={() => patch(o, { status: "Delivered" })}>
                  <Text style={[styles.btnText, { color: "#fff" }]}>✅ Delivered</Text>
                </Pressable>
              ) : null}
            </View>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  title: { fontSize: 20, fontWeight: "800", color: GREEN },
  help: { color: "#555", lineHeight: 19 },
  sub: { fontWeight: "800", color: GREEN, fontSize: 15 },
  card: { backgroundColor: "#fff", borderRadius: 12, padding: 14, borderWidth: 1, borderColor: "#eee", gap: 6 },
  wrapRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "center" },
  person: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: "#F3F7F0", borderRadius: 16, paddingHorizontal: 10, paddingVertical: 5 },
  personText: { color: GREEN, fontWeight: "600" },
  input: { borderWidth: 1, borderColor: "#ddd", borderRadius: 8, paddingHorizontal: 10, paddingVertical: 7, color: "#222" },
  btn: { borderWidth: 1, borderColor: GREEN, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 7 },
  solid: { backgroundColor: ACCENT, borderColor: ACCENT },
  btnText: { color: GREEN, fontWeight: "700" },
  empty: { color: "#777", textAlign: "center", marginVertical: 20 },
  muted: { color: "#777", fontSize: 12 },
  orderNo: { fontWeight: "800", fontSize: 16, color: GREEN },
  status: { fontWeight: "800", color: ACCENT },
  line: { color: "#333", lineHeight: 20 },
  group: { color: "#004085", fontWeight: "700" },
});

