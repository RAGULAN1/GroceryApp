import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { COLORS } from "../../constants/store";
import { useStoreLayout } from "../../hooks/use-store-layout";
import { useLang } from "../../lib/i18n";
import { submitReview, useProductReviews } from "../../lib/reviews";
import { useToast } from "../../lib/toast";
import Stars, { StarPicker } from "./Stars";

/** Rating summary with 5★-1★ bars, "Write a review" form and the list of reviews. */
export default function ReviewsSection({ product, returnTo }) {
  const router = useRouter();
  const { isWide } = useStoreLayout();
  const { t } = useLang();
  const { showToast } = useToast();
  const { list, average, count, stars } = useProductReviews(product.id);
  const [open, setOpen] = useState(false);
  const [rating, setRating] = useState(0);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [showAll, setShowAll] = useState(false);

  const send = async () => {
    if (!rating) {
      setError(t("Please choose 1 to 5 stars."));
      return;
    }
    setBusy(true);
    setError("");
    const res = await submitReview(product.id, rating, text);
    setBusy(false);
    if (res.needLogin) {
      router.push({ pathname: "/login-screen", params: { returnTo } });
      return;
    }
    if (!res.ok) {
      setError(t("Could not save your review. Please try again."));
      return;
    }
    setOpen(false);
    setRating(0);
    setText("");
    showToast(t("Thank you! Your review is posted."));
  };

  const shown = showAll ? list : list.slice(0, 5);

  return (
    <View style={styles.wrap}>
      <Text style={styles.title}>{t("Customer reviews")}</Text>
      <View style={[styles.layout, isWide && { flexDirection: "row", alignItems: "flex-start" }]}>
        <View style={[styles.summary, isWide && { width: 300 }]}>
          {count > 0 ? (
            <>
              <View style={styles.avgRow}>
                <Stars value={average} size={22} />
                <Text style={styles.avgText}>{t("{avg} out of 5", { avg: average.toFixed(1) })}</Text>
              </View>
              <Text style={styles.muted}>{t(count === 1 ? "{n} rating" : "{n} ratings", { n: count })}</Text>
              {[5, 4, 3, 2, 1].map((s) => {
                const pct = count ? Math.round((stars[s] / count) * 100) : 0;
                return (
                  <View key={s} style={styles.barRow}>
                    <Text style={styles.barLabel}>{t("{s} star", { s })}</Text>
                    <View style={styles.barBg}>
                      <View style={[styles.barFill, { width: `${pct}%` }]} />
                    </View>
                    <Text style={styles.barPct}>{pct}%</Text>
                  </View>
                );
              })}
            </>
          ) : (
            <Text style={styles.muted}>{t("No reviews yet. Be the first to review this product!")}</Text>
          )}

          <View style={styles.divider} />
          <Text style={styles.writeTitle}>{t("Review this product")}</Text>
          <Text style={styles.muted}>{t("Share your thoughts with other customers")}</Text>
          {!open ? (
            <Pressable style={styles.writeBtn} onPress={() => setOpen(true)}>
              <Text style={styles.writeBtnText}>{t("Write a review")}</Text>
            </Pressable>
          ) : (
            <View style={styles.form}>
              <StarPicker value={rating} onChange={setRating} />
              <TextInput
                style={styles.input}
                placeholder={t("What did you like or dislike? (optional)")}
                placeholderTextColor="#9AA196"
                value={text}
                onChangeText={setText}
                multiline
                maxLength={1000}
              />
              {error ? <Text style={styles.error}>{error}</Text> : null}
              <View style={styles.formBtns}>
                <Pressable style={styles.cancelBtn} onPress={() => setOpen(false)}>
                  <Text style={styles.cancelText}>{t("Cancel")}</Text>
                </Pressable>
                <Pressable style={[styles.submitBtn, busy && { opacity: 0.6 }]} onPress={send} disabled={busy}>
                  <Text style={styles.submitText}>{busy ? "…" : t("Submit review")}</Text>
                </Pressable>
              </View>
              <Text style={styles.note}>{t("You need to be logged in. Your first name is shown with your review.")}</Text>
            </View>
          )}
        </View>

        <View style={{ flex: 1, gap: 12 }}>
          {shown.map((r) => (
            <View key={r.id} style={styles.review}>
              <View style={styles.reviewHead}>
                <View style={styles.avatar}>
                  <Text style={styles.avatarText}>{r.name.charAt(0).toUpperCase()}</Text>
                </View>
                <Text style={styles.reviewName}>{r.name}</Text>
              </View>
              <View style={styles.reviewStars}>
                <Stars value={r.rating} size={14} />
                {r.createdAt ? (
                  <Text style={styles.muted}>
                    {"  "}
                    {new Date(r.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}
                  </Text>
                ) : null}
              </View>
              {r.text ? <Text style={styles.reviewText}>{r.text}</Text> : null}
            </View>
          ))}
          {list.length > 5 && !showAll ? (
            <Pressable onPress={() => setShowAll(true)}>
              <Text style={styles.more}>{t("See all {n} reviews", { n: list.length })}</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: 40 },
  title: { fontSize: 22, fontWeight: "800", color: COLORS.text, marginBottom: 14 },
  layout: { gap: 24 },
  summary: { backgroundColor: COLORS.white, borderRadius: 16, borderWidth: 1, borderColor: COLORS.border, padding: 18 },
  avgRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  avgText: { fontSize: 16, fontWeight: "700", color: COLORS.text },
  muted: { fontSize: 13, color: COLORS.muted, marginTop: 4 },
  barRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 8 },
  barLabel: { width: 48, fontSize: 13, color: COLORS.terracotta },
  barBg: { flex: 1, height: 14, borderRadius: 4, backgroundColor: "#EFEBE1", overflow: "hidden", borderWidth: 1, borderColor: "#E2DCCD" },
  barFill: { height: "100%", backgroundColor: "#E8A317" },
  barPct: { width: 38, fontSize: 13, color: COLORS.muted, textAlign: "right" },
  divider: { height: 1, backgroundColor: COLORS.border, marginVertical: 16 },
  writeTitle: { fontSize: 16, fontWeight: "800", color: COLORS.text },
  writeBtn: { marginTop: 12, borderWidth: 1.5, borderColor: COLORS.border, borderRadius: 10, paddingVertical: 10, alignItems: "center" },
  writeBtnText: { fontWeight: "700", color: COLORS.text },
  form: { marginTop: 12, gap: 10 },
  input: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 10, padding: 10, minHeight: 90, textAlignVertical: "top", fontSize: 14, color: COLORS.text, backgroundColor: COLORS.cream },
  error: { color: COLORS.danger, fontSize: 13 },
  formBtns: { flexDirection: "row", gap: 10 },
  cancelBtn: { borderWidth: 1.5, borderColor: COLORS.border, borderRadius: 10, paddingVertical: 10, paddingHorizontal: 16 },
  cancelText: { color: COLORS.muted, fontWeight: "700" },
  submitBtn: { flex: 1, backgroundColor: COLORS.terracotta, borderRadius: 10, paddingVertical: 10, alignItems: "center" },
  submitText: { color: "#fff", fontWeight: "800" },
  note: { fontSize: 11, color: COLORS.muted },
  review: { backgroundColor: COLORS.white, borderRadius: 14, borderWidth: 1, borderColor: COLORS.border, padding: 14 },
  reviewHead: { flexDirection: "row", alignItems: "center", gap: 8 },
  avatar: { width: 28, height: 28, borderRadius: 14, backgroundColor: COLORS.greenSoft, alignItems: "center", justifyContent: "center" },
  avatarText: { fontWeight: "800", color: COLORS.green },
  reviewName: { fontSize: 14, fontWeight: "700", color: COLORS.text },
  reviewStars: { flexDirection: "row", alignItems: "center", marginTop: 6 },
  reviewText: { fontSize: 14, color: "#3A4238", marginTop: 6, lineHeight: 21 },
  more: { color: COLORS.terracotta, fontWeight: "700" },
});
