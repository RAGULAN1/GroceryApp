import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { COLORS } from "../../constants/store";
import { useLang } from "../../lib/i18n";
import { showAlert } from "../../lib/alert";
import { code128Svg } from "../../lib/code128";
import { ensureCodes, showCode } from "../../lib/productCodes";
import { fetchListings } from "../../lib/shops";
import { formatPrice } from "../../lib/price";

const rs = (v) => formatPrice(Math.round(Number(v) * 100) / 100);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

// label sheets: A4 paper (normal printer) or a label printer roll
export const LABEL_SIZES = [
  ["a4small", "A4 - small (40 a page)", { w: 47, h: 25, cols: 4 }],
  ["a4big", "A4 - big (21 a page)", { w: 63, h: 38, cols: 3 }],
  ["roll", "Label printer 50 × 25 mm", { w: 50, h: 25, cols: 1, roll: true }],
];

/** What the barcode on a label holds: the packet's barcode, else the product code (MA01) - both scan in Counter billing. */
export const labelCode = (p) => String(p.barcode || "").trim() || String(p.code || "");

/** The printable HTML page for the labels ([{ p, n }]). */
export function labelsHtml(shop, rows, sizeKey, { price = true } = {}) {
  const size = (LABEL_SIZES.find(([k]) => k === sizeKey) || LABEL_SIZES[0])[2];
  const one = (p) => {
    const code = labelCode(p);
    const mrp = Number(p.mrp) > Number(p.price) ? `<s>MRP ${esc(rs(p.mrp))}</s> ` : "";
    return `<div class="l"><div class="s">${esc(shop.shopName)}</div><div class="n">${esc(p.name)} <span>${esc(p.unit)}</span></div>${
      price ? `<div class="p">${mrp}${esc(rs(p.price))}</div>` : ""
    }${code ? `<div class="b">${code128Svg(code, { height: 34, module: 1 })}</div><div class="c">${esc(p.barcode ? code : showCode(code))}</div>` : ""}</div>`;
  };
  const labels = rows.flatMap(({ p, n }) => Array.from({ length: n }, () => one(p))).join("");
  const page = size.roll ? `@page{size:${size.w}mm ${size.h}mm;margin:0}` : "@page{size:A4;margin:8mm}";
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Labels</title><style>${page}
body{margin:0;font-family:Arial,sans-serif}
.g{display:grid;grid-template-columns:repeat(${size.cols},${size.w}mm);gap:${size.roll ? 0 : 1}mm}
.l{width:${size.w}mm;height:${size.h}mm;box-sizing:border-box;padding:1mm 1.5mm;overflow:hidden;text-align:center;${size.roll ? "page-break-after:always;" : "border:0.2mm dashed #bbb;"}}
.s{font-size:6pt;color:#555;white-space:nowrap;overflow:hidden}
.n{font-size:8pt;font-weight:bold;line-height:1.1;max-height:2.2em;overflow:hidden}.n span{font-weight:normal}
.p{font-size:11pt;font-weight:900}.p s{font-size:7pt;font-weight:normal;color:#555}
.b svg{max-width:100%;height:${size.h > 30 ? 12 : 8}mm}.c{font-size:6.5pt;letter-spacing:.5px}
</style></head><body><div class="g">${labels}</div><script>window.onload=function(){print()}</script></body></html>`;
}

/**
 * Shop screen -> Billing -> 🏷 Labels: print price / barcode labels for products on a normal printer (A4)
 * or a label printer. The barcode is the packet's barcode or the product code, so it scans at the counter.
 */
export default function LabelsTab({ shop }) {
  const { t } = useLang();
  const [list, setList] = useState(null);
  const [q, setQ] = useState("");
  const [pick, setPick] = useState({}); // listingId -> how many labels
  const [size, setSize] = useState("a4small");
  const [price, setPrice] = useState(true);

  useEffect(() => {
    fetchListings(shop.id, { signedIn: true })
      .then((l) => ensureCodes(shop.id, l).catch(() => l))
      .then((l) => setList(l.filter((x) => x.active !== false)))
      .catch((e) => {
        setList([]);
        showAlert(t("Could not load"), e.message);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- load once per shop
  }, [shop.id]);

  const sq = q.trim().toLowerCase().replace(/^#/, "");
  const shown = useMemo(() => (list || []).filter((p) => !sq || `${p.name} ${p.nameTa || ""} ${p.code || ""} ${p.barcode || ""}`.toLowerCase().includes(sq)).slice(0, 200), [list, sq]);
  const rows = (list || []).filter((p) => pick[p.id] > 0).map((p) => ({ p, n: pick[p.id] }));
  const count = rows.reduce((a, r) => a + r.n, 0);
  const setN = (id, n) => setPick((x) => ({ ...x, [id]: Math.max(0, Math.min(500, n)) }));

  const print = () => {
    if (!count) return showAlert(t("Choose products"), t("Tap + next to the products you want labels for."));
    if (Platform.OS !== "web") return;
    const w = window.open("", "_blank");
    if (!w) return showAlert(t("Could not open"), t("Please allow pop-ups for this site, then try again."));
    w.document.write(labelsHtml(shop, rows, size, { price }));
    w.document.close();
  };

  if (list === null) return <ActivityIndicator color={COLORS.green} style={{ marginVertical: 30 }} />;
  return (
    <View style={{ gap: 12 }}>
      <View style={styles.card}>
        <Text style={styles.h2}>🏷 {t("Labels")}</Text>
        <Text style={styles.muted}>{t("Print price and barcode labels for shelves or packets. The barcode scans in Counter billing.")}</Text>
        <Text style={styles.label}>{t("Paper")}</Text>
        <View style={styles.row}>
          {LABEL_SIZES.map(([k, l]) => (
            <Pressable key={k} nativeID={`lab-size-${k}`} onPress={() => setSize(k)} style={[styles.chip, size === k && styles.chipOn]}>
              <Text style={[styles.chipText, size === k && { color: "#fff" }]}>{t(l)}</Text>
            </Pressable>
          ))}
        </View>
        <Pressable nativeID="lab-price" onPress={() => setPrice(!price)} style={[styles.chip, { alignSelf: "flex-start" }, price && styles.chipOn]}>
          <Text style={[styles.chipText, price && { color: "#fff" }]}>{price ? "☑" : "☐"} {t("Show the price")}</Text>
        </Pressable>
        <View style={styles.row}>
          <Pressable nativeID="lab-print" onPress={print} style={[styles.btn, styles.btnSolid, !count && { opacity: 0.5 }]}>
            <Text style={[styles.btnText, { color: "#fff" }]}>🖨 {t("Print {n} labels", { n: count })}</Text>
          </Pressable>
          {count ? (
            <Pressable nativeID="lab-clear" onPress={() => setPick({})} style={styles.btn}>
              <Text style={styles.btnText}>{t("Clear")}</Text>
            </Pressable>
          ) : null}
        </View>
      </View>

      <View style={styles.card}>
        <TextInput nativeID="lab-search" value={q} onChangeText={setQ} placeholder={t("Barcode, code (#MA01) or name")} placeholderTextColor="#9AA096" style={styles.input} />
        {shown.length === 0 ? <Text style={styles.muted}>{t("No products found.")}</Text> : null}
        {shown.map((p) => (
          <View key={p.id} style={styles.pickRow} nativeID={`lab-row-${p.id}`}>
            <Text style={styles.code}>{showCode(p.code)}</Text>
            <View style={{ flex: 1 }}>
              <Text>
                {p.emoji || "🛒"} {p.name} <Text style={styles.muted}>{p.unit}</Text>
              </Text>
              <Text style={styles.muted}>
                {rs(p.price)}
                {p.barcode ? ` · ${p.barcode}` : ""}
              </Text>
            </View>
            {pick[p.id] ? (
              <>
                <Pressable nativeID={`lab-minus-${p.id}`} onPress={() => setN(p.id, pick[p.id] - 1)} style={styles.qtyBtn}>
                  <Text style={styles.qtyBtnText}>−</Text>
                </Pressable>
                <TextInput nativeID={`lab-n-${p.id}`} value={String(pick[p.id])} onChangeText={(v) => setN(p.id, Number(v.replace(/\D/g, "")) || 0)} keyboardType="numeric" selectTextOnFocus style={[styles.input, styles.qtyInput]} />
              </>
            ) : null}
            <Pressable nativeID={`lab-plus-${p.id}`} onPress={() => setN(p.id, (pick[p.id] || 0) + 1)} style={styles.qtyBtn}>
              <Text style={styles.qtyBtnText}>+</Text>
            </Pressable>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: COLORS.white, borderRadius: 14, borderWidth: 1.5, borderColor: COLORS.border, padding: 14, gap: 8 },
  h2: { fontSize: 18, fontWeight: "900", color: COLORS.text },
  muted: { color: COLORS.muted, fontSize: 13 },
  label: { fontWeight: "800", color: COLORS.text, marginTop: 4 },
  row: { flexDirection: "row", gap: 8, alignItems: "center", flexWrap: "wrap" },
  input: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, backgroundColor: "#fff", color: COLORS.text, fontSize: 15, minWidth: 0 },
  qtyInput: { width: 60, textAlign: "center", fontWeight: "900", paddingHorizontal: 4 },
  btn: { borderWidth: 1.5, borderColor: COLORS.green, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10, alignItems: "center", justifyContent: "center" },
  btnSolid: { backgroundColor: COLORS.green },
  btnText: { color: COLORS.green, fontWeight: "800" },
  pickRow: { flexDirection: "row", gap: 8, alignItems: "center", paddingVertical: 8, borderTopWidth: 1, borderTopColor: COLORS.border },
  code: { color: COLORS.terracotta, fontWeight: "900", minWidth: 52 },
  qtyBtn: { width: 36, height: 36, borderRadius: 10, borderWidth: 1.5, borderColor: COLORS.green, alignItems: "center", justifyContent: "center" },
  qtyBtnText: { fontSize: 18, fontWeight: "900", color: COLORS.green },
  chip: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 18, paddingHorizontal: 12, paddingVertical: 7 },
  chipOn: { backgroundColor: COLORS.green, borderColor: COLORS.green },
  chipText: { fontWeight: "800", color: COLORS.text },
});
