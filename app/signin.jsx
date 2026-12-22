import { Redirect, useLocalSearchParams } from "expo-router";

/** kadaiveedhistore.com/signin - customer login (shops: /shop-login, admin and staff: /admin-login; all still work here too). */
export default function SignIn() {
  const params = useLocalSearchParams();
  return <Redirect href={{ pathname: "/login-screen", params }} />;
}
