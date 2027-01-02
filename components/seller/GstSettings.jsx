import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { COLORS } from "../../constants/store";
import { showAlert } from "../../lib/alert";
import { gstModeOf, gstToConfirm, validGstin } from "../../lib/gstMode";
import { useLang } from "../../lib/i18n";
import { fetchGstLog, saveGst } from "../../lib/shops";
import GstSample from "./GstSample";

const when = (at) => new Date(at).toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });

/**
 * "My shop has GST": on / off, for the shop admin (Shop settings) and the Super Admin (Admin -> Shops -> Edit).
 * It saves by itself, not with the other settings. canEdit = false (the shop's team): only shows the state.
 */
export default function GstSettings({ shop, onSaved, canEdit, by = "shop" }) {
  const { t } = useLang();
  const on = gstModeOf(shop) === "regular";
  const confirm = canEdit && gstToConfirm(shop); // a GSTIN from before this box: checked once
  const [form, setForm] = useState(false); // typing the GSTIN, to turn on or to change the number
  const [gstin, setGstin] = useState("");
  const [type, setType] = useState("");
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState(null);
  const [sample, setSample] = useState(false);

  const start = () => {
    setGstin(shop.gstin || "");
    setType(on ? "regular" : "");
    setSample(false);
    setForm(true);
  };
  const store = async (next) => {
    setBusy(true);
    try {
      const saved = await saveGst(shop.id, next, by);
      setForm(false);
      setSample(false);
      setLog(null);
      onSaved({ ...shop, ...saved });
      const text = confirm && next.gstMode === "regular" && next.gstin === shop.gstin ? "Your GST is confirmed." : next.gstMode === "off" ? "GST is off. New bills have no GST." : on ? "Your new GSTIN is saved." : "GST is on. Next: open My products and give each product its GST rate.";
      showAlert(t("Saved"), t(text));
    } catch (e) {
      showAlert(t("Could not save"), e.message);
    } finally {
      setBusy(false);
    }
  };
  const ask = (title, text, label, next) =>
    showAlert(title, text, [
      { text: t("Cancel"), style: "cancel" },
      { text: label, onPress: () => store(next) },
    ]);
  const turnOn = () => {
    const no = gstin.trim();
    if (!validGstin(no)) return showAlert(t("Check the GSTIN"), t("This GSTIN is not correct. It has 15 letters and numbers, like 33ABCDE1234F1Z5."));
    if (type !== "regular") return showAlert(t("Choose your GST type"), t("It is written on your GST certificate."));
    const label = t(on ? "Save the new GSTIN" : "Turn on GST");
    ask(`${label}?`, t("GSTIN {no}. Please check it with your GST certificate. Only new bills change. Old bills stay as they are.", { no }), label, { gstMode: "regular", gstin: no });
  };
  const turnOff = () =>
    ask(t("Turn off GST?"), t("New bills will have no GST. Your GSTIN and the GST rates of your products are kept. Old bills stay as they are."), t("Turn off GST"), { gstMode: "off", gstin: shop.gstin || "" });
  const showLog = async () => {
    if (log) return setLog(null);
    try {
      setLog(await fetchGstLog(shop.id));
    } catch (e) {
      showAlert(t("Could not load"), e.message);
    }
  };

  const button = (id, label, onPress, solid) => (
    <Pressable nativeID={id} onPress={onPress} disabled={busy} style={[styles.btn, solid && styles.solid, busy && { opacity: 0.6 }]}>
      {busy && solid ? <ActivityIndicator size="small" color="#fff" /> : <Text style={[styles.btnText, solid && { color: "#fff" }]}>{t(label)}</Text>}
    </Pressable>
  );
  const state = (mode, no) => (mode === "off" ? t("GST off") : `${t("GST on")} · ${no}`);

  return (
    <View style={styles.card} nativeID="gst-settings">
      <Text style={styles.h2}>🧾 {t("My shop has GST")}</Text>
      <View style={[styles.state, on && styles.stateOn]}>
        <Text nativeID="gst-state" style={[styles.stateText, on && { color: "#155724" }]}>
          {on ? `✅ ${t("GST is ON")} · GSTIN ${shop.gstin}` : t("GST is OFF")}
        </Text>
      </View>
      <Text style={styles.hint}>{t(on ? "GST is shown on your new bills. Your prices include GST, so the customer pays the same." : "Your new bills have no GST. Turn it on only if your shop has a GST number.")}</Text>

      {confirm && !form ? (
        <View style={styles.confirm} nativeID="gst-confirm">
          <Text style={styles.label}>{t("Please confirm your GST")}</Text>
          <Text style={styles.hint}>{t("Is this GSTIN right, and is your GST type Regular? It is written on your GST certificate. If your type is Composition, turn GST off for now.")}</Text>
          {validGstin(shop.gstin) ? (
            <View style={styles.row}>{button("gst-confirm-yes", "Yes, it is right", () => store({ gstMode: "regular", gstin: shop.gstin }), true)}</View>
          ) : (
            <Text nativeID="gst-confirm-bad" style={styles.warn}>{t("This GSTIN is not correct. It has 15 letters and numbers, like 33ABCDE1234F1Z5.")}</Text>
          )}
        </View>
      ) : null}
      {canEdit && !form ? (
        <View style={styles.row}>
          {on ? button("gst-change", "Change GSTIN", start) : button("gst-on", "Turn on GST", start, true)}
          {on ? button("gst-off", "Turn off GST", turnOff) : null}
          {on ? button("gst-sample-btn", sample ? "Hide the sample bill" : "See a sample bill", () => setSample(!sample)) : null}
          <Pressable nativeID="gst-log" onPress={showLog}>
            <Text style={styles.link}>{t("Past GST changes")} {log ? "▴" : "▾"}</Text>
          </Pressable>
        </View>
      ) : null}
      {canEdit ? null : <Text style={styles.hint}>{t("Only the shop admin can change this.")}</Text>}

      {canEdit && form ? (
        <View style={styles.form}>
          <Text style={styles.label}>{t("Your GSTIN (15 letters and numbers)")}</Text>
          <TextInput nativeID="gst-no" value={gstin} onChangeText={(v) => setGstin(v.toUpperCase().replace(/[^0-9A-Z]/g, ""))} placeholder="33ABCDE1234F1Z5" placeholderTextColor="#9AA096" autoCapitalize="characters" maxLength={15} style={styles.input} />
          <Text style={styles.label}>{t("GST type")}</Text>
          <View style={styles.row}>
            {[["regular", "Regular"], ["composition", "Composition"]].map(([k, l]) => (
              <Pressable key={k} nativeID={`gst-type-${k}`} onPress={() => setType(k)} style={[styles.chip, type === k && styles.solid]}>
                <Text style={[styles.btnText, type === k && { color: "#fff" }]}>{t(l)}</Text>
              </Pressable>
            ))}
          </View>
          {type === "composition" ? (
            <Text nativeID="gst-composition" style={styles.warn}>{t("Composition bills are not ready in the app yet. Please keep GST off for now. Kadai Veedhi will tell you when it is ready.")}</Text>
          ) : null}
          <View style={styles.row}>
            {type === "composition" ? null : button("gst-save", on ? "Save the new GSTIN" : "Turn on GST", turnOn, true)}
            {type === "regular" && validGstin(gstin) ? button("gst-sample-btn", sample ? "Hide the sample bill" : "See a sample bill", () => setSample(!sample)) : null}
            {button("gst-cancel", "Cancel", () => { setForm(false); setSample(false); })}
          </View>
        </View>
      ) : null}

      {canEdit && sample && (form ? type === "regular" && validGstin(gstin) : on) ? <GstSample shop={shop} gstin={form ? gstin : shop.gstin} /> : null}

      {canEdit && log ? (
        <View nativeID="gst-log-list" style={{ gap: 3 }}>
          {log.length ? null : <Text style={styles.hint}>{t("No changes yet.")}</Text>}
          {log.map((x) => (
            <Text key={x.id} style={styles.hint}>
              {when(x.at)} · {x.oldMode === x.newMode && x.oldGstin === x.newGstin ? `${t("Confirmed")}: ` : `${state(x.oldMode, x.oldGstin)} → `}{state(x.newMode, x.newGstin)} · {t(x.by === "shop" ? "Shop admin" : "Kadai Veedhi")}
            </Text>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: COLORS.white, borderRadius: 14, borderWidth: 1, borderColor: COLORS.border, padding: 14, gap: 8 },
  h2: { fontSize: 18, fontWeight: "800", color: COLORS.text },
  state: { backgroundColor: "#F0F0EC", borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9 },
  stateOn: { backgroundColor: "#D4EDDA" },
  stateText: { fontWeight: "800", color: "#555", fontSize: 15 },
  confirm: { backgroundColor: "#FFF8E1", borderColor: "#FFE08A", borderWidth: 1, borderRadius: 10, padding: 10, gap: 6 },
  hint: { color: "#666", fontSize: 13, lineHeight: 19 },
  label: { fontWeight: "700", color: COLORS.text, fontSize: 13 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "center" },
  form: { gap: 8, borderTopWidth: 1, borderTopColor: COLORS.border, paddingTop: 10 },
  input: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, color: COLORS.text, backgroundColor: "#fff", fontSize: 15 },
  chip: { borderWidth: 1, borderColor: COLORS.green, borderRadius: 18, paddingHorizontal: 14, paddingVertical: 8, backgroundColor: "#fff" },
  btn: { borderWidth: 1, borderColor: COLORS.green, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 9, backgroundColor: "#fff" },
  solid: { backgroundColor: COLORS.green },
  btnText: { color: COLORS.green, fontWeight: "800" },
  link: { color: COLORS.terracotta, fontWeight: "700", paddingVertical: 8 },
  warn: { color: "#856404", backgroundColor: "#FFF3CD", borderRadius: 8, padding: 10, lineHeight: 20, fontWeight: "600" },
});
