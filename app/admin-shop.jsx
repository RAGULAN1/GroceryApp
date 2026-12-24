import { useLocalSearchParams } from "expo-router";
import { ActivityIndicator, View } from "react-native";
import Seo from "../components/store/Seo";
import { COLORS } from "../constants/store";
import { useHydrated } from "../hooks/use-store-layout";
import { SellerScreen } from "./seller";

/**
 * /admin-shop?id=<shopId> - the Super Admin opens any partner shop's screen (Admin -> Shops -> ⋮ -> Open shop screen)
 * with every page: orders, billing, add stock, sales, stock report, products, master, settings, team.
 * Uses the Admin login (lib/session.js picks kadai_admin on /admin... pages), so the shop's own login is not needed.
 */
export default function AdminShopScreen() {
  const { id } = useLocalSearchParams();
  const hydrated = useHydrated();
  const shopId = hydrated && typeof id === "string" ? id : "";
  return (
    <View style={{ flex: 1 }}>
      <Seo title="Shop screen - Admin" path="/admin-shop" noindex />
      {shopId ? <SellerScreen key={shopId} viewShopId={shopId} /> : <ActivityIndicator color={COLORS.green} style={{ marginTop: 60 }} />}
    </View>
  );
}
