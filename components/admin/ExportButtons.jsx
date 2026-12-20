import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { showAlert } from "../../lib/alert";
import { exportCsv, exportPdf } from "../../lib/exportReport";
import { useLang } from "../../lib/i18n";

/**
 * ⬇️ Excel / 📄 PDF buttons for one report. rows() is called on tap, so it is always up to date.
 * id: short name for the buttons' ids, e.g. "days" -> #export-csv-days, #export-pdf-days.
 */
export default function ExportButtons({ id, title, head, rows, note = "" }) {
  const { t } = useLang();
  const [busy, setBusy] = useState("");
  const run = async (kind) => {
    const list = typeof rows === "function" ? rows() : rows;
    if (!list.length) return showAlert(t("Nothing to export"), t("There is no data in this report for the chosen period."));
    setBusy(kind);
    try {
      if (kind === "csv") await exportCsv(title, head, list);
      else await exportPdf(title, head, list, note);
    } catch (e) {
      showAlert(t("Could not export"), e.message);
    } finally {
      setBusy("");
    }
  };
  return (
    <View style={styles.row}>
      <Pressable nativeID={`export-csv-${id}`} disabled={!!busy} onPress={() => run("csv")} style={[styles.btn, styles.csv]}>
        {busy === "csv" ? <ActivityIndicator size="small" color="#155724" /> : <Text style={[styles.text, { color: "#155724" }]}>⬇️ {t("Export Excel (CSV)")}</Text>}
      </Pressable>
      <Pressable nativeID={`export-pdf-${id}`} disabled={!!busy} onPress={() => run("pdf")} style={styles.btn}>
        {busy === "pdf" ? <ActivityIndicator size="small" color="#1A2E1A" /> : <Text style={styles.text}>📄 {t("Export PDF")}</Text>}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginVertical: 8 },
  btn: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 10, borderWidth: 1, borderColor: "#1A2E1A", backgroundColor: "#fff", minWidth: 120, alignItems: "center" },
  csv: { borderColor: "#155724", backgroundColor: "#E7F7EC" },
  text: { fontWeight: "800", color: "#1A2E1A", fontSize: 14 },
});
