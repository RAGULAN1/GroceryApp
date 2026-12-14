import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { COLORS } from "../../constants/store";
import { useStoreLayout } from "../../hooks/use-store-layout";

/**
 * Sliding promo banners with dots, arrows (wide screens) and auto-advance.
 * slides: [{ key, eyebrow, title, subtitle, cta, emoji, bg, fg, accent, onPress }]
 */
export default function PromoCarousel({ slides, interval = 5000 }) {
  const { isWide } = useStoreLayout();
  const scrollRef = useRef(null);
  const [width, setWidth] = useState(0);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const height = isWide ? 300 : 236;

  const goTo = (i) => {
    const next = (i + slides.length) % slides.length;
    setIndex(next);
    scrollRef.current?.scrollTo({ x: next * width, animated: true });
  };

  useEffect(() => {
    if (!width || paused || slides.length < 2) return;
    const t = setTimeout(() => goTo(index + 1), interval);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- goTo only depends on index/width
  }, [index, width, paused, interval, slides.length]);

  return (
    <View
      style={[styles.wrap, { height }]}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      {width > 0 && (
        <ScrollView
          ref={scrollRef}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          scrollEventThrottle={32}
          onScroll={(e) => {
            const i = Math.round(e.nativeEvent.contentOffset.x / width);
            if (i !== index && i >= 0 && i < slides.length) setIndex(i);
          }}
          onScrollBeginDrag={() => setPaused(true)}
          onScrollEndDrag={() => setPaused(false)}
        >
          {slides.map((s) => (
            <Pressable key={s.key} onPress={s.onPress} style={[styles.slide, { width, height, backgroundColor: s.bg }]}>
              <View style={[styles.textCol, { paddingHorizontal: isWide ? 48 : 20 }]}>
                {s.eyebrow ? <Text style={[styles.eyebrow, { color: s.accent }]}>{s.eyebrow}</Text> : null}
                <Text style={[styles.title, { color: s.fg, fontSize: isWide ? 38 : 24 }]} numberOfLines={2}>
                  {s.title}
                </Text>
                {s.subtitle ? (
                  <Text style={[styles.subtitle, { color: s.fg, fontSize: isWide ? 16 : 13 }]} numberOfLines={2}>
                    {s.subtitle}
                  </Text>
                ) : null}
                {s.cta ? (
                  <View style={[styles.cta, { backgroundColor: s.accent }]}>
                    <Text style={styles.ctaText}>{s.cta} →</Text>
                  </View>
                ) : null}
              </View>
              <Text style={[styles.emoji, { fontSize: isWide ? 150 : 76, marginRight: isWide ? 56 : 12 }]}>{s.emoji}</Text>
            </Pressable>
          ))}
        </ScrollView>
      )}

      {isWide && slides.length > 1 && (
        <>
          <Pressable style={[styles.arrow, { left: 14 }]} onPress={() => goTo(index - 1)} accessibilityLabel="Previous slide">
            <Ionicons name="chevron-back" size={22} color={COLORS.green} />
          </Pressable>
          <Pressable style={[styles.arrow, { right: 14 }]} onPress={() => goTo(index + 1)} accessibilityLabel="Next slide">
            <Ionicons name="chevron-forward" size={22} color={COLORS.green} />
          </Pressable>
        </>
      )}

      <View style={styles.dots}>
        {slides.map((s, i) => (
          <Pressable key={s.key} onPress={() => goTo(i)} hitSlop={6} accessibilityLabel={`Go to slide ${i + 1}`}>
            <View style={[styles.dot, i === index && styles.dotActive]} />
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { borderRadius: 20, overflow: "hidden", backgroundColor: COLORS.greenSoft },
  slide: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  textCol: { flex: 1, gap: 8 },
  eyebrow: { fontSize: 12, fontWeight: "800", letterSpacing: 1.2, textTransform: "uppercase" },
  title: { fontWeight: "800", letterSpacing: -0.5 },
  subtitle: { opacity: 0.85, lineHeight: 20 },
  cta: { alignSelf: "flex-start", borderRadius: 10, paddingHorizontal: 18, paddingVertical: 10, marginTop: 8 },
  ctaText: { color: "#fff", fontWeight: "700", fontSize: 14 },
  emoji: {},
  arrow: {
    position: "absolute",
    top: "50%",
    marginTop: -20,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "rgba(255,255,255,0.9)",
    alignItems: "center",
    justifyContent: "center",
  },
  dots: { position: "absolute", bottom: 12, left: 0, right: 0, flexDirection: "row", justifyContent: "center", gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: "rgba(26,46,26,0.25)" },
  dotActive: { width: 22, backgroundColor: COLORS.green },
});
