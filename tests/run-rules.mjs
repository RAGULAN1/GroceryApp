// npm run test:rules
// Runs tests/rules/*.test.mjs against the Firestore emulator on this computer (tests/setup/start-emulator.mjs).
import { spawn } from "node:child_process";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { emulatorHost, root, stopEmulator } from "./setup/start-emulator.mjs";

const files = readdirSync(join(root, "tests", "rules")).filter((f) => f.endsWith(".test.mjs")).map((f) => `tests/rules/${f}`);
const tests = spawn(process.execPath, ["--import", "./tests/setup/register.mjs", "--test", ...files], { cwd: root, stdio: "inherit", env: { ...process.env, NODE_OPTIONS: `${process.env.NODE_OPTIONS || ""} --disable-warning=MODULE_TYPELESS_PACKAGE_JSON`, KV_EMULATOR: emulatorHost } });
const code = await new Promise((r) => tests.once("exit", (c) => r(c ?? 1)));
await stopEmulator();
process.exit(code);
