import Ionicons from "@expo/vector-icons/Ionicons";
import { Tabs } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { COLORS } from "../../constants/store";
import { useStoreLayout } from "../../hooks/use-store-layout";
import { useCart } from "../../lib/CartContext";
import { useLang } from "../../lib/i18n";

export default function TabLayout() {
  const { isWide } = useStoreLayout();
  const { cartCount } = useCart();
  const insets = useSafeAreaInsets();
  const { t } = useLang();

  const icon = (name) =>
    function TabIcon({ color, focused }) {
      return <Ionicons name={focused ? name : `${name}-outline`} size={22} color={color} />;
    };

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: COLORS.green,
        tabBarInactiveTintColor: "#8A9286",
        tabBarLabelStyle: { fontSize: 11, fontWeight: "600", lineHeight: 14, marginTop: 2, flexShrink: 0, minHeight: 14 },
        tabBarItemStyle: { paddingVertical: 2 },
        // The website header has its own menu, so the bottom bar is only shown on phones.
        tabBarStyle: isWide
          ? { display: "none" }
          : {
              backgroundColor: COLORS.white,
              borderTopWidth: 1,
              borderTopColor: COLORS.border,
              height: 64 + insets.bottom,
              paddingBottom: 6 + insets.bottom,
              paddingTop: 4,
            },
      }}
    >
      <Tabs.Screen name="index" options={{ title: t("Home"), tabBarIcon: icon("home") }} />
      <Tabs.Screen name="products" options={{ title: t("Shop"), tabBarIcon: icon("grid") }} />
      <Tabs.Screen
        name="cart"
        options={{
          title: t("Cart"),
          tabBarIcon: icon("bag-handle"),
          tabBarBadge: cartCount > 0 ? cartCount : undefined,
          tabBarBadgeStyle: { backgroundColor: COLORS.terracotta, fontSize: 10 },
        }}
      />
      <Tabs.Screen name="login" options={{ title: t("Account"), tabBarIcon: icon("person") }} />
    </Tabs>
  );
}
