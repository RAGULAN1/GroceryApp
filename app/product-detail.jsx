import { useLocalSearchParams } from "expo-router";
import ProductDetailView from "../components/store/ProductDetailView";
import { useCatalog } from "../lib/catalog";
import { getProductById } from "../lib/products";

// Older address: /product-detail?id=d1 (also used by the Products tab).
// New links use /product/<name>, e.g. /product/toor-dal - same page, see app/product/[slug].jsx.
export default function ProductDetailScreen() {
  const params = useLocalSearchParams();
  const products = useCatalog({ includeHidden: true });

  // Look the product up by id; fall back to any fields passed in the URL.
  const product = getProductById(params.id, products) || {
    id: params.id || params.name,
    name: params.name,
    price: params.price,
    mrp: params.mrp,
    unit: params.unit,
    emoji: params.emoji,
    image: params.image,
    category: params.category,
  };

  return <ProductDetailView product={product} />;
}
