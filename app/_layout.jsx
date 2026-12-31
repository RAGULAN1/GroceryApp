import Ionicons from "@expo/vector-icons/Ionicons";
import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import { useFonts } from "expo-font";
import { Stack } from "expo-router";
import AppRefresher from "../components/store/AppRefresher";
import EasyModeLayer from "../components/store/EasyMode";
import InstallAppBanner from "../components/store/InstallAppBanner";
import RoleHome from "../components/store/RoleHome";
import WelcomeIntro from "../components/store/WelcomeIntro";
import { AuthProvider } from "../lib/AuthContext";
import { CartProvider } from "../lib/CartContext";
import { LanguageProvider } from "../lib/i18n";
import { ToastProvider } from "../lib/toast";
import { initDemo } from "../lib/demo";

// Demo shop (/shop-demo): answers Firebase calls in the browser - must run before anything loads data.
initDemo();

// Load the icon fonts up front. When the website pages are built this puts the icons
// into the HTML, so the page matches what the browser draws (no hydration warning)
// and icons show at once instead of popping in.
const ICON_FONTS = { ...Ionicons.font, ...MaterialIcons.font };

export default function RootLayout() {
  useFonts(ICON_FONTS); // the page is shown at once; icons fill in when the font is ready
  return (
    <LanguageProvider>
    <AuthProvider>
      <CartProvider>
        <ToastProvider>
          <Stack screenOptions={{ headerShown: false }}>
            <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
            <Stack.Screen name="admin" options={{ headerShown: false }} />
            <Stack.Screen
              name="product-detail"
              options={{ headerShown: false }}
            />
          </Stack>
          <InstallAppBanner />
          <AppRefresher />
          <RoleHome />
          <WelcomeIntro />
          <EasyModeLayer />
        </ToastProvider>
      </CartProvider>
    </AuthProvider>
    </LanguageProvider>
  );
}
