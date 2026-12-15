import { useEffect, useState } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { cleanSlabs } from "../../lib/combos";
import { useLang } from "../../lib/i18n";
import { formatPrice } from "../../lib/price";
import ComboPackImage, { ComboPicture } from "./ComboPackImage";

const GOLD = "#E2B865";
const MAROON = "#6E1A1A";
const DEEP_GREEN = "#123B26";
const SERIF = Platform.select({ web: "Georgia, 'Times New Roman', serif", default: "serif" });

/** Scrolls the page to a combo card (web). Card wrappers carry nativeID="combo-<id>". */
export function scrollToCombo(id) {
  if (Platform.OS !== "web" || typeof document === "undefined") return;
  const el = document.getElementById(`combo-${id}`);
  if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
}

/** Small row of coloured festive flags (bunting) - pure shapes, no images. */
export function Bunting({ count = 18 }) {
  const colors = [GOLD, "#C4622D", "#2E7D4F", "#B3261E", "#F2E6C9"];
  return (
    <View style={styles.bunting} pointerEvents="none">
      <View style={styles.buntingString} />
      <View style={styles.buntingFlags}>
        {Array.from({ length: count }, (_, i) => (
          <View key={i} style={[styles.flag, { borderTopColor: colors[i % colors.length] }]} />
        ))}
      </View>
    </View>
  );
}

/** Starburst price badge: "COMBO PRICE / ₹499 / SAVE 8%". */
export function StarBadge({ top, big, bottom, size = 92 }) {
  return (
    <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }} pointerEvents="none">
      {[0, 22.5, 45, 67.5].map((deg) => (
        <View key={deg} style={[styles.starLayer, { width: size * 0.78, height: size * 0.78, transform: [{ rotate: `${deg}deg` }] }]} />
      ))}
      <View style={[styles.starInner, { width: size * 0.7, height: size * 0.7, borderRadius: size }]}>
        {top ? <Text style={[styles.starTop, { fontSize: size * 0.095 }]}>{top}</Text> : null}
        <Text style={[styles.starBig, { fontSize: size * 0.2 }]} numberOfLines={1} adjustsFontSizeToFit>
          {big}
        </Text>
        {bottom ? <Text style={[styles.starTop, { fontSize: size * 0.095 }]}>{bottom}</Text> : null}
      </View>
    </View>
  );
}

/**
 * Hero cover for the Combo & Offers page: a slideshow - first an "all combos" banner,
 * then one slide per combo - with a big "Shop now" button and dots.
 * items: [{ combo, priced }]
 */
export function OfferHero({ items, bannerLines, bestSave, isWide, onShop }) {
  const { t, pName } = useLang();
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const slides = [{ key: "all" }, ...items.map((x) => ({ key: x.combo.id, ...x }))];
  const n = slides.length;
  const cur = slides[i % n];
  const height = isWide ? 360 : 250;

  useEffect(() => {
    if (n < 2 || paused) return undefined;
    const id = setInterval(() => setI((v) => (v + 1) % n), 5000);
    return () => clearInterval(id);
  }, [n, paused]);

  const go = (d) => setI((v) => (v + d + n) % n);
  const shop = () => {
    if (onShop) return onShop(cur.key === "all" ? null : cur.combo); // e.g. Home page -> Offers page
    if (cur.key === "all") {
      if (items[0]) scrollToCombo(items[0].combo.id);
    } else scrollToCombo(cur.combo.id);
  };

  return (
    <View
      style={styles.hero}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      {cur.key === "all" ? (
        <ComboPackImage
          lines={bannerLines}
          height={height}
          maxItems={isWide ? 6 : 4}
          headline={bestSave > 0 ? t("SAVE UP TO\n{pct}%", { pct: bestSave }) : t("COMBO\nPACK")}
          title={t("Buy together, pay less")}
          tag={t("ON COMBOS")}
        />
      ) : (
        <ComboPicture
          combo={cur.combo}
          lines={cur.priced.lines}
          emoji={cur.combo.emoji}
          height={height}
          maxItems={isWide ? 6 : 4}
          headline={cur.priced.discountPercent ? t("SAVE\n{pct}%", { pct: cur.priced.discountPercent }) : t("COMBO\nPACK")}
          title={cur.combo.name}
          tag={t("ON COMBOS")}
        />
      )}

      {/* price badge for a combo slide */}
      {cur.key !== "all" && cur.priced.price > 0 ? (
        <View style={[styles.heroBadge, isWide ? { right: 18, top: 14 } : { right: 6, top: 6 }]}>
          <StarBadge
            size={isWide ? 104 : 78}
            top={t("JUST")}
            big={formatPrice(cur.priced.price)}
            bottom={cur.priced.lines.length ? t("{n} ITEMS", { n: cur.priced.lines.length }) : null}
          />
        </View>
      ) : null}

      {/* bottom bar: combo name + Shop now */}
      <View style={styles.heroBar}>
        <Text style={styles.heroBarText} numberOfLines={1}>
          {cur.key === "all"
            ? items.length === 1
              ? t("1 combo offer - buy together and save")
              : t("{n} combo offers - buy together and save", { n: items.length })
            : cur.priced.lines.slice(0, 3).map((l) => pName(l.product)).join(" · ") + (cur.priced.lines.length > 3 ? " …" : "")}
        </Text>
        <Pressable onPress={shop} style={({ hovered }) => [styles.shopBtn, hovered && { backgroundColor: "#fff" }]}>
          <Text style={styles.shopBtnText}>{t("Shop now")} →</Text>
        </Pressable>
      </View>

      {n > 1 ? (
        <>
          {isWide ? (
            <>
              <Pressable onPress={() => go(-1)} style={[styles.arrow, { left: 8 }]} accessibilityLabel="Previous">
                <Text style={styles.arrowText}>‹</Text>
              </Pressable>
              <Pressable onPress={() => go(1)} style={[styles.arrow, { right: 8 }]} accessibilityLabel="Next">
                <Text style={styles.arrowText}>›</Text>
              </Pressable>
            </>
          ) : null}
          <View style={styles.dots}>
            {slides.map((s, k) => (
              <Pressable key={s.key} onPress={() => setI(k)} style={[styles.dot, k === i % n && styles.dotOn]} />
            ))}
          </View>
        </>
      ) : null}
    </View>
  );
}

/**
 * "Build your own combo" strip: shows the discount steps of a customisable combo
 * (e.g. ₹500+ → 5%, ₹1000+ → 8%) as big tier pills, with 3 simple steps.
 */
export function BuildYourOwn({ combo }) {
  const { t } = useLang();
  const slabs = cleanSlabs(combo.slabs);
  if (!slabs.length) return null;
  return (
    <View style={styles.build}>
      <Text style={styles.buildEyebrow}>{t("YOUR BASKET, YOUR WAY")}</Text>
      <Text style={styles.buildTitle}>{t("Build your own combo")}</Text>
      <Text style={styles.buildSub}>{t("Add or remove items - the bigger your combo, the bigger the discount.")}</Text>

      <View style={styles.tiers}>
        {slabs.map((sl, k) => (
          <View key={sl.min} style={[styles.tier, k === slabs.length - 1 && styles.tierBest]}>
            <Text style={[styles.tierPct, k === slabs.length - 1 && { color: "#fff" }]}>{sl.percent}% OFF</Text>
            <Text style={[styles.tierMin, k === slabs.length - 1 && { color: "#F2E6C9" }]}>
              {t("on {amount}+", { amount: formatPrice(sl.min) })}
            </Text>
          </View>
        ))}
      </View>

      <View style={styles.steps}>
        {[t("Pick a combo"), t("Tap ✏️ Customise this combo"), t("Add items, watch the discount grow")].map((s, k) => (
          <View key={k} style={styles.step}>
            <View style={styles.stepNum}>
              <Text style={styles.stepNumText}>{k + 1}</Text>
            </View>
            <Text style={styles.stepText}>{s}</Text>
          </View>
        ))}
      </View>

      <Pressable onPress={() => scrollToCombo(combo.id)} style={({ hovered }) => [styles.buildBtn, hovered && { opacity: 0.9 }]}>
        <Text style={styles.buildBtnText}>{t("Start building")} →</Text>
      </Pressable>
    </View>
  );
}

/** Dark festive section heading: bunting, gold eyebrow and a glowing title. */
export function FestiveHeading({ eyebrow, title, sub }) {
  return (
    <View style={styles.festHead}>
      <Bunting />
      <Text style={styles.festEyebrow}>✦ {eyebrow} ✦</Text>
      <Text style={styles.festTitle}>{title}</Text>
      {sub ? <Text style={styles.festSub}>{sub}</Text> : null}
    </View>
  );
}

export const FESTIVE = { GOLD, MAROON, DEEP_GREEN };

const styles = StyleSheet.create({
  // hero
  hero: { borderRadius: 20, overflow: "hidden", marginBottom: 18, position: "relative" },
  heroBadge: { position: "absolute", zIndex: 20 },
  heroBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: MAROON,
  },
  heroBarText: { flex: 1, minWidth: 0, color: "#F2E6C9", fontSize: 13, fontWeight: "700" },
  shopBtn: { backgroundColor: GOLD, borderRadius: 30, paddingHorizontal: 16, paddingVertical: 8 },
  shopBtnText: { color: MAROON, fontWeight: "900", fontSize: 14 },
  arrow: {
    position: "absolute",
    top: "38%",
    zIndex: 21,
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "rgba(0,0,0,0.45)",
    alignItems: "center",
    justifyContent: "center",
  },
  arrowText: { color: "#fff", fontSize: 24, fontWeight: "700", marginTop: -3 },
  dots: { position: "absolute", top: 10, left: 0, right: 0, zIndex: 21, flexDirection: "row", justifyContent: "center", gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: "rgba(255,255,255,0.45)" },
  dotOn: { width: 22, backgroundColor: GOLD },

  // star badge
  starLayer: { position: "absolute", backgroundColor: "#B3261E", borderRadius: 4 },
  starInner: { backgroundColor: "#B3261E", alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: GOLD, borderStyle: "dashed" },
  starTop: { color: "#F2E6C9", fontWeight: "900", letterSpacing: 0.5 },
  starBig: { color: "#fff", fontWeight: "900" },

  // festive heading
  festHead: { alignItems: "center", paddingTop: 30, paddingBottom: 6, paddingHorizontal: 12 },
  bunting: { position: "absolute", top: 0, left: 0, right: 0, height: 26, overflow: "hidden" },
  buntingString: { position: "absolute", top: 2, left: 0, right: 0, height: 2, backgroundColor: "rgba(226,184,101,0.6)" },
  buntingFlags: { flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 6 },
  flag: {
    width: 0,
    height: 0,
    marginTop: 3,
    borderLeftWidth: 9,
    borderRightWidth: 9,
    borderTopWidth: 16,
    borderLeftColor: "transparent",
    borderRightColor: "transparent",
  },
  festEyebrow: { color: GOLD, fontSize: 12, fontWeight: "900", letterSpacing: 2, marginTop: 6 },
  festTitle: {
    color: "#F7D98B",
    fontSize: 30,
    fontWeight: "900",
    fontFamily: SERIF,
    textAlign: "center",
    marginTop: 4,
    textShadowColor: "rgba(226,184,101,0.7)",
    textShadowRadius: 14,
    textShadowOffset: { width: 0, height: 0 },
  },
  festSub: { color: "#E9E1CF", fontSize: 14, textAlign: "center", marginTop: 6 },

  // build your own
  build: {
    backgroundColor: "#FBF3E4",
    borderRadius: 20,
    borderWidth: 2,
    borderColor: GOLD,
    borderStyle: "dashed",
    padding: 18,
    marginTop: 22,
    alignItems: "center",
  },
  buildEyebrow: { color: "#C4622D", fontSize: 12, fontWeight: "900", letterSpacing: 2 },
  buildTitle: { color: MAROON, fontSize: 26, fontWeight: "900", fontFamily: SERIF, marginTop: 4, textAlign: "center" },
  buildSub: { color: "#6B7468", fontSize: 14, marginTop: 4, textAlign: "center" },
  tiers: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 10, marginTop: 14 },
  tier: {
    minWidth: 110,
    alignItems: "center",
    borderRadius: 40,
    borderWidth: 2,
    borderColor: MAROON,
    backgroundColor: "#fff",
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  tierBest: { backgroundColor: MAROON },
  tierPct: { color: MAROON, fontSize: 18, fontWeight: "900" },
  tierMin: { color: "#6B7468", fontSize: 12, fontWeight: "700" },
  steps: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 14, marginTop: 16 },
  step: { flexDirection: "row", alignItems: "center", gap: 6, maxWidth: 220 },
  stepNum: { width: 24, height: 24, borderRadius: 12, backgroundColor: DEEP_GREEN, alignItems: "center", justifyContent: "center" },
  stepNumText: { color: "#fff", fontWeight: "900", fontSize: 12 },
  stepText: { color: "#1A2E1A", fontSize: 13, fontWeight: "700", flexShrink: 1 },
  buildBtn: { marginTop: 16, backgroundColor: DEEP_GREEN, borderRadius: 30, paddingHorizontal: 22, paddingVertical: 11 },
  buildBtnText: { color: "#fff", fontWeight: "900", fontSize: 15 },
});
