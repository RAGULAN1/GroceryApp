// Step B3: categories and brands belong to shop types (COMMON_APP_PLAN.md). A shop changes only its own type's lists.
import assert from "node:assert/strict";
import { before, test } from "node:test";
import { entriesOf, forType, loadMasters, saveMaster, typesOfEntry } from "../../lib/masters.js";
import { OWNER, as, peek, seed, tryCreate, tryUpdate } from "../setup/emulator.mjs";
import { makeShop, makeTeam } from "../setup/shops.mjs";

const cat = (name, shopTypes, more = {}) => ({ kind: "category", name, nameTa: "", parent: "", emoji: "🍛", unitKind: "count", order: 1, active: true, ...(shopTypes ? { shopTypes } : {}), ...more });
const child = (kind, parent, name = "X") => ({ kind, name, nameTa: "", parent, order: 1, active: true });
let n = 0;
const add = (who, data) => tryCreate(who, "masters", `new${n++}`, data);

before(async () => {
  await Promise.all([makeShop("gro"), makeShop("hot", { shopType: "st-hotel" }), makeShop("bak", { shopType: "st-other-b1" }), makeTeam("mgr", "hot", ["master", "master:add", "master:edit", "master:remove"])]);
  await seed("staff/helper", { active: true, name: "Helper", perms: ["products", "edit", "delete"] });
  await seed("masters/c-rice", cat("Grains", null, { builtin: true }));
  await seed("masters/c-bir", cat("Biryani", ["st-hotel"]));
  await seed("masters/c-gen", cat("General", ["st-other"]));
  await seed("masters/c-cake", cat("Cakes", ["st-other-b1"]));
  await seed("masters/c-drink", cat("Cool drinks", ["st-grocery", "st-hotel"]));
  await seed("masters/t-rice", child("type", "c-rice", "Boiled"));
  await seed("masters/t-bir", child("type", "c-bir", "Chicken"));
});

test("which shop type sees what; nothing saved = grocery", async () => {
  const all = entriesOf(await loadMasters(), "category");
  const sees = (id) => all.filter((e) => forType(e, id)).map((e) => e.name).sort();
  assert.deepEqual(sees(""), ["Cool drinks", "Grains"]);
  assert.deepEqual(sees(undefined), sees("st-grocery"));
  assert.deepEqual(sees("st-grocery-s1"), ["Cool drinks", "Grains"], "a type that works like Grocery");
  assert.deepEqual(sees("st-hotel"), ["Biryani", "Cool drinks"]);
  assert.deepEqual(sees("st-other-b1"), ["Cakes", "General"]);
  assert.deepEqual(sees("st-other"), ["General"]);
  assert.deepEqual(sees("st-electrical"), []);
  assert.deepEqual(typesOfEntry({}), ["st-grocery"]);
});

test("a shop adds only for its own type", async () => {
  assert.equal(await add("gro", cat("Dry fish")), 200, "grocery, as before");
  assert.equal(await add("gro", cat("Dry fish 2", ["st-grocery"])), 200);
  assert.equal(await add("gro", cat("Parotta", ["st-hotel"])), 403);
  for (const who of ["hot", "mgr"]) {
    assert.equal(await add(who, cat("Parotta", ["st-hotel"])), 200, who);
    assert.equal(await add(who, { ...cat("Anil", ["st-hotel"]), kind: "brand" }), 200, `${who} brand`);
    assert.equal(await add(who, cat("Parotta")), 403, `${who}: none = grocery`);
    assert.equal(await add(who, cat("Parotta", ["st-hotel", "st-grocery"])), 403, `${who}: not for others too`);
    assert.equal(await add(who, child("type", "c-bir")), 200, `${who} type`);
    assert.equal(await add(who, child("size", "c-drink")), 200, `${who} quantity in a shared category`);
    assert.equal(await add(who, child("type", "c-rice")), 403, `${who}: under a grocery category`);
  }
  assert.equal(await add("gro", child("type", "c-rice")), 200);
  assert.equal(await add("gro", child("size", "c-bir")), 403);
  assert.equal(await add("bak", child("size", "c-gen")), 200, "Others is seen by Bakery");
  assert.equal(await add("bak", cat("Buns", ["st-other"])), 403);
  assert.equal(await add("bak", cat("Buns", ["st-other-b1"])), 200);
});

test("a shop edits and removes only its own type's entries, and never moves one", async () => {
  assert.equal(await tryUpdate("hot", "masters/c-bir", { nameTa: "பிரியாணி" }), 200);
  assert.equal(await tryUpdate("hot", "masters/t-bir", { nameTa: "சிக்கன்" }), 200);
  assert.equal(await tryUpdate("gro", "masters/c-rice", { nameTa: "அரிசி" }), 200);
  for (const [who, id] of [["hot", "c-rice"], ["hot", "t-rice"], ["hot", "c-drink"], ["gro", "c-drink"], ["gro", "c-bir"], ["gro", "t-bir"], ["bak", "c-gen"]]) {
    assert.equal(await tryUpdate(who, `masters/${id}`, { nameTa: "x" }), 403, `${who} ${id}`);
    assert.equal(await tryUpdate(who, `masters/${id}`, { active: false }), 403, `${who} remove ${id}`);
  }
  assert.equal(await tryUpdate("hot", "masters/c-bir", { shopTypes: ["st-hotel", "st-grocery"] }), 403);
  assert.equal(await tryUpdate("hot", "masters/t-bir", { parent: "c-rice" }), 403);
  assert.equal(await tryUpdate("hot", "masters/c-bir", { active: false }), 200);
});

test("the owner and staff choose any types; a wrong value is refused", async () => {
  const saved = await as(OWNER, () => saveMaster({ id: "c-cake", shopTypes: ["st-other-b1", "st-hotel"] }));
  assert.deepEqual(saved.shopTypes, ["st-other-b1", "st-hotel"]);
  assert.equal((await peek("masters/c-cake")).name, "Cakes", "the rest is kept");
  assert.equal(await tryUpdate("helper", "masters/c-gen", { shopTypes: ["st-other", "st-electrical"] }), 200);
  for (const bad of [[], "st-hotel", ["farm"], ["st-hotel", "x"], ["st-hotel,st-other x"], [5]]) assert.equal(await tryUpdate(OWNER, "masters/c-gen", { shopTypes: bad }), 403, JSON.stringify(bad));
  assert.equal(await tryUpdate(OWNER, "masters/t-rice", { shopTypes: ["st-hotel"] }), 403, "a type follows its category");
});
