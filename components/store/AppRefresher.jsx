import { useEffect } from "react";
import { Platform } from "react-native";
import { refreshCatalog } from "../../lib/catalog";
import { refreshCombos } from "../../lib/combos";
import { refreshStoreSettings } from "../../lib/storeSettings";

// When a customer comes back to the website / installed app (switches back from another
// app or tab, or reopens it), bring everything up to date at once:
//   - a new version of the website was published -> reload the page to get it
//     (not on checkout, so a half-filled address is never lost)
//   - prices, products, combos and shop settings are fetched again
//   - the login check runs again (see useLoggedIn in LoginGate)
const MIN_GAP_MS = 30 * 1000; // don't check more than twice a minute
const ENTRY_RE = /\/_expo\/static\/js\/web\/entry-[\w-]+\.js/;

export const RESUME_EVENT = "kv-resume";

export default function AppRefresher() {
  useEffect(() => {
    if (Platform.OS !== "web" || typeof document === "undefined") return undefined;
    const loadedEntry = [...document.scripts].map((s) => s.src).find((src) => ENTRY_RE.test(src)) || "";
    let last = Date.now();

    const check = async () => {
      if (document.visibilityState !== "visible" || Date.now() - last < MIN_GAP_MS) return;
      last = Date.now();
      window.dispatchEvent(new Event(RESUME_EVENT));
      refreshCatalog();
      refreshCombos?.();
      refreshStoreSettings?.();
      navigator.serviceWorker?.getRegistration?.().then((r) => r?.update()).catch(() => {});
      try {
        const html = await (await fetch(`/?v=${Date.now()}`, { cache: "no-store" })).text();
        const latest = html.match(ENTRY_RE)?.[0];
        const onCheckout = window.location.pathname.startsWith("/checkout");
        if (latest && loadedEntry && !loadedEntry.endsWith(latest) && !onCheckout) window.location.reload();
      } catch {
        // offline: keep the page as it is
      }
    };

    const onShow = (e) => {
      if (e.type === "pageshow" && !e.persisted) return;
      check();
    };
    document.addEventListener("visibilitychange", check);
    window.addEventListener("focus", check);
    window.addEventListener("pageshow", onShow);
    return () => {
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("focus", check);
      window.removeEventListener("pageshow", onShow);
    };
  }, []);
  return null;
}
