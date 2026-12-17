import AsyncStorage from "@react-native-async-storage/async-storage";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import Seo from "../components/store/Seo";
import StorePage from "../components/store/StorePage";
import { useLoggedIn } from "../components/store/LoginGate";
import { COLORS } from "../constants/store";
import { showAlert } from "../lib/alert";
import { pickPhotoWeb } from "../lib/customImages";
import { useLang } from "../lib/i18n";
import { canRecord, sendListOrder, startRecording } from "../lib/listOrders";
import { useStoreSettings } from "../lib/storeSettings";

/** /send-list - order by a photo of your handwritten list, a voice note, or by typing it. The shop builds the cart. */
export default function SendListScreen() {
  const router = useRouter();
  const { t } = useLang();
  const s = useStoreSettings();
  const loggedIn = useLoggedIn();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [note, setNote] = useState("");
  const [photo, setPhoto] = useState("");
  const [voice, setVoice] = useState("");
  const [rec, setRec] = useState(null);
  const [secs, setSecs] = useState(0);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const timer = useRef(null);
  const [recordOk, setRecordOk] = useState(false);
  // speak the list -> typed for you (phone's own speech-to-text, free; Chrome / Edge / Android)
  const [speechOk, setSpeechOk] = useState(false);
  const [listening, setListening] = useState(false);
  const [speakLang, setSpeakLang] = useState("ta-IN");
  const recog = useRef(null);

  useEffect(() => {
    setRecordOk(canRecord());
    setSpeechOk(typeof window !== "undefined" && !!(window.SpeechRecognition || window.webkitSpeechRecognition));
    AsyncStorage.getItem("kadai_user").then((raw) => {
      try {
        const u = JSON.parse(raw || "{}");
        setName((n) => n || (u.displayName && !u.displayName.includes("@") ? u.displayName : ""));
        setPhone((p) => p || String(u.phone || "").replace(/^\+91/, ""));
      } catch {}
    });
  }, []);

  const takePhoto = async () => {
    try {
      const data = await pickPhotoWeb(1100, 0.6, false); // readable but small
      if (data) setPhoto(data);
    } catch (e) {
      showAlert(t("Could not add the photo"), e.message);
    }
  };
  const record = async () => {
    if (rec) {
      clearInterval(timer.current);
      const data = await rec.stop();
      setRec(null);
      setVoice(data);
      return;
    }
    try {
      const r = await startRecording(60);
      setRec(r);
      setSecs(0);
      timer.current = setInterval(() => setSecs((x) => x + 1), 1000);
      r.done.then((data) => {
        clearInterval(timer.current);
        setRec(null);
        setVoice(data);
      });
    } catch {
      showAlert(t("Microphone"), t("Please allow the microphone to record a voice note."));
    }
  };
  const speak = () => {
    if (listening) {
      recog.current?.stop();
      return;
    }
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    const r = new SR();
    r.lang = speakLang;
    r.continuous = true;
    r.interimResults = false;
    r.onresult = (e) => {
      const said = [...e.results].slice(e.resultIndex).filter((x) => x.isFinal).map((x) => x[0].transcript.trim()).filter(Boolean).join("\n");
      if (said) setNote((n) => (n.trim() ? `${n.trim()}\n${said}` : said));
    };
    r.onerror = (e) => {
      if (e.error === "not-allowed" || e.error === "service-not-allowed") showAlert(t("Microphone"), t("Please allow the microphone to record a voice note."));
    };
    r.onend = () => setListening(false);
    recog.current = r;
    try {
      r.start();
      setListening(true);
    } catch {
      setListening(false);
    }
  };
  const send = async () => {
    if (!name.trim() || !/^[6-9]\d{9}$/.test(phone.replace(/\D/g, "").slice(-10))) return showAlert(t("Please fill these"), t("Your name and 10-digit mobile number."));
    setBusy(true);
    try {
      await sendListOrder({ name, phone, note, photo, voice });
      setSent(true);
    } catch (e) {
      showAlert(t("Could not send"), e.message);
    } finally {
      setBusy(false);
    }
  };

  const wa = String(s.whatsapp || "").replace(/\D/g, "");
  let body;
  if (loggedIn === false)
    body = (
      <View style={styles.card}>
        <Text style={styles.text}>{t("Please log in to send your list.")}</Text>
        <Pressable style={styles.btn} onPress={() => router.push({ pathname: "/login-screen", params: { returnTo: "/send-list" } })}>
          <Text style={styles.btnText}>{t("Log in / Sign up")}</Text>
        </Pressable>
      </View>
    );
  else if (sent)
    body = (
      <View style={[styles.card, { alignItems: "center" }]} nativeID="list-sent">
        <Text style={{ fontSize: 44 }}>✅</Text>
        <Text style={styles.h2}>{t("List sent!")}</Text>
        <Text style={styles.text}>{t("We will make your cart from the list and send it to you. You will see it in My orders (and get a notification) - then check it and place the order.")}</Text>
        <Pressable style={styles.btn} onPress={() => router.push("/login")}>
          <Text style={styles.btnText}>{t("Go to My orders")}</Text>
        </Pressable>
      </View>
    );
  else
    body = (
      <View style={styles.card}>
        <Text style={styles.label}>1. {t("Photo of your handwritten list")}</Text>
        {photo ? <Image source={{ uri: photo }} style={styles.photo} contentFit="contain" /> : null}
        <Pressable nativeID="list-photo" onPress={takePhoto} style={styles.choice}>
          <Text style={styles.choiceText}>📷 {photo ? t("Change photo") : t("Take / choose a photo")}</Text>
        </Pressable>

        <Text style={styles.label}>2. {t("Or say it - voice note (Tamil or English, up to 1 minute)")}</Text>
        {recordOk ? (
          <Pressable nativeID="list-voice" onPress={record} style={[styles.choice, rec && styles.recording]}>
            <Text style={[styles.choiceText, rec && { color: "#fff" }]}>{rec ? `⏹ ${t("Stop")} (${secs}s)` : voice ? `🎤 ${t("Record again")}` : `🎤 ${t("Record voice note")}`}</Text>
          </Pressable>
        ) : (
          <Text style={styles.small}>{t("Voice notes need Chrome or Edge. You can also send a voice note on WhatsApp.")}</Text>
        )}
        {voice && !rec ? <audio src={voice} controls style={{ width: "100%" }} /> : null}

        <Text style={styles.label}>3. {t("Or type your list")}</Text>
        {speechOk ? (
          <View style={[styles.row, { alignItems: "center" }]}>
            <Pressable nativeID="list-speak" onPress={speak} style={[styles.choice, { flex: 1, minWidth: 200 }, listening && styles.recording]}>
              <Text style={[styles.choiceText, listening && { color: "#fff" }]}>{listening ? `⏹ ${t("Stop")} - ${t("listening...")}` : `🗣️ ${t("Speak - we type it for you")}`}</Text>
            </Pressable>
            {[
              ["ta-IN", "தமிழ்"],
              ["en-IN", "English"],
            ].map(([k, l]) => (
              <Pressable key={k} onPress={() => setSpeakLang(k)} disabled={listening} style={[styles.langChip, speakLang === k && styles.langChipOn]}>
                <Text style={[styles.langChipText, speakLang === k && { color: "#fff" }]}>{l}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
        <TextInput nativeID="list-note" value={note} onChangeText={setNote} placeholder={t("e.g. Ponni rice 5 kg, toor dal 1 kg, sunflower oil 1 L")} placeholderTextColor="#9AA096" multiline style={[styles.input, { minHeight: 80, textAlignVertical: "top" }]} />

        <View style={styles.row}>
          <TextInput value={name} onChangeText={setName} placeholder={t("Your name")} placeholderTextColor="#9AA096" style={[styles.input, { flex: 1, minWidth: 140 }]} />
          <TextInput value={phone} onChangeText={(v) => setPhone(v.replace(/\D/g, ""))} placeholder={t("Mobile number")} keyboardType="phone-pad" maxLength={10} placeholderTextColor="#9AA096" style={[styles.input, { flex: 1, minWidth: 140 }]} />
        </View>
        <Pressable nativeID="list-send" onPress={send} disabled={busy || !!rec} style={[styles.btn, (busy || rec) && { opacity: 0.6 }]}>
          {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnText}>📤 {t("Send my list")}</Text>}
        </Pressable>
        {wa ? (
          <Pressable onPress={() => Linking.openURL(`https://api.whatsapp.com/send?phone=${wa}&text=${encodeURIComponent(t("Hi Kadai Veedhi, here is my list:"))}`)}>
            <Text style={styles.link}>💬 {t("Or send your list / voice note on WhatsApp")}</Text>
          </Pressable>
        ) : null}
      </View>
    );

  return (
    <StorePage>
      <Seo title="Send your list" path="/send-list" description="Send a photo of your handwritten grocery list or a voice note - Kadai Veedhi makes the cart for you." />
      <View style={styles.wrap}>
        <Text style={styles.title}>📝 {t("Send your list")}</Text>
        <Text style={styles.sub}>{t("Send a photo of your handwritten list or a voice note. We make the cart for you - you just check it and order.")}</Text>
        {body}
      </View>
    </StorePage>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingVertical: 12, gap: 12, maxWidth: 620, width: "100%", alignSelf: "center" },
  title: { fontSize: 24, fontWeight: "800", color: COLORS.text },
  sub: { color: COLORS.muted, lineHeight: 20 },
  card: { backgroundColor: COLORS.white, borderRadius: 16, borderWidth: 1, borderColor: COLORS.border, padding: 16, gap: 10 },
  h2: { fontSize: 20, fontWeight: "800", color: COLORS.text },
  text: { color: COLORS.text, lineHeight: 21, textAlign: "center" },
  label: { fontWeight: "800", color: COLORS.text, marginTop: 4 },
  small: { color: COLORS.muted, fontSize: 12 },
  photo: { width: "100%", height: 260, borderRadius: 10, backgroundColor: "#f5f5f5" },
  choice: { borderWidth: 1.5, borderColor: COLORS.green, borderRadius: 12, paddingVertical: 12, alignItems: "center", backgroundColor: "#F6FAF3" },
  recording: { backgroundColor: "#C62828", borderColor: "#C62828" },
  choiceText: { color: COLORS.green, fontWeight: "800", fontSize: 15 },
  input: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, color: COLORS.text, backgroundColor: "#FFFDF8" },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  btn: { backgroundColor: COLORS.terracotta, borderRadius: 12, paddingVertical: 13, alignItems: "center", marginTop: 4 },
  btnText: { color: "#fff", fontWeight: "800", fontSize: 16 },
  langChip: { borderWidth: 1, borderColor: COLORS.green, borderRadius: 18, paddingHorizontal: 12, paddingVertical: 8 },
  langChipOn: { backgroundColor: COLORS.green },
  langChipText: { color: COLORS.green, fontWeight: "700" },
  link: { color: COLORS.green, fontWeight: "700", textAlign: "center", marginTop: 4 },
});
