import { Asset } from "expo-asset";
import Head from "expo-router/head";
import { Platform } from "react-native";
import { SITE_DESCRIPTION, SITE_URL, STORE } from "../../constants/store";

/** Absolute URL for a bundled image module (require(...)) or a plain URL string. */
export function absoluteImageUrl(source) {
  if (!source) return undefined;
  let uri = typeof source === "string" ? source : source.uri;
  if (!uri) {
    try {
      uri = Asset.fromModule(source).uri;
    } catch {
      return undefined;
    }
  }
  return uri?.startsWith("http") ? uri : `${SITE_URL}${uri?.startsWith("/") ? "" : "/"}${uri}`;
}

/**
 * Search-engine and link-preview tags for a page (title, description, canonical URL,
 * WhatsApp/Facebook/Twitter previews, optional structured data). Web only.
 *
 *   <Seo title="Toor Dal" description="..." path="/product/toor-dal" image={photo} />
 */
export default function Seo({ title, description = SITE_DESCRIPTION, path = "/", image, noindex, jsonLd, type = "website" }) {
  if (Platform.OS !== "web") return null;
  const fullTitle = title ? `${title} | ${STORE.name}` : `${STORE.name} - Online Grocery Store | Delivered in 2 Hours`;
  const url = `${SITE_URL}${path}`;
  const img = absoluteImageUrl(image) || `${SITE_URL}/og-image.png`;

  return (
    <Head>
      <title>{fullTitle}</title>
      <meta name="description" content={description} />
      {noindex ? <meta name="robots" content="noindex, follow" /> : <link rel="canonical" href={url} />}
      <meta property="og:site_name" content={STORE.name} />
      <meta property="og:type" content={type} />
      <meta property="og:title" content={fullTitle} />
      <meta property="og:description" content={description} />
      <meta property="og:url" content={url} />
      <meta property="og:image" content={img} />
      <meta property="og:locale" content="en_IN" />
      <meta name="twitter:card" content="summary_large_image" />
      <meta name="twitter:title" content={fullTitle} />
      <meta name="twitter:description" content={description} />
      <meta name="twitter:image" content={img} />
      {jsonLd ? <script type="application/ld+json">{JSON.stringify(jsonLd)}</script> : null}
    </Head>
  );
}
