import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useRef, useState } from "react";
import {
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { COLORS, STORE } from "../constants/store";
import { useStoreLayout } from "../hooks/use-store-layout";
import { registerForPushNotifications, saveAdminPushToken } from "../lib/notifications";
import {
  authErrorText,
  claimMobile,
  deleteAccount,
  emailForMobile,
  isEmail,
  readProfile,
  sendPasswordReset,
  setDisplayName,
  signInEmail,
  signUpEmail,
  writeProfile,
} from "../lib/emailAuth";
import { cleanMobile, googleSignIn } from "../lib/phoneAuth";
import { withTokens } from "../lib/session";
import { fetchMyStaffRecord, isRiderOnly } from "../lib/staff";
import { shopOfLogin } from "../lib/sellerAccounts";
import { fetchMyMember } from "../lib/shopTeam";
import { myRiderRequest, signUpRider, signUpShop } from "../lib/selfSignup";
import { useShopTypes } from "../lib/shopTypes";
import ShopTypePicker from "../components/store/ShopTypePicker";
import BackButton from "../components/store/BackButton";

// Only decides which screen to open after login. Real admin access is enforced by
// Firestore security rules (firestore.rules), not by this check.
const ADMIN_EMAIL = "kadaiveedhi.admin@gmail.com";

const PERKS = [
  { icon: "🚚", text: "Delivered in 2 hours" },
  { icon: "🕘", text: "Pick a slot from 9 AM to 9 PM" },
  { icon: "🌿", text: "Millets, nuts, masala & household needs" },
];

// Separate links, so different logins can stay logged in side by side in one browser:
//   /admin-login - the Kadai Veedhi owner (Super Admin) only -> saved as kadai_admin
//   /staff-login - office staff (Admin tabs they're given) -> saved as kadai_admin
//   /rider-login - delivery riders (the Delivery app) -> saved as kadai_rider
//   /shop-login  - partner shop owners                 -> saved as kadai_user
//   /signin, /login-screen - customers (and still everyone, as before)
const LINKS = { admin: "/admin-login", staff: "/staff-login", rider: "/rider-login", shop: "/shop-login" };
const WHO = { admin: "the Kadai Veedhi owner (Super Admin)", staff: "Kadai Veedhi office staff", rider: "delivery riders", shop: "partner shop owners and their team" };
/** "This page is only for ... Please use kadaiveedhistore.com/<their link>." */
// these login pages also have a Sign Up tab (a new shop / rider waits for the owner's approval)
const CAN_SIGN_UP = ["shop", "rider"];
const wrongLink = (only, theirs) =>
  `This page is only for ${WHO[only]}. Please use kadaiveedhistore.com${theirs ? LINKS[theirs] : "/signin"}${theirs ? "" : " (customers)"}.`;

/** Loads the list only when a new shop signs up. */
function SignUpTypes({ value, onChange }) {
  return <ShopTypePicker types={useShopTypes()} value={value} onChange={onChange} both />;
}

export default function LoginScreen({ as: asProp }) {
  const router = useRouter();
  // e.g. /login-screen?returnTo=/checkout - where to go back to after logging in
  const { returnTo, reason, as: asParam } = useLocalSearchParams();
  const only = asProp || (LINKS[asParam] ? asParam : ""); // "admin" | "staff" | "rider" | "shop" | ""
  const insets = useSafeAreaInsets();
  const { isWide } = useStoreLayout();
  const [isLogin, setIsLogin] = useState(true);
  // "form" -> "phone" (after Google sign-in, when we don't have their mobile number yet)
  const [step, setStep] = useState("form");
  const [name, setName] = useState("");
  const [mobile, setMobile] = useState("");
  const [email, setEmail] = useState("");
  const [loginId, setLoginId] = useState(""); // mobile number or email (Login tab)
  // new shop / rider sign up
  const [shopName, setShopName] = useState("");
  const [shopType, setShopType] = useState("");
  const [area, setArea] = useState("");
  const [district, setDistrict] = useState("");
  const [vehicle, setVehicle] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  // e.g. sent here by "Add to cart" while not logged in
  const [info, setInfo] = useState(reason === "cart" ? "Please log in or sign up to add items to your cart." : "");
  const pending = useRef(null); // { auth, name } of a Google sign-in waiting for the mobile number

  const goNext = (fallback = "/") => router.replace(typeof returnTo === "string" && returnTo.startsWith("/") ? returnTo : fallback);

  /** Opens the shop for a customer (or the seller dashboard for a shop owner - same kind of login). */
  const startCustomer = async (auth, fallback = {}, home = "/") => {
    const profile = await readProfile(auth.idToken, auth.localId);
    const userData = withTokens(
      {
        uid: auth.localId,
        email: auth.email,
        phone: profile?.phone || fallback.phone || "",
        displayName: profile?.displayName || fallback.name || auth.displayName || auth.email,
        isAdmin: false,
      },
      auth,
    );
    await AsyncStorage.setItem("kadai_user", JSON.stringify(userData)); // the Admin login (kadai_admin) stays
    await writeProfile(auth.idToken, auth.localId, { uid: auth.localId, email: auth.email, lastLogin: new Date().toISOString() });
    goNext(home);
  };

  /** Shop owner -> Admin, staff -> Admin (if active), everyone else -> customer. Returns false if handled with an error. */
  const routeAfterAuth = async (auth) => {
    if (only && only !== "admin" && auth.email === ADMIN_EMAIL) throw new Error(wrongLink(only, "admin"));
    if (auth.email === ADMIN_EMAIL) {
      const adminData = withTokens({ email: auth.email, uid: auth.localId, displayName: "Admin", isAdmin: true }, auth);
      await AsyncStorage.setItem("kadai_admin", JSON.stringify(adminData)); // a shop login (kadai_user) stays
      const token = await registerForPushNotifications();
      if (token) await saveAdminPushToken(token);
      router.replace("/admin");
      return "done";
    }
    // Worker / office staff login (created by the owner in Admin -> Staff)
    const staff = await fetchMyStaffRecord(auth.localId, auth.idToken).catch(() => null);
    if (staff) {
      const riderOnly = isRiderOnly(staff.perms);
      const isRider = (staff.perms || []).includes("delivery");
      // which page this login belongs to: riders -> /rider-login, others -> /staff-login (staff with both may use either)
      if (only === "admin" || only === "shop" || (only === "rider" && !isRider) || (only === "staff" && riderOnly)) throw new Error(wrongLink(only, riderOnly ? "rider" : "staff"));
      if (!staff.active) throw new Error("Your staff login is turned off. Please contact the shop owner.");
      const staffData = withTokens(
        { email: auth.email, uid: auth.localId, displayName: staff.name, isAdmin: false, isStaff: true, role: staff.role, perms: staff.perms },
        auth,
      );
      // Delivery riders get their own saved login (kadai_rider), so it never logs out the Admin login.
      const asRider = only === "rider" || (!only && riderOnly);
      await AsyncStorage.setItem(asRider ? "kadai_rider" : "kadai_admin", JSON.stringify(staffData));
      router.replace(asRider ? "/delivery" : "/admin");
      return "done";
    }
    // A shop's team member (Manager / Billing, added by the shop owner in Shop -> My team) -> that shop's screen
    const member = await fetchMyMember(auth.localId, auth.idToken).catch(() => null);
    if (member?.shopId) {
      if (only && only !== "shop") throw new Error(wrongLink(only, "shop"));
      if (!member.active) throw new Error("Your login is turned off. Please contact your shop owner. உங்கள் உள்நுழைவு நிறுத்தப்பட்டுள்ளது. உங்கள் கடை உரிமையாளரைத் தொடர்பு கொள்ளவும்.");
      await startCustomer(auth, { name: member.name, phone: member.phone }, "/shop");
      return "done";
    }
    // Shop owner (login created by Kadai Veedhi in Admin -> Shops) -> seller dashboard
    const shop = await shopOfLogin(auth.localId, auth.idToken).catch(() => null);
    // (a shop that signed up itself and waits for approval - or was not approved - sees its status on /shop)
    if (shop?.status === "approved" || shop?.status === "blocked" || ((shop?.status === "pending" || shop?.status === "rejected") && (!only || only === "shop"))) {
      if (only && only !== "shop") throw new Error(wrongLink(only, "shop"));
      await startCustomer(auth, { name: shop.shopName }, "/shop");
      return "done";
    }
    // A rider who signed up and waits for the owner's approval
    if (only === "rider") {
      const req = await myRiderRequest(auth.localId, auth.idToken).catch(() => null);
      if (req?.status === "pending") throw new Error("Please wait - your rider request is waiting for Kadai Veedhi's approval. We will call you. உங்கள் கோரிக்கை ஒப்புதலுக்காகக் காத்திருக்கிறது. நாங்கள் உங்களை அழைப்போம்.");
      if (req?.status === "rejected") throw new Error("Please contact Kadai Veedhi - your rider request was not approved. உங்கள் கோரிக்கை ஏற்கப்படவில்லை. கடை வீதியைத் தொடர்பு கொள்ளவும்.");
    }
    if (only) throw new Error(only === "shop" ? "Please check - no shop is linked to this login. Use the mobile number Kadai Veedhi gave for your shop, or call us." : wrongLink(only, ""));
    return "customer";
  };

  const showError = (e) => {
    const m = String(e?.message || "");
    setError(m.startsWith("Please") || m.startsWith("Your staff") || m.startsWith("Your login") || m.startsWith("This page") ? m : authErrorText(e));
  };

  // New shop (-> /shop shows "Waiting for approval") or new rider (-> request sent, log in after approval)
  const handlePartnerSignup = async () => {
    setError("");
    setInfo("");
    setLoading(true);
    try {
      if (only === "shop") {
        const auth = await signUpShop({ shopName, shopType, ownerName: name, mobile, email, password, district, area });
        await startCustomer(auth, { name: name.trim(), phone: `+91${cleanMobile(mobile)}` }, "/shop");
        return;
      }
      await signUpRider({ name, mobile, email, password, area, vehicle });
      setIsLogin(true);
      setLoginId(cleanMobile(mobile) || mobile);
      setPassword("");
      setInfo("✅ Request sent! Kadai Veedhi will check and approve you, then you can log in here. கோரிக்கை அனுப்பப்பட்டது! ஒப்புதல் கிடைத்ததும் இங்கே உள்நுழையலாம்.");
    } catch (e) {
      showError(e);
    }
    setLoading(false);
  };

  const handleSignup = async () => {
    if (CAN_SIGN_UP.includes(only)) return handlePartnerSignup();
    setError("");
    setInfo("");
    const m = cleanMobile(mobile);
    if (!name.trim()) return setError("Please enter your name.");
    if (!m) return setError("Please enter a valid 10-digit mobile number.");
    if (!isEmail(email)) return setError("Please enter a valid email address.");
    if (password.length < 6) return setError("Password must be at least 6 characters.");
    setLoading(true);
    try {
      if (await emailForMobile(m)) throw new Error("MOBILE_TAKEN");
      const auth = await signUpEmail(email, password);
      try {
        await claimMobile(auth.idToken, auth.localId, m, email);
      } catch (e) {
        await deleteAccount(auth.idToken).catch(() => {}); // undo, so they can try again cleanly
        throw e;
      }
      await setDisplayName(auth.idToken, name.trim()).catch(() => {});
      const now = new Date().toISOString();
      await writeProfile(auth.idToken, auth.localId, {
        uid: auth.localId,
        displayName: name.trim(),
        phone: `+91${m}`,
        email: email.trim(),
        createdAt: now,
      });
      await startCustomer(auth, { phone: `+91${m}`, name: name.trim() });
      return;
    } catch (e) {
      showError(e);
    }
    setLoading(false);
  };

  const handleLogin = async () => {
    setError("");
    setInfo("");
    const id = loginId.trim();
    if (!id || !password) return setError("Please enter your mobile number (or email) and password.");
    setLoading(true);
    try {
      let mail = id;
      if (!isEmail(id)) {
        const m = cleanMobile(id);
        if (!m) throw new Error("Please enter a valid 10-digit mobile number or your email.");
        mail = await emailForMobile(m);
        if (!mail) throw new Error("NO_MOBILE");
      }
      const auth = await signInEmail(mail, password);
      if ((await routeAfterAuth(auth)) === "customer") await startCustomer(auth);
      return;
    } catch (e) {
      showError(e);
    }
    setLoading(false);
  };

  // "Continue with Google" (free). New Google customers are asked for their mobile number once.
  const handleGoogle = async () => {
    setError("");
    setInfo("");
    setLoading(true);
    try {
      const auth = await googleSignIn();
      if ((await routeAfterAuth(auth)) === "done") return;
      const profile = await readProfile(auth.idToken, auth.localId);
      if (!profile?.phone) {
        pending.current = { auth, name: auth.displayName || "" };
        setName(auth.displayName || "");
        setStep("phone");
        setLoading(false);
        return;
      }
      await startCustomer(auth);
      return;
    } catch (e) {
      const m = String(e?.code || e?.message || "");
      if (m.includes("popup-closed") || m.includes("cancelled-popup")) setError("");
      else if (m.includes("popup-blocked")) setError("Your browser blocked the Google window. Please allow pop-ups and try again.");
      else if (m.includes("operation-not-allowed")) setError("Google login is not switched on yet. Please use mobile / email and password.");
      else if (m.includes("unauthorized-domain")) setError("Google login is not allowed on this web address yet.");
      else if (m.includes("account-exists-with-different-credential")) setError("This email already has an account. Please login with your password.");
      else showError(e);
    }
    setLoading(false);
  };

  // Google customers: save their mobile number (needed for delivery and mobile login).
  const handleSavePhone = async (skip) => {
    setError("");
    const p = pending.current;
    if (!p) return setStep("form");
    if (skip) {
      setLoading(true);
      await startCustomer(p.auth, { name: p.name });
      return;
    }
    const m = cleanMobile(mobile);
    if (!m) return setError("Please enter a valid 10-digit mobile number.");
    setLoading(true);
    try {
      const owner = await emailForMobile(m);
      if (owner && owner !== (p.auth.email || "").toLowerCase()) throw new Error("MOBILE_TAKEN");
      if (!owner) await claimMobile(p.auth.idToken, p.auth.localId, m, p.auth.email);
      const nm = name.trim() || p.name;
      await writeProfile(p.auth.idToken, p.auth.localId, { uid: p.auth.localId, phone: `+91${m}`, displayName: nm, email: p.auth.email });
      await startCustomer(p.auth, { phone: `+91${m}`, name: nm });
      return;
    } catch (e) {
      showError(e);
    }
    setLoading(false);
  };

  // Firebase emails a password-reset link (free). Works with mobile number too.
  const handleForgotPassword = async () => {
    setError("");
    setInfo("");
    const id = loginId.trim();
    if (!id) return setError("Type your mobile number or email above, then tap \"Forgot password?\" again.");
    try {
      let mail = id;
      if (!isEmail(id)) {
        const m = cleanMobile(id);
        mail = m ? await emailForMobile(m) : null;
        if (!mail) return setError(authErrorText("NO_MOBILE"));
      }
      await sendPasswordReset(mail);
      const shown = isEmail(id) ? mail : mail.replace(/^(.{2}).*(@.*)$/, "$1•••$2");
      setInfo(`A password reset link has been sent to ${shown}. Check Inbox and Spam.`);
    } catch (e) {
      setError(authErrorText(e));
    }
  };

  const reset = () => { setStep("form"); setError(""); setInfo(""); pending.current = null; };
  const switchMode = (login) => { setIsLogin(login); setPassword(""); reset(); };

  const field = (label, props) => (
    <View style={styles.inputBox}>
      <Text style={styles.inputLabel}>{label}</Text>
      <TextInput style={styles.input} placeholderTextColor="#aaa" {...props} />
    </View>
  );

  const passwordField = (label, onSubmit) => (
    <View style={styles.inputBox}>
      <Text style={styles.inputLabel}>{label}</Text>
      <View style={styles.phoneRow}>
        <TextInput
          style={[styles.input, { flex: 1 }]}
          placeholder={isLogin ? "Enter your password" : "At least 6 characters"}
          placeholderTextColor="#aaa"
          value={password}
          onChangeText={setPassword}
          secureTextEntry={!showPw}
          autoComplete={isLogin ? "current-password" : "new-password"}
          onSubmitEditing={onSubmit}
        />
        <TouchableOpacity onPress={() => setShowPw(!showPw)} style={styles.eye}>
          <Text style={styles.eyeText}>{showPw ? "Hide" : "Show"}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );

  const mainButton = (label, onPress) => (
    <TouchableOpacity style={[styles.authBtn, loading && styles.authBtnDisabled]} onPress={onPress} disabled={loading}>
      <Text style={styles.authBtnText}>{loading ? "Please wait..." : label}</Text>
    </TouchableOpacity>
  );

  const link = (label, onPress, style) => (
    <TouchableOpacity onPress={onPress} hitSlop={6}>
      <Text style={[styles.linkText, style]}>{label}</Text>
    </TouchableOpacity>
  );

  let body;
  if (step === "phone") {
    body = (
      <>
        <View style={styles.verifyBox}>
          <Text style={{ fontSize: 36 }}>📱</Text>
          <Text style={styles.verifyTitle}>Add your mobile number</Text>
          <Text style={styles.verifyText}>We use it to call you about your delivery. You can also log in with it later.</Text>
        </View>
        {field("Full name", { placeholder: "Enter your name", value: name, onChangeText: setName, autoComplete: "name" })}
        <View style={styles.inputBox}>
          <Text style={styles.inputLabel}>Mobile number</Text>
          <View style={styles.phoneRow}>
            <Text style={styles.cc}>+91</Text>
            <TextInput
              style={[styles.input, styles.phoneInput]}
              placeholder="10-digit mobile number"
              placeholderTextColor="#aaa"
              value={mobile}
              onChangeText={(v) => setMobile(v.replace(/[^\d\s+]/g, ""))}
              keyboardType="phone-pad"
              autoComplete="tel-national"
              maxLength={14}
              onSubmitEditing={() => handleSavePhone(false)}
            />
          </View>
        </View>
        {mainButton("Save & continue", () => handleSavePhone(false))}
        {link("Skip for now", () => handleSavePhone(true), { alignSelf: "center", color: COLORS.muted })}
      </>
    );
  } else if (!isLogin && CAN_SIGN_UP.includes(only)) {
    const shopForm = only === "shop";
    body = (
      <>
        {shopForm ? field("Shop name / கடையின் பெயர்", { nativeID: "su-shop", placeholder: "e.g. Sri Murugan Stores", value: shopName, onChangeText: setShopName, maxLength: 60 }) : null}
        {shopForm ? (
          <View style={styles.inputBox} nativeID="su-type">
            <Text style={styles.inputLabel}>Shop type / கடை வகை</Text>
            <SignUpTypes value={shopType} onChange={setShopType} />
          </View>
        ) : null}
        {field(shopForm ? "Owner name / உரிமையாளர் பெயர்" : "Your name / உங்கள் பெயர்", { nativeID: "su-name", placeholder: "Enter the name", value: name, onChangeText: setName, autoComplete: "name", maxLength: 60 })}
        <View style={styles.inputBox}>
          <Text style={styles.inputLabel}>Mobile number / மொபைல் எண்</Text>
          <View style={styles.phoneRow}>
            <Text style={styles.cc}>+91</Text>
            <TextInput
              nativeID="su-mobile"
              style={[styles.input, styles.phoneInput]}
              placeholder="10-digit mobile number"
              placeholderTextColor="#aaa"
              value={mobile}
              onChangeText={(v) => setMobile(v.replace(/[^\d\s+]/g, ""))}
              keyboardType="phone-pad"
              autoComplete="tel-national"
              maxLength={14}
            />
          </View>
        </View>
        {field("Email (optional) / மின்னஞ்சல் (விருப்பம்)", { nativeID: "su-email", placeholder: "you@example.com", value: email, onChangeText: setEmail, keyboardType: "email-address", autoCapitalize: "none", autoComplete: "email" })}
        {field(shopForm ? "Shop area / town - கடையின் பகுதி / ஊர்" : "Area you can deliver in / நீங்கள் டெலிவரி செய்யும் பகுதி", { nativeID: "su-area", placeholder: "e.g. Pallipalayam", value: area, onChangeText: setArea })}
        {shopForm
          ? field("District / மாவட்டம்", { nativeID: "su-district", placeholder: "e.g. Erode", value: district, onChangeText: setDistrict })
          : field("Vehicle / வாகனம்", { nativeID: "su-vehicle", placeholder: "e.g. Bike, Scooter, Cycle", value: vehicle, onChangeText: setVehicle })}
        {passwordField("Create a password / கடவுச்சொல்", handleSignup)}
        <Text style={styles.hint}>
          {shopForm
            ? "Kadai Veedhi checks every new shop and approves it. Then you can add products and start selling. ஒவ்வொரு புதிய கடையையும் கடை வீதி சரிபார்த்து ஒப்புதல் தரும்."
            : "Kadai Veedhi checks every new rider and approves them. Then log in here with your mobile number and this password. ஒப்புதல் கிடைத்ததும் உங்கள் மொபைல் எண் மற்றும் இந்த கடவுச்சொல்லுடன் உள்நுழையவும்."}
        </Text>
        {mainButton(shopForm ? "Register my shop / கடையைப் பதிவு செய்" : "Send my request / கோரிக்கை அனுப்பு", handleSignup)}
      </>
    );
  } else if (!isLogin) {
    body = (
      <>
        {field("Full name", { placeholder: "Enter your name", value: name, onChangeText: setName, autoComplete: "name" })}
        <View style={styles.inputBox}>
          <Text style={styles.inputLabel}>Mobile number</Text>
          <View style={styles.phoneRow}>
            <Text style={styles.cc}>+91</Text>
            <TextInput
              style={[styles.input, styles.phoneInput]}
              placeholder="10-digit mobile number"
              placeholderTextColor="#aaa"
              value={mobile}
              onChangeText={(v) => setMobile(v.replace(/[^\d\s+]/g, ""))}
              keyboardType="phone-pad"
              autoComplete="tel-national"
              maxLength={14}
            />
          </View>
        </View>
        {field("Email", { placeholder: "you@example.com", value: email, onChangeText: setEmail, keyboardType: "email-address", autoCapitalize: "none", autoComplete: "email" })}
        {passwordField("Create a password", handleSignup)}
        <Text style={styles.hint}>You can log in with your mobile number or email and this password.</Text>
        {mainButton("Create account", handleSignup)}
      </>
    );
  } else {
    body = (
      <>
        {field("Mobile number or email", {
          placeholder: "10-digit mobile number or email",
          value: loginId,
          onChangeText: setLoginId,
          autoCapitalize: "none",
          autoComplete: "username",
        })}
        {passwordField("Password", handleLogin)}
        <TouchableOpacity onPress={handleForgotPassword} style={{ alignSelf: "flex-end" }}>
          <Text style={styles.forgotText}>Forgot password?</Text>
        </TouchableOpacity>
        {mainButton("Login", handleLogin)}
      </>
    );
  }

  const form = (
    <View style={[styles.formCard, isWide && styles.formCardWide]}>
      {!isWide && (
        <View style={styles.header}>
          <Image source={require("../assets/images/logo-full.png")} style={styles.logoFull} contentFit="contain" accessibilityLabel={STORE.name} />
        </View>
      )}

      <Text style={styles.formTitle} nativeID="login-title">{!isLogin && only === "shop" ? "🏪 New shop sign up" : !isLogin && only === "rider" ? "🛵 New rider sign up" : only === "admin" ? "🔐 Admin login" : only === "staff" ? "🧑‍💼 Staff login" : only === "rider" ? "🛵 Delivery rider login" : only === "shop" ? "🏪 Shop login" : isLogin ? "Welcome back" : "Create your account"}</Text>
      <Text style={styles.formSub}>
        {!isLogin && only === "shop"
          ? "Sell on Kadai Veedhi - fill in your shop details. கடை வீதியில் விற்க - உங்கள் கடை விவரங்களை நிரப்பவும்."
          : !isLogin && only === "rider"
            ? "Deliver for Kadai Veedhi - fill in your details. கடை வீதிக்கு டெலிவரி செய்ய - உங்கள் விவரங்களை நிரப்பவும்."
            : only === "admin"
          ? "For the Kadai Veedhi owner only."
          : only === "staff"
            ? "For Kadai Veedhi office staff - log in with the email (or mobile number) and password the owner gave you."
            : only === "rider"
              ? "For delivery riders - log in with your mobile number and password. டெலிவரி ரைடர்கள் - உங்கள் மொபைல் எண் மற்றும் கடவுச்சொல்லுடன் உள்நுழையவும்."
              : only === "shop"
            ? "Shop owners and their team - log in with the mobile number (or email) and password you were given. கடை உரிமையாளர்கள் மற்றும் அவர்கள் குழு - கொடுக்கப்பட்ட மொபைல் எண் மற்றும் கடவுச்சொல்லுடன் உள்நுழையவும்."
            : isLogin
              ? "Customers - log in with your mobile number or email."
              : "Sign up in a minute and start ordering."}
      </Text>

      {only && !CAN_SIGN_UP.includes(only) ? null : <View style={styles.toggleRow}>
        <TouchableOpacity nativeID="tab-login" style={[styles.toggleBtn, isLogin && styles.toggleActive]} onPress={() => switchMode(true)}>
          <Text style={[styles.toggleText, isLogin && styles.toggleTextActive]}>Login</Text>
        </TouchableOpacity>
        <TouchableOpacity nativeID="tab-signup" style={[styles.toggleBtn, !isLogin && styles.toggleActive]} onPress={() => switchMode(false)}>
          <Text style={[styles.toggleText, !isLogin && styles.toggleTextActive]}>Sign Up</Text>
        </TouchableOpacity>
      </View>}

      <View style={styles.form}>
        {info ? <Text style={styles.infoText}>{info}</Text> : null}
        {body}
        {error ? <Text style={styles.errorText}>{error}</Text> : null}
        {step === "form" && (isLogin || !only) ? (
          <>
            <View style={styles.orRow}>
              <View style={styles.orLine} />
              <Text style={styles.orText}>or</Text>
              <View style={styles.orLine} />
            </View>
            <TouchableOpacity style={[styles.googleBtn, loading && styles.authBtnDisabled]} onPress={handleGoogle} disabled={loading}>
              <Text style={styles.googleG}>G</Text>
              <Text style={styles.googleText}>Continue with Google</Text>
            </TouchableOpacity>
          </>
        ) : null}
        {step === "form" && (!only || CAN_SIGN_UP.includes(only)) ? (
          <TouchableOpacity onPress={() => switchMode(!isLogin)}>
            <Text style={styles.switchText}>{isLogin ? (only === "shop" ? "New shop? Sign up here" : only === "rider" ? "New rider? Sign up here" : "New here? Create an account") : "Already have an account? Login"}</Text>
          </TouchableOpacity>
        ) : null}
        <View style={styles.otherLogins} nativeID="other-logins">
          {/* shops and riders go to their own login page; Staff and Admin links are not shown (they use their own links) */}
          {[["shop", "🏪 Shop owner"], ["rider", "🛵 Delivery rider"]].map(([k, l]) =>
            only !== k ? <View key={k}>{link(l, () => router.replace(LINKS[k]), styles.otherLink)}</View> : null,
          )}
          {only ? link("🛒 Customer", () => router.replace("/signin"), styles.otherLink) : null}
        </View>
      </View>
    </View>
  );

  if (isWide) {
    return (
      <View style={styles.wide}>
        <View style={styles.brandPanel}>
          <View style={styles.logoRow}>
            <Image source={require("../assets/images/logo-mark.png")} style={[styles.logoMark, { backgroundColor: "#FCFAEE", marginBottom: 0 }]} contentFit="contain" />
            <Text style={[styles.appName, { color: "#fff", fontSize: 24 }]}>{STORE.name}</Text>
          </View>
          <View>
            <Text style={styles.brandTitle}>Groceries delivered to your doorstep.</Text>
            <Text style={styles.brandText}>Quality groceries and daily essentials, delivered in the slot you choose.</Text>
            <View style={{ marginTop: 28, gap: 14 }}>
              {PERKS.map((p) => (
                <View key={p.text} style={styles.perk}>
                  <Text style={styles.perkIcon}>{p.icon}</Text>
                  <Text style={styles.perkText}>{p.text}</Text>
                </View>
              ))}
            </View>
          </View>
          <Text style={styles.brandFoot}>🌾 🫘 🥜 🌶️ 🫙 🧼</Text>
        </View>
        <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.wideFormWrap}>
          <BackButton style={{ marginBottom: 16 }} />
          {form}
        </ScrollView>
      </View>
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={[styles.content, { paddingTop: insets.top + 16 }]}>
      <BackButton style={{ marginBottom: 20 }} />
      {form}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  otherLogins: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 16, marginTop: 14, paddingTop: 12, borderTopWidth: 1, borderTopColor: "#EEE" },
  otherLink: { color: COLORS.muted, fontSize: 13, fontWeight: "600" },
  container: { flex: 1, backgroundColor: COLORS.cream },
  content: { paddingHorizontal: 20, paddingBottom: 40 },
  header: { alignItems: "center", marginBottom: 28 },
  logoMark: { width: 60, height: 60, borderRadius: 18, backgroundColor: COLORS.green, alignItems: "center", justifyContent: "center", marginBottom: 12 },
  logoFull: { width: 190, height: 190, borderRadius: 24, marginBottom: 4 },
  appName: { fontSize: 30, fontWeight: "800", color: COLORS.green, letterSpacing: -0.5 },
  tagline: { fontSize: 14, color: COLORS.muted, marginTop: 2 },

  formCard: { width: "100%", maxWidth: 440, alignSelf: "center" },
  formCardWide: { backgroundColor: COLORS.white, borderRadius: 20, borderWidth: 1, borderColor: COLORS.border, padding: 36 },
  formTitle: { fontSize: 24, fontWeight: "800", color: COLORS.text },
  formSub: { fontSize: 14, color: COLORS.muted, marginTop: 4, marginBottom: 20 },

  toggleRow: { flexDirection: "row", backgroundColor: COLORS.cream, borderRadius: 12, padding: 4, marginBottom: 20, borderWidth: 1, borderColor: COLORS.border },
  toggleBtn: { flex: 1, paddingVertical: 10, borderRadius: 10, alignItems: "center" },
  toggleActive: { backgroundColor: COLORS.green },
  toggleText: { fontSize: 14, fontWeight: "700", color: COLORS.muted },
  toggleTextActive: { color: "#fff" },
  form: { gap: 14 },
  inputBox: { gap: 6 },
  inputLabel: { fontSize: 13, fontWeight: "700", color: COLORS.text },
  input: { backgroundColor: COLORS.white, borderRadius: 12, padding: 14, fontSize: 15, borderWidth: 1, borderColor: COLORS.border, color: COLORS.text },
  errorText: { fontSize: 13, color: COLORS.danger, textAlign: "center" },
  infoText: { fontSize: 13, color: COLORS.green, textAlign: "center", backgroundColor: COLORS.greenSoft, padding: 10, borderRadius: 10 },
  orRow: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 2 },
  orLine: { flex: 1, height: 1, backgroundColor: COLORS.border },
  orText: { color: COLORS.muted, fontSize: 13, fontWeight: "600" },
  googleBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10, backgroundColor: COLORS.white, borderWidth: 1, borderColor: "#D5D9D0", borderRadius: 12, paddingVertical: 14 },
  googleG: { fontSize: 18, fontWeight: "900", color: "#4285F4" },
  googleText: { fontSize: 15, fontWeight: "700", color: COLORS.text },
  verifyBox: { alignItems: "center", gap: 6, backgroundColor: COLORS.white, borderRadius: 14, borderWidth: 1, borderColor: COLORS.border, padding: 18 },
  verifyTitle: { fontSize: 18, fontWeight: "800", color: COLORS.text },
  verifyText: { fontSize: 14, color: COLORS.text, textAlign: "center", lineHeight: 20 },
  phoneRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  cc: { backgroundColor: COLORS.white, borderWidth: 1, borderColor: COLORS.border, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 14, fontSize: 15, fontWeight: "700", color: COLORS.text },
  phoneInput: { flex: 1, fontSize: 17, letterSpacing: 1 },
  codeInput: { fontSize: 24, letterSpacing: 10, textAlign: "center", fontWeight: "800" },
  eye: { paddingHorizontal: 12, paddingVertical: 14, borderRadius: 12, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.white },
  eyeText: { fontSize: 13, fontWeight: "700", color: COLORS.muted },
  hint: { fontSize: 12, color: COLORS.muted, textAlign: "center" },
  linkRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  linkText: { fontSize: 14, color: COLORS.terracotta, fontWeight: "700", paddingVertical: 4 },
  muted: { fontSize: 13, color: COLORS.muted },
  staffLink: { alignSelf: "center", color: COLORS.muted, fontSize: 12, fontWeight: "600", textDecorationLine: "underline", marginTop: 4 },
  forgotText: { fontSize: 13, color: COLORS.terracotta, fontWeight: "700", marginTop: -4 },
  authBtn: { backgroundColor: COLORS.terracotta, borderRadius: 12, padding: 16, alignItems: "center", marginTop: 6 },
  authBtnDisabled: { opacity: 0.6 },
  authBtnText: { color: "#fff", fontSize: 16, fontWeight: "800" },
  switchText: { textAlign: "center", fontSize: 13, color: COLORS.muted, marginTop: 6 },

  wide: { flex: 1, flexDirection: "row", backgroundColor: COLORS.cream },
  brandPanel: { width: "44%", maxWidth: 620, backgroundColor: COLORS.green, padding: 56, justifyContent: "space-between" },
  logoRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  brandTitle: { color: "#fff", fontSize: 40, fontWeight: "800", letterSpacing: -0.8, lineHeight: 48 },
  brandText: { color: "#C9D4C4", fontSize: 17, marginTop: 14, lineHeight: 26 },
  perk: { flexDirection: "row", alignItems: "center", gap: 12 },
  perkIcon: { fontSize: 22 },
  perkText: { color: "#fff", fontSize: 16, fontWeight: "600" },
  brandFoot: { fontSize: 30, letterSpacing: 8, opacity: 0.9 },
  wideFormWrap: { flexGrow: 1, alignItems: "center", justifyContent: "center", padding: 40 },
});
