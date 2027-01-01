// npm run test:bills   (add "-- --update" to save new samples)
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

const env = { ...process.env, TZ: "Asia/Kolkata", NODE_OPTIONS: `${process.env.NODE_OPTIONS || ""} --disable-warning=MODULE_TYPELESS_PACKAGE_JSON`, ...(process.argv.includes("--update") ? { KV_UPDATE: "1" } : {}) };
const r = spawnSync(process.execPath, ["--import", "./tests/setup/register.mjs", "--test", "tests/bills/bills.test.mjs"], { cwd: resolve(import.meta.dirname, ".."), stdio: "inherit", env });
process.exit(r.status ?? 1);
