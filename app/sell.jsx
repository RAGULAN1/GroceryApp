import { Redirect } from "expo-router";

/** Old "Sell on Kadai Veedhi" link: shop logins are now created by Kadai Veedhi - shop owners contact us. */
export default function OldSellLink() {
  return <Redirect href="/contact" />;
}
