import { usePathname } from "expo-router";
import { ScrollView, StyleSheet, View } from "react-native";
import { COLORS, MAX_WIDTH } from "../../constants/store";
import { useStoreLayout } from "../../hooks/use-store-layout";
import BackButton from "./BackButton";
import { LoginWall, isOpenPath, useLoggedIn } from "./LoginGate";
import SiteFooter from "./SiteFooter";
import SiteHeader, { AnnouncementBar } from "./SiteHeader";

/**
 * Page shell for every customer screen: announcement bar + header, centred
 * content column (max 1200px), and the footer on wide screens.
 *
 * Pass `headerProps` to control the header's search box (used by the search page).
 * Every page except Home gets a "← Back" button at the top (showBack={false} to hide it).
 */
export default function StorePage({ children, showAnnouncement, showFooter, headerProps, contentStyle, footer, showBack, backFallback }) {
  const { isWide } = useStoreLayout();
  const pathname = usePathname();
  const withBack = showBack ?? (pathname !== "/" && pathname !== "");
  // Home (and about/contact/policies) are open to everyone; other pages ask visitors to log in.
  const loggedIn = useLoggedIn();
  const locked = loggedIn === false && !isOpenPath(pathname);
  const withFooter = showFooter ?? true; // footer (contact + policy links) on every screen size

  return (
    <View style={styles.page}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        stickyHeaderIndices={isWide ? undefined : [showAnnouncement ? 1 : 0]}
      >
        {(showAnnouncement || isWide) && <AnnouncementBar />}
        <SiteHeader {...headerProps} />
        <View style={[styles.content, { paddingHorizontal: isWide ? 24 : 16 }, contentStyle]}>
          {withBack ? <BackButton fallback={backFallback || "/"} style={styles.back} /> : null}
          {locked ? <LoginWall /> : children}
        </View>
        {withFooter && <SiteFooter />}
      </ScrollView>
      {footer}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: COLORS.cream },
  scroll: { flex: 1 },
  scrollContent: { flexGrow: 1 },
  back: { marginBottom: 14 },
  content: { width: "100%", maxWidth: MAX_WIDTH, alignSelf: "center", paddingTop: 20, paddingBottom: 32, flexGrow: 1 },
});
