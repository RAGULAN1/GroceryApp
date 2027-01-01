// Lets Node load the app's files as they are: imports without ".js", and stand-ins for
// React Native, AsyncStorage and pictures. Nothing in the app is changed.
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";

const STUBS = new URL("./stubs.mjs", import.meta.url).href;
const STUBBED = new Set(["react", "react-native", "@react-native-async-storage/async-storage"]);

registerHooks({
  resolve(spec, context, next) {
    if (STUBBED.has(spec) || /\/productImages$/.test(spec)) return { url: STUBS, shortCircuit: true };
    if (/^\.\.?\//.test(spec) && context.parentURL?.startsWith("file:") && !context.parentURL.includes("/node_modules/")) {
      const full = new URL(spec, context.parentURL);
      if (!existsSync(fileURLToPath(full)) && existsSync(`${fileURLToPath(full)}.js`)) return next(`${full.href}.js`, context);
    }
    return next(spec, context);
  },
});
