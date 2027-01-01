import { useEffect, useState } from "react";
import { Pressable, Text } from "react-native";
import { backupHealth } from "../../lib/backupHealth";
import { checkBackups } from "../../lib/push";

// Red bar at the top of Admin when the daily backup is missing or not complete (owner only). Nothing is shown when all is well.
export default function BackupBar({ tab, onOpen }) {
  const [health, setHealth] = useState(null);
  useEffect(() => {
    let on = true;
    checkBackups().then((b) => on && setHealth(b ? backupHealth(b) : null));
    return () => {
      on = false;
    };
  }, [tab]);
  if (!health || health.ok || tab === "server") return null;
  return (
    <Pressable nativeID="backup-bar" accessibilityRole="button" onPress={onOpen} style={{ backgroundColor: "#B3261E", borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10, marginBottom: 12 }}>
      <Text style={{ color: "#fff", fontWeight: "800" }}>⚠️ {health.text} Tap to see.</Text>
    </Pressable>
  );
}
