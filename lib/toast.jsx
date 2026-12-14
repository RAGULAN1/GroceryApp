import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { Animated, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { COLORS } from "../constants/store";

const ToastContext = createContext({ showToast: () => {} });

/**
 * Small message that slides up at the bottom of the screen for a few seconds.
 * Used for non-blocking messages like "Added to cart".
 *
 *   const { showToast } = useToast();
 *   showToast("Toor Dal added to cart", { actionLabel: "View cart", onAction: () => router.push("/cart") });
 */
export function ToastProvider({ children }) {
  const insets = useSafeAreaInsets();
  const [toast, setToast] = useState(null);
  const anim = useRef(new Animated.Value(0)).current;
  const timer = useRef(null);

  const hide = useCallback(() => {
    Animated.timing(anim, { toValue: 0, duration: 180, useNativeDriver: Platform.OS !== "web" }).start(() =>
      setToast(null),
    );
  }, [anim]);

  const showToast = useCallback(
    (message, options = {}) => {
      clearTimeout(timer.current);
      setToast({ message, ...options });
      Animated.timing(anim, { toValue: 1, duration: 200, useNativeDriver: Platform.OS !== "web" }).start();
      timer.current = setTimeout(hide, options.duration || 2600);
    },
    [anim, hide],
  );

  useEffect(() => () => clearTimeout(timer.current), []);

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      {toast && (
        <View style={[styles.wrap, { bottom: insets.bottom + 76, pointerEvents: "box-none" }]}>
          <Animated.View
            style={[
              styles.toast,
              toast.type === "error" && styles.toastError,
              { opacity: anim, transform: [{ translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [20, 0] }) }] },
            ]}
          >
            <Text style={styles.text} numberOfLines={2}>
              {toast.message}
            </Text>
            {toast.actionLabel ? (
              <Pressable
                onPress={() => {
                  hide();
                  toast.onAction?.();
                }}
                hitSlop={8}
              >
                <Text style={styles.action}>{toast.actionLabel}</Text>
              </Pressable>
            ) : null}
          </Animated.View>
        </View>
      )}
    </ToastContext.Provider>
  );
}

export const useToast = () => useContext(ToastContext);

const styles = StyleSheet.create({
  wrap: { position: "absolute", left: 16, right: 16, alignItems: "center", zIndex: 1000 },
  toast: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
    maxWidth: 480,
    width: "100%",
    backgroundColor: COLORS.green,
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 16,
    boxShadow: "0 6px 20px rgba(0,0,0,0.18)",
  },
  toastError: { backgroundColor: COLORS.danger },
  text: { flex: 1, color: "#fff", fontSize: 14, fontWeight: "500" },
  action: { color: "#F6C9A9", fontSize: 14, fontWeight: "700" },
});
