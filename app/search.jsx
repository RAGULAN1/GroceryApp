import { useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import ProductBrowser from "../components/store/ProductBrowser";
import Seo from "../components/store/Seo";
import StorePage from "../components/store/StorePage";
import { useLang } from "../lib/i18n";

export default function SearchScreen() {
  const params = useLocalSearchParams();
  // Starts empty like the pre-built page (no ?q= there) - the effect below fills it in after loading,
  // otherwise React reports a "hydration" mismatch.
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState(query);
  const [category, setCategory] = useState("All");
  const timer = useRef(null);
  const { t } = useLang();

  // A new search typed in the website header arrives as ?q=...
  useEffect(() => {
    if (typeof params.q === "string") setQuery(params.q);
  }, [params.q]);

  useEffect(() => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setDebounced(query), 250);
    return () => clearTimeout(timer.current);
  }, [query]);

  return (
    <StorePage headerProps={{ searchValue: query, onSearchChange: setQuery, autoFocusSearch: true }}>
      <Seo title="Search" path="/search" noindex />
      <ProductBrowser
        query={debounced}
        category={category}
        onCategoryChange={setCategory}
        title={debounced ? undefined : t("Search products")}
      />
    </StorePage>
  );
}
