/**
 * Single source of truth for product categories.
 *
 * Shared by the browser bundle (request form, reports, scan page) and the Node
 * server (validation, public QR payloads, AI stock suggestions). It has no
 * runtime dependencies so both environments can import it directly.
 *
 * Each category carries:
 *   key       stable machine key (snake_case, never changes, stored value)
 *   name      display name
 *   icon      icon identifier resolved to a component by the frontend
 *   keywords  space-separated example products used for search
 */

export const DEFAULT_CATEGORY_KEY = 'general_retail';

export const CATEGORY_GROUPS = [
  {
    key: 'mobile_computing',
    name: 'Mobile & Computing',
    categories: [
      { key: 'mobile_phones', name: 'Mobile Phones', icon: 'smartphone', keywords: 'phone smartphone iphone android handset feature phone' },
      { key: 'tablets_ereaders', name: 'Tablets & E-Readers', icon: 'tablet', keywords: 'tablet ipad kindle ereader reader' },
      { key: 'laptops_notebooks', name: 'Laptops & Notebooks', icon: 'laptop', keywords: 'laptop notebook macbook ultrabook chromebook computer' },
      { key: 'desktop_pcs_aio', name: 'Desktop PCs & All-in-One', icon: 'computer', keywords: 'desktop pc all-in-one imac workstation tower' },
      { key: 'computer_parts', name: 'Computer Parts & Components', icon: 'cpu', keywords: 'cpu gpu ram ssd hdd motherboard psu casing graphics card processor' },
      { key: 'monitors_printers_peripherals', name: 'Monitors, Printers & Peripherals', icon: 'printer', keywords: 'monitor printer scanner keyboard mouse webcam projector peripheral' },
      { key: 'networking_internet', name: 'Networking & Internet', icon: 'wifi', keywords: 'router modem switch access point network wifi lan ethernet' },
      { key: 'phone_computer_accessories', name: 'Phone & Computer Accessories', icon: 'cable', keywords: 'charger cable power bank case cover flash drive memory card adapter usb' },
    ],
  },
  {
    key: 'consumer_electronics',
    name: 'Consumer Electronics',
    categories: [
      { key: 'tv_home_entertainment', name: 'TV & Home Entertainment', icon: 'tv', keywords: 'tv television smart tv led oled projector home theatre' },
      { key: 'audio_headphones', name: 'Audio & Headphones', icon: 'headphones', keywords: 'speaker earbuds soundbar microphone headphone bluetooth speaker amplifier' },
      { key: 'cameras_drones_photography', name: 'Cameras, Drones & Photography', icon: 'camera', keywords: 'camera dslr lens drone gimbal tripod photography camcorder' },
      { key: 'gaming', name: 'Gaming (consoles, controllers, gear)', icon: 'gamepad-2', keywords: 'console controller gaming gear playstation xbox nintendo headset' },
      { key: 'smart_watches_wearables', name: 'Smart Watches & Wearables', icon: 'watch', keywords: 'smart watch wearable fitness band tracker' },
      { key: 'security_surveillance', name: 'Security & Surveillance', icon: 'cctv', keywords: 'cctv camera smart lock alarm door bell surveillance ip camera dvr' },
      { key: 'office_equipment', name: 'Office Equipment', icon: 'projector', keywords: 'pos barcode scanner projector photocopier cash counter laminator shredder' },
      { key: 'electronics', name: 'Other Electronics', icon: 'zap', keywords: 'electronics gadgets device misc electronic' },
    ],
  },
  {
    key: 'home_living',
    name: 'Home & Living',
    categories: [
      { key: 'home_appliances', name: 'Large Home Appliances', icon: 'refrigerator', keywords: 'fridge refrigerator ac air conditioner washing machine freezer' },
      { key: 'kitchen_appliances', name: 'Kitchen Appliances', icon: 'cooking-pot', keywords: 'blender rice cooker microwave oven induction cooker water filter toaster kettle' },
      { key: 'fans_cooling_air_quality', name: 'Fans, Cooling & Air Quality', icon: 'fan', keywords: 'fan heater air purifier humidifier air cooler exhaust' },
      { key: 'power_energy', name: 'Power & Energy', icon: 'battery-charging', keywords: 'ups ips battery stabilizer solar panel inverter generator voltage' },
      { key: 'lighting_electrical', name: 'Lighting & Electrical', icon: 'lightbulb', keywords: 'light lamp bulb switch wire socket electrical led light' },
      { key: 'furniture_home_decor', name: 'Furniture & Home Decor', icon: 'armchair', keywords: 'furniture sofa bed table chair decor almirah' },
      { key: 'kitchenware_home_textiles', name: 'Kitchenware & Home Textiles', icon: 'utensils', keywords: 'cookware utensils bedding curtains towel pillow crockery' },
      { key: 'tools_hardware', name: 'Tools & Hardware', icon: 'wrench', keywords: 'power tools hand tools building materials sanitary hardware drill' },
      { key: 'garden_outdoor', name: 'Garden & Outdoor', icon: 'flower-2', keywords: 'garden outdoor plants seeds lawn pot outdoor furniture' },
    ],
  },
  {
    key: 'fashion_personal',
    name: 'Fashion & Personal',
    categories: [
      { key: 'clothing', name: 'Clothing & Fashion', icon: 'shirt', keywords: 'shirt t-shirt panjabi saree dress pants fashion apparel' },
      { key: 'footwear', name: 'Footwear', icon: 'footprints', keywords: 'shoe sandal sneaker boot slipper footwear' },
      { key: 'bags_luggage', name: 'Bags & Luggage', icon: 'luggage', keywords: 'bag backpack suitcase luggage handbag wallet' },
      { key: 'watches_jewelry', name: 'Watches & Jewelry', icon: 'gem', keywords: 'watch jewelry gold ring necklace bracelet earring ornament' },
      { key: 'eyewear', name: 'Eyewear', icon: 'glasses', keywords: 'eyeglass sunglasses spectacles lens frame goggles' },
      { key: 'cosmetics', name: 'Cosmetics & Skincare', icon: 'sparkles', keywords: 'cosmetics skincare makeup cream lotion serum lipstick face wash' },
      { key: 'perfumes', name: 'Perfumes & Fragrance', icon: 'droplets', keywords: 'perfume fragrance attar deodorant body spray cologne' },
      { key: 'personal_care_grooming', name: 'Personal Care & Grooming', icon: 'scissors', keywords: 'trimmer shaver hair dryer straightener grooming epilator' },
    ],
  },
  {
    key: 'health_sports_family',
    name: 'Health, Sports & Family',
    categories: [
      { key: 'health_medical_devices', name: 'Health & Medical Devices', icon: 'stethoscope', keywords: 'bp monitor glucometer thermometer wheelchair nebulizer medical device' },
      { key: 'fitness_sports', name: 'Fitness & Sports', icon: 'dumbbell', keywords: 'fitness sports gym dumbbell treadmill cricket football cycle' },
      { key: 'baby_kids_toys', name: 'Baby, Kids & Toys', icon: 'baby', keywords: 'baby kids toys stroller diapers pram doll' },
      { key: 'pet_supplies', name: 'Pet Supplies', icon: 'paw-print', keywords: 'pet supplies dog cat food cage leash aquarium' },
    ],
  },
  {
    key: 'automotive',
    name: 'Automotive',
    categories: [
      { key: 'vehicles', name: 'Vehicles', icon: 'car', keywords: 'car motorbike bicycle e-bike scooter motorcycle van vehicle' },
      { key: 'auto_parts_accessories', name: 'Auto Parts & Accessories', icon: 'cog', keywords: 'tyre battery helmet engine oil car parts auto accessories' },
    ],
  },
  {
    key: 'industrial_specialty',
    name: 'Industrial & Specialty',
    categories: [
      { key: 'industrial_machinery', name: 'Industrial & Machinery', icon: 'factory', keywords: 'pump motor agricultural machinery workshop equipment generator machine' },
      { key: 'books_stationery_musical', name: 'Books, Stationery & Musical Instruments', icon: 'book-open', keywords: 'books stationery musical instrument guitar keyboard notebook pen' },
    ],
  },
  {
    key: 'catch_all',
    name: 'Catch-all',
    categories: [
      { key: 'food_grocery_beverages', name: 'Food, Grocery & Beverages', icon: 'shopping-basket', keywords: 'food grocery beverages rice oil snacks drinks tea coffee' },
      { key: 'general_retail', name: 'Other / General Retail', icon: 'store', keywords: 'general retail other misc miscellaneous' },
    ],
  },
];

export const CATEGORIES = CATEGORY_GROUPS.flatMap((group) =>
  group.categories.map((category) => ({ ...category, group: group.key, groupName: group.name })),
);

export const CATEGORY_MAP = new Map(CATEGORIES.map((category) => [category.key, category]));

export const CATEGORY_KEYS = CATEGORIES.map((category) => category.key);

/** The nine values that were already stored before the taxonomy was extended. */
export const LEGACY_CATEGORY_KEYS = [
  'general_retail',
  'electronics',
  'mobile_phones',
  'bags_luggage',
  'cosmetics',
  'perfumes',
  'clothing',
  'footwear',
  'home_appliances',
];

function categoryKey(value) {
  return String(value || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
}

export function categoryOf(value) {
  return CATEGORY_MAP.get(categoryKey(value)) || null;
}

export function isCategoryKey(value) {
  return CATEGORY_MAP.has(categoryKey(value));
}

export function normalizeCategory(value) {
  const category = categoryOf(value);
  return category ? category.key : DEFAULT_CATEGORY_KEY;
}

export function categoryLabel(value) {
  const category = categoryOf(value);
  return category ? category.name : CATEGORY_MAP.get(DEFAULT_CATEGORY_KEY).name;
}

export function categoryIcon(value) {
  const category = categoryOf(value);
  return category ? category.icon : CATEGORY_MAP.get(DEFAULT_CATEGORY_KEY).icon;
}

/**
 * Lower-cased haystack (display name, group name, example keywords, key) used by
 * text searches so typing "phone", "mobile & computing" or "feature phone" all
 * find the same category.
 */
export function categorySearchText(value) {
  const category = categoryOf(value);
  if (!category) return CATEGORY_MAP.get(DEFAULT_CATEGORY_KEY).name.toLowerCase();
  return `${category.name} ${category.groupName} ${category.keywords} ${category.key}`.toLowerCase();
}

/**
 * Case-insensitive search across category name, group name, keywords and key.
 * Returns matches in taxonomy order; an empty query returns every category.
 */
export function searchCategories(query) {
  const needle = String(query || '').trim().toLowerCase();
  if (!needle) return CATEGORIES.slice();
  return CATEGORIES.filter((category) =>
    `${category.name} ${category.groupName} ${category.keywords} ${category.key}`
      .toLowerCase()
      .includes(needle),
  );
}

export function categoryGroup(value) {
  const category = categoryOf(value);
  return category ? category.group : CATEGORY_MAP.get(DEFAULT_CATEGORY_KEY).group;
}

export function categoryGroupName(value) {
  const category = categoryOf(value);
  return category ? category.groupName : CATEGORY_MAP.get(DEFAULT_CATEGORY_KEY).groupName;
}

export const GROUP_KEYS = CATEGORY_GROUPS.map((group) => group.key);

export function groupOf(key) {
  return CATEGORY_GROUPS.find((group) => group.key === key) || null;
}

export function groupLabel(key) {
  const group = groupOf(key);
  return group ? group.name : '';
}

export function isGroupKey(value) {
  return GROUP_KEYS.includes(String(value || '').trim());
}

export function categoriesInGroup(groupKey) {
  const group = groupOf(groupKey);
  return group ? group.categories : [];
}

/**
 * Sensible default selling price (BDT) used only when a request omits a price,
 * so downstream sale/revenue/profit math never divides a null. Every category
 * has an entry and an unknown key falls back to the general retail value.
 */
export const CATEGORY_FALLBACK_PRICE = {
  mobile_phones: 40000,
  tablets_ereaders: 25000,
  laptops_notebooks: 55000,
  desktop_pcs_aio: 45000,
  computer_parts: 8000,
  monitors_printers_peripherals: 12000,
  networking_internet: 4000,
  phone_computer_accessories: 1200,
  tv_home_entertainment: 30000,
  audio_headphones: 3000,
  cameras_drones_photography: 35000,
  gaming: 20000,
  smart_watches_wearables: 8000,
  security_surveillance: 9000,
  office_equipment: 15000,
  electronics: 25000,
  home_appliances: 18000,
  kitchen_appliances: 6000,
  fans_cooling_air_quality: 4500,
  power_energy: 12000,
  lighting_electrical: 800,
  furniture_home_decor: 12000,
  kitchenware_home_textiles: 1500,
  tools_hardware: 2500,
  garden_outdoor: 2000,
  clothing: 2500,
  footwear: 9000,
  bags_luggage: 5000,
  watches_jewelry: 15000,
  eyewear: 2500,
  cosmetics: 1500,
  perfumes: 6500,
  personal_care_grooming: 2500,
  health_medical_devices: 6000,
  fitness_sports: 4000,
  baby_kids_toys: 1500,
  pet_supplies: 1500,
  vehicles: 120000,
  auto_parts_accessories: 6000,
  industrial_machinery: 40000,
  books_stationery_musical: 800,
  food_grocery_beverages: 600,
  general_retail: 3000,
};


