// After `expo export --platform web`: give Firebase Hosting a 404 page.
const fs = require("fs");
const path = require("path");

const dist = path.join(__dirname, "..", "dist");
const notFound = path.join(dist, "+not-found.html");
if (fs.existsSync(notFound)) {
  fs.copyFileSync(notFound, path.join(dist, "404.html"));
  console.log("dist/404.html created");
}
