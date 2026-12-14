import { Image } from "expo-image";
import { useState } from "react";
import { photoFor } from "../../lib/catalog";
import { Platform, StyleSheet, Text, View } from "react-native";
import { useComboPhoto, useProductPhoto } from "../../lib/customImages";

const GOLD = "#E2B865";
const SERIF = Platform.select({ web: "Georgia, 'Times New Roman', serif", default: "serif" });

// Fixed "random" sparkle positions (same on every render and on the server).
const SPARKLES = Array.from({ length: 46 }, (_, i) => {
  const r = (n) => {
    const x = Math.sin(i * 12.9898 + n * 78.233) * 43758.5453;
    return x - Math.floor(x);
  };
  return { left: `${(r(1) * 100).toFixed(1)}%`, top: `${(r(2) * 88).toFixed(1)}%`, size: r(3) < 0.8 ? 2 : 4, gold: r(4) < 0.35 };
});

// Podium heights (fraction of the banner height) - staggered like a shop display.
const STEPS = [0.2, 0.32, 0.12, 0.27, 0.17, 0.3];

/** One product standing on a podium: its photo (uploaded or built-in) or emoji, with quantity. */
function Showpiece({ product, qty, size, step, height, z, first }) {
  const photo = useProductPhoto(product);
  const podiumH = Math.round(height * step);
  return (
    <View style={[styles.piece, { zIndex: z, marginLeft: first ? 0 : -size * 0.16 }]}>
      <View style={[styles.photoCard, { width: size, height: size * 1.18 }]}>
        {photo ? (
          <Image source={photo} style={styles.photo} contentFit="contain" />
        ) : (
          <Text style={{ fontSize: size * 0.55 }}>{product.emoji || "🛒"}</Text>
        )}
        {qty > 1 ? (
          <View style={styles.qtyBadge}>
            <Text style={styles.qtyText}>×{qty}</Text>
          </View>
        ) : null}
      </View>
      <View style={[styles.podium, { width: size * 1.05, height: podiumH }]}>
        <View style={styles.podiumTop} />
      </View>
    </View>
  );
}

/**
 * Combo banner: dark showcase with sparkles, the offer in big letters on the left and the
 * combo's products standing on podiums on the right (made automatically from the combo items).
 * lines: [{ product, qty }] (from priceCombo).
 */
export default function ComboPackImage({ lines = [], emoji = "🎁", height = 220, headline, title, tag = "ON COMBOS", maxItems = 6 }) {
  const [stageW, setStageW] = useState(0);
  const [wrapW, setWrapW] = useState(0);
  const n = lines.length;
  // Products with a real photo go in front (they look best on the podiums).
  const ordered = [...lines].sort((a, b) => Number(!!(photoFor(b.product) || b.product.imageV)) - Number(!!(photoFor(a.product) || a.product.imageV)));
  const shown = ordered.slice(0, n > maxItems ? maxItems - 1 : maxItems);
  const extra = n - shown.length;
  const byHeight = Math.round(height * (shown.length <= 3 ? 0.36 : shown.length <= 5 ? 0.3 : 0.26));
  // ...but never wider than the space we have (each piece overlaps the next by 16%).
  const slots = shown.length * 0.84 + 0.16 + (extra > 0 ? 0.9 : 0);
  const size = stageW ? Math.min(byHeight, Math.floor((stageW - 8) / (slots * 1.05))) : byHeight;
  // Headline size follows the banner height, but shrinks on narrow (phone) screens.
  const big = Math.round(wrapW ? Math.min(height * 0.17, wrapW * 0.085) : height * 0.17);

  return (
    <View style={[styles.wrap, { height }]} onLayout={(e) => setWrapW(e.nativeEvent.layout.width)}>
      {SPARKLES.map((s, i) => (
        <View
          key={i}
          style={[styles.spark, { left: s.left, top: s.top, width: s.size, height: s.size, borderRadius: s.size, backgroundColor: s.gold ? GOLD : "#fff", opacity: s.gold ? 0.8 : 0.5 }]}
        />
      ))}

      <View style={styles.row}>
        {/* offer text */}
        <View style={styles.textSide}>
          {headline ? (
            <Text style={[styles.headline, { fontSize: big, lineHeight: big * 1.02 }]} numberOfLines={3}>
              {headline}
            </Text>
          ) : null}
          {title ? (
            <Text style={[styles.script, { fontSize: big * 0.5, lineHeight: big * 0.62 }]} numberOfLines={3}>
              {title}
            </Text>
          ) : null}
          {tag ? (
            <View style={styles.pill}>
              <Text style={[styles.pillText, { fontSize: Math.max(10, big * 0.32) }]}>{tag}</Text>
            </View>
          ) : null}
        </View>

        {/* products on podiums */}
        <View style={styles.stage} onLayout={(e) => setStageW(e.nativeEvent.layout.width)}>
          {n === 0 ? (
            <Text style={{ fontSize: height * 0.3, marginBottom: height * 0.15 }}>{emoji}</Text>
          ) : (
            <>
              {shown.map((l, i) => (
                <Showpiece
                  key={l.product.id}
                  product={l.product}
                  qty={l.qty}
                  size={size}
                  step={STEPS[i % STEPS.length]}
                  height={height}
                  z={10 + (i % 2 === 0 ? 1 : 2)}
                  first={i === 0}
                />
              ))}
              {extra > 0 ? (
                <View style={[styles.piece, { marginLeft: 4, zIndex: 30 }]}>
                  <View style={[styles.more, { width: size * 0.8, height: size * 0.8, borderRadius: size }]}>
                    <Text style={styles.moreText}>+{extra}</Text>
                    <Text style={styles.moreSub}>more</Text>
                  </View>
                  <View style={[styles.podium, { width: size * 0.9, height: Math.round(height * 0.1) }]}>
                    <View style={styles.podiumTop} />
                  </View>
                </View>
              ) : null}
            </>
          )}
        </View>
      </View>

      {/* snow along the bottom */}
      <View style={[styles.snow, { height: height * 0.12 }]} />
      <View style={[styles.snowBump, { left: "-5%", width: "35%", height: height * 0.18 }]} />
      <View style={[styles.snowBump, { left: "55%", width: "50%", height: height * 0.16 }]} />
    </View>
  );
}

/**
 * A combo's picture: the admin's uploaded picture if there is one, otherwise the automatic
 * gift-pack banner above. pending: a just-picked (not yet saved) data URI, or "" = "use automatic".
 */
export function ComboPicture({ combo, pending, height = 220, ...bannerProps }) {
  const uploaded = useComboPhoto(combo);
  const src = pending === "" ? null : pending ? { uri: pending } : uploaded;
  if (src) {
    return (
      <View style={[styles.wrap, { height }]}>
        <Image source={src} style={{ width: "100%", height: "100%" }} contentFit="cover" />
      </View>
    );
  }
  return <ComboPackImage height={height} {...bannerProps} />;
}

const styles = StyleSheet.create({
  wrap: { width: "100%", maxWidth: "100%", backgroundColor: "#0B0B0D", overflow: "hidden" },
  spark: { position: "absolute" },
  row: { flex: 1, flexDirection: "row", alignItems: "stretch", zIndex: 5 },
  textSide: { flex: 0.9, minWidth: 0, justifyContent: "center", paddingLeft: "5%", paddingRight: 6, paddingBottom: "6%", zIndex: 6 },
  headline: { color: "#fff", fontWeight: "900", letterSpacing: -1 },
  script: { color: "#fff", fontStyle: "italic", fontFamily: SERIF, marginTop: 2 },
  pill: { alignSelf: "flex-start", borderWidth: 1.5, borderColor: "#fff", borderRadius: 30, paddingHorizontal: 12, paddingVertical: 4, marginTop: 8, backgroundColor: "rgba(255,255,255,0.08)" },
  pillText: { color: "#fff", fontWeight: "900", letterSpacing: 0.5 },
  stage: { flex: 1.25, minWidth: 0, overflow: "visible", flexDirection: "row", alignItems: "flex-end", justifyContent: "center", paddingRight: "3%" },
  piece: { alignItems: "center", justifyContent: "flex-end" },
  photoCard: { backgroundColor: "#fff", borderRadius: 10, alignItems: "center", justifyContent: "center", overflow: "hidden", shadowColor: "#000", shadowOpacity: 0.5, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, elevation: 6 },
  photo: { width: "92%", height: "92%" },
  qtyBadge: { position: "absolute", right: 3, top: 3, backgroundColor: "#1A2E1A", borderRadius: 6, paddingHorizontal: 5 },
  qtyText: { color: "#fff", fontSize: 10, fontWeight: "900" },
  podium: { backgroundColor: "#ECE7DF", borderTopLeftRadius: 2, borderTopRightRadius: 2, borderLeftWidth: 1, borderRightWidth: 1, borderColor: "#D8D0C4" },
  podiumTop: { height: 3, backgroundColor: GOLD },
  more: { backgroundColor: "#B3261E", alignItems: "center", justifyContent: "center", marginBottom: 6, borderWidth: 2, borderColor: GOLD },
  moreText: { color: "#fff", fontWeight: "900", fontSize: 16 },
  moreSub: { color: "#fff", fontSize: 10, fontWeight: "700" },
  snow: { position: "absolute", left: 0, right: 0, bottom: 0, backgroundColor: "#F4F4F6", zIndex: 8 },
  snowBump: { position: "absolute", bottom: 0, backgroundColor: "#F4F4F6", borderTopLeftRadius: 999, borderTopRightRadius: 999, zIndex: 8 },
});
