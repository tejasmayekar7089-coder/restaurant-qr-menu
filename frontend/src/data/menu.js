export const DEFAULT_RESTAURANT = Object.freeze({
  slug: 'kesar-courtyard',
  name: 'Kesar Courtyard',
  locationShort: 'Bandra West',
  openingHoursText: 'Open until 11:30 PM',
});

export const DEFAULT_TABLE = '07';

export const GST_RATE = 0.05;

export const FALLBACK_DISH_IMAGE = '/images/dishes/fallback-dish.jpg';

export const MENU_CATEGORIES = [
  { id: 'all', label: 'All' },
  { id: 'starters', label: 'Starters' },
  { id: 'main-course', label: 'Main Course' },
  { id: 'indian', label: 'Indian' },
  { id: 'chinese', label: 'Chinese' },
  { id: 'beverages', label: 'Beverages' },
  { id: 'desserts', label: 'Desserts' },
];

export const MENU_DISHES = [
  {
    id: 'paneer-tikka-angara',
    name: 'Paneer Tikka Angara',
    categoryLabel: 'Starters',
    tags: ['starters', 'indian'],
    dietary: 'veg',
    badge: 'Bestseller',
    price: 380,
    available: true,
    shortDescription:
      'Char-grilled cottage cheese marinated in Kashmiri chili, hung curd, and roasted cumin.',
    detailDescription:
      'House-pressed cottage cheese cubes marinated overnight in Kashmiri red chili, hung curd, roasted cumin, and smoked over glowing charcoal. Served with mint-coriander chutney and pickled shallots.',
    portion: '6 pieces',
    spiceLevel: 'Medium',
    prepTime: '18 mins',
    ingredients:
      'Artisanal paneer, hung yogurt, Kashmiri chili, ginger-garlic paste, mustard oil, chaat masala, fresh mint.',
    allergenNote:
      'Contains dairy. Please let your table server know if you prefer a mild spice level or Jain preparation.',
    searchText: 'paneer tikka angara cottage cheese kashmiri chili',
    image: '/images/dishes/paneer-tikka-angara.jpg',
  },
  {
    id: 'crispy-honey-chili-lotus-stem',
    name: 'Crispy Honey Chili Lotus Stem',
    categoryLabel: 'Starters',
    tags: ['starters', 'chinese'],
    dietary: 'veg',
    badge: "Chef's Special",
    price: 360,
    available: true,
    shortDescription:
      'Thinly sliced lotus root tossed in smoked red chili glaze, wildflower honey, and sesame.',
    detailDescription:
      'Thinly sliced lotus root tossed in smoked red chili glaze, wildflower honey, and toasted sesame.',
    portion: '1 plate',
    spiceLevel: 'Medium',
    prepTime: '15 mins',
    ingredients:
      'Lotus stem, smoked red chili glaze, wildflower honey, toasted white sesame, spring onion.',
    allergenNote:
      'Contains sesame. Please inform your server of any dietary preferences.',
    searchText: 'crispy honey chili lotus stem sesame',
    image: '/images/dishes/crispy-honey-chili-lotus-stem.jpg',
  },
  {
    id: 'steamed-jade-edamame-dim-sum',
    name: 'Steamed Jade Edamame Dim Sum',
    categoryLabel: 'Starters',
    tags: ['starters', 'chinese'],
    dietary: 'veg',
    badge: null,
    price: 420,
    available: false,
    shortDescription:
      'Delicate hand-pleated dumplings filled with crushed edamame, water chestnut, and truffle oil.',
    detailDescription:
      'Delicate hand-pleated dumplings filled with crushed edamame, water chestnut, and truffle oil.',
    portion: '6 pieces',
    spiceLevel: 'Mild',
    prepTime: '20 mins',
    ingredients:
      'Edamame, water chestnut, wheat starch wrapper, white truffle oil, ginger.',
    allergenNote:
      'Contains soy and gluten. Currently unavailable.',
    searchText: 'steamed jade edamame dim sum truffle',
    image: '/images/dishes/steamed-jade-edamame-dim-sum.jpg',
  },
  {
    id: 'old-delhi-murgh-makhani',
    name: 'Old Delhi Murgh Makhani',
    categoryLabel: 'Main Course',
    tags: ['main-course', 'indian'],
    dietary: 'non-veg',
    badge: 'Bestseller',
    price: 540,
    available: true,
    shortDescription:
      'Tandoor-roasted chicken tikka simmered in heirloom tomato makhani gravy and kasuri methi.',
    detailDescription:
      'Tandoor-roasted chicken tikka simmered in heirloom tomato makhani gravy and kasuri methi.',
    portion: '1 bowl',
    spiceLevel: 'Mild',
    prepTime: '22 mins',
    ingredients:
      'Tandoori chicken tikka, heirloom tomatoes, cultured butter, cream, kasuri methi, ginger juliennes.',
    allergenNote:
      'Contains dairy. Prepared in a kitchen that handles nuts.',
    searchText: 'old delhi murgh makhani butter chicken tandoori',
    image: '/images/dishes/old-delhi-murgh-makhani.jpg',
  },
  {
    id: '24-hour-dal-makhani',
    name: '24-Hour Dal Makhani',
    categoryLabel: 'Main Course',
    tags: ['main-course', 'indian'],
    dietary: 'veg',
    badge: null,
    price: 410,
    available: true,
    shortDescription:
      'Whole black urad lentils slow-simmered over charcoal with white butter and cream.',
    detailDescription:
      'Whole black urad lentils slow-simmered over charcoal with white butter and cream.',
    portion: '1 bowl',
    spiceLevel: 'Mild',
    prepTime: '15 mins',
    ingredients:
      'Whole black urad lentils, tomato puree, white butter, fresh cream, roasted cumin, ginger.',
    allergenNote:
      'Contains dairy. Can be prepared with reduced cream on request.',
    searchText: '24 hour dal makhani black lentils',
    image: '/images/dishes/24-hour-dal-makhani.jpg',
  },
  {
    id: 'burnt-garlic-hakka-noodles',
    name: 'Burnt Garlic Hakka Noodles',
    categoryLabel: 'Main Course',
    tags: ['main-course', 'chinese'],
    dietary: 'veg',
    badge: null,
    price: 340,
    available: true,
    shortDescription:
      'Wok-tossed artisanal wheat noodles with crispy roasted garlic, bell peppers, and bok choy.',
    detailDescription:
      'Wok-tossed artisanal wheat noodles with crispy roasted garlic, bell peppers, and bok choy.',
    portion: '1 bowl',
    spiceLevel: 'Medium',
    prepTime: '16 mins',
    ingredients:
      'Artisanal wheat noodles, roasted garlic, bell peppers, bok choy, light soy, sesame oil.',
    allergenNote: 'Contains wheat (gluten), soy, and sesame.',
    searchText: 'burnt garlic hakka noodles wok',
    image: '/images/dishes/burnt-garlic-hakka-noodles.jpg',
  },
  {
    id: 'kashmiri-saffron-kahwa',
    name: 'Kashmiri Saffron Kahwa',
    categoryLabel: 'Beverages',
    tags: ['beverages', 'indian'],
    dietary: 'veg',
    badge: null,
    price: 220,
    available: true,
    shortDescription:
      'Fragrant green tea brewed with Pampore saffron strands, cardamom, cinnamon, and almonds.',
    detailDescription:
      'Fragrant green tea brewed with Pampore saffron strands, cardamom, cinnamon, and almonds.',
    portion: '1 pot',
    spiceLevel: 'Mild',
    prepTime: '10 mins',
    ingredients:
      'Green tea leaves, Pampore saffron, green cardamom, Ceylon cinnamon, slivered almonds.',
    allergenNote:
      'Contains tree nuts (almonds). Can be served without almonds on request.',
    searchText: 'kashmiri saffron kahwa green tea almonds',
    image: '/images/dishes/kashmiri-saffron-kahwa.jpg',
  },
  {
    id: 'rasmalai-tres-leches',
    name: 'Rasmalai Tres Leches',
    categoryLabel: 'Desserts',
    tags: ['desserts', 'indian'],
    dietary: 'veg',
    badge: "Chef's Special",
    price: 320,
    available: true,
    shortDescription:
      'Cardamom sponge soaked in saffron-infused three-milk reduction, topped with pistachios.',
    detailDescription:
      'Cardamom sponge soaked in saffron-infused three-milk reduction, topped with pistachios.',
    portion: '1 portion',
    spiceLevel: 'Sweet',
    prepTime: '10 mins',
    ingredients:
      'Cardamom sponge cake, saffron milk reduction, whipped cream, roasted pistachios, rose petals.',
    allergenNote: 'Contains dairy, gluten, and tree nuts (pistachios).',
    searchText: 'rasmalai tres leches pistachio saffron dessert',
    image: '/images/dishes/rasmalai-tres-leches.jpg',
  },
];

let liveDishes = [...MENU_DISHES];
let liveGstRate = GST_RATE;

export function mapApiDishToViewModel(apiItem) {
  const numericPrice = Number(apiItem.price ?? 0);
  const name = String(apiItem.name || '');
  const shortDescription = String(apiItem.short_description || '');
  const ingredients = String(apiItem.ingredients || '');
  const tags = Array.isArray(apiItem.tags) ? apiItem.tags : [];
  return {
    id: String(apiItem.slug || apiItem.id),
    uuid: String(apiItem.id || ''),
    slug: String(apiItem.slug || ''),
    name,
    categoryId: String(apiItem.category_id || ''),
    categorySlug: String(apiItem.category_slug || ''),
    categoryLabel: String(apiItem.category_name || ''),
    tags,
    dietary: apiItem.dietary === 'non-veg' ? 'non-veg' : 'veg',
    badge: apiItem.badge || null,
    price: Number.isFinite(numericPrice) ? numericPrice : 0,
    available: Boolean(apiItem.is_available),
    shortDescription,
    detailDescription: String(apiItem.detail_description || shortDescription),
    portion: String(apiItem.portion || ''),
    spiceLevel: String(apiItem.spice_level || ''),
    prepTime: String(apiItem.prep_time || ''),
    ingredients,
    allergenNote: String(apiItem.allergen_note || ''),
    searchText: `${name} ${shortDescription} ${ingredients} ${tags.join(' ')}`.toLowerCase(),
    image: String(apiItem.image_url || '').trim() || FALLBACK_DISH_IMAGE,
  };
}

export function attachDishImageFallback(imgEl) {
  if (!imgEl) return;
  imgEl.addEventListener('error', () => {
    if (imgEl.dataset.fallbackApplied === '1') return;
    imgEl.dataset.fallbackApplied = '1';
    imgEl.src = FALLBACK_DISH_IMAGE;
  });
}

export function setLiveCatalog(dishes, gstRate = GST_RATE) {
  if (Array.isArray(dishes)) {
    liveDishes = dishes.map(mapApiDishToViewModel);
  }
  const parsedGst = Number(gstRate);
  if (Number.isFinite(parsedGst) && parsedGst >= 0 && parsedGst <= 1) {
    liveGstRate = parsedGst;
  }
  return liveDishes;
}

export function getLiveDishes() {
  return liveDishes;
}

export function getLiveGstRate() {
  return liveGstRate;
}

export function getDishById(id) {
  if (typeof id !== 'string' || !id.trim()) return null;
  const clean = id.trim();
  return (
    liveDishes.find((dish) => dish.id === clean || dish.slug === clean || dish.uuid === clean) ||
    MENU_DISHES.find((dish) => dish.id === clean) ||
    null
  );
}

export function formatINR(amount) {
  const num = Number(amount);
  if (!Number.isFinite(num)) return '₹0';
  const rounded = Math.round(num * 100) / 100;
  return `₹${rounded.toLocaleString('en-IN', {
    minimumFractionDigits: Number.isInteger(rounded) ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}
