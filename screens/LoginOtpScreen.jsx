// SAVED FOR LATER: mobile + SMS OTP login (needs the Firebase Blaze plan + Phone sign-in).
// To use it: copy this file over app/login-screen.jsx. Paths below already match app/.
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import {
  Platform,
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
import { addPassword, cleanMobile, confirmOtp, endPhoneAuth, fetchProfile, passwordLogin, phoneAuthError, saveProfile, sendOtp } from "../lib/phoneAuth";
import { FIREBASE_API_KEY, withTokens } from "../lib/session";
import { fetchMyStaffRecord } from "../lib/staff";
import BackButton from "../components/store/BackButton";

// Only decides which screen to open after login. Real admin access is enforced by
// Firestore security rules (firestore.rules), not by this check.
const ADMIN_EMAIL = "kadaiveedhi.admin@gmail.com";

const PERKS = [
  { icon: "🚚", text: "Delivered in 2 hours" },
  { icon: "🕘", text: "Pick a slot from 9 AM to 9 PM" },
  { icon: "🌿", text: "Millets, nuts, masala & household needs" },
];

export default function LoginScreen() {
  const router = useRouter();
  // e.g. /login-screen?returnTo=/checkout - where to go back to after logging in
  const { returnTo, reason } = useLocalSearchParams();
  const insets = useSafeAreaInsets();
  const { isWide } = useStoreLayout();
  const [isLogin, setIsLogin] = useState(true);
  // Login ways: "otp" (mobile + SMS code), "password" (mobile + password), "email" (staff / older email accounts)
  const [way, setWay] = useState("otp");
  // "form" -> "code" (enter OTP) -> "finish" (new number on the Login tab: add name + password)
  const [step, setStep] = useState("form");
  const [name, setName] = useState("");
  const [mobile, setMobile] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [code, setCode] = useState("");
  const [resendIn, setResendIn] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  // e.g. sent here by "Add to cart" while not logged in
  const [info, setInfo] = useState(reason === "cart" ? "Please log in or sign up to add items to your cart." : "");
  const confirmation = useRef(null);
  const verified = useRef(null); // result of a checked OTP (used by the "finish" step)

  useEffect(() => {
    if (resendIn <= 0) return undefined;
    const id = setTimeout(() => setResendIn((v) => v - 1), 1000);
    return () => clearTimeout(id);
  }, [resendIn]);

  const goNext = () => router.replace(typeof returnTo === "string" && returnTo.startsWith("/") ? returnTo : "/");

  /** Stores the customer session (same format as before, plus phone). */
  const startCustomerSession = async (uid, tokens, extra) => {
    const userData = withTokens({ uid, isAdmin: false, ...extra }, tokens);
    await AsyncStorage.removeItem("kadai_admin");
    await AsyncStorage.setItem("kadai_user", JSON.stringify(userData));
  };

  /** After login: use the saved name/email from the profile and record the login time. */
  const finishExisting = async (uid, tokens, m) => {
    await startCustomerSession(uid, tokens, { phone: `+91${m}`, email: "", displayName: `+91 ${m}` });
    const profile = await fetchProfile(uid);
    if (profile) {
      await startCustomerSession(uid, tokens, {
        phone: `+91${m}`,
        email: profile.email || "",
        displayName: profile.displayName || `+91 ${m}`,
      });
    }
    await saveProfile(uid, { uid, phone: `+91${m}`, phoneVerified: true, lastLogin: new Date().toISOString() });
    await endPhoneAuth();
    goNext();
  };

  /** New account: add the backup password, save the profile, open the shop. */
  const finishNew = async (r, m, nm, em, pw) => {
    let tokens = r.tokens;
    try {
      tokens = await addPassword(r.user, m, pw);
    } catch {
      // Account still works with OTP; password can be set later in Account.
    }
    await startCustomerSession(r.user.uid, tokens, { phone: `+91${m}`, email: em, displayName: nm });
    const now = new Date().toISOString();
    await saveProfile(r.user.uid, {
      uid: r.user.uid,
      phone: `+91${m}`,
      phoneVerified: true,
      displayName: nm,
      email: em,
      emailVerified: false,
      createdAt: now,
      lastLogin: now,
    });
    await endPhoneAuth();
    goNext();
  };

  const checkSignupFields = () => {
    if (!name.trim()) return "Please enter your name.";
    if (!cleanMobile(mobile)) return "Please enter a valid 10-digit mobile number.";
    if (email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return "Please check your email address (or leave it empty).";
    if (password.length < 6) return "Password must be at least 6 characters.";
    return "";
  };

  const handleSendOtp = async () => {
    setError("");
    setInfo("");
    const m = cleanMobile(mobile);
    const problem = isLogin ? (m ? "" : "Please enter a valid 10-digit mobile number.") : checkSignupFields();
    if (problem) return setError(problem);
    if (Platform.OS !== "web") return setError("OTP works on the website for now. Please use password login.");
    setLoading(true);
    try {
      confirmation.current = await sendOtp(m, "recaptcha-box");
      setStep("code");
      setCode("");
      setResendIn(30);
      setInfo(`OTP sent to +91 ${m.slice(0, 5)} ${m.slice(5)}`);
    } catch (e) {
      setError(phoneAuthError(e));
    }
    setLoading(false);
  };

  const handleVerify = async () => {
    setError("");
    if (!/^\d{6}$/.test(code.trim())) return setError("Please enter the 6-digit OTP from the SMS.");
    const m = cleanMobile(mobile);
    setLoading(true);
    try {
      const r = await confirmOtp(confirmation.current, code);
      const isFresh = r.isNew || !r.hasPassword;
      if (isFresh && !isLogin) {
        await finishNew(r, m, name.trim(), email.trim(), password);
        return;
      }
      if (isFresh) {
        // New number on the Login tab: OTP is verified, just ask for name + password.
        verified.current = r;
        setStep("finish");
        setInfo("Mobile verified ✓ This number is new here - add your name and a password to finish.");
        setLoading(false);
        return;
      }
      if (!isLogin) setInfo("This mobile number already has an account - logging you in.");
      await finishExisting(r.user.uid, r.tokens, m);
      return;
    } catch (e) {
      setError(phoneAuthError(e));
    }
    setLoading(false);
  };

  const handleFinish = async () => {
    setError("");
    if (!name.trim()) return setError("Please enter your name.");
    if (email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setError("Please check your email address (or leave it empty).");
    if (password.length < 6) return setError("Password must be at least 6 characters.");
    setLoading(true);
    try {
      await finishNew(verified.current, cleanMobile(mobile), name.trim(), email.trim(), password);
      return;
    } catch (e) {
      setError(phoneAuthError(e));
    }
    setLoading(false);
  };

  const handlePasswordLogin = async () => {
    setError("");
    setInfo("");
    const m = cleanMobile(mobile);
    if (!m) return setError("Please enter a valid 10-digit mobile number.");
    if (!password) return setError("Please enter your password.");
    setLoading(true);
    try {
      const data = await passwordLogin(m, password);
      await finishExisting(data.localId, data, m);
      return;
    } catch (e) {
      setError(phoneAuthError(e));
    }
    setLoading(false);
  };

  // Email + password: shop owner, staff, and customers who signed up with email earlier.
  const handleEmailLogin = async () => {
    if (!email || !password) { setError("Please fill in all fields"); return; }
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${FIREBASE_API_KEY}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), password, returnSecureToken: true }),
      });
      const data = await res.json();

      if (data.error) {
        const msg = data.error.message || "";
        if (msg.includes("INVALID_LOGIN_CREDENTIALS") || msg.includes("INVALID_PASSWORD")) setError("Wrong email or password!");
        else if (msg.includes("INVALID_EMAIL")) setError("Invalid email address!");
        else if (msg.includes("TOO_MANY_ATTEMPTS")) setError("Too many tries. Please wait a few minutes.");
        else setError(msg || "Something went wrong.");
        setLoading(false);
        return;
      }

      if (data.email === ADMIN_EMAIL) {
        const adminData = withTokens({ email: data.email, uid: data.localId, displayName: "Admin", isAdmin: true }, data);
        await AsyncStorage.removeItem("kadai_user");
        await AsyncStorage.setItem("kadai_admin", JSON.stringify(adminData));
        const token = await registerForPushNotifications();
        if (token) await saveAdminPushToken(token);
        router.replace("/admin");
        return;
      }

      // Worker / office staff login (created by the owner in Admin -> Staff)
      const staff = await fetchMyStaffRecord(data.localId, data.idToken).catch(() => null);
      if (staff) {
        if (!staff.active) {
          setError("Your staff login is turned off. Please contact the shop owner.");
          setLoading(false);
          return;
        }
        const staffData = withTokens(
          { email: data.email, uid: data.localId, displayName: staff.name, isAdmin: false, isStaff: true, role: staff.role, perms: staff.perms },
          data,
        );
        await AsyncStorage.removeItem("kadai_user");
        await AsyncStorage.setItem("kadai_admin", JSON.stringify(staffData));
        router.replace("/admin");
        return;
      }

      await startCustomerSession(data.localId, data, { email: data.email, displayName: data.displayName || data.email });
      const profile = await fetchProfile(data.localId);
      if (profile?.displayName || profile?.phone) {
        await startCustomerSession(data.localId, data, { email: data.email, phone: profile.phone || "", displayName: profile.displayName || data.email });
      }
      await saveProfile(data.localId, { uid: data.localId, email: data.email, lastLogin: new Date().toISOString() });
      goNext();
      return;
    } catch {
      setError("Something went wrong. Try again.");
    }
    setLoading(false);
  };

  const reset = () => { setStep("form"); setCode(""); setError(""); setInfo(""); verified.current = null; };
  const switchMode = (login) => { setIsLogin(login); setWay("otp"); reset(); };
  const switchWay = (w) => { setWay(w); reset(); };

  // Firebase emails a password-reset link (email accounts only).
  const handleForgotPassword = async () => {
    setError("");
    setInfo("");
    if (!email.trim()) { setError("Type your email above, then tap \"Forgot password?\" again."); return; }
    try {
      const res = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:sendOobCode?key=${FIREBASE_API_KEY}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestType: "PASSWORD_RESET", email: email.trim() }),
      });
      const data = await res.json();
      if (data.error) {
        const msg = data.error.message || "";
        if (msg.includes("INVALID_EMAIL")) setError("Invalid email address!");
        else if (msg.includes("TOO_MANY_ATTEMPTS")) setError("Too many tries. Please wait a few minutes.");
        else setError("Could not send the reset email. Try again.");
        return;
      }
      setInfo(`If ${email.trim()} has an account, a password reset link has been sent. Check your inbox and spam folder.`);
    } catch {
      setError("Something went wrong. Try again.");
    }
  };

  const field = (label, props) => (
    <View style={styles.inputBox}>
      <Text style={styles.inputLabel}>{label}</Text>
      <TextInput style={styles.input} placeholderTextColor="#aaa" {...props} />
    </View>
  );

  const mobileField = (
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
          editable={step === "form"}
        />
      </View>
    </View>
  );

  const passwordField = (label, onSubmit) => (
    <View style={styles.inputBox}>
      <Text style={styles.inputLabel}>{label}</Text>
      <View style={styles.phoneRow}>
        <TextInput
          style={[styles.input, { flex: 1 }]}
          placeholder={isLogin && way !== "otp" ? "Enter your password" : "At least 6 characters"}
          placeholderTextColor="#aaa"
          value={password}
          onChangeText={setPassword}
          secureTextEntry={!showPw}
          autoComplete={isLogin && step === "form" ? "current-password" : "new-password"}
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
  if (step === "code") {
    body = (
      <>
        {mobileField}
        {field("Enter OTP", {
          placeholder: "6-digit code",
          value: code,
          onChangeText: (v) => setCode(v.replace(/\D/g, "").slice(0, 6)),
          keyboardType: "number-pad",
          autoComplete: "one-time-code",
          textContentType: "oneTimeCode",
          maxLength: 6,
          autoFocus: true,
          style: [styles.input, styles.codeInput],
          onSubmitEditing: handleVerify,
        })}
        {mainButton(isLogin ? "Verify & login" : "Verify & create account", handleVerify)}
        <View style={styles.linkRow}>
          {link("✏️ Change number", reset)}
          {resendIn > 0 ? <Text style={styles.muted}>Resend OTP in {resendIn}s</Text> : link("🔁 Resend OTP", handleSendOtp)}
        </View>
      </>
    );
  } else if (step === "finish") {
    body = (
      <>
        {mobileField}
        {field("Full name", { placeholder: "Enter your name", value: name, onChangeText: setName, autoComplete: "name" })}
        {field("Email (optional)", { placeholder: "you@example.com", value: email, onChangeText: setEmail, keyboardType: "email-address", autoCapitalize: "none", autoComplete: "email" })}
        {passwordField("Create a password", handleFinish)}
        {mainButton("Finish & start shopping", handleFinish)}
      </>
    );
  } else if (!isLogin) {
    body = (
      <>
        {field("Full name", { placeholder: "Enter your name", value: name, onChangeText: setName, autoComplete: "name" })}
        {mobileField}
        {field("Email (optional)", { placeholder: "you@example.com", value: email, onChangeText: setEmail, keyboardType: "email-address", autoCapitalize: "none", autoComplete: "email" })}
        {passwordField("Create a password", handleSendOtp)}
        <Text style={styles.hint}>{"We'll send a 6-digit OTP by SMS to verify your mobile number."}</Text>
        {mainButton("Send OTP", handleSendOtp)}
      </>
    );
  } else if (way === "otp") {
    body = (
      <>
        {mobileField}
        {mainButton("Send OTP", handleSendOtp)}
        {link("Login with password instead", () => switchWay("password"), { alignSelf: "center" })}
      </>
    );
  } else if (way === "password") {
    body = (
      <>
        {mobileField}
        {passwordField("Password", handlePasswordLogin)}
        <TouchableOpacity onPress={() => { switchWay("otp"); setInfo("Forgot your password? Login with OTP, then set a new password in Account."); }} style={{ alignSelf: "flex-end" }}>
          <Text style={styles.forgotText}>Forgot password?</Text>
        </TouchableOpacity>
        {mainButton("Login", handlePasswordLogin)}
        {link("Login with OTP instead", () => switchWay("otp"), { alignSelf: "center" })}
      </>
    );
  } else {
    body = (
      <>
        {field("Email", { placeholder: "Enter your email", value: email, onChangeText: setEmail, keyboardType: "email-address", autoCapitalize: "none", autoComplete: "email" })}
        {passwordField("Password", handleEmailLogin)}
        <TouchableOpacity onPress={handleForgotPassword} style={{ alignSelf: "flex-end" }}>
          <Text style={styles.forgotText}>Forgot password?</Text>
        </TouchableOpacity>
        {mainButton("Login", handleEmailLogin)}
        {link("← Back to mobile login", () => switchWay("otp"), { alignSelf: "center" })}
      </>
    );
  }

  const form = (
    <View style={[styles.formCard, isWide && styles.formCardWide]}>
      {!isWide && (
        <View style={styles.header}>
          <View style={styles.logoMark}><Text style={{ fontSize: 30 }}>🛒</Text></View>
          <Text style={styles.appName}>{STORE.name}</Text>
          <Text style={styles.tagline}>{STORE.tagline}</Text>
        </View>
      )}

      <Text style={styles.formTitle}>{isLogin ? "Welcome back" : "Create your account"}</Text>
      <Text style={styles.formSub}>
        {isLogin ? (way === "email" ? "Staff and email accounts login here." : "Login with your mobile number.") : "Sign up with your mobile number - it takes a minute."}
      </Text>

      <View style={styles.toggleRow}>
        <TouchableOpacity style={[styles.toggleBtn, isLogin && styles.toggleActive]} onPress={() => switchMode(true)}>
          <Text style={[styles.toggleText, isLogin && styles.toggleTextActive]}>Login</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.toggleBtn, !isLogin && styles.toggleActive]} onPress={() => switchMode(false)}>
          <Text style={[styles.toggleText, !isLogin && styles.toggleTextActive]}>Sign Up</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.form}>
        {info ? <Text style={styles.infoText}>{info}</Text> : null}
        {body}
        {error ? <Text style={styles.errorText}>{error}</Text> : null}
        {step === "form" ? (
          <TouchableOpacity onPress={() => switchMode(!isLogin)}>
            <Text style={styles.switchText}>{isLogin ? "New here? Sign up with your mobile" : "Already have an account? Login"}</Text>
          </TouchableOpacity>
        ) : null}
        {isLogin && step === "form" && way !== "email" ? link("Staff / email account login", () => switchWay("email"), styles.staffLink) : null}
      </View>
      {/* invisible security check used by Firebase before sending an OTP */}
      <View nativeID="recaptcha-box" />
    </View>
  );

  if (isWide) {
    return (
      <View style={styles.wide}>
        <View style={styles.brandPanel}>
          <View style={styles.logoRow}>
            <View style={[styles.logoMark, { backgroundColor: "rgba(255,255,255,0.12)" }]}><Text style={{ fontSize: 26 }}>🛒</Text></View>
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
  container: { flex: 1, backgroundColor: COLORS.cream },
  content: { paddingHorizontal: 20, paddingBottom: 40 },
  header: { alignItems: "center", marginBottom: 28 },
  logoMark: { width: 60, height: 60, borderRadius: 18, backgroundColor: COLORS.green, alignItems: "center", justifyContent: "center", marginBottom: 12 },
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
