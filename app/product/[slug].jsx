import { useLocalSearchParams } from "expo-router";
import ProductDetailView from "../../components/store/ProductDetailView";
import { useCatalog } from "../../lib/catalog";
import { PRODUCTS_DATA, getProductBySlug, slugify } from "../../lib/products";

// Pre-build one web page per product (/product/toor-dal, /product/cashew-nuts, ...)
// so search engines can index every product.
export function generateStaticParams() {
  return PRODUCTS_DATA.map((p) => ({ slug: slugify(p.name) }));
}

export default function ProductPage() {
  const { slug } = useLocalSearchParams();
  const products = useCatalog({ includeHidden: true });
  return <ProductDetailView product={getProductBySlug(String(slug), products)} />;
}
