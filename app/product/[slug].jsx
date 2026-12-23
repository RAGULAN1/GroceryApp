import { useLocalSearchParams } from "expo-router";
import { ShopViewWait } from "../../components/store/NearbyShops";
import ProductDetailView from "../../components/store/ProductDetailView";
import StorePage from "../../components/store/StorePage";
import { useCatalog } from "../../lib/catalog";
import { shopItemFor, useShopView } from "../../lib/market";
import { PRODUCTS_DATA, getProductBySlug, slugify } from "../../lib/products";

// Pre-build one web page per product (/product/toor-dal, /product/cashew-nuts, ...)
// so search engines can index every product.
export function generateStaticParams() {
  return PRODUCTS_DATA.map((p) => ({ slug: slugify(p.name) }));
}

// Buyers see the product as sold by the live shops in their district (owner's flow 2026-12-23).
export default function ProductPage() {
  const { slug } = useLocalSearchParams();
  const catalogue = useCatalog({ includeHidden: true });
  const { products, state, loc } = useShopView(catalogue);
  const base = getProductBySlug(String(slug), catalogue);
  if (state === "static") return <ProductDetailView product={base} />;
  if (state !== "ready") return <StorePage><ShopViewWait state={state} /></StorePage>;
  return <ProductDetailView product={shopItemFor(products, { slug: String(slug), base })} notInDistrict={loc?.district} />;
}
