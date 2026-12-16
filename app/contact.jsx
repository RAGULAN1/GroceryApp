import { Linking, Pressable, StyleSheet, Text, View } from "react-native";
import Seo from "../components/store/Seo";
import StorePage from "../components/store/StorePage";
import { COLORS } from "../constants/store";
import { useStoreLayout } from "../hooks/use-store-layout";
import { useLang } from "../lib/i18n";
import { useStoreSettings } from "../lib/storeSettings";

function Item({ icon, label, value, action, onPress }) {
  return (
    <View style={styles.item}>
      <Text style={styles.icon}>{icon}</Text>
      <View style={{ flex: 1 }}>
        <Text style={styles.label}>{label}</Text>
        <Text style={styles.value} selectable>
          {value}
        </Text>
      </View>
      {action ? (
        <Pressable style={styles.action} onPress={onPress}>
          <Text style={styles.actionText}>{action}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** Contact details from Admin -> Store. Empty fields are hidden. */
export default function ContactScreen() {
  const s = useStoreSettings();
  const { t } = useLang();
  const { isWide } = useStoreLayout();
  const wa = String(s.whatsapp || "").replace(/\D/g, "");
  const hasAny = s.phone || wa || s.email || s.address || s.hours;

  return (
    <StorePage>
      <Seo
        title="Contact Us"
        path="/contact"
        description={`Contact ${s.shopName}${s.address ? ` - ${s.address}` : ""}. Call, WhatsApp or visit us for groceries and home delivery.`}
      />
      <View style={styles.wrap}>
        <Text style={styles.title}>{t("Contact us")}</Text>
        <Text style={styles.sub}>{t("Questions about an order, a product or delivery? We're happy to help.")}</Text>

        {hasAny ? (
          <View style={[styles.grid, isWide && { flexDirection: "row", alignItems: "flex-start" }]}>
            <View style={[styles.card, isWide && { flex: 1 }]}>
              {s.phone ? (
                <Item icon="📞" label={t("Phone")} value={s.phone} action={t("Call")} onPress={() => Linking.openURL(`tel:${s.phone.replace(/\s/g, "")}`)} />
              ) : null}
              {wa ? (
                <Item
                  icon="💬"
                  label="WhatsApp"
                  value={`+${wa}`}
                  action={t("Chat")}
                  onPress={() => Linking.openURL(`https://api.whatsapp.com/send?phone=${wa}&text=${encodeURIComponent(`Hi ${s.shopName}, `)}`)}
                />
              ) : null}
              {s.email ? <Item icon="✉️" label={t("Email")} value={s.email} action={t("Email")} onPress={() => Linking.openURL(`mailto:${s.email}`)} /> : null}
              {s.hours ? <Item icon="🕘" label={t("Customer support hours")} value={s.hours} /> : null}
            </View>
            {s.address ? (
              <View style={[styles.card, isWide && { flex: 1 }]}>
                <Item
                  icon="📍"
                  label={t("Our address")}
                  value={s.address}
                  action={s.mapsUrl ? t("Map") : undefined}
                  onPress={() => s.mapsUrl && Linking.openURL(s.mapsUrl)}
                />
              </View>
            ) : null}
          </View>
        ) : (
          <View style={styles.card}>
            <Text style={styles.value}>{t("Our contact details will be added here soon.")}</Text>
          </View>
        )}
      </View>
    </StorePage>
  );
}

const styles = StyleSheet.create({
  wrap: { maxWidth: 900, width: "100%", alignSelf: "center" },
  title: { fontSize: 30, fontWeight: "800", color: COLORS.text },
  sub: { fontSize: 15, color: COLORS.muted, marginTop: 4, marginBottom: 18 },
  grid: { gap: 16 },
  card: { backgroundColor: COLORS.white, borderRadius: 16, borderWidth: 1, borderColor: COLORS.border, padding: 8 },
  item: { flexDirection: "row", alignItems: "center", gap: 14, padding: 12 },
  icon: { fontSize: 26 },
  label: { fontSize: 12, color: COLORS.muted, fontWeight: "700", textTransform: "uppercase", letterSpacing: 0.6 },
  value: { fontSize: 16, color: COLORS.text, marginTop: 2, lineHeight: 22 },
  action: { backgroundColor: COLORS.green, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 9 },
  actionText: { color: "#fff", fontWeight: "700", fontSize: 13 },
});
