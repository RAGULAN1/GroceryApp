import { useLocalSearchParams } from "expo-router";
import { ShopViewWait } from "../components/store/NearbyShops";
import ProductDetailView from "../components/store/ProductDetailView";
import StorePage from "../components/store/StorePage";
import { useCatalog } from "../lib/catalog";
import { shopItemFor, useShopView } from "../lib/market";
import { getProductById } from "../lib/products";

// Older address: /product-detail?id=d1 (also used by the Products tab).
// New links use /product/<name>, e.g. /product/toor-dal - same page, see app/product/[slug].jsx.
// Buyers see the product as sold by the live shops in their district.
export default function ProductDetailScreen() {
  const params = useLocalSearchParams();
  const catalogue = useCatalog({ includeHidden: true });
  const { products, state, loc } = useShopView(catalogue);
  const base = getProductById(params.id, catalogue);
  if (state === "static") return <ProductDetailView product={base} />;
  if (state !== "ready") return <StorePage><ShopViewWait state={state} /></StorePage>;
  return <ProductDetailView product={shopItemFor(products, { id: params.id, base })} notInDistrict={loc?.district} />;
}
