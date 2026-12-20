import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useLang } from "../lib/i18n";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const pad = (n) => String(n).padStart(2, "0");

/** Typed text -> "DD-MM-YYYY" with the dashes added by itself (12 -> "12-", 1208 -> "12-08-"). */
export function maskDate(text, prev = "") {
  const d = String(text || "").replace(/\D/g, "").slice(0, 8);
  const deleting = String(text || "").length < String(prev || "").length;
  let out = d.slice(0, 2);
  if (d.length > 2 || (d.length === 2 && !deleting)) out += "-";
  if (d.length > 2) out += d.slice(2, 4);
  if (d.length > 4 || (d.length === 4 && !deleting)) out += "-";
  if (d.length > 4) out += d.slice(4);
  return out;
}

/** "31-12-2026" -> { y, m (0-11), d } or null. */
function parse(v) {
  const m = String(v || "").match(/^(\d{1,2})-(\d{1,2})-(\d{4})$/);
  if (!m) return null;
  const dt = new Date(+m[3], +m[2] - 1, +m[1]);
  return dt.getMonth() === +m[2] - 1 ? { y: +m[3], m: +m[2] - 1, d: +m[1] } : null;
}

/**
 * A date box used on every page: the person types DD-MM-YYYY (dashes come by themselves)
 * or taps 📅 to pick from a month calendar (‹ › change the month, month and year can be changed too).
 * value / onChange use "DD-MM-YYYY". english: true keeps the calendar in English (Admin pages).
 */
export default function DateField({ value, onChange, nativeID = "date", style, inputStyle, english = false, placeholder = "DD-MM-YYYY" }) {
  const lang = useLang();
  const t = english ? (s) => s : lang.t;
  const now = new Date();
  const picked = parse(value);
  const [open, setOpen] = useState(false);
  const [view, setView] = useState({ y: now.getFullYear(), m: now.getMonth() });
  const [yearText, setYearText] = useState("");

  const toggle = () => {
    if (!open) {
      const v = picked || { y: now.getFullYear(), m: now.getMonth() };
      setView({ y: v.y, m: v.m });
      setYearText(String(v.y));
    }
    setOpen(!open);
  };
  const go = (y, m) => {
    const dt = new Date(y, m, 1);
    setView({ y: dt.getFullYear(), m: dt.getMonth() });
    setYearText(String(dt.getFullYear()));
  };
  const choose = (d) => {
    onChange(`${pad(d)}-${pad(view.m + 1)}-${view.y}`);
    setOpen(false);
  };

  const first = new Date(view.y, view.m, 1).getDay();
  const count = new Date(view.y, view.m + 1, 0).getDate();
  const cells = [...Array(first).fill(0), ...Array.from({ length: count }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(0);
  const isToday = (d) => d === now.getDate() && view.m === now.getMonth() && view.y === now.getFullYear();
  const isPicked = (d) => picked && d === picked.d && view.m === picked.m && view.y === picked.y;

  return (
    <View style={style}>
      <View style={styles.row}>
        <TextInput
          nativeID={nativeID}
          value={value}
          onChangeText={(v) => onChange(maskDate(v, value))}
          placeholder={placeholder}
          placeholderTextColor="#9AA096"
          keyboardType="number-pad"
          maxLength={10}
          style={[styles.input, inputStyle]}
        />
        <Pressable nativeID={`${nativeID}-cal`} onPress={toggle} style={[styles.calBtn, open && styles.calBtnOn]} accessibilityLabel={t("Pick a date")}>
          <Text style={styles.calIcon}>📅</Text>
        </Pressable>
      </View>
      {open ? (
        <View style={styles.cal} nativeID={`${nativeID}-calendar`}>
          <View style={styles.head}>
            <Pressable nativeID={`${nativeID}-prev`} onPress={() => go(view.y, view.m - 1)} style={styles.arrow}>
              <Text style={styles.arrowText}>‹</Text>
            </Pressable>
            <Text style={styles.monthName} nativeID={`${nativeID}-month`}>{t(MONTHS[view.m])}</Text>
            <TextInput
              nativeID={`${nativeID}-year`}
              value={yearText}
              onChangeText={(v) => {
                const y = v.replace(/\D/g, "").slice(0, 4);
                setYearText(y);
                if (y.length === 4) setView((x) => ({ ...x, y: +y }));
              }}
              keyboardType="number-pad"
              maxLength={4}
              style={styles.year}
            />
            <Pressable nativeID={`${nativeID}-next`} onPress={() => go(view.y, view.m + 1)} style={styles.arrow}>
              <Text style={styles.arrowText}>›</Text>
            </Pressable>
          </View>
          <View style={styles.months}>
            {MONTHS.map((mn, i) => (
              <Pressable key={mn} nativeID={`${nativeID}-m-${i + 1}`} onPress={() => go(view.y, i)} style={[styles.mChip, i === view.m && styles.mChipOn]}>
                <Text style={[styles.mText, i === view.m && styles.on]}>{t(mn.slice(0, 3))}</Text>
              </Pressable>
            ))}
          </View>
          <View style={styles.grid}>
            {DAYS.map((d) => (
              <Text key={d} style={[styles.cell, styles.dayName]}>{t(d)}</Text>
            ))}
            {cells.map((d, i) =>
              d ? (
                <Pressable key={i} nativeID={`${nativeID}-d-${d}`} onPress={() => choose(d)} style={[styles.cell, styles.day, isToday(d) && styles.today, isPicked(d) && styles.pickedDay]}>
                  <Text style={[styles.dayText, isPicked(d) && styles.on]}>{d}</Text>
                </Pressable>
              ) : (
                <View key={i} style={styles.cell} />
              ),
            )}
          </View>
          <View style={styles.foot}>
            <Pressable onPress={() => { go(now.getFullYear(), now.getMonth()); }}>
              <Text style={styles.link}>{t("Today")}</Text>
            </Pressable>
            {value ? (
              <Pressable nativeID={`${nativeID}-clear`} onPress={() => { onChange(""); setOpen(false); }}>
                <Text style={styles.link}>{t("Clear")}</Text>
              </Pressable>
            ) : null}
            <Pressable onPress={() => setOpen(false)}>
              <Text style={styles.link}>{t("Close")}</Text>
            </Pressable>
          </View>
        </View>
      ) : null}
    </View>
  );
}

const GREEN = "#2E7D32";
const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 6 },
  input: { borderWidth: 1, borderColor: "#D5D9D0", borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, backgroundColor: "#fff", fontSize: 15, minWidth: 120, flex: 1 },
  calBtn: { borderWidth: 1, borderColor: "#D5D9D0", borderRadius: 10, paddingHorizontal: 9, paddingVertical: 6, backgroundColor: "#fff" },
  calBtnOn: { borderColor: GREEN, backgroundColor: "#E8F5E9" },
  calIcon: { fontSize: 18 },
  cal: { marginTop: 6, borderWidth: 1, borderColor: "#D5D9D0", borderRadius: 12, padding: 8, backgroundColor: "#fff", width: 290, maxWidth: "100%", gap: 6 },
  head: { flexDirection: "row", alignItems: "center", gap: 6 },
  arrow: { paddingHorizontal: 10, paddingVertical: 2, borderRadius: 8, backgroundColor: "#F1F3EE" },
  arrowText: { fontSize: 20, fontWeight: "800", color: GREEN },
  monthName: { flex: 1, minWidth: 0, textAlign: "center", fontWeight: "800", fontSize: 15, color: "#1A2E1A" },
  year: { width: 64, borderWidth: 1, borderColor: "#D5D9D0", borderRadius: 8, paddingHorizontal: 6, paddingVertical: 4, textAlign: "center", fontWeight: "700" },
  months: { flexDirection: "row", flexWrap: "wrap", gap: 4 },
  mChip: { width: "23.5%", paddingVertical: 4, borderRadius: 8, backgroundColor: "#F1F3EE", alignItems: "center" },
  mChipOn: { backgroundColor: GREEN },
  mText: { fontSize: 13, fontWeight: "700", color: "#1A2E1A" },
  on: { color: "#fff" },
  grid: { flexDirection: "row", flexWrap: "wrap" },
  cell: { width: "14.28%", height: 34, alignItems: "center", justifyContent: "center" },
  dayName: { fontSize: 11, fontWeight: "700", color: "#6B7268", textAlign: "center", lineHeight: 34 },
  day: { borderRadius: 17 },
  today: { borderWidth: 1, borderColor: GREEN },
  pickedDay: { backgroundColor: GREEN },
  dayText: { fontWeight: "600", color: "#1A2E1A" },
  foot: { flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 4 },
  link: { color: GREEN, fontWeight: "800", paddingVertical: 4 },
});
