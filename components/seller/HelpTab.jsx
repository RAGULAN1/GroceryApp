import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { router } from "expo-router";
import { COLORS } from "../../constants/store";
import { useLang } from "../../lib/i18n";

// How to use the shop screen - short steps, Tamil + English (shown in the chosen language).
// tab: the page the "Open" button goes to.
export const HELP = [
  {
    id: "billing", icon: "🧾", tab: "billing",
    en: "Counter billing", ta: "கவுண்டர் பில்லிங்",
    steps: [
      ["Scan the barcode, or type the product code (#MA01) or name.", "பார்கோடு ஸ்கேன் செய்யவும், அல்லது பொருள் குறியீடு (#MA01) / பெயரை டைப் செய்யவும்."],
      ["Change how many with + and −. Loose items: type the weight.", "+ / − மூலம் எண்ணிக்கையை மாற்றவும். உதிரிப் பொருட்களுக்கு எடையை டைப் செய்யவும்."],
      ["Choose Cash, UPI, Card or Credit, then Save. Print or send the bill on WhatsApp.", "ரொக்கம், UPI, கார்டு அல்லது கடன் தேர்ந்தெடுத்து சேமிக்கவும். பில்லை அச்சிடலாம் அல்லது WhatsApp-ல் அனுப்பலாம்."],
      ["Cancelled a bill or an accepted order? The stock comes back by itself, for products whose stock you count.", "பில் அல்லது ஏற்ற ஆர்டரை ரத்து செய்தீர்களா? இருப்பு எண்ணப்படும் பொருட்களுக்கு, இருப்பு தானாகத் திரும்பச் சேரும்."],
      ["GST: open Shop settings → My shop has GST. Only the shop admin can turn it on or off. Old bills do not change.", "GST: கடை அமைப்புகள் → என் கடைக்கு GST உண்டு திறக்கவும். கடை நிர்வாகி மட்டுமே இயக்க அல்லது நிறுத்த முடியும். பழைய பில்கள் மாறாது."],
      ["No internet? Bills are saved on the phone and go up by themselves later.", "இணையம் இல்லையா? பில்கள் போனில் சேமிக்கப்பட்டு பிறகு தானாக ஏறும்."],
      ["Type the customer's mobile to see them in Counter customers and give loyalty points.", "வாடிக்கையாளர் மொபைலை டைப் செய்தால் கவுண்டர் வாடிக்கையாளர்களில் தெரியும், லாயல்டி புள்ளிகளும் கிடைக்கும்."],
    ],
  },
  {
    id: "gst", icon: "🧾", tab: "shop",
    en: "GST on bills", ta: "பில்களில் GST",
    steps: [
      ["Open Shop settings → My shop has GST. Type your GSTIN, choose Regular and turn it on. Only the shop admin can do this.", "கடை அமைப்புகள் → என் கடைக்கு GST உண்டு திறக்கவும். GSTIN டைப் செய்து, ரெகுலர் தேர்ந்தெடுத்து இயக்கவும். கடை நிர்வாகி மட்டுமே செய்ய முடியும்."],
      ["Open My products and give each product its GST rate. No rate is not the same as 0%.", "என் பொருட்கள் திறந்து ஒவ்வொரு பொருளுக்கும் GST விகிதம் கொடுக்கவும். விகிதம் இல்லை என்பது 0% அல்ல."],
      ["Your prices include GST, so the customer pays the same.", "உங்கள் விலையில் GST சேர்ந்துள்ளது, எனவே வாடிக்கையாளர் செலுத்தும் தொகை மாறாது."],
      ["Every month: Reports → Expenses & profit shows the GST of your counter bills. Tap Download for CA.", "ஒவ்வொரு மாதமும்: அறிக்கைகள் → செலவு & லாபம் பக்கத்தில் கவுண்டர் பில்களின் GST தெரியும். CA-க்கு பதிவிறக்கு அழுத்தவும்."],
      ["Composition shops: please keep GST off until Kadai Veedhi tells you it is ready.", "காம்போசிஷன் கடைகள்: தயாரானது என்று கடை வீதி சொல்லும் வரை GST-ஐ இயக்க வேண்டாம்."],
    ],
  },
  {
    id: "credit", icon: "📒", tab: "credit",
    en: "Credit book", ta: "கடன் புத்தகம்",
    steps: [
      ["At billing choose 📒 Credit, with the customer's name and mobile. It goes into the credit book.", "பில்லிங்கில் 📒 கடன் தேர்ந்தெடுத்து, பெயர் மற்றும் மொபைல் டைப் செய்யவும். கடன் புத்தகத்தில் சேரும்."],
      ["Only the shop owner opens a book, records payments and cancels credit bills. A billing person can make credit bills for customers who have an open book.", "கடன் புத்தகம் திறப்பது, பணம் பதிவது, கடன் பில் ரத்து செய்வது கடை உரிமையாளர் மட்டுமே. புத்தகம் உள்ள வாடிக்கையாளர்களுக்கு பில்லிங் நபர் கடன் பில் போடலாம்."],
      ["Tick & Pick rest not paid? On the order, tap 📒 Add to credit book.", "Tick & Pick மீதி செலுத்தவில்லையா? ஆர்டரில் 📒 கடன் புத்தகத்தில் சேர் அழுத்தவும்."],
      ["When the customer pays, open Credit book, tap their name, then Payment.", "வாடிக்கையாளர் பணம் கொடுத்தால், கடன் புத்தகத்தில் அவர் பெயரைத் தொட்டு வரவு சேர்க்கவும்."],
      ["Tap Reminder to send the balance on WhatsApp.", "நினைவூட்டல் அழுத்தி பாக்கியை WhatsApp-ல் அனுப்பவும்."],
    ],
  },
  {
    id: "stock", icon: "📦", tab: "stock",
    en: "Add stock and Stock out", ta: "ஸ்டாக் சேர் மற்றும் ஸ்டாக் வெளியே",
    steps: [
      ["When goods come, open Add stock, scan or search, type how many and the buy rate.", "பொருட்கள் வந்ததும், ஸ்டாக் சேர் திறந்து, ஸ்கேன் / தேடி, எத்தனை மற்றும் வாங்கிய விலையை டைப் செய்யவும்."],
      ["Bought on credit? Choose the supplier and tick 'Bought on credit' - the supplier due goes up.", "கடனில் வாங்கினீர்களா? சப்ளையரைத் தேர்ந்தெடுத்து 'கடனில் வாங்கியது' டிக் செய்யவும் - சப்ளையர் பாக்கி கூடும்."],
      ["Damaged, expired or sent back? Use Stock out - the stock goes down and the loss is counted.", "சேதம், காலாவதி அல்லது திருப்பி அனுப்பியதா? ஸ்டாக் வெளியே பயன்படுத்தவும் - ஸ்டாக் குறையும், நஷ்டம் கணக்கிடப்படும்."],
    ],
  },
  {
    id: "prices", icon: "⚡", tab: "prices",
    en: "Today's prices and labels", ta: "இன்றைய விலைகள் மற்றும் லேபிள்கள்",
    steps: [
      ["Open Today's prices, type the new prices, then Save. Old prices are kept.", "இன்றைய விலைகள் திறந்து, புதிய விலைகளை டைப் செய்து சேமிக்கவும். பழைய விலைகள் இருக்கும்."],
      ["Open Billing → Labels, tap + for each product, then Print. The barcode scans at the counter.", "பில்லிங் → லேபிள்கள் திறந்து, ஒவ்வொரு பொருளுக்கும் + அழுத்தி அச்சிடவும். பார்கோடு கவுண்டரில் ஸ்கேன் ஆகும்."],
    ],
  },
  {
    id: "combos", icon: "🎁", tab: "combos",
    en: "Combos", ta: "காம்போக்கள்",
    steps: [
      ["Open Combos, type a name, search your products and add them, then type the combo price and Save combo.", "காம்போக்கள் திறந்து, பெயரை டைப் செய்து, உங்கள் பொருட்களைத் தேடிச் சேர்த்து, காம்போ விலையை டைப் செய்து சேமிக்கவும்."],
      ["Buyers see it on your own shop page. When you accept the order, the stock goes down for each product inside.", "வாடிக்கையாளர்கள் உங்கள் கடை பக்கத்தில் இதைப் பார்ப்பார்கள். ஆர்டரை ஏற்கும்போது உள்ளே உள்ள ஒவ்வொரு பொருளின் இருப்பும் குறையும்."],
      ["If a product inside is off or out of stock, buyers do not see the combo until it is back.", "உள்ளே உள்ள ஒரு பொருள் நிறுத்தப்பட்டாலோ இருப்பு தீர்ந்தாலோ, அது மீண்டும் வரும் வரை காம்போ வாடிக்கையாளர்களுக்குக் காட்டப்படாது."],
    ],
  },
  {
    id: "coupons", icon: "🎟️", tab: "coupons",
    en: "Coupons", ta: "கூப்பன்கள்",
    steps: [
      ["Open Coupons, type a code (like PONGAL10) and the discount, then Save coupon. Your shop gives the discount.", "கூப்பன்கள் திறந்து, குறியீடு (PONGAL10 போல) மற்றும் தள்ளுபடியை டைப் செய்து சேமிக்கவும். தள்ளுபடியை உங்கள் கடை தருகிறது."],
      ["Set the minimum order and the last day if you want. Switch a coupon off any time.", "வேண்டுமானால் குறைந்தபட்ச ஆர்டர் மற்றும் கடைசி நாளை அமைக்கவும். எப்போது வேண்டுமானாலும் கூப்பனை நிறுத்தலாம்."],
      ["Tap Share to send it on WhatsApp. It works only for orders from your own shop page.", "WhatsApp-ல் அனுப்ப பகிர் அழுத்தவும். உங்கள் கடை பக்கத்திலிருந்து வரும் ஆர்டர்களுக்கு மட்டுமே இது செல்லும்."],
    ],
  },
  {
    id: "orders", icon: "📲", tab: "orders",
    en: "Online orders", ta: "ஆன்லைன் ஆர்டர்கள்",
    steps: [
      ["Keep the shop OPEN and turn on notifications to hear new orders.", "கடையை திறந்து வைத்து, அறிவிப்புகளை இயக்கினால் புதிய ஆர்டர் ஒலி கேட்கும்."],
      ["Check the price note, then Accept & pack. Mark Out for delivery and Delivered.", "விலைக் குறிப்பைப் பார்த்து ஏற்று பேக் செய்யவும். பிறகு டெலிவரிக்குப் புறப்பட்டது, டெலிவரி ஆனது என்று குறிக்கவும்."],
      ["Tick & Pick: when the customer comes, type the 4-digit pickup code from their phone, then tap Collected.", "டிக் & பிக்: வாடிக்கையாளர் வரும்போது அவர் போனில் உள்ள 4 இலக்க பிக்கப் குறியீட்டை டைப் செய்து, 'வாடிக்கையாளர் எடுத்துச் சென்றார்' அழுத்தவும்."],
    ],
  },
  {
    id: "close", icon: "🌙", tab: "dayclose",
    en: "Day closing", ta: "நாள் முடிவு",
    steps: [
      ["At night open Reports → Day closing. Type the morning opening cash.", "இரவு அறிக்கைகள் → நாள் முடிவு திறக்கவும். காலை தொடக்க ரொக்கத்தை டைப் செய்யவும்."],
      ["Count the cash and type it. You see Short, Extra or Matches.", "ரொக்கத்தை எண்ணி டைப் செய்யவும். குறைவு, அதிகம் அல்லது சரி என்று தெரியும்."],
      ["Send it on WhatsApp or print it.", "WhatsApp-ல் அனுப்பலாம் அல்லது அச்சிடலாம்."],
    ],
  },
  {
    id: "profit", icon: "💸", tab: "profit",
    en: "Expenses & profit", ta: "செலவு & லாபம்",
    steps: [
      ["Add rent, EB, salary and other expenses here.", "வாடகை, EB, சம்பளம், மற்ற செலவுகளை இங்கே சேர்க்கவும்."],
      ["See sales − stock bought − expenses = profit for this month or last month.", "இந்த மாதம் / கடந்த மாதம் விற்பனை − வாங்கியது − செலவு = லாபம் பார்க்கவும்."],
      ["Send the report on WhatsApp, or Download for CA (Excel).", "அறிக்கையை WhatsApp-ல் அனுப்பலாம், அல்லது CA-க்கு Excel பதிவிறக்கலாம்."],
    ],
  },
  {
    id: "staff", icon: "🗓", tab: "attendance",
    en: "Staff attendance & salary", ta: "பணியாளர் வருகை & சம்பளம்",
    steps: [
      ["Add your staff with their monthly salary.", "பணியாளர்களை மாதச் சம்பளத்துடன் சேர்க்கவும்."],
      ["Mark Present, Half day or Absent each day.", "தினமும் வந்தார், அரை நாள் அல்லது வரவில்லை என்று குறிக்கவும்."],
      ["At month end tap Pay salary - it goes into Expenses.", "மாத இறுதியில் சம்பளம் கொடு அழுத்தவும் - செலவில் சேரும்."],
    ],
  },
  {
    id: "purchase", icon: "🛒", tab: "purchase",
    en: "Order from supplier", ta: "சப்ளையரிடம் ஆர்டர்",
    steps: [
      ["Open Billing → Order from supplier. Products with 5 or fewer left are listed.", "பில்லிங் → சப்ளையரிடம் ஆர்டர் திறக்கவும். 5 அல்லது குறைவாக உள்ள பொருட்கள் தெரியும்."],
      ["Tap the supplier, check the numbers, then Send on WhatsApp.", "சப்ளையரைத் தட்டி, எண்ணிக்கையைச் சரிபார்த்து, WhatsApp-ல் அனுப்பவும்."],
      ["When the goods come, tap Goods came, type how many came and the buy rate, then Add to stock.", "பொருட்கள் வந்ததும், பொருட்கள் வந்தன தட்டி, வந்த எண்ணிக்கை மற்றும் வாங்கிய விலையை டைப் செய்து, இருப்பில் சேர் அழுத்தவும்."],
      ["Bought on credit? Tick it - the supplier due goes up by itself.", "கடனில் வாங்கினீர்களா? டிக் செய்யவும் - சப்ளையர் பாக்கி தானாகக் கூடும்."],
    ],
  },
  {
    id: "excel", icon: "⬆️", tab: "products",
    en: "Add many products from Excel", ta: "Excel-லிருந்து பல பொருட்கள் சேர்க்க",
    steps: [
      ["Open My products → ⬆️ From Excel and tap Sample file.", "என் பொருட்கள் → ⬆️ Excel-லிருந்து திறந்து மாதிரிக் கோப்பைத் தட்டவும்."],
      ["Fill one product per row in Excel. Only Name and Price are needed.", "Excel-ல் ஒரு வரிசைக்கு ஒரு பொருள் நிரப்பவும். பெயரும் விலையும் மட்டும் போதும்."],
      ["Save as \"CSV UTF-8\", then Choose file. Or copy the rows and paste them.", "\"CSV UTF-8\" ஆக சேமித்து, கோப்பைத் தேர்ந்தெடுக்கவும். அல்லது வரிசைகளை நகலெடுத்து ஒட்டவும்."],
      ["Check New, Change and Problems, then Save. Same name and unit = the price is changed.", "புதியது, மாற்றம், பிரச்சனைகள் பார்த்து சேமிக்கவும். அதே பெயர் மற்றும் அளவு = விலை மாறும்."],
    ],
  },
  {
    id: "upi", icon: "📱", tab: "shop",
    en: "Your UPI ID: take UPI and Tick & Pick", ta: "உங்கள் UPI ID: UPI மற்றும் டிக் & பிக்",
    steps: [
      ["Open Settings → Shop settings, type your UPI ID (like shopname@okaxis) and save.", "அமைப்புகள் → கடை அமைப்புகள் திறந்து, உங்கள் UPI ID-ஐ (shopname@okaxis போல) டைப் செய்து சேமிக்கவும்."],
      ["Customers' UPI money goes straight to your own UPI ID.", "வாடிக்கையாளர்களின் UPI பணம் நேராக உங்கள் UPI ID-க்கே வரும்."],
      ["No UPI ID = no UPI button in billing and no UPI online. Cash on delivery still works.", "UPI ID இல்லையென்றால் பில்லிங்கில் UPI பொத்தான், ஆன்லைன் UPI இருக்காது. டெலிவரியில் பணம் வழக்கம்போல் வேலை செய்யும்."],
      ["Tick & Pick needs a UPI ID, or turn on full payment at the shop (Shop settings → Tick & Pick). Only the shop admin can turn it on.", "டிக் & பிக்-க்கு UPI ID தேவை, அல்லது முழுப் பணத்தையும் கடையில் பெறுவதை இயக்கவும் (கடை அமைப்புகள் → டிக் & பிக்). கடை உரிமையாளர் மட்டுமே இயக்க முடியும்."],
      ["Half now, goods taken, rest not paid: the Dashboard asks you at closing time. Ask to pay online (the bill goes by WhatsApp) or tap Rest paid in cash.", "பாதி செலுத்தி, பொருளை எடுத்து, மீதி செலுத்தவில்லை என்றால்: மூடும் நேரத்தில் டாஷ்போர்டு கேட்கும். ஆன்லைனில் செலுத்தக் கேளுங்கள் (பில் WhatsApp-ல் செல்லும்) அல்லது 'மீதி பணமாகப் பெற்றேன்' அழுத்தவும்."],
      ["Billing Pack shops need one of these two to get online orders.", "பில்லிங் திட்டக் கடைகளுக்கு ஆன்லைன் ஆர்டர் வர இந்த இரண்டில் ஒன்று தேவை."],
    ],
  },
  {
    id: "poster", icon: "📲", tab: "poster",
    en: "QR poster for the shop wall", ta: "கடைச் சுவருக்கு QR போஸ்டர்",
    steps: [
      ["Open Settings → QR poster and tap Print poster. Stick it near the counter.", "அமைப்புகள் → QR போஸ்டர் திறந்து போஸ்டர் அச்சிடு அழுத்தவும். கவுண்டர் அருகே ஒட்டவும்."],
      ["Customers scan it and order from your shop online.", "வாடிக்கையாளர்கள் ஸ்கேன் செய்து உங்கள் கடையில் ஆன்லைனில் ஆர்டர் செய்வார்கள்."],
      ["Add your UPI ID in Shop settings to show a UPI QR on the poster too.", "போஸ்டரில் UPI QR-ம் வர, கடை அமைப்புகளில் உங்கள் UPI ID-ஐச் சேர்க்கவும்."],
      ["Share on WhatsApp sends your shop link to your customers.", "WhatsApp-ல் பகிர் உங்கள் கடை லிங்கை வாடிக்கையாளர்களுக்கு அனுப்பும்."],
    ],
  },
  {
    id: "night", icon: "📊", tab: "dashboard",
    en: "Night sales message", ta: "இரவு விற்பனைச் செய்தி",
    steps: [
      ["Tap 🔔 Turn on notifications (in the Shop OPEN / CLOSED bar) on this phone.", "இந்த போனில் 🔔 அறிவிப்புகளை இயக்கு அழுத்தவும் (கடை திறந்தது / மூடியது பட்டையில்)."],
      ["Every night at 9:30 you get one message: today's counter bills (cash, UPI, credit) and online orders.", "ஒவ்வொரு இரவும் 9:30-க்கு ஒரு செய்தி வரும்: இன்றைய கவுண்டர் பில்கள் (ரொக்கம், UPI, கடன்) மற்றும் ஆன்லைன் ஆர்டர்கள்."],
      ["No sales that day = no message.", "அன்று விற்பனை இல்லையென்றால் செய்தி வராது."],
    ],
  },
  {
    id: "team", icon: "👥", tab: "team",
    en: "My team (logins)", ta: "என் குழு (உள்நுழைவு)",
    steps: [
      ["Add a Manager or Billing person with their own login.", "மேலாளர் அல்லது பில்லிங் நபரை அவர்களுக்கான உள்நுழைவுடன் சேர்க்கவும்."],
      ["Tick only the pages they may use.", "அவர்கள் பயன்படுத்தக்கூடிய பக்கங்களை மட்டும் டிக் செய்யவும்."],
    ],
  },
];

/** Shop screen -> Settings -> ❓ Help: how to use each page, in Tamil or English. */
export default function HelpTab({ allowed = [], onOpen }) {
  const { t, lang } = useLang();
  const [open, setOpen] = useState("");
  const [q, setQ] = useState("");
  const L = (x) => (lang === "ta" ? x.ta : x.en);
  const sq = q.trim().toLowerCase();
  const list = HELP.filter((h) => !sq || [h.en, h.ta, ...h.steps.flat()].join(" ").toLowerCase().includes(sq));
  return (
    <View style={{ gap: 12 }}>
      <View style={styles.card}>
        <Text style={styles.h2}>❓ {t("How to use")}</Text>
        <Text style={styles.muted}>{t("Short steps for each page. Tap a topic to open it.")}</Text>
        <TextInput nativeID="help-search" value={q} onChangeText={setQ} placeholder={t("Search help")} placeholderTextColor="#9AA096" style={styles.input} />
      </View>
      {list.map((h) => (
        <View key={h.id} style={styles.card} nativeID={`help-${h.id}`}>
          <Pressable nativeID={`help-open-${h.id}`} onPress={() => setOpen(open === h.id ? "" : h.id)} style={styles.head}>
            <Text style={styles.h3}>
              {h.icon} {L(h)}
            </Text>
            <Text style={styles.arrow}>{open === h.id || sq ? "▲" : "▼"}</Text>
          </Pressable>
          {open === h.id || sq ? (
            <View style={{ gap: 6 }} nativeID={`help-steps-${h.id}`}>
              {h.steps.map(([en, ta], i) => (
                <Text key={i} style={styles.step}>
                  {i + 1}. {lang === "ta" ? ta : en}
                </Text>
              ))}
              {allowed.includes(h.tab) && onOpen ? (
                <Pressable nativeID={`help-go-${h.id}`} onPress={() => onOpen(h.tab)} style={[styles.btn, { alignSelf: "flex-start" }]}>
                  <Text style={styles.btnText}>
                    {t("Open")} {h.icon} {L(h)} →
                  </Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}
        </View>
      ))}
      {list.length === 0 ? <Text style={styles.muted}>{t("Nothing found.")}</Text> : null}
      <View style={styles.card}>
        <Text style={styles.muted}>{t("Still need help? Contact Kadai Veedhi.")}</Text>
        <Pressable nativeID="help-contact" onPress={() => router.push("/contact")} style={[styles.btn, { alignSelf: "flex-start" }]}>
          <Text style={styles.btnText}>📞 {t("Contact us")}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: COLORS.white, borderRadius: 14, borderWidth: 1.5, borderColor: COLORS.border, padding: 14, gap: 8 },
  head: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  h2: { fontSize: 18, fontWeight: "900", color: COLORS.text },
  h3: { fontSize: 16, fontWeight: "800", color: COLORS.text },
  arrow: { color: COLORS.muted, fontWeight: "900" },
  muted: { color: COLORS.muted, fontSize: 13 },
  step: { color: COLORS.text, fontSize: 15, lineHeight: 22 },
  input: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, backgroundColor: "#fff", color: COLORS.text, fontSize: 15, minWidth: 0 },
  btn: { borderWidth: 1.5, borderColor: COLORS.green, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 9, alignItems: "center", justifyContent: "center" },
  btnText: { color: COLORS.green, fontWeight: "800" },
});
