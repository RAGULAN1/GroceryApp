import AsyncStorage from "@react-native-async-storage/async-storage";
import { usePathname, useRouter } from "expo-router";
import { useEffect } from "react";
import { Platform } from "react-native";
import { fetchMyShop } from "../../lib/shops";
import { isRiderOnly } from "../../lib/staff";

const DONE = "kv_role_home"; // once per app opening (sessionStorage), so "Shop as customer" still works

/**
 * One app / one link for everyone. When the app (or kadaiveedhistore.com) is opened on the home page:
 *   - a delivery rider who is logged in goes to the Delivery app (/delivery)
 *   - a shop owner who is logged in goes to the Shop app (/shop)
 *   - buyers (and visitors) stay on the shop home page.
 * Only on the first page of each opening - after that everyone can move around freely.
 */
export default function RoleHome() {
  const pathname = usePathname();
  const router = useRouter();
  useEffect(() => {
    if (Platform.OS !== "web" || typeof window === "undefined") return;
    let first = false;
    try {
      first = !sessionStorage.getItem(DONE);
      sessionStorage.setItem(DONE, "1");
    } catch {}
    if (!first || pathname !== "/") return;
    (async () => {
      try {
        if (await AsyncStorage.getItem("kadai_rider")) return router.replace("/delivery");
        const staff = JSON.parse((await AsyncStorage.getItem("kadai_admin")) || "null");
        if (staff?.isStaff && isRiderOnly(staff.perms || [])) return router.replace("/delivery");
        if (await AsyncStorage.getItem("kadai_user")) {
          const shop = await fetchMyShop().catch(() => null);
          if (shop?.status === "approved") router.replace("/shop");
        }
      } catch {}
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only on the first page of the app opening
  }, []);
  return null;
}
