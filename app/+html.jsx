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
        <ScrollViewStyleReset />
      </head>
      <body>{children}</body>
    </html>
  );
}
