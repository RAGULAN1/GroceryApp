// Writes public/sitemap.xml and public/robots.txt for search engines.
// Runs automatically before a web build (npm run build:web); run by hand with:
//   node scripts/gen-sitemap.js
// The domain comes from SITE_URL in constants/store.js.
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const storeSrc = fs.readFileSync(path.join(root, "constants", "store.js"), "utf8");
const SITE_URL = (storeSrc.match(/SITE_URL\s*=\s*"([^"]+)"/) || [])[1];
if (!SITE_URL) throw new Error("SITE_URL not found in constants/store.js");

// Read product names straight from lib/products.js (it is an ES module, so parse it as text).
const productsSrc = fs.readFileSync(path.join(root, "lib", "products.js"), "utf8");
const names = [...productsSrc.matchAll(/^\s*name:\s*"([^"]+)",\s*$/gm)].map((m) => m[1]);
const catBlock = productsSrc.slice(productsSrc.indexOf("export const CATEGORIES"), productsSrc.indexOf("];"));
const categories = [...catBlock.matchAll(/name:\s*"([^"]+)"/g)].map((m) => m[1]);
const productNames = names.filter((n) => !categories.includes(n));

const slugify = (t) => t.toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const today = new Date().toISOString().slice(0, 10);
const esc = (s) => s.replace(/&/g, "&amp;");

const urls = [
  { loc: "/", priority: "1.0", freq: "daily" },
  { loc: "/products", priority: "0.9", freq: "daily" },
  { loc: "/brands", priority: "0.7", freq: "weekly" },
  { loc: "/about", priority: "0.5", freq: "monthly" },
  { loc: "/contact", priority: "0.6", freq: "monthly" },
  { loc: "/shops", priority: "0.7", freq: "daily" },
  ...["delivery", "refund", "cancellation", "privacy", "terms", "grievance"].map((k) => ({ loc: `/policies/${k}`, priority: "0.3", freq: "monthly" })),
  ...categories.map((c) => ({ loc: `/products?category=${encodeURIComponent(c)}`, priority: "0.7", freq: "weekly" })),
  ...productNames.map((n) => ({ loc: `/product/${slugify(n)}`, priority: "0.8", freq: "weekly" })),
];

const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls
  .map(
    (u) => `  <url><loc>${esc(SITE_URL + u.loc)}</loc><lastmod>${today}</lastmod><changefreq>${u.freq}</changefreq><priority>${u.priority}</priority></url>`,
  )
  .join("\n")}
</urlset>
`;

const robots = `# Kadai Veedhi
User-agent: *
Allow: /
Disallow: /admin
Disallow: /cart
Disallow: /checkout
Disallow: /login
Disallow: /login-screen
Disallow: /search
Disallow: /order-confirmed
Disallow: /seller
Disallow: /pay
Disallow: /rider
Disallow: /shop?

Sitemap: ${SITE_URL}/sitemap.xml
`;

fs.mkdirSync(path.join(root, "public"), { recursive: true });
fs.writeFileSync(path.join(root, "public", "sitemap.xml"), xml);
fs.writeFileSync(path.join(root, "public", "robots.txt"), robots);
console.log(`sitemap.xml: ${urls.length} pages (${productNames.length} products, ${categories.length} categories) for ${SITE_URL}`);
