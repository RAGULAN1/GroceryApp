// Starter list for Admin -> Catalogue -> 🗂️ Master (lib/masters.js).
// Per category: unit kind, pack sizes, and types -> product names (English, Tamil).
// The owner can change, hide or delete any of these in Master; "Add missing starter items"
// puts back only the ones that are not there.
import { BRANDS } from "./brands";

// [type, Tamil, [[product, Tamil], ...]]
export const SEED = {
  Grains: {
    unit: "weight",
    sizes: ["500g", "1kg", "2kg", "5kg", "10kg", "25kg"],
    types: [
      ["Rice", "அரிசி", [["Ponni Rice", "பொன்னி அரிசி"], ["Raw Rice", "பச்சரிசி"], ["Boiled Rice", "புழுங்கல் அரிசி"], ["Idli Rice", "இட்லி அரிசி"], ["Basmati Rice", "பாஸ்மதி அரிசி"], ["Seeraga Samba Rice", "சீரக சம்பா அரிசி"], ["Brown Rice", "பழுப்பு அரிசி"]]],
      ["Flour", "மாவு", [["Wheat Atta", "கோதுமை மாவு"], ["Maida", "மைதா"], ["Rice Flour", "அரிசி மாவு"], ["Ragi Flour", "கேழ்வரகு மாவு"], ["Besan (Kadalai Maavu)", "கடலை மாவு"], ["Corn Flour", "சோள மாவு"]]],
      ["Rava", "ரவை", [["Bombay Rava", "பம்பாய் ரவை"], ["Wheat Rava", "கோதுமை ரவை"], ["Rice Rava", "அரிசி ரவை"]]],
      ["Oats & Poha", "ஓட்ஸ் & அவல்", [["Oats", "ஓட்ஸ்"], ["Poha (Aval)", "அவல்"]]],
    ],
  },
  Millets: {
    unit: "weight",
    sizes: ["250g", "500g", "1kg", "2kg"],
    types: [
      ["Millet Grains", "சிறுதானியம்", [["Ragi", "கேழ்வரகு"], ["Kambu (Pearl Millet)", "கம்பு"], ["Thinai (Foxtail Millet)", "தினை"], ["Samai (Little Millet)", "சாமை"], ["Varagu (Kodo Millet)", "வரகு"], ["Kuthiraivali (Barnyard Millet)", "குதிரைவாலி"], ["Cholam (Sorghum)", "சோளம்"]]],
      ["Millet Flour & Mixes", "சிறுதானிய மாவு & மிக்ஸ்", [["Kambu Flour", "கம்பு மாவு"], ["Multi Millet Flour", "பல தானிய மாவு"], ["Millet Dosa Mix", "சிறுதானிய தோசை மிக்ஸ்"], ["Sathu Maavu (Health Mix)", "சத்து மாவு"]]],
    ],
  },
  "Dal & Pulses": {
    unit: "weight",
    sizes: ["250g", "500g", "1kg", "2kg"],
    types: [
      ["Dal", "பருப்பு", [["Toor Dal", "துவரம் பருப்பு"], ["Urad Dal", "உளுத்தம் பருப்பு"], ["Moong Dal", "பாசிப் பருப்பு"], ["Chana Dal", "கடலைப் பருப்பு"], ["Masoor Dal", "மசூர் பருப்பு"], ["Pottukadalai (Roasted Gram)", "பொட்டுக்கடலை"]]],
      ["Whole Pulses", "பயறு வகைகள்", [["Green Gram", "பச்சைப் பயறு"], ["White Chickpeas (Kondakadalai)", "வெள்ளை கொண்டைக்கடலை"], ["Black Chickpeas", "கருப்பு கொண்டைக்கடலை"], ["Horse Gram (Kollu)", "கொள்ளு"], ["Black Eyed Beans (Karamani)", "காராமணி"], ["Rajma", "ராஜ்மா"], ["Whole Urad", "முழு உளுந்து"], ["Groundnut", "நிலக்கடலை"]]],
    ],
  },
  "Nuts & Dry Fruits": {
    unit: "weight",
    sizes: ["50g", "100g", "250g", "500g", "1kg"],
    types: [
      ["Nuts", "கொட்டைகள்", [["Cashew", "முந்திரி"], ["Almond", "பாதாம்"], ["Pista", "பிஸ்தா"], ["Walnut", "வால்நட்"]]],
      ["Dry Fruits", "உலர் பழங்கள்", [["Raisins (Kismis)", "உலர் திராட்சை"], ["Dates", "பேரீச்சம்பழம்"], ["Dry Fig (Athipalam)", "அத்திப்பழம்"], ["Dry Apricot", "உலர் ஆப்ரிகாட்"]]],
      ["Seeds", "விதைகள்", [["Flax Seeds", "ஆளி விதை"], ["Chia Seeds", "சியா விதை"], ["Pumpkin Seeds", "பூசணி விதை"], ["Sunflower Seeds", "சூரியகாந்தி விதை"]]],
    ],
  },
  Oils: {
    unit: "volume",
    sizes: ["200ml", "500ml", "1L", "2L", "5L", "15L"],
    types: [
      ["Cooking Oil", "சமையல் எண்ணெய்", [["Sunflower Oil", "சூரியகாந்தி எண்ணெய்"], ["Groundnut Oil", "கடலை எண்ணெய்"], ["Gingelly Oil (Nallennai)", "நல்லெண்ணெய்"], ["Coconut Oil", "தேங்காய் எண்ணெய்"], ["Rice Bran Oil", "அரிசி தவிட்டு எண்ணெய்"], ["Palm Oil", "பாமாயில்"], ["Mustard Oil", "கடுகு எண்ணெய்"]]],
      ["Chekku (Cold Pressed) Oil", "செக்கு எண்ணெய்", [["Chekku Groundnut Oil", "செக்கு கடலை எண்ணெய்"], ["Chekku Gingelly Oil", "செக்கு நல்லெண்ணெய்"], ["Chekku Coconut Oil", "செக்கு தேங்காய் எண்ணெய்"]]],
      ["Deepam Oil", "தீப எண்ணெய்", [["Deepam Oil", "தீப எண்ணெய்"], ["Panchadeepam Oil", "பஞ்சதீப எண்ணெய்"]]],
    ],
  },
  "Masala & Spices": {
    unit: "weight",
    sizes: ["50g", "100g", "200g", "500g", "1kg"],
    types: [
      ["Chicken", "சிக்கன்", [["Chicken Masala", "சிக்கன் மசாலா"], ["Chicken 65 Masala", "சிக்கன் 65 மசாலா"], ["Chicken Kulambu Masala", "சிக்கன் குழம்பு மசாலா"], ["Chicken Varuval Masala", "சிக்கன் வறுவல் மசாலா"], ["Chilli Chicken Masala", "சில்லி சிக்கன் மசாலா"], ["Pepper Chicken Masala", "பெப்பர் சிக்கன் மசாலா"], ["Country Chicken Masala", "நாட்டுக்கோழி மசாலா"]]],
      ["Mutton", "மட்டன்", [["Mutton Masala", "மட்டன் மசாலா"], ["Mutton Kulambu Masala", "மட்டன் குழம்பு மசாலா"], ["Mutton Chukka Masala", "மட்டன் சுக்கா மசாலா"], ["Meat Masala", "மீட் மசாலா"]]],
      ["Fish", "மீன்", [["Fish Kulambu Masala", "மீன் குழம்பு மசாலா"], ["Fish Fry Masala", "மீன் வறுவல் மசாலா"]]],
      ["Egg", "முட்டை", [["Egg Masala", "முட்டை மசாலா"]]],
      ["Kulambu & Kurma", "குழம்பு & குருமா", [["Kulambu Chilli Powder", "குழம்பு மிளகாய் தூள்"], ["Kara Kulambu Masala", "காரக் குழம்பு மசாலா"], ["Puli Kulambu Masala", "புளிக்குழம்பு மசாலா"], ["Vathal Kulambu Powder", "வத்தக் குழம்பு பொடி"], ["Kurma Masala", "குருமா மசாலா"]]],
      ["Sambar & Rasam", "சாம்பார் & ரசம்", [["Sambar Powder", "சாம்பார் பொடி"], ["Rasam Powder", "ரசப் பொடி"]]],
      ["Biryani", "பிரியாணி", [["Biryani Masala", "பிரியாணி மசாலா"], ["Chicken Biryani Masala", "சிக்கன் பிரியாணி மசாலா"], ["Mutton Biryani Masala", "மட்டன் பிரியாணி மசாலா"]]],
      ["Veg Masala", "காய்கறி மசாலா", [["Garam Masala", "கரம் மசாலா"], ["Channa Masala", "சன்னா மசாலா"], ["Sabji Masala", "சப்ஜி மசாலா"], ["Pav Bhaji Masala", "பாவ் பாஜி மசாலா"], ["Chaat Masala", "சாட் மசாலா"]]],
      ["Spice Powders", "மசாலா தூள்", [["Chilli Powder", "மிளகாய் தூள்"], ["Turmeric Powder", "மஞ்சள் தூள்"], ["Coriander Powder", "மல்லித் தூள்"], ["Pepper Powder", "மிளகுத் தூள்"], ["Cumin Powder", "சீரகத் தூள்"], ["Idli Chilli Powder", "இட்லி மிளகாய் பொடி"]]],
      ["Whole Spices", "முழு மசாலா பொருட்கள்", [["Pepper", "மிளகு"], ["Cumin (Jeeragam)", "சீரகம்"], ["Mustard", "கடுகு"], ["Fennel (Sombu)", "சோம்பு"], ["Fenugreek (Vendhayam)", "வெந்தயம்"], ["Cardamom", "ஏலக்காய்"], ["Cloves", "கிராம்பு"], ["Cinnamon", "பட்டை"], ["Dry Red Chilli", "காய்ந்த மிளகாய்"], ["Tamarind", "புளி"], ["Asafoetida (Perungayam)", "பெருங்காயம்"]]],
    ],
  },
  "Sugar, Salt & Jaggery": {
    unit: "weight",
    sizes: ["250g", "500g", "1kg", "2kg"],
    types: [
      ["Sugar", "சர்க்கரை", [["Sugar", "சர்க்கரை"], ["Brown Sugar", "பழுப்பு சர்க்கரை"], ["Sugar Candy (Kalkandu)", "கல்கண்டு"], ["Nattu Sakkarai", "நாட்டுச் சர்க்கரை"]]],
      ["Salt", "உப்பு", [["Iodised Salt", "அயோடின் உப்பு"], ["Crystal Salt", "கல் உப்பு"], ["Rock Salt (Induppu)", "இந்துப்பு"]]],
      ["Jaggery", "வெல்லம்", [["Jaggery", "வெல்லம்"], ["Palm Jaggery (Karupatti)", "கருப்பட்டி"]]],
      ["Honey", "தேன்", [["Honey", "தேன்"]]],
    ],
  },
  "Pickles & Ready Mixes": {
    unit: "weight",
    sizes: ["100g", "200g", "300g", "500g", "1kg"],
    types: [
      ["Pickles", "ஊறுகாய்", [["Mango Pickle", "மாங்காய் ஊறுகாய்"], ["Lemon Pickle", "எலுமிச்சை ஊறுகாய்"], ["Garlic Pickle", "பூண்டு ஊறுகாய்"], ["Gooseberry Pickle", "நெல்லிக்காய் ஊறுகாய்"], ["Mixed Pickle", "கலவை ஊறுகாய்"], ["Tomato Thokku", "தக்காளி தொக்கு"]]],
      ["Rice Mixes & Podi", "சாதப் பொடி & பொடி", [["Puliyodharai Mix", "புளியோதரை மிக்ஸ்"], ["Lemon Rice Powder", "எலுமிச்சை சாதப் பொடி"], ["Paruppu Podi", "பருப்புப் பொடி"], ["Curry Leaves Podi", "கறிவேப்பிலை பொடி"]]],
      ["Others", "மற்றவை", [["Bajji Bonda Mix", "பஜ்ஜி போண்டா மாவு"], ["Ginger Garlic Paste", "இஞ்சி பூண்டு விழுது"], ["Appalam", "அப்பளம்"], ["Vadagam", "வடகம்"]]],
    ],
  },
  "Instant Foods": {
    unit: "count",
    sizes: ["1 pack", "Pack of 2", "Pack of 4", "Pack of 6", "Pack of 12", "70g", "200g", "500g", "1kg"],
    types: [
      ["Noodles", "நூடுல்ஸ்", [["Masala Noodles", "மசாலா நூடுல்ஸ்"], ["Chicken Noodles", "சிக்கன் நூடுல்ஸ்"], ["Cup Noodles", "கப் நூடுல்ஸ்"], ["Hakka Noodles", "ஹக்கா நூடுல்ஸ்"]]],
      ["Vermicelli & Pasta", "சேமியா & பாஸ்தா", [["Vermicelli (Semiya)", "சேமியா"], ["Roasted Vermicelli", "வறுத்த சேமியா"], ["Pasta", "பாஸ்தா"], ["Macaroni", "மக்ரோனி"]]],
      ["Breakfast Mixes", "காலை உணவு மிக்ஸ்", [["Idli Mix", "இட்லி மிக்ஸ்"], ["Dosa Mix", "தோசை மிக்ஸ்"], ["Rava Idli Mix", "ரவா இட்லி மிக்ஸ்"], ["Upma Mix", "உப்புமா மிக்ஸ்"], ["Gulab Jamun Mix", "குலாப் ஜாமூன் மிக்ஸ்"], ["Corn Flakes", "கார்ன் ஃப்ளேக்ஸ்"]]],
      ["Sauces & Soup", "சாஸ் & சூப்", [["Tomato Ketchup", "தக்காளி கெட்சப்"], ["Chilli Sauce", "சில்லி சாஸ்"], ["Soy Sauce", "சோயா சாஸ்"], ["Tomato Soup", "தக்காளி சூப்"], ["Sweet Corn Soup", "ஸ்வீட் கார்ன் சூப்"]]],
    ],
  },
  Snacks: {
    unit: "count",
    sizes: ["1 pack", "Pack of 2", "Pack of 5", "50g", "100g", "200g", "400g"],
    types: [
      ["Biscuits", "பிஸ்கட்", [["Cream Biscuits", "கிரீம் பிஸ்கட்"], ["Marie Biscuits", "மேரி பிஸ்கட்"], ["Glucose Biscuits", "குளுக்கோஸ் பிஸ்கட்"], ["Cookies", "குக்கீஸ்"], ["Salt Biscuits", "உப்பு பிஸ்கட்"]]],
      ["Chips & Namkeen", "சிப்ஸ் & காரவகை", [["Potato Chips", "உருளைக்கிழங்கு சிப்ஸ்"], ["Banana Chips", "வாழைக்காய் சிப்ஸ்"], ["Mixture", "மிக்சர்"], ["Murukku", "முறுக்கு"], ["Kara Boondi", "காரா பூந்தி"]]],
      ["Chocolates & Sweets", "சாக்லேட் & இனிப்பு", [["Chocolate Bar", "சாக்லேட் பார்"], ["Wafers", "வேஃபர்ஸ்"], ["Candy", "மிட்டாய்"], ["Kadalai Mittai", "கடலை மிட்டாய்"]]],
    ],
  },
  Beverages: {
    unit: "mixed",
    sizes: ["100g", "250g", "500g", "1kg", "200ml", "250ml", "600ml", "1L", "2L", "Pack of 25"],
    types: [
      ["Tea", "டீ", [["Tea Powder", "டீ தூள்"], ["Green Tea", "கிரீன் டீ"], ["Tea Bags", "டீ பைகள்"]]],
      ["Coffee", "காபி", [["Filter Coffee Powder", "ஃபில்டர் காபி தூள்"], ["Instant Coffee", "இன்ஸ்டன்ட் காபி"], ["Chicory Coffee", "சிக்கரி காபி"]]],
      ["Health Drinks", "சத்து பானம்", [["Malt Health Drink", "மால்ட் சத்து பானம்"], ["Chocolate Health Drink", "சாக்லேட் சத்து பானம்"], ["Ragi Malt", "ராகி மால்ட்"]]],
      ["Soft Drinks & Juices", "குளிர்பானம் & பழச்சாறு", [["Cola", "கோலா"], ["Lemon Drink", "எலுமிச்சை பானம்"], ["Mango Drink", "மாம்பழ பானம்"], ["Fruit Juice", "பழச்சாறு"], ["Drink Mix Powder", "பான மிக்ஸ் தூள்"]]],
      ["Water & Soda", "தண்ணீர் & சோடா", [["Drinking Water", "குடிநீர்"], ["Soda", "சோடா"]]],
    ],
  },
  "Soaps & Body Wash": {
    unit: "count",
    sizes: ["1 piece", "Pack of 3", "Pack of 4", "75g", "100g", "125g", "150g", "250ml", "500ml"],
    types: [
      ["Bath Soap", "குளியல் சோப்", [["Beauty Soap", "அழகு சோப்"], ["Herbal Soap", "மூலிகை சோப்"], ["Sandal Soap", "சந்தன சோப்"], ["Antiseptic Soap", "கிருமிநாசினி சோப்"], ["Neem Soap", "வேப்பிலை சோப்"]]],
      ["Body Wash & Hand Wash", "பாடி வாஷ் & ஹேண்ட் வாஷ்", [["Body Wash", "பாடி வாஷ்"], ["Hand Wash", "ஹேண்ட் வாஷ்"], ["Hand Wash Refill", "ஹேண்ட் வாஷ் ரீஃபில்"]]],
      ["Powder & Others", "பவுடர் & மற்றவை", [["Talcum Powder", "டால்கம் பவுடர்"], ["Sanitizer", "சானிடைசர்"], ["Antiseptic Liquid", "கிருமிநாசினி திரவம்"]]],
    ],
  },
  "Shampoo & Hair Care": {
    unit: "volume",
    sizes: ["1 sachet", "10 sachets", "80ml", "100ml", "180ml", "200ml", "340ml", "500ml", "650ml"],
    types: [
      ["Shampoo", "ஷாம்பு", [["Anti-Dandruff Shampoo", "பொடுகு நீக்கும் ஷாம்பு"], ["Herbal Shampoo", "மூலிகை ஷாம்பு"], ["Shampoo Sachet", "ஷாம்பு சாஷே"], ["Conditioner", "கண்டிஷனர்"]]],
      ["Hair Oil", "தலை எண்ணெய்", [["Coconut Hair Oil", "தேங்காய் தலை எண்ணெய்"], ["Herbal Hair Oil", "மூலிகை தலை எண்ணெய்"], ["Almond Hair Oil", "பாதாம் தலை எண்ணெய்"], ["Cooling Oil", "குளிர்ச்சி எண்ணெய்"]]],
      ["Seeyakai & Henna", "சீயக்காய் & மருதாணி", [["Seeyakai Powder", "சீயக்காய் தூள்"], ["Henna Powder", "மருதாணி தூள்"], ["Hair Dye", "ஹேர் டை"]]],
    ],
  },
  "Washing & Cleaning": {
    unit: "mixed",
    sizes: ["1 bar", "Pack of 4", "500g", "1kg", "2kg", "4kg", "500ml", "1L", "2L"],
    types: [
      ["Detergent Powder", "சலவைத் தூள்", [["Detergent Powder", "சலவைத் தூள்"], ["Matic Detergent Powder", "மேட்டிக் சலவைத் தூள்"]]],
      ["Detergent Liquid", "சலவை திரவம்", [["Detergent Liquid", "சலவை திரவம்"], ["Matic Liquid", "மேட்டிக் திரவம்"]]],
      ["Detergent Bar", "சலவை சோப்", [["Detergent Bar", "சலவை சோப் கட்டி"]]],
      ["Fabric Care", "துணி பராமரிப்பு", [["Fabric Conditioner", "துணி கண்டிஷனர்"], ["Whitener (Blue)", "வெண்மையாக்கி (நீலம்)"], ["Stain Remover", "கறை நீக்கி"]]],
      ["Dishwash", "பாத்திரம் கழுவும் பொருள்", [["Dishwash Bar", "பாத்திரம் கழுவும் சோப்"], ["Dishwash Liquid", "பாத்திரம் கழுவும் திரவம்"], ["Dishwash Powder", "பாத்திரம் கழுவும் தூள்"]]],
    ],
  },
  "Home Cleaning": {
    unit: "mixed",
    sizes: ["1 piece", "1 pack", "Pack of 3", "200ml", "500ml", "1L", "2L"],
    types: [
      ["Floor Cleaner", "தரை கிளீனர்", [["Floor Cleaner", "தரை கிளீனர்"], ["Phenyl", "பினாயில்"]]],
      ["Toilet & Bathroom", "டாய்லெட் & குளியலறை", [["Toilet Cleaner", "டாய்லெட் கிளீனர்"], ["Bathroom Cleaner", "குளியலறை கிளீனர்"]]],
      ["Glass Cleaner", "கண்ணாடி கிளீனர்", [["Glass Cleaner", "கண்ணாடி கிளீனர்"]]],
      ["Mosquito & Insect", "கொசு & பூச்சி விரட்டி", [["Mosquito Coil", "கொசுவர்த்திச் சுருள்"], ["Mosquito Liquid Refill", "கொசு விரட்டி ரீஃபில்"], ["Insect Spray", "பூச்சி ஸ்ப்ரே"]]],
      ["Cleaning Tools", "சுத்தம் செய்யும் கருவிகள்", [["Broom", "துடைப்பம்"], ["Mop", "மாப்"], ["Scrubber", "ஸ்க்ரப்பர்"], ["Garbage Bags", "குப்பை பைகள்"]]],
      ["Others", "மற்றவை", [["Air Freshener", "ஏர் ஃப்ரெஷ்னர்"], ["Matchbox", "தீப்பெட்டி"]]],
    ],
  },
  "Pooja Items": {
    unit: "count",
    sizes: ["1 pack", "1 box", "50g", "100g", "250g", "500ml", "1L"],
    types: [
      ["Agarbatti & Sambrani", "அகர்பத்தி & சாம்பிராணி", [["Agarbatti", "அகர்பத்தி"], ["Dhoop Sticks", "தூப் குச்சிகள்"], ["Sambrani", "சாம்பிராணி"]]],
      ["Camphor", "கற்பூரம்", [["Camphor", "கற்பூரம்"], ["Pachai Karpooram", "பச்சைக் கற்பூரம்"]]],
      ["Kumkum & Turmeric", "குங்குமம் & மஞ்சள்", [["Kumkum", "குங்குமம்"], ["Pooja Turmeric", "பூஜை மஞ்சள்"], ["Sandal Powder", "சந்தனம்"], ["Vibhuti", "விபூதி"]]],
      ["Lamp Items", "விளக்கு பொருட்கள்", [["Cotton Wicks", "பஞ்சுத் திரி"], ["Agal Vilakku (Clay Lamp)", "அகல் விளக்கு"]]],
    ],
  },
  "Dental Care": {
    unit: "count",
    sizes: ["1 piece", "Pack of 2", "Pack of 4", "50g", "100g", "150g", "200g"],
    types: [
      ["Toothpaste", "பற்பசை", [["Toothpaste", "பற்பசை"], ["Herbal Toothpaste", "மூலிகை பற்பசை"], ["Sensitive Toothpaste", "சென்சிடிவ் பற்பசை"], ["Gel Toothpaste", "ஜெல் பற்பசை"]]],
      ["Toothbrush", "பல் துலக்கி", [["Soft Toothbrush", "மென்மையான பல் துலக்கி"], ["Medium Toothbrush", "மீடியம் பல் துலக்கி"], ["Kids Toothbrush", "குழந்தைகள் பல் துலக்கி"]]],
      ["Others", "மற்றவை", [["Tooth Powder", "பல் பொடி"], ["Mouthwash", "மவுத்வாஷ்"]]],
    ],
  },
};

// Tamil spelling of well-known brands (others show in English in Tamil too).
export const BRAND_TA = {
  Sakthi: "சக்தி", Aachi: "ஆச்சி", Everest: "எவரெஸ்ட்", Annapoorna: "அன்னபூர்ணா", Eastern: "ஈஸ்டர்ன்", Idhayam: "இதயம்",
  "Gold Winner": "கோல்டு வின்னர்", VVS: "விவிஎஸ்", Udhaiyam: "உதயம்", Aashirvaad: "ஆசீர்வாத்", "India Gate": "இந்தியா கேட்",
  Fortune: "ஃபார்ச்சூன்", Saffola: "சஃபோலா", Anil: "அனில்", Hamam: "ஹமாம்", Medimix: "மெடிமிக்ஸ்", Cinthol: "சிந்தால்",
  Santoor: "சந்தூர்", "Mysore Sandal": "மைசூர் சாண்டல்", Chandrika: "சந்திரிகா", Lifebuoy: "லைஃப்பாய்", Parachute: "பாராசூட்",
  Colgate: "கோல்கேட்", "Narasu's": "நரசுஸ்", Leo: "லியோ", "3 Roses": "3 ரோசஸ்", Bru: "ப்ரூ", Cycle: "சைக்கிள்", Maggi: "மேகி",
  Britannia: "பிரிட்டானியா", Parle: "பார்லே", "Tata Salt": "டாடா உப்பு", "Tata Tea": "டாடா டீ", "Tata Sampann": "டாடா சம்பன்",
  Priya: "பிரியா", Ambika: "அம்பிகா", Cothas: "கோத்தாஸ்", "Chakra Gold": "சக்ரா கோல்டு", Meera: "மீரா", Chik: "சிக்", Gokul: "கோகுல்",
  Mangaldeep: "மங்கள்தீப்", Ruchi: "ருசி", KPL: "கேபிஎல்", MTR: "எம்டிஆர்", Catch: "கேட்ச்", Ponds: "பாண்ட்ஸ்", Dettol: "டெட்டால்",
};

// Brands for the starter list (alphabetical; "Lays" is the same brand as "Lay's").
export const SEED_BRANDS = [...new Set(BRANDS)].filter((b) => b !== "Lays").sort((a, b) => a.localeCompare(b));

/** Tamil for a pack size label: "1 piece" -> "1 பீஸ்", "Pack of 3" -> "3 பேக்"; weights stay the same. */
export function sizeTa(label) {
  const s = String(label || "").trim();
  let m = s.match(/^pack of (\d+)$/i);
  if (m) return `${m[1]} பேக்`;
  m = s.match(/^(\d+)\s*(piece|pieces|pack|packs|box|bar|bars|sachet|sachets)$/i);
  if (m) {
    const word = { piece: "பீஸ்", pieces: "பீஸ்", pack: "பாக்கெட்", packs: "பாக்கெட்", box: "பெட்டி", bar: "கட்டி", bars: "கட்டி", sachet: "சாஷே", sachets: "சாஷே" }[m[2].toLowerCase()];
    return `${m[1]} ${word}`;
  }
  return s;
}
