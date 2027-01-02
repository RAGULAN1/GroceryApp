import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { COLORS } from "../../constants/store";
import { showAlert } from "../../lib/alert";
import { useGstRates } from "../../lib/gst";
import { hasRate } from "../../lib/gstMode";
import { gstSuggestion } from "../../lib/gstSuggest";
import { useLang } from "../../lib/i18n";
import { saveListingGst } from "../../lib/shops";

const SHOW = 30;

/** My products, GST on: the shown products that have no GST rate. No rate is not the same as 0%. */
export default function GstRatesBox({ shop, list, onSaved }) {
  const { t, pName } = useLang();
  const rates = useGstRates();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState("");
  const none = list.filter((x) => x.active !== false && !hasRate(x.gstRate));
  const known = none.filter((x) => gstSuggestion(x.category));
  if (!none.length) return null;

  // the suggested HSN is used only with the suggested rate
  const withRate = (x, rate) => {
    const g = gstSuggestion(x.category);
    return { gstRate: rate, hsn: x.hsn || (g?.rate === rate ? g.hsn : "") };
  };
  const pick = async (x, rate) => {
    setBusy(x.id);
    try {
      onSaved(await saveListingGst(shop.id, x.id, withRate(x, rate)));
    } catch (e) {
      showAlert(t("Could not save"), e.message);
    } finally {
      setBusy("");
    }
  };
  const fill = async () => {
    setBusy("all");
    let done = 0;
    try {
      for (const x of known) {
        onSaved(await saveListingGst(shop.id, x.id, withRate(x, gstSuggestion(x.category).rate)));
        done++;
      }
      showAlert(t("Saved"), t("{n} products got a GST rate.", { n: done }));
    } catch (e) {
      showAlert(t("Could not save"), `${done} / ${known.length} · ${e.message}`);
    } finally {
      setBusy("");
    }
  };
  const askFill = () =>
    showAlert(t("Fill suggested GST?"), t("{n} products get the suggested GST rate and HSN of their category. Please check them after.", { n: known.length }), [
      { text: t("Cancel"), style: "cancel" },
      { text: t("Fill suggested GST"), onPress: fill },
    ]);

  return (
    <View style={styles.box} nativeID="gst-fill">
      <Text style={styles.title}>🧾 {t("{n} products have no GST rate", { n: none.length })}</Text>
      <Text style={styles.text}>{t("Your bills show no GST for them. No rate is not the same as 0%: choose 0% only if the product has no GST. Please check the rates on gst.gov.in.")}</Text>
      <View style={styles.row}>
        {known.length ? (
          <Pressable nativeID="gst-fill-btn" disabled={!!busy} onPress={askFill} style={[styles.chip, styles.chipOn, busy && { opacity: 0.6 }]}>
            <Text style={[styles.chipText, { color: "#fff" }]}>{busy === "all" ? "…" : `${t("Fill suggested GST")} (${known.length})`}</Text>
          </Pressable>
        ) : null}
        <Pressable nativeID="gst-none-show" onPress={() => setOpen(!open)} style={styles.chip}>
          <Text style={styles.chipText}>{t("Choose one by one")} {open ? "▴" : "▾"}</Text>
        </Pressable>
      </View>
      {open
        ? none.slice(0, SHOW).map((x) => {
            const g = gstSuggestion(x.category);
            return (
              <View key={x.id} style={styles.item} nativeID={`gst-none-${x.id}`}>
                <Text style={styles.name}>
                  {pName(x)} <Text style={styles.text}>{x.unit}</Text>
                </Text>
                {g ? <Text style={styles.text}>💡 {t("Suggested")}: {g.rate}%{g.note ? ` · ${t(g.note)}` : ""}</Text> : null}
                <View style={styles.row}>
                  {rates.map((r) => (
                    <Pressable key={r} nativeID={`gst-pick-${x.id}-${r}`} disabled={!!busy} onPress={() => pick(x, r)} style={[styles.chip, g?.rate === r && { borderColor: COLORS.terracotta, borderWidth: 2 }]}>
                      <Text style={styles.chipText}>{busy === x.id ? "…" : `${r}%`}</Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            );
          })
        : null}
      {open && none.length > SHOW ? <Text style={styles.text}>{t("{n} more will show after these.", { n: none.length - SHOW })}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { backgroundColor: "#FFF3CD", borderColor: "#F0D78C", borderWidth: 1, borderRadius: 12, padding: 10, gap: 6 },
  title: { fontWeight: "800", color: "#8A2A1E", fontSize: 15 },
  text: { color: "#8A5A00", fontWeight: "600", fontSize: 13, lineHeight: 19 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  item: { backgroundColor: "#fff", borderRadius: 10, padding: 10, gap: 6 },
  name: { fontWeight: "800", color: COLORS.text },
  chip: { borderWidth: 1, borderColor: COLORS.green, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 7, backgroundColor: "#fff" },
  chipOn: { backgroundColor: COLORS.green },
  chipText: { color: COLORS.green, fontWeight: "700" },
});
