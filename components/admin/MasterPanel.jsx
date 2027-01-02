import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import SelectBox from "../store/SelectBox";
import { showAlert } from "../../lib/alert";
import { autoTamil } from "../../lib/tamil";
import { useLang } from "../../lib/i18n";
import { shopTypeInfo, useShopTypes } from "../../lib/shopTypes";
import ShopTypePicker from "../store/ShopTypePicker";
import { GROCERY_TYPE, KINDS, NAME_LOCKED_KINDS, TYPED_KINDS, UNIT_KINDS, addMissingSeed, countMasterUse, forType, loadMasters, refreshCategories, saveMaster, setMasterActive, typesOfEntry } from "../../lib/masters";

// Admin -> 🗂️ Master -> Categories / Types / Products / Brands / Quantities (one menu item each):
// the common lists "Create new product" (and other screens) pick from.
//   Categories -> Types (per category) -> Product names (per type); Brands; Quantities (per category).
// Add / Edit / Save, Remove (hidden, can be restored), Delete (for good, only after Remove).
const EMPTY = { id: "", name: "", nameTa: "", emoji: "", unitKind: "weight", origName: "", taTouched: false, types: null };
/** "Chicken · சிக்கன்" for the dropdowns */
export const withTa = (e) => (e?.nameTa && e.nameTa !== e.name ? `${e.name} · ${e.nameTa}` : e?.name || "");

/**
 * kinds: which lists to show (the shop screen shows only categories, types, brands, quantities).
 * canAdd / canEdit / canRemove: from the staff ticks or the shop's role (Master -> User roles).
 * shopMode: inside the shop screen (/shop) - no starter-list buttons, Tamil + English text.
 * shopType (shopMode): that shop's type. Admin chooses which type's lists to see. Categories and brands have their shop types;
 * the other lists follow their category. A shop changes only the categories / brands made for just its own type.
 * canRestore: owner and Admins - removed entries show here with ↩️ Restore (Delete for good stays in the owner's Bin).
 */
export default function MasterPanel({ kind: kindProp = "", canEdit = true, canAdd = canEdit, canRemove = canEdit, kinds = null, shopMode = false, canRestore = false, shopType = "" }) {
  const { t } = useLang();
  const KIND_LIST = kinds ? KINDS.filter((k) => kinds.includes(k.key)) : KINDS;
  const shopTypes = useShopTypes();
  const [viewType, setViewType] = useState(GROCERY_TYPE);
  const view = shopMode ? shopType || GROCERY_TYPE : viewType;
  const [list, setList] = useState(null);
  const [error, setError] = useState("");
  const [kindState, setKind] = useState(KIND_LIST[0]?.key || "category");
  const kind = kindProp || kindState; // from the side menu (Master -> Categories ...)
  const [open, setOpen] = useState(false); // "➕ Add new" form shown
  const [catId, setCatId] = useState("");
  const [typeId, setTypeId] = useState("");
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const [q, setQ] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const all = await loadMasters();
      setList(all);
      refreshCategories(all.filter((e) => e.kind === "category"));
    } catch (e) {
      setError(e.message);
      setList([]);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => {
    setForm(EMPTY);
    setOpen(false);
    setMsg("");
    setQ("");
  }, [kindProp]);

  const all = useMemo(() => list || [], [list]);
  const cats = all.filter((e) => e.kind === "category" && e.active && forType(e, view));
  const types = all.filter((e) => e.kind === "type" && e.active && e.parent === catId);
  const catLabel = (c) => `${c.emoji || "📂"} ${withTa(c)}`;
  const kindInfo = KINDS.find((k) => k.key === kind);
  const parent = kind === "type" || kind === "size" ? catId : kind === "product" ? typeId : "";
  const needsParent = kind !== "category" && kind !== "brand";
  const childKind = { category: "type", type: "product" }[kind];
  const childrenOf = (id) => all.filter((e) => e.parent === id);
  // Safe names: a saved category / type / brand keeps its English name (Tamil name and emoji can change)
  const nameLocked = !!form.builtin || (!!form.id && NAME_LOCKED_KINDS.includes(kind));

  const typed = TYPED_KINDS.includes(kind);
  const shown = all.filter((e) => e.kind === kind && (!needsParent || e.parent === parent) && (!typed || forType(e, view)));
  /** In the shop screen: may this shop change it? */
  const mine = (e) => !shopMode || !typed || typesOfEntry(e).join() === view;
  const formTypes = form.types || [view];
  const typeName = (id) => shopTypeInfo({ shopType: id }, shopTypes).name;
  const term = q.trim().toLowerCase();
  const matches = (e) => !term || e.name.toLowerCase().includes(term) || e.nameTa.includes(q.trim());
  const active = shown.filter((e) => e.active && matches(e));
  const removed = shown.filter((e) => !e.active && matches(e));

  const pickKind = (k) => {
    setKind(k);
    setForm(EMPTY);
    setMsg("");
    setQ("");
  };
  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));
  const [taNote, setTaNote] = useState(""); // "busy" | "auto" | "none"

  // Tamil name follows the English name by itself (unless the admin typed Tamil)
  useEffect(() => {
    const name = form.name.trim();
    if (form.taTouched || !name || name === form.origName) return undefined;
    setTaNote("busy");
    const timer = setTimeout(async () => {
      const ta = await autoTamil(name, kind, all);
      setForm((f) => (f.taTouched || f.name.trim() !== name ? f : { ...f, nameTa: ta }));
      setTaNote(ta ? "auto" : "none");
    }, 600);
    return () => clearTimeout(timer);
  }, [form.name, form.taTouched, form.origName, kind, all]);

  const save = async () => {
    const name = form.name.trim();
    if (!name) return showAlert("Name needed", "Type the English name.");
    if (needsParent && !parent) return showAlert("Choose first", kind === "product" ? "Choose the category and type first." : "Choose the category first.");
    // a category / brand name is used only once for all shop types, because products save the name
    const twin = (typed ? all.filter((e) => e.kind === kind) : shown).find((e) => e.id !== form.id && e.name.trim().toLowerCase() === name.toLowerCase());
    if (twin && typed && !forType(twin, view))
      return showAlert(
        t("Already there"),
        shopMode
          ? t('"{name}" is already in the list of another shop type. Please ask Kadai Veedhi to add it for your shop type too.', { name: twin.name })
          : `"${twin.name}" is already in the list of ${typesOfEntry(twin).map(typeName).join(", ")}${twin.active ? `. Open that list, tap Edit and tick ${typeName(view)} too` : " (removed). Restore it there first"}.`,
      );
    if (twin) return showAlert("Already there", `"${twin.name}" is already in this list${twin.active ? "" : canRestore ? " (removed - restore it below)" : " (removed - restore it from the Bin)"}.`);
    setBusy("save");
    setMsg("");
    try {
      const nameTa = form.nameTa.trim() || (await autoTamil(name, kind, all));
      const data = { name, nameTa };
      if (kind === "category") Object.assign(data, { emoji: form.emoji.trim() || "🛒", unitKind: form.unitKind || "weight" });
      if (typed && form.types && !form.types.length) return showAlert("Choose a shop type", "Tick at least one shop type.");
      // grocery is the same as nothing saved, so a new grocery entry stays as before
      const before = form.id ? form.origTypes : GROCERY_TYPE;
      if (typed && formTypes.join() !== before) data.shopTypes = formTypes;
      if (form.id) {
        await saveMaster({ id: form.id, ...data });
        setMsg(`✅ Saved "${name}".`);
      } else {
        await saveMaster({ kind, parent, ...data });
        setMsg(`✅ Added "${name}".`);
      }
      setForm(EMPTY);
      setOpen(false);
      await load();
    } catch (e) {
      showAlert("Not saved", e.message);
    } finally {
      setBusy("");
    }
  };

  const edit = (e) => {
    setForm({ id: e.id, name: e.name, nameTa: e.nameTa, emoji: e.emoji, unitKind: e.unitKind || "weight", builtin: e.builtin, origName: e.name, taTouched: false, types: typesOfEntry(e), origTypes: typesOfEntry(e).join() });
    setTaNote("");
    setOpen(true);
    setMsg("");
    if (Platform.OS === "web") setTimeout(() => document.getElementById("master-form")?.scrollIntoView({ behavior: "smooth", block: "center" }), 50);
  };

  const toggle = async (e, on) => {
    setBusy(e.id);
    try {
      // Safe names: never remove a category / type / brand that products still use
      if (!on && NAME_LOCKED_KINDS.includes(e.kind)) {
        const use = await countMasterUse(e, all);
        if (use.total) {
          setBusy("");
          return showAlert(
            t("Still in use"),
            t('"{name}" is used by {n} product(s) ({kv} Kadai Veedhi, {shops} in shops). Move those products to another {what} first, then remove it.', { name: e.name, n: use.total, kv: use.kv, shops: use.shops, what: t(kindInfo.one) }),
          );
        }
      }
      await setMasterActive(e.id, on);
      await load();
    } catch (err) {
      showAlert("Not changed", err.message);
    } finally {
      setBusy("");
    }
  };

  const missingTa = active.filter((e) => !e.nameTa && mine(e));
  const fillTamil = async () => {
    setBusy("fill");
    setMsg("");
    let done = 0;
    try {
      for (const e of missingTa.slice(0, 40)) {
        const ta = await autoTamil(e.name, e.kind, all);
        if (ta) {
          await saveMaster({ id: e.id, nameTa: ta });
          done += 1;
        }
      }
      setMsg(`✅ Filled ${done} Tamil name(s).${missingTa.length > 40 ? " Press again for the rest." : ""}`);
      await load();
    } catch (err) {
      showAlert("Not saved", err.message);
    } finally {
      setBusy("");
    }
  };

  const seed = async () => {
    setBusy("seed");
    setMsg("");
    try {
      const n = await addMissingSeed(all);
      setMsg(n ? `✅ Added ${n} starter items.` : "Nothing missing - all starter items are there.");
      await load();
    } catch (e) {
      showAlert("Not added", e.message);
    } finally {
      setBusy("");
    }
  };

  if (!list) return <ActivityIndicator style={{ marginTop: 30 }} color="#1A2E1A" />;

  const row = (e) => {
    const kids = childKind ? childrenOf(e.id).filter((k) => k.kind === childKind && k.active).length : 0;
    const sizes = kind === "category" ? childrenOf(e.id).filter((k) => k.kind === "size" && k.active).length : 0;
    return (
      <View key={e.id} nativeID={`master-row-${e.id}`} style={[styles.row, !e.active && styles.rowOff]}>
        <Text style={styles.rowEmoji}>{kind === "category" ? e.emoji || "📂" : kindInfo.emoji}</Text>
        <View style={{ flex: 1 }}>
          <Text style={styles.rowName}>{e.name}</Text>
          {e.nameTa ? <Text style={styles.rowTa}>{e.nameTa}</Text> : <Text style={styles.rowMissing}>No Tamil name</Text>}
          {kind === "category" ? (
            <Text style={styles.rowMeta}>
              {UNIT_KINDS.find((u) => u.key === e.unitKind)?.label || "Weight"} · {kids} types · {sizes} quantities{e.builtin ? " · website category" : ""}
            </Text>
          ) : kind === "type" ? (
            <Text style={styles.rowMeta}>{kids} product names</Text>
          ) : null}
          {typed && !shopMode && typesOfEntry(e).join() !== view ? <Text nativeID={`master-types-${e.id}`} style={styles.rowMeta}>For: {typesOfEntry(e).map(typeName).join(", ")}</Text> : null}
        </View>
        {busy === e.id ? (
          <ActivityIndicator color="#1A2E1A" />
        ) : !(canEdit || canRemove) || !mine(e) ? null : e.active ? (
          <View style={styles.rowBtns}>
            {canEdit ? (
              <Pressable nativeID={`master-edit-${e.id}`} onPress={() => edit(e)} style={styles.smallBtn}>
                <Text style={styles.smallBtnText}>✏️ {t("Edit")}</Text>
              </Pressable>
            ) : null}
            {canRemove ? (
              <Pressable nativeID={`master-remove-${e.id}`} onPress={() => toggle(e, false)} style={styles.smallBtn}>
                <Text style={styles.smallBtnText}>🗑 {t("Remove")}</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
      </View>
    );
  };

  const catOptions = cats.map(catLabel);
  const typeOptions = types.map(withTa);
  const unitHint = UNIT_KINDS.find((u) => u.key === cats.find((c) => c.id === catId)?.unitKind)?.hint || "e.g. 100g, 1L, 1 piece";

  return (
    <View style={styles.wrap} nativeID="master-panel">
      {kindProp ? (
        <>
          <Text style={styles.crumb}>🗂️ Master</Text>
          <Text style={styles.h1}>
            {kindInfo.emoji} {kindInfo.label}
          </Text>
        </>
      ) : (
        <Text style={styles.h1}>🗂️ Master</Text>
      )}
      {shopMode ? (
        <Text style={styles.muted}>{t("Common lists for everyone: categories, types, brands and quantities. Add what is missing, then use them in My products → Add my own item.")}</Text>
      ) : (
      <Text style={styles.muted}>
        Make the common lists once here. Then Products → “+ Create new product” lets you pick Category → Type → Product → Brand → Quantity and type only the price.
      </Text>
      )}
      {error ? <Text style={styles.bad}>⚠️ {error}</Text> : null}

      {shopMode ? null : (
        <View style={styles.card}>
          <Text style={styles.label}>Lists of this shop type</Text>
          <ShopTypePicker
            types={shopTypes}
            value={viewType}
            onChange={(id) => {
              setViewType(id);
              setCatId("");
              setTypeId("");
              setForm(EMPTY);
              setOpen(false);
              setMsg("");
              setQ("");
            }}
          />
        </View>
      )}

      {all.length === 0 && !shopMode ? (
        <View style={styles.card}>
          <Text style={styles.h2}>Your master list is empty</Text>
          <Text style={styles.muted}>Load the starter list: 17 categories, their types and product names, about 130 brands and pack sizes. You can change everything after.</Text>
          {canEdit ? (
            <Pressable nativeID="master-seed" disabled={!!busy} onPress={seed} style={styles.btn}>
              {busy === "seed" ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnText}>📥 Load starter list</Text>}
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {kindProp ? null : (
      <View style={styles.kinds}>
        {KIND_LIST.map((k) => (
          <Pressable key={k.key} nativeID={`master-kind-${k.key}`} onPress={() => pickKind(k.key)} style={[styles.kind, kind === k.key && styles.kindOn]}>
            <Text style={[styles.kindText, kind === k.key && styles.kindTextOn]}>
              {k.emoji} {t(k.label)}
            </Text>
          </Pressable>
        ))}
      </View>
      )}

      {needsParent ? (
        <View style={styles.card}>
          <Text style={styles.label}>{t("Category")}</Text>
          <SelectBox
            nativeID="master-cat"
            title={t("Category")}
            value={cats.find((c) => c.id === catId) ? catLabel(cats.find((c) => c.id === catId)) : ""}
            options={catOptions}
            placeholder={t("Choose a category")}
            onChange={(v) => {
              setCatId(cats[catOptions.indexOf(v)]?.id || "");
              setTypeId("");
              setForm(EMPTY);
            }}
          />
          {kind === "product" ? (
            <>
              <Text style={[styles.label, { marginTop: 10 }]}>Type</Text>
              <SelectBox
                nativeID="master-type"
                title="Type"
                value={withTa(types.find((t) => t.id === typeId))}
                options={typeOptions}
                placeholder={catId ? (types.length ? "Choose a type" : "No types yet - add them in Types") : "Choose the category first"}
                disabled={!catId || !types.length}
                onChange={(v) => {
                  setTypeId(types[typeOptions.indexOf(v)]?.id || "");
                  setForm(EMPTY);
                }}
              />
            </>
          ) : null}
        </View>
      ) : null}

      {canAdd && (!needsParent || parent) && !open && !form.id ? (
        <Pressable nativeID="master-add-new" onPress={() => { setOpen(true); setMsg(""); }} style={[styles.btn, { alignSelf: "flex-start" }]}>
          <Text style={styles.btnText}>➕ {shopMode ? t(`Add new ${kindInfo.one}`) : `Add new ${kindInfo.one}`}</Text>
        </Pressable>
      ) : null}
      {msg && !open ? <Text nativeID="master-msg" style={styles.ok}>{msg}</Text> : null}

      {(form.id ? canEdit : canAdd) && (!needsParent || parent) && (open || form.id) ? (
        <View style={styles.card} nativeID="master-form">
          <Text style={styles.h2}>{form.id ? `✏️ Edit ${kindInfo.one}` : `➕ Add ${kindInfo.one}`}</Text>
          <TextInput
            nativeID="master-name"
            style={[styles.input, nameLocked && styles.inputOff]}
            value={form.name}
            onChangeText={set("name")}
            editable={!nameLocked}
            placeholder={kind === "size" ? `Quantity in English (${unitHint})` : `English name${kind === "product" ? " (e.g. Chicken 65 Masala)" : kind === "brand" ? " (e.g. Sakthi)" : ""}`}
            placeholderTextColor="#999"
          />
          {form.builtin ? (
            <Text style={styles.note}>Website category: the English name stays the same (old products use it). Tamil name and emoji can change.</Text>
          ) : nameLocked ? (
            <Text style={styles.note} nativeID="master-name-locked">
              🔒 {t("The English name cannot change after it is saved (products use it). To correct the English name, add a new one, move the products to it, then remove the old one. The Tamil name can change.")}
            </Text>
          ) : null}
          <TextInput
            nativeID="master-name-ta"
            style={styles.input}
            value={form.nameTa}
            onChangeText={(v) => setForm((f) => ({ ...f, nameTa: v, taTouched: true }))}
            placeholder="தமிழ் பெயர் - comes by itself from the English name"
            placeholderTextColor="#999"
          />
          {taNote === "busy" ? (
            <Text style={styles.taNote}>⏳ Finding the Tamil name…</Text>
          ) : taNote === "auto" && !form.taTouched ? (
            <Text nativeID="master-ta-auto" style={styles.taNote}>✨ Tamil name filled by itself. Change it only if it is wrong.</Text>
          ) : taNote === "none" && !form.taTouched ? (
            <Text style={[styles.taNote, { color: "#B3261E" }]}>Could not find the Tamil name (no internet?). You can save without it and fill it later.</Text>
          ) : null}
          {kind === "category" ? (
            <>
              <TextInput nativeID="master-emoji" style={[styles.input, { width: 90 }]} value={form.emoji} onChangeText={set("emoji")} placeholder="Emoji 🛒" placeholderTextColor="#999" />
              <Text style={styles.label}>Quantity in</Text>
              <View style={styles.kinds}>
                {UNIT_KINDS.map((u) => (
                  <Pressable key={u.key} nativeID={`master-unit-${u.key}`} onPress={() => set("unitKind")(u.key)} style={[styles.kind, form.unitKind === u.key && styles.kindOn]}>
                    <Text style={[styles.kindText, form.unitKind === u.key && styles.kindTextOn]}>{u.label}</Text>
                  </Pressable>
                ))}
              </View>
            </>
          ) : null}
          {typed && !shopMode ? (
            <>
              <Text style={styles.label}>Show in these shop types</Text>
              <View style={styles.kinds}>
                {shopTypes
                  .filter((x) => x.active || formTypes.includes(x.id))
                  .map((x) => {
                    const on = formTypes.includes(x.id);
                    const fixed = form.builtin && x.id === GROCERY_TYPE; // the website's own categories are always in grocery
                    return (
                      <Pressable key={x.id} nativeID={`master-for-${x.id}`} disabled={fixed} onPress={() => set("types")(on ? formTypes.filter((y) => y !== x.id) : [...formTypes, x.id])} style={[styles.kind, on && styles.kindOn]}>
                        <Text style={[styles.kindText, on && styles.kindTextOn]}>{on ? "✓ " : ""}{x.emoji} {x.name}</Text>
                      </Pressable>
                    );
                  })}
              </View>
            </>
          ) : null}
          <View style={{ flexDirection: "row", gap: 8, marginTop: 6 }}>
            <Pressable nativeID="master-save" disabled={!!busy} onPress={save} style={[styles.btn, { flex: 1 }]}>
              {busy === "save" ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnText}>{form.id ? "💾 Save" : "➕ Add"}</Text>}
            </Pressable>
            <Pressable nativeID="master-cancel" onPress={() => { setForm(EMPTY); setOpen(false); }} style={[styles.btn, styles.btnGhost]}>
              <Text style={[styles.btnText, { color: "#1A2E1A" }]}>Cancel</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      {!needsParent || parent ? (
        <View style={styles.card}>
          <Text style={styles.h2}>
            {kindInfo.emoji} {t(kindInfo.label)} ({active.length})
          </Text>
          {shown.length > 12 ? (
            <TextInput nativeID="master-search" style={styles.input} value={q} onChangeText={setQ} placeholder="🔍 Search this list" placeholderTextColor="#999" />
          ) : null}
          {canEdit && missingTa.length ? (
            <Pressable nativeID="master-fill-ta" disabled={!!busy} onPress={fillTamil} style={[styles.btn, styles.btnGhost, { alignSelf: "flex-start", marginBottom: 8 }]}>
              {busy === "fill" ? <ActivityIndicator color="#1A2E1A" /> : <Text style={[styles.btnText, { color: "#1A2E1A" }]}>✨ Fill missing Tamil names ({missingTa.length})</Text>}
            </Pressable>
          ) : null}
          {active.length ? active.map(row) : <Text style={styles.muted}>Nothing here yet. Add one above.</Text>}
          {removed.length && canRestore && !shopMode ? (
            <View nativeID="master-removed" style={{ marginTop: 14 }}>
              <Text style={styles.label}>🗑 Removed ({removed.length})</Text>
              {removed.map((e) => (
                <View key={e.id} nativeID={`master-removed-${e.id}`} style={[styles.row, styles.rowOff]}>
                  <Text style={styles.rowEmoji}>{kind === "category" ? e.emoji || "📂" : kindInfo.emoji}</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.rowName}>{e.name}</Text>
                    {e.nameTa ? <Text style={styles.rowTa}>{e.nameTa}</Text> : null}
                  </View>
                  {busy === e.id ? (
                    <ActivityIndicator color="#1A2E1A" />
                  ) : (
                    <Pressable nativeID={`master-restore-${e.id}`} onPress={() => toggle(e, true)} style={styles.smallBtn}>
                      <Text style={styles.smallBtnText}>↩️ Restore</Text>
                    </Pressable>
                  )}
                </View>
              ))}
              <Text style={[styles.muted, { marginTop: 6 }]}>Only the owner can delete them for good (Admin → Bin).</Text>
            </View>
          ) : removed.length ? (
            <Text nativeID="master-in-bin" style={[styles.muted, { marginTop: 14 }]}>
              🗑 {shopMode ? t("{n} removed item(s) are with Kadai Veedhi.", { n: removed.length }) : `${removed.length} removed item(s) are in the Bin. Only the owner can restore them or delete them for good (Admin → Bin).`}
            </Text>
          ) : null}
        </View>
      ) : null}

      {canEdit && all.length && !shopMode && view === GROCERY_TYPE ? (
        <Pressable nativeID="master-seed-more" disabled={!!busy} onPress={seed} style={[styles.btn, styles.btnGhost, { alignSelf: "flex-start" }]}>
          {busy === "seed" ? <ActivityIndicator color="#1A2E1A" /> : <Text style={[styles.btnText, { color: "#1A2E1A" }]}>📥 Add missing starter items</Text>}
        </Pressable>
      ) : null}
      <View style={{ height: 80 }} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 12, maxWidth: 820 },
  crumb: { fontSize: 13, fontWeight: "700", color: "#6B7468" },
  h1: { fontSize: 22, fontWeight: "800", color: "#1A2E1A" },
  h2: { fontSize: 16, fontWeight: "800", color: "#1A2E1A", marginBottom: 8 },
  muted: { color: "#6B7468", fontSize: 13, lineHeight: 19 },
  note: { color: "#856404", fontSize: 12, marginBottom: 8 },
  bad: { color: "#B3261E", fontWeight: "700" },
  ok: { color: "#155724", fontWeight: "700", marginTop: 8 },
  card: { backgroundColor: "#fff", borderRadius: 12, padding: 14, borderWidth: 1, borderColor: "#E7E2D6" },
  label: { fontSize: 13, fontWeight: "700", color: "#1A2E1A", marginBottom: 6 },
  kinds: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 6 },
  kind: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 20, borderWidth: 1, borderColor: "#E7E2D6", backgroundColor: "#fff" },
  kindOn: { backgroundColor: "#1A2E1A", borderColor: "#1A2E1A" },
  kindText: { color: "#1A2E1A", fontWeight: "700", fontSize: 13 },
  kindTextOn: { color: "#fff" },
  input: { borderWidth: 1, borderColor: "#E7E2D6", borderRadius: 10, padding: 11, fontSize: 15, marginBottom: 8, backgroundColor: "#FAF7F0", color: "#1A2E1A" },
  inputOff: { backgroundColor: "#eee", color: "#777" },
  btn: { backgroundColor: "#1A2E1A", borderRadius: 10, paddingVertical: 12, paddingHorizontal: 16, alignItems: "center", justifyContent: "center", marginTop: 6 },
  btnGhost: { backgroundColor: "#fff", borderWidth: 1, borderColor: "#1A2E1A" },
  btnText: { color: "#fff", fontWeight: "800", fontSize: 15 },
  row: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10, borderTopWidth: 1, borderTopColor: "#F0ECE2" },
  rowOff: { opacity: 0.6 },
  rowEmoji: { fontSize: 22, width: 30, textAlign: "center" },
  rowName: { fontSize: 15, fontWeight: "700", color: "#1A2E1A" },
  rowTa: { fontSize: 13, color: "#444" },
  taNote: { fontSize: 12, color: "#155724", marginTop: -4, marginBottom: 8 },
  rowMissing: { fontSize: 12, color: "#B3261E" },
  rowMeta: { fontSize: 12, color: "#6B7468", marginTop: 2 },
  rowBtns: { flexDirection: "row", gap: 6, flexWrap: "wrap", justifyContent: "flex-end" },
  smallBtn: { paddingHorizontal: 10, paddingVertical: 7, borderRadius: 8, borderWidth: 1, borderColor: "#E7E2D6", backgroundColor: "#FAF7F0" },
  dangerBtn: { borderColor: "#F3C5C1", backgroundColor: "#FDF0EF" },
  smallBtnText: { fontSize: 13, fontWeight: "700", color: "#1A2E1A" },
});
