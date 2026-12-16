import AsyncStorage from "@react-native-async-storage/async-storage";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import Seo from "../components/store/Seo";
import SelectBox from "../components/store/SelectBox";
import StorePage from "../components/store/StorePage";
import { useLoggedIn } from "../components/store/LoginGate";
import { COLORS } from "../constants/store";
import { useStoreLayout } from "../hooks/use-store-layout";
import { showAlert } from "../lib/alert";
import { DISTRICT_AREAS, TN_DISTRICTS } from "../lib/deliveryAreas";
import { useLang } from "../lib/i18n";
import { DELIVERY_MODES, SHOP_STATUS, applyForShop, fetchMyShop, updateMyShop, validFssai, validMobile } from "../lib/shops";
import { useStoreSettings } from "../lib/storeSettings";

const OTHER = "Other (type it)";
const EMPTY = {
  shopName: "",
  ownerName: "",
  mobile: "",
  email: "",
  address: "",
  district: "Erode",
  area: "",
  pincode: "",
  fssai: "",
  gstin: "",
  about: "",
  defaultDelivery: "self",
  deliveryAreas: "[]",
  open: true,
};

const STEPS = [
  ["📝", "Apply", "Fill this short form with your shop details."],
  ["📞", "We check", "We call you, visit or verify your shop and approve it."],
  ["🛒", "List products", "Pick from our ready list with photos, set your price and stock, or add your own."],
  ["📦", "Get orders", "Customers near you order. You pack - your delivery boy delivers, or we pick it up."],
];

/** /sell - "Sell on Kadai Veedhi": nearby grocery shops apply to join the marketplace. */
export default function SellScreen() {
  const router = useRouter();
  const { t } = useLang();
  const { isWide } = useStoreLayout();
  const s = useStoreSettings();
  const loggedIn = useLoggedIn();
  const [shop, setShop] = useState(undefined); // undefined = loading, null = not applied
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!loggedIn) return;
    let alive = true;
    fetchMyShop()
      .then((x) => alive && setShop(x))
      .catch((e) => {
        if (!alive) return;
        setError(e.message);
        setShop(null);
      });
    return () => {
      alive = false;
    };
  }, [loggedIn]);

  const wa = String(s.whatsapp || "").replace(/\D/g, "");

  let body;
  if (loggedIn === null || (loggedIn && shop === undefined)) {
    body = <ActivityIndicator color={COLORS.green} style={{ marginVertical: 40 }} />;
  } else if (!loggedIn) {
    body = (
      <View style={styles.card}>
        <Text style={styles.h2}>{t("Start with a free account")}</Text>
        <Text style={styles.p}>{t("Log in or sign up with the shop owner's mobile number or email. You will use the same login to manage your shop.")}</Text>
        <Pressable style={styles.btn} onPress={() => router.push({ pathname: "/login-screen", params: { returnTo: "/sell" } })}>
          <Text style={styles.btnText}>{t("Log in / Sign up to apply")}</Text>
        </Pressable>
      </View>
    );
  } else if (shop && !editing) {
    body = <ShopStatus shop={shop} wa={wa} onEdit={() => setEditing(true)} />;
  } else {
    body = (
      <ShopForm
        initial={shop}
        onDone={(saved) => {
          setShop(saved);
          setEditing(false);
        }}
        onCancel={shop ? () => setEditing(false) : null}
      />
    );
  }

  return (
    <StorePage>
      <Seo
        title="Sell on Kadai Veedhi"
        path="/sell"
        description="Own a grocery shop in Erode or Namakkal? Join Kadai Veedhi, list your products and get orders from customers near you."
      />
      <View style={styles.wrap}>
        <View style={styles.hero}>
          <Text style={styles.kicker}>{t("For grocery shop owners")}</Text>
          <Text style={styles.title}>{t("Sell on Kadai Veedhi")}</Text>
          <Text style={styles.sub}>{t("Get orders from customers near you. No website or app of your own needed.")}</Text>
        </View>

        <View style={[styles.steps, isWide && { flexDirection: "row" }]}>
          {STEPS.map(([e, h, p], i) => (
            <View key={h} style={[styles.step, isWide && { flex: 1 }]}>
              <Text style={styles.stepEmoji}>{e}</Text>
              <Text style={styles.stepHead}>
                {i + 1}. {t(h)}
              </Text>
              <Text style={styles.stepText}>{t(p)}</Text>
            </View>
          ))}
        </View>

        {error ? <Text style={styles.error}>{error}</Text> : null}
        {body}
      </View>
    </StorePage>
  );
}

function ShopStatus({ shop, wa, onEdit }) {
  const { t } = useLang();
  const router = useRouter();
  const st = SHOP_STATUS[shop.status] || SHOP_STATUS.pending;
  const next = {
    pending: "Thank you! We will call you on your mobile number to check your shop. After approval you can add your products.",
    approved: "Your shop is approved. Open the seller dashboard to add products, set delivery areas and receive orders.",
    rejected: "Sorry, we could not approve your shop right now. Please contact us if you have questions.",
    blocked: "Your shop is blocked. Please contact us.",
  }[shop.status];

  return (
    <View style={styles.card}>
      <View style={[styles.badge, { backgroundColor: st.bg }]}>
        <Text style={[styles.badgeText, { color: st.color }]}>
          {st.emoji} {t(st.label)}
        </Text>
      </View>
      <Text style={styles.h2}>{shop.shopName}</Text>
      <Text style={styles.p}>
        {[shop.area, shop.district].filter(Boolean).join(", ")} · {shop.mobile}
      </Text>
      {next ? <Text style={[styles.p, { marginTop: 8 }]}>{t(next)}</Text> : null}
      {shop.adminNote ? (
        <View style={styles.note}>
          <Text style={styles.noteHead}>{t("Message from Kadai Veedhi")}</Text>
          <Text style={styles.p}>{shop.adminNote}</Text>
        </View>
      ) : null}
      <View style={styles.row}>
        {shop.status === "approved" ? (
          <Pressable nativeID="open-seller" style={[styles.btn, { marginTop: 10 }]} onPress={() => router.push("/seller")}>
            <Text style={styles.btnText}>🏪 {t("Open seller dashboard")}</Text>
          </Pressable>
        ) : null}
        {shop.status !== "blocked" ? (
          <Pressable style={styles.btnLight} onPress={onEdit}>
            <Text style={styles.btnLightText}>✏️ {t("Edit details")}</Text>
          </Pressable>
        ) : null}
        {wa ? (
          <Pressable
            style={styles.btnLight}
            onPress={() => Linking.openURL(`https://api.whatsapp.com/send?phone=${wa}&text=${encodeURIComponent(`Hi Kadai Veedhi, about my shop "${shop.shopName}": `)}`)}
          >
            <Text style={styles.btnLightText}>💬 {t("WhatsApp us")}</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

function Field({ label, value, onChange, bad, hint, ...rest }) {
  const { t } = useLang();
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{t(label)}</Text>
      <TextInput
        value={value}
        onChangeText={onChange}
        style={[styles.input, bad && styles.inputBad, rest.multiline && { minHeight: 70, textAlignVertical: "top" }]}
        placeholderTextColor="#9AA096"
        {...rest}
      />
      {hint ? <Text style={styles.hint}>{t(hint)}</Text> : null}
    </View>
  );
}

function ShopForm({ initial, onDone, onCancel }) {
  const { t } = useLang();
  const { isWide } = useStoreLayout();
  const [f, setF] = useState(() => ({ ...EMPTY, ...(initial || {}) }));
  const [bad, setBad] = useState({});
  const [agree, setAgree] = useState(!!initial);
  const [busy, setBusy] = useState(false);
  const readyAreas = DISTRICT_AREAS[f.district] || [];
  const [otherArea, setOtherArea] = useState(() => !!initial?.area && !(DISTRICT_AREAS[initial.district] || []).includes(initial.area));
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));

  // Fill name / mobile / email from the login, for a new application.
  useEffect(() => {
    if (initial) return;
    AsyncStorage.getItem("kadai_user").then((raw) => {
      try {
        const u = JSON.parse(raw || "{}");
        setF((x) => ({
          ...x,
          ownerName: x.ownerName || (u.displayName && !u.displayName.includes("@") ? u.displayName : ""),
          mobile: x.mobile || u.phone || "",
          email: x.email || u.email || "",
        }));
      } catch {}
    });
  }, [initial]);

  const submit = async () => {
    const b = {
      shopName: f.shopName.trim().length < 2,
      ownerName: !f.ownerName.trim(),
      mobile: !validMobile(f.mobile),
      address: f.address.trim().length < 5,
      district: !f.district,
      area: !f.area.trim(),
      pincode: !!f.pincode && !/^\d{6}$/.test(f.pincode.trim()),
      fssai: !validFssai(f.fssai),
    };
    setBad(b);
    if (Object.values(b).some(Boolean)) return showAlert(t("Please check"), t("Please fill the boxes marked in red."));
    if (!agree) return showAlert(t("Please agree"), t("Please tick the box to confirm your details are correct."));
    setBusy(true);
    try {
      const clean = { ...f, mobile: f.mobile.replace(/\D/g, "").slice(-10), fssai: f.fssai.replace(/\s/g, ""), gstin: f.gstin.toUpperCase() };
      const saved = initial ? await updateMyShop(clean) : await applyForShop(clean);
      onDone(saved);
    } catch (e) {
      showAlert(t("Could not send"), e.message);
    } finally {
      setBusy(false);
    }
  };

  const half = isWide ? { flex: 1 } : null;
  return (
    <View style={styles.card}>
      <Text style={styles.h2}>{initial ? t("Edit your shop details") : t("Apply to sell")}</Text>
      <Text style={styles.p}>{t("Boxes with * are needed.")}</Text>

      <View style={[styles.row2, isWide && { flexDirection: "row" }]}>
        <View style={half}>
          <Field label="Shop name *" value={f.shopName} onChange={(v) => set("shopName", v)} bad={bad.shopName} placeholder="e.g. Sri Murugan Stores" maxLength={80} />
        </View>
        <View style={half}>
          <Field label="Owner name *" value={f.ownerName} onChange={(v) => set("ownerName", v)} bad={bad.ownerName} maxLength={60} />
        </View>
      </View>
      <View style={[styles.row2, isWide && { flexDirection: "row" }]}>
        <View style={half}>
          <Field
            label="Mobile number *"
            value={f.mobile}
            onChange={(v) => set("mobile", v)}
            bad={bad.mobile}
            keyboardType="phone-pad"
            maxLength={14}
            hint="We call this number to verify your shop."
          />
        </View>
        <View style={half}>
          <Field label="Email (optional)" value={f.email} onChange={(v) => set("email", v)} keyboardType="email-address" autoCapitalize="none" />
        </View>
      </View>

      <Field label="Shop address *" value={f.address} onChange={(v) => set("address", v)} bad={bad.address} placeholder="Door no, street, landmark" multiline />

      <View style={[styles.row2, isWide && { flexDirection: "row" }]}>
        <View style={[styles.field, half]}>
          <Text style={styles.label}>{t("District *")}</Text>
          <SelectBox
            nativeID="shop-district"
            title={t("District")}
            value={f.district}
            options={TN_DISTRICTS}
            onChange={(v) => {
              setF((x) => ({ ...x, district: v, area: "" }));
              setOtherArea(!(DISTRICT_AREAS[v] || []).length);
            }}
            placeholder={t("Choose district")}
            bad={bad.district}
          />
        </View>
        <View style={[styles.field, half]}>
          <Text style={styles.label}>{t("Area / town *")}</Text>
          {readyAreas.length && !otherArea ? (
            <SelectBox
              nativeID="shop-area"
              title={t("Area")}
              value={f.area}
              options={[...readyAreas, OTHER]}
              onChange={(v) => {
                if (v === OTHER) {
                  setOtherArea(true);
                  set("area", "");
                } else set("area", v);
              }}
              placeholder={t("Choose area")}
              bad={bad.area}
            />
          ) : (
            <TextInput
              nativeID="shop-area-text"
              value={f.area}
              onChangeText={(v) => set("area", v)}
              placeholder={t("Type your area / town")}
              placeholderTextColor="#9AA096"
              style={[styles.input, bad.area && styles.inputBad]}
              maxLength={50}
            />
          )}
        </View>
        <View style={half}>
          <Field label="Pincode" value={f.pincode} onChange={(v) => set("pincode", v.replace(/\D/g, ""))} bad={bad.pincode} keyboardType="number-pad" maxLength={6} />
        </View>
      </View>

      <View style={[styles.row2, isWide && { flexDirection: "row" }]}>
        <View style={half}>
          <Field
            label="FSSAI licence / registration no."
            value={f.fssai}
            onChange={(v) => set("fssai", v.replace(/[^\d\s]/g, ""))}
            bad={bad.fssai}
            keyboardType="number-pad"
            maxLength={17}
            hint="14 digits. Needed to sell food - add it later if you are still applying."
          />
        </View>
        <View style={half}>
          <Field label="GSTIN (optional)" value={f.gstin} onChange={(v) => set("gstin", v)} autoCapitalize="characters" maxLength={15} />
        </View>
      </View>

      <Field label="About your shop (optional)" value={f.about} onChange={(v) => set("about", v)} placeholder="e.g. 20 years in Perundurai, rice and oil wholesale" multiline maxLength={300} />

      <Text style={[styles.label, { marginTop: 6 }]}>{t("Who delivers your orders? *")}</Text>
      <Text style={styles.hint}>{t("This is the usual choice. You can change it for any order.")}</Text>
      <View style={[styles.row2, isWide && { flexDirection: "row" }]}>
        {Object.entries(DELIVERY_MODES).map(([k, m]) => (
          <Pressable
            key={k}
            nativeID={`deliver-${k}`}
            onPress={() => set("defaultDelivery", k)}
            style={[styles.choice, half, f.defaultDelivery === k && styles.choiceOn]}
            accessibilityRole="radio"
            accessibilityState={{ checked: f.defaultDelivery === k }}
          >
            <View style={[styles.ring, f.defaultDelivery === k && styles.ringOn]}>{f.defaultDelivery === k ? <View style={styles.dot} /> : null}</View>
            <Text style={styles.choiceText}>{k === "self" ? "🛵 " : "🚚 "}{t(m.label)}</Text>
          </Pressable>
        ))}
      </View>

      <Pressable nativeID="shop-agree" style={styles.agree} onPress={() => setAgree(!agree)} accessibilityRole="checkbox" accessibilityState={{ checked: agree }}>
        <Text style={styles.box}>{agree ? "☑" : "☐"}</Text>
        <Text style={[styles.p, { flex: 1 }]}>{t("I own / run this shop and the details are correct. I will sell only safe, good-quality products at fair prices.")}</Text>
      </Pressable>

      <View style={styles.row}>
        <Pressable nativeID="shop-submit" style={[styles.btn, busy && { opacity: 0.6 }]} onPress={submit} disabled={busy}>
          {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnText}>{initial ? t("Save changes") : t("Send application")}</Text>}
        </Pressable>
        {onCancel ? (
          <Pressable style={styles.btnLight} onPress={onCancel}>
            <Text style={styles.btnLightText}>{t("Cancel")}</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingVertical: 12, gap: 16, maxWidth: 900, width: "100%", alignSelf: "center" },
  hero: { backgroundColor: COLORS.green, borderRadius: 16, padding: 22 },
  kicker: { color: "#F7C98B", fontWeight: "700", fontSize: 13, marginBottom: 4 },
  title: { color: "#fff", fontSize: 26, fontWeight: "800" },
  sub: { color: "#E3EBDD", fontSize: 15, marginTop: 6, lineHeight: 21 },
  steps: { gap: 10 },
  step: { backgroundColor: COLORS.white, borderRadius: 12, borderWidth: 1, borderColor: COLORS.border, padding: 14 },
  stepEmoji: { fontSize: 24 },
  stepHead: { fontWeight: "800", color: COLORS.text, marginTop: 4, fontSize: 15 },
  stepText: { color: COLORS.muted, marginTop: 3, lineHeight: 19 },
  card: { backgroundColor: COLORS.white, borderRadius: 14, borderWidth: 1, borderColor: COLORS.border, padding: 18, gap: 4 },
  h2: { fontSize: 20, fontWeight: "800", color: COLORS.text, marginBottom: 2 },
  p: { color: COLORS.muted, lineHeight: 20, fontSize: 14 },
  error: { color: COLORS.danger },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 14 },
  row2: { gap: 10 },
  field: { marginTop: 8 },
  label: { fontWeight: "700", color: COLORS.text, marginBottom: 5, fontSize: 14 },
  hint: { color: COLORS.muted, fontSize: 12, marginTop: 3 },
  input: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    color: COLORS.text,
    backgroundColor: "#FFFDF8",
  },
  inputBad: { borderColor: COLORS.danger, backgroundColor: "#FFF5F4" },
  choice: { flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1, borderColor: COLORS.border, borderRadius: 10, padding: 12, marginTop: 6 },
  choiceOn: { borderColor: COLORS.green, backgroundColor: COLORS.greenSoft },
  ring: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: "#9AA096", alignItems: "center", justifyContent: "center" },
  ringOn: { borderColor: COLORS.green },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: COLORS.green },
  choiceText: { color: COLORS.text, fontWeight: "600", flex: 1 },
  agree: { flexDirection: "row", gap: 8, alignItems: "flex-start", marginTop: 14 },
  box: { fontSize: 20, color: COLORS.green, lineHeight: 22 },
  btn: { backgroundColor: COLORS.terracotta, borderRadius: 10, paddingVertical: 12, paddingHorizontal: 22, alignItems: "center", minWidth: 180, marginTop: 10 },
  btnText: { color: "#fff", fontWeight: "800", fontSize: 15 },
  btnLight: { borderWidth: 1, borderColor: COLORS.green, borderRadius: 10, paddingVertical: 11, paddingHorizontal: 18, marginTop: 10 },
  btnLightText: { color: COLORS.green, fontWeight: "700" },
  badge: { alignSelf: "flex-start", borderRadius: 20, paddingHorizontal: 12, paddingVertical: 5, marginBottom: 8 },
  badgeText: { fontWeight: "800" },
  note: { backgroundColor: COLORS.cream, borderRadius: 10, padding: 12, marginTop: 10 },
  noteHead: { fontWeight: "800", color: COLORS.text, marginBottom: 3 },
});
