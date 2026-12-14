import { Stack } from "expo-router";
import { AuthProvider } from "../lib/AuthContext";
import { CartProvider } from "../lib/CartContext";
import { LanguageProvider } from "../lib/i18n";
import { ToastProvider } from "../lib/toast";

export default function RootLayout() {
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
        </ToastProvider>
      </CartProvider>
    </AuthProvider>
    </LanguageProvider>
  );
}
