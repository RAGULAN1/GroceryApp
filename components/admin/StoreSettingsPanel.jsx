import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { showAlert } from "../../lib/alert";
import DeliveryAreasEditor from "./DeliveryAreasEditor";
import DistanceDeliveryEditor from "./DistanceDeliveryEditor";
import { POLICY_PAGES } from "../../lib/policyTemplates";
import { usesDeliveryAreas } from "../../lib/deliveryAreas";
import { DEFAULT_SETTINGS, fetchStoreSettings, pincodesOf, saveStoreSettings } from "../../lib/storeSettings";

const GREEN = "#1A2E1A";
const ACCENT = "#C4622D";

function Field({ label, hint, value, onChange, multiline, keyboardType, placeholder, big }) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
      <TextInput
        style={[styles.input, multiline && { minHeight: big ? 220 : 80, textAlignVertical: "top" }]}
        value={value === undefined || value === null ? "" : String(value)}
        onChangeText={onChange}
        multiline={multiline}
        keyboardType={keyboardType}
        placeholder={placeholder}
        placeholderTextColor="#aaa"
      />
    </View>
  );
}

function Toggle({ label, value, onChange }) {
  return (
    <View style={styles.toggleRow}>
      <Text style={styles.toggleLabel}>{label}</Text>
      <Switch value={!!value} onValueChange={onChange} trackColor={{ true: "#7FB27F" }} thumbColor={value ? GREEN : "#ccc"} />
    </View>
  );
}

function Section({ title, subtitle, children }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {subtitle ? <Text style={styles.sectionSub}>{subtitle}</Text> : null}
      {children}
    </View>
  );
}

/** Admin -> Store: shop details, delivery & payment settings, About and policy texts. */
export default function StoreSettingsPanel() {
  const router = useRouter();
  const [form, setForm] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [openPolicy, setOpenPolicy] = useState(null);

  const load = () => {
    setLoadError("");
    fetchStoreSettings()
      .then((s) => {
        setForm(s);
        setDirty(false);
      })
      .catch((e) => setLoadError(e.message));
  };
  useEffect(load, []);

  const set = (key) => (value) => {
    setForm((f) => ({ ...f, [key]: value }));
    setDirty(true);
  };

  const save = async () => {
    const whatsappDigits = String(form.whatsapp || "").replace(/\D/g, "");
    if (whatsappDigits && whatsappDigits.length < 11) {
      showAlert("Check WhatsApp number", "Write it with the country code, e.g. 919876543210 (91 + 10-digit number).");
      return;
    }
    const badPins = String(form.servicePincodes || "")
      .split(/[\s,]+/)
      .filter((p) => p && !/^\d{6}$/.test(p));
    if (badPins.length) {
      showAlert("Check pincodes", `These are not 6-digit pincodes: ${badPins.join(", ")}`);
      return;
    }
    // Tidy the distance tables: numbers only, drop empty rows.
    const clean = (text, keys) => {
      try {
        return JSON.stringify(
          (JSON.parse(text || "[]") || [])
            .map((r) => Object.fromEntries(keys.map(([k, isNum]) => [k, isNum ? Number(r[k]) || 0 : String(r[k] || "").trim()])))
            .filter((r) => keys.every(([k, isNum]) => (isNum ? r[k] > 0 : r[k]))),
        );
      } catch {
        return "[]";
      }
    };
    const deliveryRates = clean(form.deliveryRates, [["upToKm", true], ["perKm", true]]);
    const pincodeKm = clean(form.pincodeKm, [["pincode", false], ["km", true]]);
    if (form.distanceDelivery && deliveryRates === "[]") {
      showAlert("Add delivery rates", "Distance delivery is ON - add at least one row in the 'Rate per km' table (e.g. up to 5 km → ₹5).");
      return;
    }
    setSaving(true);
    try {
      const saved = await saveStoreSettings({ ...form, whatsapp: whatsappDigits, deliveryRates, pincodeKm });
      setForm(saved);
      setDirty(false);
      showAlert("Saved ✓", "Store settings updated. The website shows the changes right away.");
    } catch (e) {
      showAlert("Could not save", `${e.message}\n\nMake sure you are logged in as the admin.`);
    } finally {
      setSaving(false);
    }
  };

  if (!form) {
    return (
      <View style={styles.center}>
        {loadError ? (
          <>
            <Text style={styles.errorText}>Could not load store settings: {loadError}</Text>
            <Pressable style={styles.saveBtn} onPress={load}>
              <Text style={styles.saveText}>Try again</Text>
            </Pressable>
          </>
        ) : (
          <ActivityIndicator color={GREEN} />
        )}
      </View>
    );
  }

  const pins = pincodesOf(form);

  return (
    <View style={styles.wrap}>
      <Text style={styles.pageTitle}>⚙️ Store Settings</Text>
      <Text style={styles.pageSub}>Everything here appears on the website. Change it anytime and press Save.</Text>

      <Section title="🏪 Shop details" subtitle="Shown in the website footer and on the Contact page. Leave a box empty to hide it.">
        <Field label="Shop name" value={form.shopName} onChange={set("shopName")} />
        <Field label="Tagline" value={form.tagline} onChange={set("tagline")} placeholder="Quality groceries at your doorstep" />
        <Field label="Phone number" value={form.phone} onChange={set("phone")} keyboardType="phone-pad" placeholder="+91 98765 43210" />
        <Field
          label="WhatsApp number"
          hint="With country code, digits only - e.g. 919876543210"
          value={form.whatsapp}
          onChange={set("whatsapp")}
          keyboardType="phone-pad"
          placeholder="919876543210"
        />
        <Field label="Email" value={form.email} onChange={set("email")} keyboardType="email-address" placeholder="shop@example.com" />
        <Field label="Business address" hint="Shown on the Contact page and in the policies (office / packing place). No shop needed." value={form.address} onChange={set("address")} multiline placeholder="Door no, street, area, city - pincode" />
        <Field label="Customer support hours" value={form.hours} onChange={set("hours")} placeholder="Mon-Sun, 8 AM - 9 PM" />
        <Field
          label="Google Maps link"
          hint="Open your shop in Google Maps → Share → Copy link"
          value={form.mapsUrl}
          onChange={set("mapsUrl")}
          placeholder="https://maps.app.goo.gl/..."
        />
        <Field label="Owner / business name (for policies)" value={form.ownerName} onChange={set("ownerName")} />
        <Field label="GSTIN (optional)" value={form.gstin} onChange={set("gstin")} />
      </Section>

      <Section title="🚚 Delivery & payment" subtitle="Used by the cart and checkout.">
        <Field label="Delivery fee (₹)" value={form.deliveryFee} onChange={set("deliveryFee")} keyboardType="numeric" />
        <Field
          label="Free delivery on orders above (₹)"
          hint="0 = no free delivery"
          value={form.freeDeliveryAbove}
          onChange={set("freeDeliveryAbove")}
          keyboardType="numeric"
        />
        <Field label="Minimum order amount (₹)" hint="0 = no minimum" value={form.minOrder} onChange={set("minOrder")} keyboardType="numeric" />
        <DistanceDeliveryEditor form={form} set={set} />
        <DeliveryAreasEditor form={form} set={set} />
        <Field
          label="Pincodes you deliver to (old way - optional)"
          hint={
            usesDeliveryAreas(form)
              ? "Not used now - the delivery areas above decide where you deliver."
              : pins.length
                ? `${pins.length} pincode(s) - customers outside these can't order`
                : "Empty = accept every pincode (add delivery areas above instead)"
          }
          value={form.servicePincodes}
          onChange={set("servicePincodes")}
          multiline
          placeholder="600001, 600002, 600003"
        />
        <Field
          label="Delivery slots"
          hint="Separate with commas"
          value={form.deliverySlots}
          onChange={set("deliverySlots")}
          multiline
          placeholder={DEFAULT_SETTINGS.deliverySlots}
        />
        <Field label="Delivery time shown to customers" value={form.deliveryTime} onChange={set("deliveryTime")} placeholder="2 hours" />
        <Field
          label="Same-day cut-off time (24-hour, e.g. 18:00 = 6 PM)"
          hint="Orders placed before this time can be delivered today; later orders go to tomorrow."
          value={form.sameDayCutoff}
          onChange={set("sameDayCutoff")}
          placeholder="18:00"
        />
        <Toggle label="🏬 Customers can pick up from the shop" value={form.allowPickup} onChange={set("allowPickup")} />
        <Toggle label="⭐ Loyalty points" value={form.loyaltyOn} onChange={set("loyaltyOn")} />
        <Field label="Points earned for every ₹100" value={String(form.pointsPer100 ?? 1)} onChange={set("pointsPer100")} keyboardType="number-pad" />
        <Field label="Value of 1 point (₹)" value={String(form.pointValue ?? 1)} onChange={set("pointValue")} keyboardType="number-pad" />
        <Field label="Points can pay up to this % of an order" value={String(form.maxPointsPercent ?? 20)} onChange={set("maxPointsPercent")} keyboardType="number-pad" />
        <Field
          label="Shop UPI ID (for 'Pay now by UPI' link + QR)"
          hint="e.g. kadaiveedhi@okaxis. Customers pay straight to this UPI ID - free, no gateway. You mark orders as paid after you see the payment."
          value={form.upiId}
          onChange={set("upiId")}
          placeholder="name@bank"
        />
        <Field label="Grievance Officer name (shown on the Grievance Officer page)" hint="Required by the e-commerce rules. Empty = owner name." value={form.grievanceName} onChange={set("grievanceName")} placeholder="Owner name" />
        <Field label="Grievance Officer phone" value={form.grievancePhone} onChange={set("grievancePhone")} placeholder="Shop phone" keyboardType="phone-pad" />
        <Field label="Grievance Officer email" value={form.grievanceEmail} onChange={set("grievanceEmail")} placeholder="Shop email" />
        <Field label="FSSAI licence / registration number (14 digits - shown in the footer and on bills)" value={form.fssai} onChange={set("fssai")} placeholder="12345678901234" keyboardType="number-pad" />
        <Toggle label="💵 Cash on delivery" value={form.cashOnDelivery} onChange={set("cashOnDelivery")} />
        <Toggle label="📱 UPI on delivery" value={form.upiOnDelivery} onChange={set("upiOnDelivery")} />
      </Section>

      <Section title="📢 Announcement bar" subtitle="The thin green strip at the top of the website.">
        <Field label="Announcement text" value={form.announcement} onChange={set("announcement")} multiline />
      </Section>

      <Section
        title="📄 About & policy pages"
        subtitle="Each page starts with a ready-made draft using your details above. Leave a box empty to keep the draft, or write your own. Use '## ' at the start of a line for a heading and '- ' for a bullet point."
      >
        {Object.entries(POLICY_PAGES).map(([key, page]) => {
          const own = (form[page.field] || "").trim();
          const isOpen = openPolicy === key;
          return (
            <View key={key} style={styles.policy}>
              <Pressable style={styles.policyHead} onPress={() => setOpenPolicy(isOpen ? null : key)}>
                <Text style={styles.policyTitle}>{page.title}</Text>
                <Text style={[styles.badge, own ? styles.badgeOwn : styles.badgeDraft]}>{own ? "Your text" : "Using draft"}</Text>
                <Text style={styles.chev}>{isOpen ? "▲" : "▼"}</Text>
              </Pressable>
              {isOpen && (
                <View style={{ marginTop: 10 }}>
                  <TextInput
                    style={[styles.input, { minHeight: 260, textAlignVertical: "top" }]}
                    value={own ? form[page.field] : ""}
                    onChangeText={set(page.field)}
                    multiline
                    placeholder={page.make(form)}
                    placeholderTextColor="#999"
                  />
                  <View style={styles.policyBtns}>
                    <Pressable style={styles.smallBtn} onPress={() => set(page.field)(page.make(form))}>
                      <Text style={styles.smallBtnText}>✏️ Start from the draft</Text>
                    </Pressable>
                    {own ? (
                      <Pressable style={styles.smallBtn} onPress={() => set(page.field)("")}>
                        <Text style={styles.smallBtnText}>↺ Go back to the draft</Text>
                      </Pressable>
                    ) : null}
                    <Pressable style={styles.smallBtn} onPress={() => router.push(`/${key === "about" ? "about" : `policies/${key}`}`)}>
                      <Text style={styles.smallBtnText}>👁 View page</Text>
                    </Pressable>
                  </View>
                </View>
              )}
            </View>
          );
        })}
      </Section>

      <Pressable style={[styles.saveBtn, (!dirty || saving) && styles.saveBtnOff]} onPress={save} disabled={!dirty || saving}>
        <Text style={styles.saveText}>{saving ? "Saving..." : dirty ? "💾 Save changes" : "✓ All changes saved"}</Text>
      </Pressable>
      <View style={{ height: 120 }} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingTop: 8 },
  center: { padding: 40, alignItems: "center", gap: 12 },
  errorText: { color: "#B3261E", textAlign: "center" },
  pageTitle: { fontSize: 22, fontWeight: "bold", color: GREEN },
  pageSub: { fontSize: 13, color: "#777", marginTop: 4, marginBottom: 12 },
  section: { backgroundColor: "#fff", borderRadius: 16, padding: 16, marginBottom: 14, borderWidth: 1, borderColor: "#eee" },
  sectionTitle: { fontSize: 17, fontWeight: "bold", color: GREEN },
  sectionSub: { fontSize: 12, color: "#888", marginTop: 4, marginBottom: 6, lineHeight: 17 },
  field: { marginTop: 10 },
  label: { fontSize: 13, fontWeight: "700", color: "#333" },
  hint: { fontSize: 11, color: "#999", marginTop: 2 },
  input: { borderWidth: 1, borderColor: "#ddd", borderRadius: 10, padding: 11, marginTop: 6, fontSize: 14, color: "#222", backgroundColor: "#FAFAF7" },
  toggleRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 12 },
  toggleLabel: { fontSize: 14, fontWeight: "600", color: "#333" },
  policy: { borderWidth: 1, borderColor: "#eee", borderRadius: 12, padding: 12, marginTop: 10 },
  policyHead: { flexDirection: "row", alignItems: "center", gap: 8 },
  policyTitle: { flex: 1, fontSize: 15, fontWeight: "700", color: GREEN },
  badge: { fontSize: 11, fontWeight: "700", paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, overflow: "hidden" },
  badgeOwn: { backgroundColor: "#E8F1E4", color: GREEN },
  badgeDraft: { backgroundColor: "#FFF3CD", color: "#856404" },
  chev: { fontSize: 12, color: "#888" },
  policyBtns: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 10 },
  smallBtn: { borderWidth: 1, borderColor: "#ddd", borderRadius: 8, paddingHorizontal: 10, paddingVertical: 7, backgroundColor: "#fff" },
  smallBtnText: { fontSize: 12, fontWeight: "600", color: "#333" },
  saveBtn: { backgroundColor: ACCENT, borderRadius: 14, padding: 16, alignItems: "center", marginTop: 6 },
  saveBtnOff: { opacity: 0.55 },
  saveText: { color: "#fff", fontSize: 16, fontWeight: "bold" },
});
