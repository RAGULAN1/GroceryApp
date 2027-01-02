// npm run test:restore               sample data: back up, empty, put back, compare every record
// npm run test:restore -- <file>     the same with one day's file downloaded from Admin (kept outside this project folder)
// Only the test database on this computer is used (tests/setup/restore.mjs). Nothing goes to the live database.
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { relative, isAbsolute, resolve } from "node:path";
import { emulatorHost, root, stopEmulator } from "./setup/start-emulator.mjs";
import { compare, countsOf, emptyTest, isSame, putBack, recordsOf } from "./setup/restore.mjs";

async function samples() {
  const t = spawn(process.execPath, ["--import", "./tests/setup/register.mjs", "--test", "tests/restore/restore.test.mjs"], { cwd: root, stdio: "inherit", env: { ...process.env, NODE_OPTIONS: `${process.env.NODE_OPTIONS || ""} --disable-warning=MODULE_TYPELESS_PACKAGE_JSON`, KV_EMULATOR: emulatorHost } });
  return new Promise((r) => t.once("exit", (c) => r(c ?? 1)));
}

async function oneFile(path) {
  const full = resolve(path);
  const rel = relative(root, full);
  if (!rel.startsWith("..") && !isAbsolute(rel)) throw new Error("This file has customers' private details. Move it out of the project folder first.");
  let file;
  try {
    file = JSON.parse(readFileSync(full, "utf8"));
  } catch (e) {
    // (the error's own text could show a piece of the file)
    throw new Error(e.code === "ENOENT" ? "The file is not there." : "The file cannot be read: it is not whole, or not a backup file.");
  }
  if (!file?.backupDay) throw new Error("This is not a backup file.");
  const records = recordsOf(file);
  const counts = countsOf(records);
  const info = file.backupInfo;
  const ids = [...new Set([...Object.keys(file).filter((k) => Array.isArray(file[k])), ...Object.keys(info?.counts || {})])];
  const project = "kv-restorefile";
  await putBack(records, emulatorHost, project);
  const result = await compare(records, ids, emulatorHost, project);
  await emptyTest(emulatorHost, project);
  console.log(`\nBackup of ${file.backupDay}${info ? ` (${info.status})` : " (made before step 0.4)"}\n`);
  console.table(Object.fromEntries(ids.map((id) => [id, { ...(info ? { "when saved": info.counts[id] ?? 0 } : {}), "in the file": result[id].file, "put back": result[id].back, different: result[id].different }])));
  const countsOk = !info || ids.every((id) => (info.counts[id] || 0) === (counts[id] || 0));
  const ok = isSame(result) && countsOk && records.size > 0;
  console.log(ok ? `OK: all ${records.size} records were put back into the test database, and every one is the same.` : "PROBLEM: the numbers above do not match.");
  console.log("The file has customers' private details: delete this test copy when you no longer need it.");
  return ok ? 0 : 1;
}

let code = 1;
try {
  code = process.argv[2] ? await oneFile(process.argv[2]) : await samples();
} catch (e) {
  console.error(e.message);
}
await stopEmulator();
process.exitCode = code; // (process.exit here makes Node crash on Windows while a connection is still closing)
