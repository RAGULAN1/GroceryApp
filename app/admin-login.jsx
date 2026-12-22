import LoginScreen from "./login-screen";

/** kadaiveedhistore.com/admin-login - login for Kadai Veedhi owner, staff and delivery riders only (kept separate from the other logins). */
export default function AdminLogin() {
  return <LoginScreen as="admin" />;
}
