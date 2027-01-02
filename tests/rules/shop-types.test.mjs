// Step B1: the shop type list (COMMON_APP_PLAN.md). Only the owner changes it; the four types always work.
import assert from "node:assert/strict";
import { before, test } from "node:test";
import { deleteMaster, saveMaster, setMasterActive } from "../../lib/masters.js";
import { STARTER_TYPES, TYPE_KEYS, loadShopTypes, mergeTypes, newTypeId, typeKey, typeOf, typeProblem } from "../../lib/shopTypes.js";
import { OWNER, as, peek, seed, tryCreate, tryDelete, tryUpdate } from "../setup/emulator.mjs";
import { makeShop, makeTeam } from "../setup/shops.mjs";

const names = async () => (await loadShopTypes()).filter((t) => t.active).map((t) => t.name);
const type = (parent, more = {}) => ({ kind: "shoptype", name: "X", nameTa: "", emoji: "🏪", parent, order: 50, active: true, ...more });

before(async () => {
  await Promise.all([makeShop("s1"), makeTeam("mgr", "s1", ["master", "master:add", "master:edit", "master:remove"])]);
  await seed("staff/helper", { active: true, name: "Helper", perms: ["products", "edit", "delete"] });
  await seed("masters/st-other-seed1", type("other", { name: "Medical" }));
});

test("what each type can do; a shop with no type, or an unknown one, is grocery", () => {
  assert.deepEqual(STARTER_TYPES.map((t) => t.parent), TYPE_KEYS);
  for (const s of [undefined, null, {}, { shopType: "" }, { shopType: "st-farm" }, { shopType: "hotel" }, { shopType: "st-constructor" }]) assert.equal(typeOf(s).key, "grocery", JSON.stringify(s));
  const hotel = typeOf({ shopType: "st-hotel" });
  assert.deepEqual([hotel.stock, hotel.delivery, hotel.steps, hotel.allShops], ["none", "asap", ["cooking", "ready"], false]);
  assert.deepEqual(TYPE_KEYS.filter((k) => typeOf({ shopType: `st-${k}` }).allShops), ["grocery"]);
  for (const k of TYPE_KEYS) assert.equal(typeKey(newTypeId(k)), k);
});

test("the list cannot load: the four types, and an added type, still work", async () => {
  const real = globalThis.fetch;
  globalThis.fetch = async () => new Response("{}", { status: 503 });
  try {
    await assert.rejects(loadShopTypes(), /Could not load the shop types/);
  } finally {
    globalThis.fetch = real;
  }
  assert.deepEqual(mergeTypes().map((t) => t.name), ["Grocery", "Hotel", "Electrical and plumbing", "Others"]);
  assert.equal(typeOf({ shopType: "st-electrical-abc1" }).stock, "counted");
});

test("the owner adds, edits, removes, restores and deletes", async () => {
  const id = newTypeId("other");
  const { id: _, ...hotel } = STARTER_TYPES[1];
  await as(OWNER, async () => {
    await saveMaster({ createId: id, ...type("other", { name: "Bakery", nameTa: "பேக்கரி" }) });
    await saveMaster({ createId: "st-hotel", ...hotel, name: "Hotel and mess" });
  });
  assert.deepEqual(await names(), ["Grocery", "Hotel and mess", "Electrical and plumbing", "Others", "Bakery", "Medical"]);
  assert.match(typeProblem(" bakery ", await loadShopTypes()), /already in the list/);
  assert.equal(typeProblem("bakery", await loadShopTypes(), id), "");
  await as(OWNER, () => saveMaster({ id, name: "Bakery and sweets" }));
  await as(OWNER, () => setMasterActive(id, false));
  await as(OWNER, () => setMasterActive("st-hotel", false));
  assert.deepEqual(await names(), ["Grocery", "Electrical and plumbing", "Others", "Medical"]);
  assert.equal(typeOf({ shopType: "st-hotel" }).key, "hotel", "a shop already with it goes on");
  await as(OWNER, () => setMasterActive("st-hotel", true));
  await as(OWNER, () => deleteMaster(id));
  assert.equal(await peek(`masters/${id}`), null);
  assert.ok((await names()).includes("Hotel and mess"));
});

test("staff, shops, shop teams, buyers and visitors are refused", async () => {
  const was = await peek("masters/st-other-seed1");
  for (const who of ["helper", "s1", "mgr", "buyer", null]) {
    assert.equal(await tryCreate(who, "masters", "st-other-bad", type("other")), 403, `${who} add`);
    assert.equal(await tryUpdate(who, "masters/st-other-seed1", { name: "Y" }), 403, `${who} edit`);
    assert.equal(await tryUpdate(who, "masters/st-other-seed1", { active: false }), 403, `${who} remove`);
    assert.equal(await tryUpdate(who, "masters/st-other-seed1", { kind: "brand" }), 403, `${who} change the kind`);
    assert.equal(await tryDelete(who, "masters/st-other-seed1"), 403, `${who} delete`);
  }
  assert.deepEqual(await peek("masters/st-other-seed1"), was);
  // their normal work goes on (so the ticks in this test are real ones)
  for (const who of ["s1", "mgr"]) assert.equal(await tryCreate(who, "masters", `b-${who}`, { kind: "brand", name: who, active: true }), 200, who);
  assert.equal(await tryCreate("helper", "masters", "b-new", { kind: "brand", name: "New", active: true }), 200);
  assert.equal(await tryUpdate("helper", "masters/b-new", { nameTa: "நியூ" }), 200);
  assert.equal(await tryUpdate("helper", "masters/b-new", { kind: "shoptype" }), 403);
  assert.equal(await tryDelete("helper", "masters/b-new"), 200);
});

test("even the owner cannot save a type that would not work, or remove Grocery", async () => {
  assert.equal(await tryCreate(OWNER, "masters", "st-farm", type("farm")), 403);
  assert.equal(await tryCreate(OWNER, "masters", "bakery", type("other")), 403);
  assert.equal(await tryCreate(OWNER, "masters", "st-hotel-x1", type("other")), 403);
  assert.equal(await tryUpdate(OWNER, "masters/st-other-seed1", { parent: "hotel" }), 403);
  assert.equal(await tryUpdate(OWNER, "masters/st-other-seed1", { kind: "brand" }), 403);
  assert.equal(await tryCreate(OWNER, "masters", "st-grocery", type("grocery", { active: false })), 403);
  assert.equal(await tryCreate(OWNER, "masters", "st-grocery", type("grocery", { name: "Maligai" })), 200);
  assert.equal(await tryUpdate(OWNER, "masters/st-grocery", { active: false }), 403);
  // the owner's other lists are as before
  assert.equal(await tryCreate(OWNER, "masters", "g-7", { kind: "gst", name: "7", active: true }), 200);
  assert.equal(await tryUpdate(OWNER, "masters/g-7", { active: false }), 200);
});
