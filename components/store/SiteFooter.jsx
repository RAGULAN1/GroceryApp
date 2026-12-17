import { useRouter } from "expo-router";
import { useState } from "react";
import WelcomeIntro from "./WelcomeIntro";
import { EasyModeSwitch } from "./EasyMode";
import { Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { COLORS, MAX_WIDTH } from "../../constants/store";
import { CATEGORIES } from "../../lib/products";
import { useLang } from "../../lib/i18n";
import { deliveryFeeFor, deliveryRuleText, slotsOf, useStoreSettings } from "../../lib/storeSettings";

function FooterLink({ label, onPress }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="link">
      {({ hovered }) => <Text style={[styles.link, hovered && styles.linkHover]}>{label}</Text>}
    </Pressable>
  );
}

/** Website footer: about + contact, quick links, categories, delivery info, policies. Text from Admin -> Store. */
export default function SiteFooter() {
  const router = useRouter();
  const s = useStoreSettings();
  const { t, catName } = useLang();
  const goCategory = (name) => router.push({ pathname: "/products", params: { category: name } });
  const wa = String(s.whatsapp || "").replace(/\D/g, "");
  const fee = deliveryFeeFor(s, 0);
  const [why, setWhy] = useState(false); // "Why Kadai Veedhi" screen

  return (
    <View style={styles.footer}>
      {why ? <WelcomeIntro forceOpen onClose={() => setWhy(false)} /> : null}
      <View style={styles.inner}>
        <View style={[styles.col, styles.about]}>
          <Text style={styles.brand}>🛒 {s.shopName}</Text>
          <Text style={styles.text}>
            {s.tagline}. Order daily essentials, staples and household needs online - delivered to your door in the slot you choose.
          </Text>
          {s.address ? <Text style={[styles.text, { marginTop: 6 }]}>📍 {s.address}</Text> : null}
          {s.phone ? <FooterLink label={`📞 ${s.phone}`} onPress={() => Linking.openURL(`tel:${s.phone.replace(/\s/g, "")}`)} /> : null}
          {wa ? <FooterLink label={`💬 WhatsApp +${wa}`} onPress={() => Linking.openURL(`https://wa.me/${wa}`)} /> : null}
          {s.email ? <FooterLink label={`✉️ ${s.email}`} onPress={() => Linking.openURL(`mailto:${s.email}`)} /> : null}
          <EasyModeSwitch style={{ marginTop: 10, maxWidth: 320 }} />
          {s.hours ? <Text style={styles.text}>🕘 {s.hours}</Text> : null}
        </View>

        <View style={styles.col}>
          <Text style={styles.heading}>{t("Quick links")}</Text>
          <FooterLink label={t("Home")} onPress={() => router.push("/")} />
          <FooterLink label={t("Shop all products")} onPress={() => router.push("/products")} />
          <FooterLink label={t("All brands")} onPress={() => router.push("/brands")} />
          <FooterLink label={t("Combo & Offers")} onPress={() => router.push("/offers")} />
          <FooterLink label={t("My Cart")} onPress={() => router.push("/cart")} />
          <FooterLink label={t("My orders")} onPress={() => router.push("/login")} />
          <FooterLink label={t("Why Kadai Veedhi")} onPress={() => setWhy(true)} />
          <FooterLink label={t("About us")} onPress={() => router.push("/about")} />
          <FooterLink label={t("Contact us")} onPress={() => router.push("/contact")} />
          <FooterLink label={t("Shops near you")} onPress={() => router.push("/shops")} />
          <FooterLink label={t("Seller login")} onPress={() => router.push("/login-screen")} />
        </View>

        <View style={styles.col}>
          <Text style={styles.heading}>{t("Categories")}</Text>
          {CATEGORIES.slice(0, 7).map((c) => (
            <FooterLink key={c.name} label={catName(c.name)} onPress={() => goCategory(c.name)} />
          ))}
        </View>

        <View style={styles.col}>
          <Text style={styles.heading}>{t("Delivery")}</Text>
          {slotsOf(s).map((slot) => (
            <Text key={slot} style={styles.text}>
              • {slot}
            </Text>
          ))}
          <Text style={[styles.text, { marginTop: 6 }]}>
            {deliveryRuleText(s).distance ? t("Delivery from ₹{rate}/km", { rate: deliveryRuleText(s).perKm }) : fee > 0 ? t("₹{fee} delivery", { fee }) : t("Free delivery")}
            {s.freeDeliveryAbove > 0 ? t(" · free above ₹{amount}", { amount: s.freeDeliveryAbove }) : ""}
          </Text>
          <Text style={[styles.heading, { marginTop: 12 }]}>{t("Policies")}</Text>
          <FooterLink label={t("Delivery policy")} onPress={() => router.push("/policies/delivery")} />
          <FooterLink label={t("Refund & cancellation")} onPress={() => router.push("/policies/refund")} />
          <FooterLink label={t("Cancellation policy")} onPress={() => router.push("/policies/cancellation")} />
          <FooterLink label={t("Grievance Officer")} onPress={() => router.push("/policies/grievance")} />
          <FooterLink label={t("Privacy policy")} onPress={() => router.push("/policies/privacy")} />
          <FooterLink label={t("Terms & conditions")} onPress={() => router.push("/policies/terms")} />
        </View>
      </View>

      <View style={styles.bottom}>
        <Text style={styles.copy}>
          © {new Date().getFullYear()} {s.shopName}. {t("All rights reserved.")}{s.gstin ? `  ·  GSTIN ${s.gstin}` : ""}{s.fssai ? `  ·  FSSAI ${s.fssai}` : ""}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  footer: { backgroundColor: COLORS.green, marginTop: 48 },
  inner: {
    width: "100%",
    maxWidth: MAX_WIDTH,
    alignSelf: "center",
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 32,
    paddingHorizontal: 24,
    paddingVertical: 40,
  },
  col: { minWidth: 160, flex: 1, gap: 8 },
  about: { minWidth: 240, flex: 1.6 },
  brand: { color: "#fff", fontSize: 20, fontWeight: "800", marginBottom: 4 },
  heading: { color: "#fff", fontSize: 15, fontWeight: "700", marginBottom: 4 },
  text: { color: "#C9D4C4", fontSize: 13, lineHeight: 20 },
  link: { color: "#C9D4C4", fontSize: 14 },
  linkHover: { color: "#fff", textDecorationLine: "underline" },
  bottom: {
    borderTopWidth: 1,
    borderTopColor: "rgba(255,255,255,0.12)",
    paddingVertical: 16,
    paddingHorizontal: 24,
    alignItems: "center",
  },
  copy: { color: "#9FB09A", fontSize: 12, textAlign: "center" },
});
