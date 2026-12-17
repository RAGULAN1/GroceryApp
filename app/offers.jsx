import { StyleSheet, Text, View } from "react-native";
import ComboCard from "../components/store/ComboCard";
import { BuildYourOwn, FESTIVE, FestiveHeading, OfferHero, StarBadge } from "../components/store/OfferCover";
import Seo from "../components/store/Seo";
import StorePage from "../components/store/StorePage";
import { COLORS } from "../constants/store";
import { useStoreLayout } from "../hooks/use-store-layout";
import { useCatalog } from "../lib/catalog";
import { priceCombo, useCombos } from "../lib/combos";
import { useLang } from "../lib/i18n";
import { formatPrice } from "../lib/price";

/**
 * Combo & Offers page (combos are created in Admin -> 🎁 Combos):
 *   1. cover slideshow (all combos, then each combo) with "Shop now"
 *   2. "Limited time" festive section with every combo card and a price badge
 *   3. "Build your own combo" steps for a customisable combo with discount slabs
 */
export default function OffersPage() {
  const combos = useCombos({ activeOnly: true });
  const { isWide } = useStoreLayout();
  const { t } = useLang();
  const products = useCatalog({ includeHidden: true });

  const items = combos.map((combo) => ({ combo, priced: priceCombo(combo, products) }));
  const bestSave = Math.max(0, ...items.map((x) => x.priced.savePercent));
  const seen = new Set();
  const bannerLines = items
    .flatMap((x) => x.priced.lines)
    .filter((l) => (seen.has(l.product.id) ? false : seen.add(l.product.id)));
  const buildable = combos.find((c) => c.customizable && c.discountType === "slabs");

  return (
    <StorePage>
      <Seo
        title="Combo & Offers"
        path="/offers"
        description="Save more with Kadai Veedhi combo offers - grocery bundles at a discount, delivered to your door."
      />

      <OfferHero items={items} bannerLines={bannerLines} bestSave={bestSave} isWide={isWide} />

      {/* 🪔 Festival kits (PLAN.md): combos marked as a Pongal / Deepavali ... kit, at a fixed price */}
      {items.some(({ combo }) => combo.festival) ? (
        <View style={styles.festive} nativeID="festival-kits">
          <FestiveHeading eyebrow={t("FESTIVAL KITS")} title={`🪔 ${t("Festival kits")}`} sub={t("Ready-made festival kits at a fixed price.")} />
          <View style={[styles.grid, isWide && { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between" }]}>
            {items
              .filter(({ combo }) => combo.festival)
              .map(({ combo }) => (
                <View key={`kit-${combo.id}`} style={[styles.cell, isWide && { width: "48.5%" }]}>
                  <Text style={styles.kitTag}>🪔 {t(combo.festival)} {t("kit")}</Text>
                  <ComboCard combo={combo} />
                </View>
              ))}
          </View>
        </View>
      ) : null}

      {combos.length === 0 ? (
        <Text style={styles.empty}>{t("No offers right now. Please check again soon!")}</Text>
      ) : (
        <View style={styles.festive}>
          <FestiveHeading
            eyebrow={t("LIMITED TIME")}
            title={t("Combo & Offers")}
            sub={t("Buy together and save - combo prices are lower than buying each item.")}
          />
          <View style={[styles.grid, isWide && { flexDirection: "row", flexWrap: "wrap", justifyContent: items.length === 1 ? "center" : "space-between" }]}>
            {items.map(({ combo, priced }) => (
              <View key={combo.id} nativeID={`combo-${combo.id}`} style={[styles.cell, isWide && { width: "48.5%" }]}>
                <ComboCard combo={combo} />
                {priced.savePercent > 0 ? (
                  <View style={styles.cardBadge}>
                    <StarBadge size={isWide ? 84 : 72} top={t("SAVE")} big={`${priced.savePercent}%`} bottom={formatPrice(priced.discountAmount)} />
                  </View>
                ) : null}
              </View>
            ))}
          </View>
        </View>
      )}

      {buildable ? <BuildYourOwn combo={buildable} /> : null}
    </StorePage>
  );
}

const styles = StyleSheet.create({
  kitTag: { alignSelf: "flex-start", backgroundColor: "#F07A1A", color: "#fff", fontWeight: "800", borderRadius: 12, paddingHorizontal: 10, paddingVertical: 4, marginBottom: 6 },
  festive: {
    backgroundColor: FESTIVE.DEEP_GREEN,
    borderRadius: 22,
    paddingHorizontal: 12,
    paddingBottom: 16,
    overflow: "hidden",
    borderWidth: 2,
    borderColor: FESTIVE.GOLD,
  },
  grid: { gap: 16, marginTop: 16 },
  cell: { position: "relative", paddingTop: 10 },
  cardBadge: { position: "absolute", top: -4, right: -4, zIndex: 30 },
  empty: { textAlign: "center", color: COLORS.muted, paddingVertical: 60, fontSize: 15 },
});
