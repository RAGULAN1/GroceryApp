import { Linking, StyleSheet, Text, View } from "react-native";
import { COLORS } from "../../constants/store";

/**
 * Shows plain text written in Admin -> Store:
 *   "## Heading"  -> heading
 *   "- item"      -> bullet point
 *   empty line    -> new paragraph
 * Web addresses and email addresses become links.
 */
export default function RichText({ text }) {
  const blocks = [];
  let para = [];
  let bullets = [];
  const flushPara = () => {
    if (para.length) blocks.push({ type: "p", text: para.join(" ") });
    para = [];
  };
  const flushBullets = () => {
    if (bullets.length) blocks.push({ type: "ul", items: bullets });
    bullets = [];
  };

  String(text || "")
    .replace(/\r/g, "")
    .split("\n")
    .forEach((raw) => {
      const line = raw.trim();
      if (!line) {
        flushPara();
        flushBullets();
      } else if (line.startsWith("## ")) {
        flushPara();
        flushBullets();
        blocks.push({ type: "h", text: line.slice(3) });
      } else if (/^[-•*] /.test(line)) {
        flushPara();
        bullets.push(line.slice(2));
      } else {
        flushBullets();
        para.push(line);
      }
    });
  flushPara();
  flushBullets();

  return (
    <View>
      {blocks.map((b, i) => {
        if (b.type === "h") return <Text key={i} style={styles.h}>{b.text}</Text>;
        if (b.type === "ul")
          return (
            <View key={i} style={styles.ul}>
              {b.items.map((it, j) => (
                <View key={j} style={styles.li}>
                  <Text style={styles.dot}>•</Text>
                  <Text style={styles.p}>
                    <Linked text={it} />
                  </Text>
                </View>
              ))}
            </View>
          );
        return (
          <Text key={i} style={[styles.p, styles.para]}>
            <Linked text={b.text} />
          </Text>
        );
      })}
    </View>
  );
}

function Linked({ text }) {
  const parts = String(text).split(/(https?:\/\/[^\s]+|[\w.+-]+@[\w-]+\.[\w.]+)/g);
  return parts.map((part, i) => {
    if (/^https?:\/\//.test(part))
      return (
        <Text key={i} style={styles.link} onPress={() => Linking.openURL(part)}>
          {part}
        </Text>
      );
    if (/^[\w.+-]+@[\w-]+\.[\w.]+$/.test(part))
      return (
        <Text key={i} style={styles.link} onPress={() => Linking.openURL(`mailto:${part}`)}>
          {part}
        </Text>
      );
    return part;
  });
}

const styles = StyleSheet.create({
  h: { fontSize: 19, fontWeight: "800", color: COLORS.text, marginTop: 22, marginBottom: 8 },
  p: { fontSize: 15, lineHeight: 24, color: "#3A4238", flexShrink: 1 },
  para: { marginBottom: 10 },
  ul: { marginBottom: 10, gap: 4 },
  li: { flexDirection: "row", gap: 8, paddingLeft: 4 },
  dot: { fontSize: 15, lineHeight: 24, color: COLORS.terracotta },
  link: { color: COLORS.terracotta, textDecorationLine: "underline" },
});
