import { useEffect, useState } from "react";
import { Image, Linking, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import QRCode from "qrcode";
import { COLORS, SITE_URL } from "../../constants/store";
import { useLang } from "../../lib/i18n";
import { showAlert } from "../../lib/alert";
import { whatsappLink } from "../../lib/orderText";
import { canPickupPay } from "../../lib/checkoutPay";
import { validUpiId } from "../../lib/upi";
import { shopCan } from "../../lib/roles";

/** Home delivery is in the shop's pack (Full Pack / Trial); Billing Pack = Tick & Pick only. */
const delivers = (shop) => shopCan({ perms: shop.perms }, "orders:deliver");
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
export const shopLink = (shop) => `${SITE_URL}/shop?id=${encodeURIComponent(shop.id)}`;
/** UPI link without an amount - the customer types it in their UPI app. */
const upiPayLink = (shop) => `upi://pay?${new URLSearchParams({ pa: String(shop.upiId).trim(), pn: String(shop.shopName || "").slice(0, 40), cu: "INR" }).toString().replace(/\+/g, "%20")}`;

/** The A4 poster page (Tamil + English). */
export function posterHtml(shop, orderQr, upiQr) {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(shop.shopName)} - QR</title><style>
@page{size:A4;margin:12mm}body{margin:0;font-family:"Nirmala UI","Noto Sans Tamil",Arial,sans-serif;color:#1E2A1F;text-align:center}
.p{border:4px solid #1E3A24;border-radius:18px;padding:16mm 10mm;min-height:250mm;box-sizing:border-box}
h1{font-size:38pt;margin:0 0 4mm}.ar{font-size:15pt;color:#555;margin-bottom:8mm}
.big{font-size:24pt;font-weight:900;color:#1E3A24}.ta{font-size:18pt;font-weight:700;color:#3C5A40;margin:2mm 0 6mm}
.q{width:95mm;height:95mm;border:2mm solid #FFC107;border-radius:6mm;padding:2mm;background:#fff}
.row{display:flex;justify-content:center;gap:12mm;align-items:center}.u{width:48mm;height:48mm}
.l{font-size:13pt;margin-top:4mm;word-break:break-all}.f{margin-top:10mm;font-size:14pt;font-weight:700}
.f span{color:#C77700}.s{font-size:12pt;color:#555;margin-top:2mm}
</style></head><body><div class="p">
<h1>${esc(shop.shopName)}</h1><div class="ar">${esc([shop.area, shop.district].filter(Boolean).join(", "))}${shop.mobile ? ` · 📞 ${esc(shop.mobile)}` : ""}</div>
<div class="big">📲 Scan &amp; order online</div><div class="ta">ஸ்கேன் செய்து ஆன்லைனில் ஆர்டர் செய்யுங்கள்</div>
<div class="row"><div><img class="q" src="${orderQr}"><div class="l">${esc(shopLink(shop))}</div></div>
${upiQr ? `<div><img class="u" src="${upiQr}"><div class="s">💳 Pay by UPI<br>UPI மூலம் பணம் செலுத்த<br>${esc(shop.upiId)}</div></div>` : ""}</div>
<div class="f">${!canPickupPay(shop) ? (delivers(shop) ? "🛵 Home delivery<br>வீட்டு டெலிவரி" : "") : delivers(shop) ? "🛵 Home delivery · 🛍️ Tick &amp; Pick<br>வீட்டு டெலிவரி · டிக் &amp; பிக் (கடையில் எடுத்துக்கொள்ளுங்கள்)" : "🛍️ Tick &amp; Pick - order online, collect from our shop<br>டிக் &amp; பிக் - ஆன்லைனில் ஆர்டர் செய்து கடையில் எடுத்துக்கொள்ளுங்கள்"}</div>
<div class="s">Kadai <span>Veedhi</span> · kadaiveedhistore.com</div>
</div><script>window.onload=function(){print()}</script></body></html>`;
}

/**
 * Shop screen -> Settings -> 📲 QR poster: a QR code to the shop's own page on kadaiveedhistore.com,
 * printed as an A4 poster for the shop wall (with the shop's UPI QR if it has a UPI ID) or shared on WhatsApp.
 */
export default function PosterTab({ shop }) {
  const { t } = useLang();
  const [qr, setQr] = useState("");
  const [upi, setUpi] = useState("");
  const hasUpi = validUpiId(shop.upiId);
  const link = shopLink(shop);

  useEffect(() => {
    QRCode.toDataURL(link, { margin: 1, width: 600, errorCorrectionLevel: "M" }).then(setQr, () => setQr(""));
    if (hasUpi) QRCode.toDataURL(upiPayLink(shop), { margin: 1, width: 400, errorCorrectionLevel: "M" }).then(setUpi, () => setUpi(""));
    else setUpi("");
  }, [link, hasUpi, shop]);

  const print = () => {
    if (Platform.OS !== "web" || !qr) return;
    const w = window.open("", "_blank");
    if (!w) return showAlert(t("Could not open"), t("Please allow pop-ups for this site, then try again."));
    w.document.write(posterHtml(shop, qr, upi));
    w.document.close();
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      showAlert(t("Copied"), link);
    } catch {
      showAlert(t("Your shop link"), link);
    }
  };
  const share = `${shop.shopName}\n${t(!canPickupPay(shop) ? (delivers(shop) ? "Order online from our shop - home delivery:" : "See our products online:") : delivers(shop) ? "Order online from our shop - home delivery or Tick & Pick:" : "Order online and collect from our shop (Tick & Pick):")}\n${link}`;

  return (
    <View style={{ gap: 12 }}>
      <View style={styles.card}>
        <Text style={styles.h2}>📲 {t("QR poster")}</Text>
        <Text style={styles.muted}>{t("Print this poster for your shop wall. Customers scan it and order from your shop online.")}</Text>
        <View style={styles.preview} nativeID="poster-preview">
          <Text style={styles.shopName}>{shop.shopName}</Text>
          <Text style={styles.big}>📲 {t("Scan & order online")}</Text>
          {qr ? <Image nativeID="poster-qr" source={{ uri: qr }} style={styles.qr} /> : null}
          <Text style={styles.link} nativeID="poster-link">
            {link}
          </Text>
          {upi ? (
            <View style={{ alignItems: "center", gap: 4 }} nativeID="poster-upi">
              <Image source={{ uri: upi }} style={styles.upi} />
              <Text style={styles.muted}>💳 {t("Pay by UPI")}: {shop.upiId}</Text>
            </View>
          ) : (
            <Text style={styles.muted}>{t("Add your UPI ID in Shop settings to show a UPI QR on the poster too.")}</Text>
          )}
        </View>
        <View style={styles.row}>
          <Pressable nativeID="poster-print" onPress={print} style={[styles.btn, styles.btnSolid]}>
            <Text style={[styles.btnText, { color: "#fff" }]}>🖨 {t("Print poster")}</Text>
          </Pressable>
          <Pressable nativeID="poster-wa" onPress={() => Linking.openURL(whatsappLink(share))} style={styles.btn}>
            <Text style={styles.btnText}>💬 {t("Share on WhatsApp")}</Text>
          </Pressable>
          <Pressable nativeID="poster-copy" onPress={copy} style={styles.btn}>
            <Text style={styles.btnText}>🔗 {t("Copy link")}</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: COLORS.white, borderRadius: 14, borderWidth: 1.5, borderColor: COLORS.border, padding: 14, gap: 10 },
  h2: { fontSize: 18, fontWeight: "900", color: COLORS.text },
  muted: { color: COLORS.muted, fontSize: 13, textAlign: "center" },
  preview: { alignItems: "center", gap: 8, borderWidth: 3, borderColor: COLORS.green, borderRadius: 16, padding: 16, alignSelf: "center", width: "100%", maxWidth: 420 },
  shopName: { fontSize: 24, fontWeight: "900", color: COLORS.text, textAlign: "center" },
  big: { fontSize: 18, fontWeight: "900", color: COLORS.green },
  qr: { width: 220, height: 220 },
  upi: { width: 110, height: 110 },
  link: { color: COLORS.muted, fontSize: 12, textAlign: "center" },
  row: { flexDirection: "row", gap: 8, alignItems: "center", flexWrap: "wrap", justifyContent: "center" },
  btn: { borderWidth: 1.5, borderColor: COLORS.green, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10, alignItems: "center", justifyContent: "center" },
  btnSolid: { backgroundColor: COLORS.green },
  btnText: { color: COLORS.green, fontWeight: "800" },
});
