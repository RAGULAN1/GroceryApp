import { ScrollViewStyleReset } from "expo-router/html";

// Root HTML for every web page (web only). Page titles/descriptions come from <Seo /> on each screen.
export default function Root({ children }) {
  return (
    <html lang="en-IN">
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta name="viewport" content="width=device-width, initial-scale=1, shrink-to-fit=no" />
        <meta name="theme-color" content="#1A2E1A" />
        <meta name="application-name" content="Kadai Veedhi" />
        {/* Google Search Console ownership check (kadaiveedhistore.com) */}
        <meta name="google-site-verification" content="JW5AUF_TpWFpj8HGW7CfeEQK4C984pNbY50mD31gWHk" />
        {/* Install as an app (phone home screen) */}
        <link rel="manifest" href="/manifest.webmanifest" />
        <meta name="apple-mobile-web-app-title" content="Kadai Veedhi" />
        {/* 4 apps on one site, each installed as its own app: /admin (owner, staff), /shop (shop owners),
            /delivery (riders), and the rest (buyers). Picks the right install file before the browser reads it. */}
        <script
          dangerouslySetInnerHTML={{
            __html:
              "(function(){var p=location.pathname,q=location.search,a=/^\\/admin/.test(p)?'admin':/^\\/delivery/.test(p)?'delivery':(/^\\/shop\\/?$/.test(p)&&!/[?&]id=/.test(q))?'shop':'';if(a){var l=document.querySelector('link[rel=manifest]');if(l)l.href='/manifest-'+a+'.webmanifest';var t=document.querySelector('meta[name=apple-mobile-web-app-title]');if(t)t.content={admin:'KV Admin',shop:'KV Shop',delivery:'KV Delivery'}[a];}})();",
          }}
        />
        <link rel="apple-touch-icon" href="/icons/apple-touch-icon.png" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="default" />
        <ScrollViewStyleReset />
      </head>
      <body>{children}</body>
    </html>
  );
}
