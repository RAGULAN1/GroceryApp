import { StyleSheet, Text, View } from "react-native";
import { COLORS } from "../../constants/store";
import { useLang } from "../../lib/i18n";
import { POLICY_PAGES, pageText } from "../../lib/policyTemplates";
import { useStoreSettings } from "../../lib/storeSettings";
import RichText from "./RichText";
import Seo from "./Seo";
import StorePage from "./StorePage";

/** About / policy page. The text comes from Admin -> Store (or the default draft). */
export default function InfoPage({ pageKey, path, description }) {
  const settings = useStoreSettings();
  const { t, lang } = useLang();
  const page = POLICY_PAGES[pageKey];
  return (
    <StorePage>
      <Seo title={page.title} path={path} description={description || `${page.title} - ${settings.shopName}`} />
      <View style={styles.wrap}>
        <Text style={styles.title}>{t(page.title)}</Text>
        {lang === "ta" ? <Text style={styles.note}>{t("The text below is in English.")}</Text> : null}
        <View style={styles.card}>
          <RichText text={pageText(pageKey, settings)} />
        </View>
      </View>
    </StorePage>
  );
}

const styles = StyleSheet.create({
  wrap: { maxWidth: 820, width: "100%", alignSelf: "center" },
  title: { fontSize: 30, fontWeight: "800", color: COLORS.text, marginBottom: 16 },
  note: { fontSize: 13, color: COLORS.muted, marginTop: -8, marginBottom: 12 },
  card: { backgroundColor: COLORS.white, borderRadius: 16, borderWidth: 1, borderColor: COLORS.border, padding: 24, paddingTop: 10 },
});
