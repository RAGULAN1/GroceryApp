import AsyncStorage from "@react-native-async-storage/async-storage";
import { Redirect, useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Linking, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { RESUME_EVENT } from "../components/store/AppRefresher";
import Seo from "../components/store/Seo";
import { COLORS } from "../constants/store";
import { showAlert } from "../lib/alert";
import { riderCan } from "../lib/roles";
import { useLang } from "../lib/i18n";
import { formatPrice } from "../lib/price";
import { enablePush, pushOnFor, pushOrderStatus } from "../lib/push";
import { fetchMyDeliveries, mapsLink, myRider, setDeliveryStatus } from "../lib/riders";
import { fetchShop } from "../lib/shops";
import { pickPhotoWeb } from "../lib/customImages";
import { saveProofPhoto } from "../lib/deliveryProof";
import { useStoreSettings } from "../lib/storeSettings";

const isToday = (iso) => iso && new Date(iso).toDateString() === new Date().toDateString();
const isCashOrder = (o) => /cash|cod/i.test(o.paymentMethod);

/** /rider - delivery rider screen: assigned deliveries, pickup + drop details, Picked up / Delivered. */
/** Old address /rider -> the Delivery app /delivery (old notification links keep working). */
export default function RiderRedirect() {
  return <Redirect href="/delivery" />;
}

/** The Delivery app (kadaiveedhistore.com/delivery) for delivery riders. */
export function RiderScreen() {
  const router = useRouter();
  // Master -> User roles: what this rider may do (riders without ticks may do everything)
  const can = (k) => riderCan(rider?.perms || [], k);
  const cashToCollect = (o) => isCashOrder(o) && can("r-cash");
  const { t, lang, setLang } = useLang();
  const settings = useStoreSettings();
  const [rider, setRider] = useState(undefined);
  const [list, setList] = useState(null);
  const [shops, setShops] = useState({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [pushOn, setPushOn] = useState(false);
  const [show, setShow] = useState("todo");

  useEffect(() => {
    myRider().then(setRider);
    setPushOn(pushOnFor("rider"));
  }, []);

  const load = useCallback(async () => {
    if (!rider) return;
    try {
      setError("");
      const l = await fetchMyDeliveries(rider.uid);
      setList(l);
      const ids = [...new Set(l.map((o) => o.shopId).filter(Boolean))];
      const got = await Promise.all(ids.map((id) => fetchShop(id).catch(() => null)));
      setShops(Object.fromEntries(ids.map((id, i) => [id, got[i]])));
    } catch (e) {
      setError(e.message);
      setList((x) => x || []);
    }
  }, [rider]);
  useEffect(() => {
    if (!rider) return undefined;
    load();
    const timer = setInterval(load, 30000);
    const again = () => load();
    if (typeof window !== "undefined") window.addEventListener(RESUME_EVENT, again);
    return () => {
      clearInterval(timer);
      if (typeof window !== "undefined") window.removeEventListener(RESUME_EVENT, again);
    };
  }, [rider, load]);

  // ✅ Delivered needs proof: the customer's 4-digit code, or a photo
  const [proofFor, setProofFor] = useState(null);
  const [codeIn, setCodeIn] = useState("");
  const finish = async (o, status, proof) => {
    setBusy(o.id);
    try {
      if (proof?.photo) await saveProofPhoto(o.id, proof.photo);
      await setDeliveryStatus(o.path, status, status === "Delivered" && cashToCollect(o) ? o.total : 0, proof ? { code: proof.code, type: proof.photo ? "photo" : "code" } : undefined);
      pushOrderStatus(o.id); // tell the customer
      setList((l) => l.map((x) => (x.id === o.id ? { ...x, status, ...(status === "Delivered" ? { deliveredAt: new Date().toISOString() } : {}) } : x)));
      setProofFor(null);
      setCodeIn("");
    } catch (e) {
      showAlert(t("Could not update"), e.message);
    } finally {
      setBusy("");
    }
  };
  const takeProofPhoto = async (o) => {
    try {
      const photo = await pickPhotoWeb(900, 0.6, false);
      if (photo) finish(o, "Delivered", { photo });
    } catch (e) {
      showAlert(t("Could not add the photo"), e.message);
    }
  };
  const mark = (o, status) =>
    status === "Delivered"
      ? setProofFor(o)
      : showAlert(status === "Delivered" ? t("Delivered to the customer?") : t("Picked up the order?"), cashToCollect(o) && status === "Delivered" ? t("Collect {amount} in cash.", { amount: formatPrice(o.total) }) : "", [
      { text: t("No"), style: "cancel" },
      {
        text: t("Yes"),
        onPress: () => finish(o, status),
      },
    ]);

  const turnOnPush = async () => {
    try {
      await enablePush("rider");
      setPushOn(true);
    } catch (e) {
      showAlert(t("Notifications"), e.message);
    }
  };
  const logout = async () => {
    // the rider login; an older rider login was saved as kadai_admin (never remove the owner's / staff Admin login)
    if (await AsyncStorage.getItem("kadai_rider")) await AsyncStorage.removeItem("kadai_rider");
    else await AsyncStorage.removeItem("kadai_admin");
    router.replace("/rider-login");
  };

  let body;
  if (rider === undefined) body = <ActivityIndicator color={COLORS.green} style={{ marginTop: 40 }} />;
  else if (!rider)
    body = (
      <View style={styles.card}>
        <Text style={styles.h2}>🛵 {t("Rider login")}</Text>
        <Text style={styles.mu}>{t("Log in with the mobile number and password Kadai Veedhi gave you.")}</Text>
        <Pressable style={[styles.btn, styles.solid]} onPress={() => router.push("/rider-login")}>
          <Text style={[styles.btnText, { color: "#fff" }]}>{t("Log in")}</Text>
        </Pressable>
      </View>
    );
  else {
    const todo = (list || []).filter((o) => o.status !== "Delivered" && o.status !== "Cancelled");
    const doneToday = (list || []).filter((o) => o.status === "Delivered" && isToday(o.deliveredAt));
    const cashToday = doneToday.filter(cashToCollect).reduce((s, o) => s + o.total, 0);
    const shown = show === "todo" || !can("r-done") ? todo : doneToday;
    body = (
      <>
        <View style={styles.head}>
          <View style={{ flex: 1 }}>
            <Text style={styles.headSmall}>🛵 {t("Rider")}</Text>
            <Text style={styles.headTitle}>{rider.displayName}</Text>
            <Text style={styles.headSmall}>{t("Delivered today: {n} · Cash collected: {cash}", { n: doneToday.length, cash: formatPrice(cashToday) })}</Text>
          </View>
          <View style={{ gap: 6 }}>
            <Pressable onPress={() => setLang(lang === "ta" ? "en" : "ta")} style={styles.headBtn}>
              <Text style={styles.headBtnText}>{lang === "ta" ? "English" : "தமிழ்"}</Text>
            </Pressable>
            <Pressable onPress={logout} style={styles.headBtn}>
              <Text style={styles.headBtnText}>{t("Logout")}</Text>
            </Pressable>
          </View>
        </View>
        {!pushOn ? (
          <Pressable nativeID="rider-push" onPress={turnOnPush} style={[styles.btn, styles.solid, { alignSelf: "stretch" }]}>
            <Text style={[styles.btnText, { color: "#fff" }]}>🔔 {t("Turn on notifications for new deliveries")}</Text>
          </Pressable>
        ) : null}
        <View style={styles.row}>
          {[
            ["todo", `${t("To deliver")} (${todo.length})`],
            ["done", `${t("Delivered today")} (${doneToday.length})`],
          ].filter(([k]) => k === "todo" || can("r-done")).map(([k, l]) => (
            <Pressable key={k} nativeID={`rider-${k}`} onPress={() => setShow(k)} style={[styles.chip, show === k && styles.chipOn]}>
              <Text style={[styles.chipText, show === k && { color: "#fff" }]}>{l}</Text>
            </Pressable>
          ))}
          <Pressable onPress={load} style={styles.chip}>
            <Text style={styles.chipText}>↻</Text>
          </Pressable>
        </View>
        {error ? <Text style={{ color: COLORS.danger }}>{error}</Text> : null}
        {list === null ? <ActivityIndicator color={COLORS.green} /> : null}
        {list && shown.length === 0 ? <Text style={styles.empty}>{show === "todo" ? t("No deliveries right now.") : t("Nothing delivered yet today.")}</Text> : null}
        {shown.map((o) => {
          const shop = o.shopId ? shops[o.shopId] : null;
          const pickupName = o.shopId ? shop?.shopName || o.shopName : settings.shopName || "Kadai Veedhi";
          const pickupAddr = o.shopId ? [shop?.address, shop?.area, shop?.district].filter(Boolean).join(", ") : settings.address;
          const pickupPhone = o.shopId ? shop?.mobile : settings.phone;
          const phone = String(o.phone || "").replace(/\D/g, "").slice(-10);
          const count = o.items.reduce((n, i) => n + (Number(i.qty) || 1), 0);
          return (
            <View key={o.id} style={styles.card} nativeID={`delivery-${o.id}`}>
              <View style={styles.between}>
                <Text style={styles.orderNo}>#{o.id.slice(-6).toUpperCase()}</Text>
                <Text style={styles.status}>{t(o.status)}</Text>
              </View>
              {o.selectedSlot ? <Text style={styles.mu}>🕒 {o.selectedSlot}</Text> : null}
              {o.groupId ? <Text style={styles.group}>🧺 {t("Part of a {n}-shop order - deliver all parts together", { n: o.groupSize })}</Text> : null}

              <View style={styles.step}>
                <Text style={styles.stepHead}>📦 {t("Pick up from")}</Text>
                <Text style={styles.big}>{pickupName}</Text>
                {pickupAddr ? <Text style={styles.line}>{pickupAddr}</Text> : null}
                <View style={styles.row}>
                  {pickupPhone && can("r-call") ? <Small label={`📞 ${t("Call shop")}`} onPress={() => Linking.openURL(`tel:${pickupPhone}`)} /> : null}
                  {pickupAddr ? <Small label={`🧭 ${t("Navigate")}`} onPress={() => Linking.openURL(mapsLink("", pickupAddr))} /> : null}
                </View>
              </View>

              <View style={styles.step}>
                <Text style={styles.stepHead}>🏠 {t("Deliver to")}</Text>
                <Text style={styles.big}>{o.name}</Text>
                <Text style={styles.line}>{o.address}</Text>
                <View style={styles.row}>
                  {phone && can("r-call") ? <Small label={`📞 ${t("Call customer")}`} onPress={() => Linking.openURL(`tel:${phone}`)} /> : null}
                  <Small label={`🧭 ${o.location ? t("Navigate (map pin)") : t("Navigate")}`} onPress={() => Linking.openURL(mapsLink(o.location, o.address))} />
                </View>
              </View>

              <Text style={styles.line}>
                🧺 {t("{n} items", { n: count })} ·{" "}
                {cashToCollect(o) ? <Text style={styles.cash}>{t("Collect {amount} in cash", { amount: formatPrice(o.total) })}</Text> : `${o.paymentMethod} · ${formatPrice(o.total)}`}
                {isCashOrder(o) && !can("r-cash") ? <Text style={styles.mu}>{"\n"}💵 {t("Kadai Veedhi collects the payment for this order - do not take cash.")}</Text> : null}
              </Text>

              <View style={styles.row}>
                {can("r-pickup") && (o.status === "Placed" || o.status === "Processing") ? (
                  <Pressable nativeID={`picked-${o.id}`} disabled={busy === o.id} onPress={() => mark(o, "Out for Delivery")} style={[styles.btn, styles.solid, { flex: 1 }]}>
                    <Text style={[styles.btnText, { color: "#fff" }]}>📦 {t("Picked up")}</Text>
                  </Pressable>
                ) : null}
                {can("r-deliver") && o.status === "Out for Delivery" ? (
                  <Pressable nativeID={`delivered-${o.id}`} disabled={busy === o.id} onPress={() => mark(o, "Delivered")} style={[styles.btn, styles.done, { flex: 1 }]}>
                    <Text style={[styles.btnText, { color: "#fff" }]}>✅ {t("Delivered")}</Text>
                  </Pressable>
                ) : null}
              </View>
            </View>
          );
        })}
      </>
    );
  }

  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.wrap}>
      <Seo title="Delivery - Kadai Veedhi" path="/delivery" noindex />
      {body}
      <Modal visible={!!proofFor} transparent animationType="fade" onRequestClose={() => setProofFor(null)}>
        <View style={styles.modalBack}>
          {proofFor ? (
            <View style={styles.modal} nativeID="proof-modal">
              <Text style={styles.h2}>✅ {t("Delivered")} #{proofFor.id.slice(-6).toUpperCase()}</Text>
              {cashToCollect(proofFor) ? <Text style={styles.cash}>{t("Collect {amount} in cash", { amount: formatPrice(proofFor.total) })}</Text> : null}
              {proofFor.hasCode ? (
                <>
                  <Text style={styles.line}>{t("Ask the customer for their 4-digit delivery code:")}</Text>
                  <TextInput nativeID="proof-code" value={codeIn} onChangeText={(v) => setCodeIn(v.replace(/\D/g, "").slice(0, 4))} keyboardType="number-pad" maxLength={4} placeholder="0000" style={styles.codeInput} />
                  <Pressable nativeID="proof-code-ok" disabled={codeIn.length !== 4 || busy === proofFor.id} onPress={() => finish(proofFor, "Delivered", { code: codeIn })} style={[styles.btn, styles.done, codeIn.length !== 4 && { opacity: 0.5 }]}>
                    <Text style={[styles.btnText, { color: "#fff" }]}>✅ {t("Confirm with code")}</Text>
                  </Pressable>
                  {can("r-photo") ? <Text style={[styles.mu, { textAlign: "center" }]}>{t("or")}</Text> : null}
                </>
              ) : null}
              {!proofFor.hasCode && !can("r-photo") ? <Text style={styles.line}>{t("No code for this order. Please call Kadai Veedhi to finish it.")}</Text> : null}
              {can("r-photo") ? (
              <Pressable nativeID="proof-photo" disabled={busy === proofFor.id} onPress={() => takeProofPhoto(proofFor)} style={styles.btn}>
                <Text style={styles.btnText}>📷 {t("Take a photo of the delivered order")}</Text>
              </Pressable>
              ) : null}
              <Pressable onPress={() => setProofFor(null)}>
                <Text style={[styles.mu, { textAlign: "center", marginTop: 6 }]}>{t("Cancel")}</Text>
              </Pressable>
            </View>
          ) : null}
        </View>
      </Modal>
    </ScrollView>
  );
}

function Small({ label, onPress }) {
  return (
    <Pressable onPress={onPress} style={styles.small}>
      <Text style={styles.smallText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: COLORS.cream },
  wrap: { padding: 14, gap: 12, maxWidth: 620, width: "100%", alignSelf: "center" },
  head: { backgroundColor: COLORS.green, borderRadius: 14, padding: 14, flexDirection: "row", alignItems: "center", gap: 10 },
  headSmall: { color: "#CFE0C8", fontSize: 13 },
  headTitle: { color: "#fff", fontSize: 20, fontWeight: "800" },
  headBtn: { borderWidth: 1, borderColor: "#CFE0C8", borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6 },
  headBtnText: { color: "#fff", fontWeight: "700", fontSize: 13 },
  card: { backgroundColor: COLORS.white, borderRadius: 14, borderWidth: 1, borderColor: COLORS.border, padding: 14, gap: 8 },
  h2: { fontSize: 20, fontWeight: "800", color: COLORS.text },
  mu: { color: COLORS.muted },
  empty: { color: COLORS.muted, textAlign: "center", marginVertical: 30, fontSize: 16 },
  between: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "center" },
  orderNo: { fontSize: 18, fontWeight: "800", color: COLORS.text },
  status: { fontWeight: "800", color: COLORS.terracotta },
  group: { color: "#004085", fontWeight: "700" },
  step: { backgroundColor: COLORS.cream, borderRadius: 10, padding: 10, gap: 3 },
  stepHead: { fontWeight: "800", color: COLORS.muted, fontSize: 12 },
  big: { fontSize: 17, fontWeight: "800", color: COLORS.text },
  line: { color: COLORS.text, lineHeight: 20 },
  cash: { fontWeight: "800", color: "#B3261E" },
  chip: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 18, paddingHorizontal: 14, paddingVertical: 8, backgroundColor: COLORS.white },
  chipOn: { backgroundColor: COLORS.green, borderColor: COLORS.green },
  chipText: { color: COLORS.text, fontWeight: "700" },
  small: { borderWidth: 1, borderColor: COLORS.green, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 7, backgroundColor: "#fff" },
  smallText: { color: COLORS.green, fontWeight: "700" },
  btn: { borderRadius: 12, paddingVertical: 14, paddingHorizontal: 16, alignItems: "center", borderWidth: 1, borderColor: COLORS.green },
  solid: { backgroundColor: COLORS.terracotta, borderColor: COLORS.terracotta },
  done: { backgroundColor: "#2E7D32", borderColor: "#2E7D32" },
  btnText: { fontWeight: "800", fontSize: 16, color: COLORS.green },
  modalBack: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "center", padding: 16 },
  modal: { backgroundColor: "#fff", borderRadius: 16, padding: 18, gap: 10, maxWidth: 460, width: "100%", alignSelf: "center" },
  codeInput: { borderWidth: 2, borderColor: COLORS.green, borderRadius: 12, fontSize: 30, fontWeight: "800", textAlign: "center", letterSpacing: 10, paddingVertical: 10 },
});
