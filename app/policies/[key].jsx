import { useLocalSearchParams } from "expo-router";
import InfoPage from "../../components/store/InfoPage";
import { POLICY_PAGES } from "../../lib/policyTemplates";

// /policies/delivery, /policies/refund, /policies/privacy, /policies/terms
export function generateStaticParams() {
  return Object.keys(POLICY_PAGES)
    .filter((k) => k !== "about")
    .map((key) => ({ key }));
}

export default function PolicyScreen() {
  const { key } = useLocalSearchParams();
  const pageKey = POLICY_PAGES[key] && key !== "about" ? key : "terms";
  return <InfoPage pageKey={pageKey} path={`/policies/${pageKey}`} />;
}
