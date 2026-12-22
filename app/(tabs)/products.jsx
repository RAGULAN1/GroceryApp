import { useLocalSearchParams, useRouter } from "expo-router";
import LocationBar from "../../components/store/LocationPicker";
import ProductBrowser from "../../components/store/ProductBrowser";
import Seo from "../../components/store/Seo";
import StorePage from "../../components/store/StorePage";
import { useHydrated } from "../../hooks/use-store-layout";

// Product data lives in lib/products.js (built-in) + the admin panel (lib/catalog.js).
// Re-exported here so older imports keep working.
export { CATEGORIES, PRODUCTS_DATA } from "../../lib/products";

/**
 * Shop page.
 *   /products                                   all products
 *   /products?category=Masala & Spices          the category's product types + all its products
 *   /products?category=...&type=Chilli Powder   every brand of that type, with a comparison table
 */
export default function ProductsScreen() {
  const { category, type } = useLocalSearchParams();
  const router = useRouter();
  // The ready-made /products page is built for "All"; the category from the link is used right after
  // the page takes over (otherwise React #418 / a hydration mismatch on /products?category=...).
  const hydrated = useHydrated();
  const selected = hydrated && typeof category === "string" && category ? category : "All";
  const selectedType = hydrated && typeof type === "string" ? type : "";

  // Category / type are kept in the address, so they survive a refresh and can be shared.
  const setCategory = (name) => router.setParams({ category: name === "All" ? undefined : name, type: undefined });
  const setType = (name) => router.setParams({ type: name || undefined });

  const subject = selectedType || (selected === "All" ? "" : selected);
  return (
    <StorePage>
      <Seo
        title={subject ? `${subject} - Buy Online` : "Shop All Groceries Online"}
        description={
          selectedType
            ? `Compare all brands of ${selectedType} at Kadai Veedhi - prices, pack sizes and price per 100g. Delivered to your door.`
            : `Shop ${selected === "All" ? "groceries" : selected.toLowerCase()} online at Kadai Veedhi: rice, dal, millets, nuts, oils, masala, snacks, soaps and more. Delivered in 2 hours.`
        }
        path={
          selected === "All"
            ? "/products"
            : `/products?category=${encodeURIComponent(selected)}${selectedType ? `&type=${encodeURIComponent(selectedType)}` : ""}`
        }
      />
      {/* products of shops near the chosen area are listed too (Kadai Veedhi delivers them) */}
      <LocationBar style={{ marginTop: 8, marginBottom: 4 }} />
      <ProductBrowser category={selected} onCategoryChange={setCategory} type={selectedType} onTypeChange={setType} />
    </StorePage>
  );
}
