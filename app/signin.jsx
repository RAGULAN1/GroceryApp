import { Redirect, useLocalSearchParams } from "expo-router";

/** kadaiveedhistore.com/signin - the one login link for customers, shop owners and staff. */
export default function SignIn() {
  const params = useLocalSearchParams();
  return <Redirect href={{ pathname: "/login-screen", params }} />;
}
