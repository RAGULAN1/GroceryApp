import LoginScreen from "./login-screen";

/** kadaiveedhistore.com/rider-login - login for delivery riders (opens the Delivery app) only (kept separate from the other logins). */
export default function RiderLogin() {
  return <LoginScreen as="rider" />;
}
