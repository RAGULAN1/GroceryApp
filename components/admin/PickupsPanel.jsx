import { useEffect, useState } from "react";
import { ActivityIndicator, Linking, Modal, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { showAlert } from "../../lib/alert";
import { pushOrderStatus, pushRiderAssigned } from "../../lib/push";
import { fetchStaffList } from "../../lib/staff";
import { codeOf, proofPhoto } from "../../lib/deliveryProof";
import { Image } from "expo-image";
import { FIREBASE_API_KEY, authFetch } from "../../lib/session";
import { fetchAllShops } from "../../lib/shops";
import { saveStoreSettings, useStoreSettings } from "../../lib/storeSettings";
import { FChip, FRow, FilterPanel } from "./AdminFilters";
import DeliveryCostSplit from "./DeliveryCostSplit";

const GREEN = "#1A2E1A";

/** Delivered: did the rider type the customer's code (✓ / ✗), or take a photo? (owner only can compare) */
function ProofCheck({ order, f }) {
  const typed = v(f, "deliveryCode");
  const [real, setReal] = useState(null);
  const [photo, setPhoto] = useState("");
  useEffect(() => {
    if (typed && v(f, "userId")) codeOf(v(f, "userId"), order.name.split("/").pop()).then(setReal).catch(() => setReal(""));
  }, [typed, f, order.name]);
  if (!typed && v(f, "proofType") !== "photo") return <Text style={styles.muted}>No delivery proof</Text>;
  return (
    <View style={styles.wrapRow} nativeID={`proof-${order.name.split("/").pop()}`}>
      {typed ? <Text style={[styles.line, { fontWeight: "800", color: real == null ? "#777" : real === typed ? "#1B5E20" : "#B3261E" }]}>🔐 Code {typed} {real == null ? "…" : real === typed ? "✓ matches" : "✗ does not match"}</Text> : null}
      {v(f, "proofType") === "photo" ? (
        <Pressable style={styles.btn} onPress={() => proofPhoto(order.name.split("/").pop()).then(setPhoto)}>
          <Text style={styles.btnText}>📷 View delivery photo</Text>
        </Pressable>
      ) : null}
      <Modal visible={!!photo} transparent onRequestClose={() => setPhoto("")}>
        <Pressable onPress={() => setPhoto("")} style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.9)", alignItems: "center", justifyContent: "center" }}>
          {photo ? <Image source={{ uri: photo }} style={{ width: "94%", height: "86%" }} contentFit="contain" /> : null}
        </Pressable>
      </Modal>
    </View>
  );
}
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
 * Admin -> 🚚 Deliveries: every order Kadai Veedhi delivers - our own store's orders and partner-shop
 * pickups. Assign a delivery person (riders with a login see it in their rider screen /rider and get a
 * notification), or send the details on WhatsApp; mark picked up / delivered.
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
  const [from, setFrom] = useState("all"); // all | store | shops
  const [riders, setRiders] = useState([]); // staff logins with "🛵 Delivery rider" access

  useEffect(() => {
    fetchAllShops()
      .then((list) => setShops(Object.fromEntries(list.map((s) => [s.id, s]))))
      .catch(() => {});
    fetchStaffList()
      .then((list) => setRiders(list.filter((s) => s.active && s.perms.includes("delivery"))))
      .catch(() => {}); // only the owner can list staff
  }, []);

  // our own store's orders + partner orders that Kadai Veedhi picks up
  const kvDelivers = (o) => v(o.fields, "fulfilment") !== "pickup" && (!v(o.fields, "shopId") || (v(o.fields, "deliveryBy") || "self") === "kadai");
  const pickups = orders
    .filter(kvDelivers)
    .filter((o) => from === "all" || (from === "store" ? !v(o.fields, "shopId") : !!v(o.fields, "shopId")))
    .map((o) => ({ ...o, f: { ...o.fields, ...(local[o.name] || {}) } }));
  // riders with the app first, then people without a login (WhatsApp only)
  const assignable = [
    ...riders.map((r) => ({ name: r.name, phone: String(r.phone || "").replace(/\D/g, "").slice(-10), uid: r.uid })),
    ...people.filter((p) => !riders.some((r) => String(r.phone || "").replace(/\D/g, "").endsWith(p.phone))).map((p) => ({ ...p, uid: "" })),
  ];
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
      if (fields.riderUid) pushRiderAssigned(o.name); // tell the rider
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
      `📦 PICK UP from: ${v(f, "shopName") || settings.shopName || "Kadai Veedhi store"}`,
      shop ? `${shop.address}, ${shop.area}, ${shop.district}` : v(f, "shopId") ? "" : settings.address || "",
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
        <Text style={styles.title}>🚚 Deliveries</Text>
        <Pressable onPress={onRefresh} style={styles.btn}>
          <Text style={styles.btnText}>↻ Refresh</Text>
        </Pressable>
      </View>
      <Text style={styles.help}>
        Everything Kadai Veedhi delivers: our own store&apos;s orders, and partner-shop orders we pick up. Choose a delivery person. Riders with a login (📱 -
        create them in Staff with &quot;🛵 Delivery rider&quot;) see it in their rider screen and get a notification; for others, send the details on WhatsApp.
      </Text>

      <View style={styles.card}>
        <Text style={styles.sub}>Delivery people</Text>
        <View style={styles.wrapRow}>
          {riders.map((r) => (
            <View key={r.uid} style={[styles.person, { backgroundColor: "#E8F1E4" }]}>
              <Text style={styles.personText}>
                🛵 {r.name} · {r.phone} · 📱 app
              </Text>
            </View>
          ))}
          {people.length === 0 && riders.length === 0 ? <Text style={styles.muted}>None yet - add riders in Staff (with the app) or below (WhatsApp only).</Text> : null}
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

      <DeliveryCostSplit orders={orders.map((o) => ({ ...o, f: { ...o.fields, ...(local[o.name] || {}) } }))} shops={shops} />

      {/* PLAN.md: cash collected on COD orders, per rider, until you receive it */}
      {(() => {
        const withRiders = orders
          .map((o) => ({ ...o, f: { ...o.fields, ...(local[o.name] || {}) } }))
          .filter((o) => Number(v(o.f, "cashCollected")) > 0 && v(o.f, "cashSettled") !== "yes");
        if (!withRiders.length) return null;
        const by = {};
        withRiders.forEach((o) => {
          const r = v(o.f, "riderName") || "No rider";
          (by[r] = by[r] || []).push(o);
        });
        return (
          <View style={[styles.card, { backgroundColor: "#FFF8E6" }]} nativeID="cash-with-riders">
            <Text style={styles.sub}>💵 Cash with riders (not handed over yet)</Text>
            {Object.entries(by).map(([r, list]) => (
              <View key={r} style={styles.wrapRow}>
                <Text style={[styles.line, { flex: 1 }]}>
                  🛵 {r}: <Text style={{ fontWeight: "800" }}>₹{list.reduce((s, o) => s + Number(v(o.f, "cashCollected")), 0)}</Text> ({list.length} orders)
                </Text>
                {canEdit ? (
                  <Pressable style={styles.btn} onPress={() => list.forEach((o) => patch(o, { cashSettled: "yes", cashSettledAt: new Date().toISOString() }))}>
                    <Text style={styles.btnText}>✅ Cash received</Text>
                  </Pressable>
                ) : null}
              </View>
            ))}
          </View>
        );
      })()}

      <FilterPanel>
        <FRow label="From:">
          {[
            ["all", "All"],
            ["store", "🏬 Our store"],
            ["shops", "🏪 Partner shops"],
          ].map(([k, l]) => (
            <FChip key={k} label={l} active={from === k} onPress={() => setFrom(k)} />
          ))}
        </FRow>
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

      {shown.length === 0 ? <Text style={styles.empty}>No deliveries here.</Text> : null}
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
              📦 <Text style={{ fontWeight: "800" }}>Pick up:</Text> {v(f, "shopName") || `🏬 ${settings.shopName || "Kadai Veedhi"} (our store)`}
              {shop ? ` - ${shop.address}, ${shop.area}, ${shop.district} · 📞 ${shop.mobile}` : ""}
            </Text>
            <Text style={styles.line}>
              🏠 <Text style={{ fontWeight: "800" }}>Deliver:</Text> {v(f, "name")} · {v(f, "phone")} - {v(f, "address")}
            </Text>
            <Text style={styles.line}>
              💰 ₹{v(f, "total")} · {v(f, "paymentMethod")}
              {Number(v(f, "cashCollected")) > 0 ? `  ·  💵 ₹${v(f, "cashCollected")} collected${v(f, "cashSettled") === "yes" ? " (handed over ✓)" : ""}` : ""}
            </Text>
            {status === "Delivered" ? <ProofCheck order={o} f={f} /> : null}
            {v(f, "groupId") ? <Text style={styles.group}>🧺 Part of a {v(f, "groupSize")}-shop order (group {v(f, "groupId")}) - deliver all parts together</Text> : null}
            <Text style={[styles.line, { marginTop: 4 }]}>
              🛵 Delivery person: {rider ? `${rider} (${riderPhone})${v(f, "riderUid") ? " · 📱 sees it in the rider app" : ""}` : "not chosen"}
            </Text>

            {canEdit && status !== "Delivered" && status !== "Cancelled" ? (
              <View style={styles.wrapRow}>
                {assignable.map((p) => (
                  <FChip
                    key={p.uid || p.phone}
                    label={`🛵 ${p.name}${p.uid ? " 📱" : ""}`}
                    active={rider === p.name && riderPhone === p.phone}
                    onPress={() => patch(o, { riderName: p.name, riderPhone: p.phone, riderUid: p.uid, assignedAt: new Date().toISOString() })}
                  />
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
                <Pressable style={[styles.btn, styles.solid]} onPress={() => patch(o, { status: "Delivered", ...(/cash/i.test(v(f, "paymentMethod")) ? { cashCollected: v(f, "total") } : {}) })}>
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

