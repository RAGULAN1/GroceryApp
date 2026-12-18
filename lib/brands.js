// Brand of a product, worked out from its name ("Sakthi Sambar Powder" -> "Sakthi").
// A product can also set brand: "..." directly (that wins). Loose / unbranded items return "".

// Longest names first so "Tata Sampann" wins over "Tata", "Surf Excel" over "Surf".
export const BRANDS = [
  "Sakthi", "Aachi", "Catch", "MDH", "Annapoorna", "Ruchi", "India Gate", "Anil", "Aashirvaad", "Pillsbury", "Daawat", "Kohinoor", "Udhaiyam", "Saffola",
  "Quaker", "Tata Sampann", "Tata Salt", "Tata Tea", "Gold Winner", "Fortune", "Freedom", "Idhayam", "VVS", "KPL",
  "Parachute", "Everest", "MTR", "Eastern", "LG", "Parry's", "Dabur", "Priya", "Mother's Recipe", "Ambika", "Gits",
  "Maggi", "Sunfeast", "Yippee", "Ching's", "Bambino", "Kissan", "Kellogg's", "Knorr", "Britannia", "Parle", "McVitie's",
  "Haldiram's", "Bikaji", "Bingo", "Uncle Chipps", "Cadbury", "KitKat", "3 Roses", "Brooke Bond", "Taj Mahal",
  "Chakra Gold", "Narasu's", "Leo", "Cothas", "Bru", "Nescafe", "Boost", "Bournvita", "Complan", "Maaza", "Tang",
  "Kinley", "Hamam", "Medimix", "Cinthol", "Santoor", "Chandrika", "Mysore Sandal", "Margo", "Godrej", "Vivel",
  "Lifebuoy", "Savlon", "Ponds", "Gokul", "Chik", "Meera", "VVD", "Navratna", "Bajaj", "Sunsilk", "Ghadi",
  "Active Wheel", "Sunlight", "Surf Excel", "Tide", "Rin", "Ujala", "Comfort", "Vim", "Exo", "Pitambari", "Domex",
  "Lizol", "Good Knight", "All Out", "Mortein", "HIT", "Odonil", "Ship", "Cycle", "Mangaldeep", "Colgate", "Meswak",
  "Vicco", "Oral-B", "Lux", "Dove", "Dettol", "Pears", "Nivea", "Head & Shoulders", "Pantene", "Clinic Plus", "Ariel",
  "Pril", "Colin", "Harpic", "Scotch Brite", "Pepsodent", "Sensodyne", "Closeup", "Lays", "Lay's", "Kurkure", "Oreo",
  "Pringles", "Coca Cola", "Pepsi", "Sprite", "Limca", "Frooti", "Real", "Horlicks",
].sort((a, b) => b.length - a.length);

// Product lines whose name doesn't start with the brand.
const LINE_BRAND = { "Parle G": "Parle", "Marie Gold": "Britannia", "Good Day": "Britannia", "Lays Chips": "Lay's", Lays: "Lay's" };

const cache = new Map();

export function brandOf(product) {
  if (!product) return "";
  if (product.brand) return product.brand;
  const name = String(product.name || "");
  if (cache.has(name)) return cache.get(name);
  let found = "";
  for (const [prefix, brand] of Object.entries(LINE_BRAND)) {
    if (name.toLowerCase().startsWith(prefix.toLowerCase())) found = brand;
  }
  if (!found) {
    const lower = name.toLowerCase();
    found = BRANDS.find((b) => lower === b.toLowerCase() || lower.startsWith(b.toLowerCase() + " ")) || "";
    if (found === "Lays") found = "Lay's";
    if (found.startsWith("Tata ")) found = "Tata";
  }
  cache.set(name, found);
  return found;
}
