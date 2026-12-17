import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import UpiPayBox from "./UpiPayBox";
import { COLORS } from "../../constants/store";
import { STATUS, eventLabel, myFunctionOrders } from "../../lib/functionOrders";
import { useLang } from "../../lib/i18n";
import { formatPrice } from "../../lib/price";
import { useStoreSettings } from "../../lib/storeSettings";

/** My orders: function / bulk orders - the price from the shop and "pay advance by UPI". */
export default function MyFunctionOrders() {
  const { t, lang } = useLang();
  const s = useStoreSettings();
  const [list, setList] = useState([]);
  useEffect(() => {
    myFunctionOrders().then(setList).catch(() => {});
  }, []);
  const ta = lang === "ta";
  const shown = list.filter((o) => o.status !== "delivered" && o.status !== "cancelled");
  if (!shown.length) return null;
  return (
    <View style={{ gap: 10, marginBottom: 12 }}>
      {shown.map((o) => (
        <View key={o.id} style={[styles.card, o.status === "quoted" && styles.quoted]} nativeID={`fn-${o.id}`}>
          <Text style={styles.title}>
            {eventLabel(o.event, ta)} · {o.eventDate.split("-").reverse().join("-")}
          </Text>
          <Text style={styles.status}>{(STATUS[o.status] || STATUS.new)[ta ? 1 : 0]}</Text>
          {o.status !== "new" ? (
            <Text style={styles.text}>
              {t("Total")}: {formatPrice(o.quoteTotal)} · {t("Advance")}: {formatPrice(o.advance)}
            </Text>
          ) : null}
          {o.ownerNote ? <Text style={styles.small}>{o.ownerNote}</Text> : null}
          {o.status === "quoted" && o.advance > 0 && s.upiId ? (
            <UpiPayBox upiId={s.upiId} payee={s.shopName || "Kadai Veedhi"} amount={o.advance} orderNo={`Function ${o.id.slice(0, 6)}`} />
          ) : null}
          {o.status === "quoted" && !s.upiId ? <Text style={styles.small}>{t("Please pay the advance at the shop or call us.")}</Text> : null}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: COLORS.white, borderRadius: 14, borderWidth: 1, borderColor: COLORS.border, padding: 12, gap: 4 },
  quoted: { borderColor: COLORS.green, borderWidth: 2 },
  title: { fontWeight: "800", color: COLORS.text, fontSize: 16 },
  status: { fontWeight: "700", color: COLORS.green },
  text: { color: COLORS.text },
  small: { color: COLORS.muted, fontSize: 13 },
});
