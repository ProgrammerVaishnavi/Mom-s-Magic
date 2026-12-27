/* ==========================================================================
   Mom's Magic — Sample Dish & Thali Customisation Data
   NOTE: All dish names, descriptions, prices and cuisine tags are placeholders.
   Replace them with the real menu before launch.
   ========================================================================== */

const CUISINE_OPTIONS = [
  "Punjabi",
  "Maharashtrian",
  "Rajasthani",
  "Bihari",
  "South Indian",
  "Gujarati",
  "Bengali",
  "North Indian Home",
  "Street Food"
];

const MEAL_STYLE_OPTIONS = [
  "Individual meal",
  "Snack",
  "Fruit",
  "Salad"
];

const CATEGORIES = [
  { id: "breakfast", label: "Breakfast", imageQuery: "Indian breakfast" },
  { id: "brunch", label: "Brunch", imageQuery: "Indian brunch" },
  { id: "lunch", label: "Lunch", imageQuery: "Indian lunch thali" },
  { id: "salads", label: "Salads", imageQuery: "Indian salad" },
  { id: "fresh-fruits", label: "Fresh Fruits", imageQuery: "fresh fruit bowl" },
  { id: "evening-snacks", label: "Evening Snacks", imageQuery: "Indian evening snack" },
  { id: "dinner", label: "Dinner", imageQuery: "Indian dinner" }
];

const DISHES = [
  /* ---- Breakfast ---- */
  {
    id: "aloo-paratha-curd",
    name: "Aloo Paratha with curd",
    description: "Warm whole-wheat parathas stuffed with spiced potato mash, served with fresh curd.",
    price: 80,
    category: "breakfast",
    type: "veg",
    dietType: "veg",
    cuisine: "Punjabi",
    mealType: "Individual meal",
    available: true,
    deliveryTime: "Within 30 min",
    featured: true, // Placeholder pick for Chef's Picks on explore.html
    imageQuery: "aloo paratha curd"
  },
  {
    id: "sattu-paratha",
    name: "Sattu Paratha",
    description: "Whole-wheat flatbread stuffed with roasted gram flour, green chillies, garlic, and mustard oil.",
    price: 85,
    category: "breakfast",
    type: "veg",
    dietType: "veg",
    cuisine: "Bihari",
    mealType: "Individual meal",
    available: true,
    deliveryTime: "Within 30 min",
    featured: false,
    imageQuery: "sattu paratha Bihari breakfast"
  },
  {
    id: "thepla",
    name: "Thepla",
    description: "Soft spiced fenugreek flatbreads made with whole wheat, served with mild pickle and curd.",
    price: 75,
    category: "breakfast",
    type: "veg",
    dietType: "veg",
    cuisine: "Gujarati",
    mealType: "Individual meal",
    available: true,
    deliveryTime: "Within 30 min",
    featured: false,
    imageQuery: "methi thepla Gujarati flatbread"
  },
  {
    id: "dhokla",
    name: "Dhokla",
    description: "Light, fluffy steamed gram-flour cakes tempered with mustard seeds, curry leaves, and green chillies.",
    price: 60,
    category: "breakfast",
    categories: ["breakfast", "evening-snacks"],
    type: "veg",
    dietType: "veg",
    cuisine: "Gujarati",
    mealType: "Snack",
    available: true,
    deliveryTime: "Within 30 min",
    featured: false,
    imageQuery: "khaman dhokla Gujarati snack"
  },
  {
    id: "poha",
    name: "Poha",
    description: "Soft flattened rice tossed with mustard seeds, curry leaves, peanuts, and lime.",
    price: 50,
    category: "breakfast",
    categories: ["breakfast", "evening-snacks"],
    type: "veg",
    dietType: "veg",
    cuisine: "Maharashtrian",
    mealType: "Individual meal",
    available: true,
    deliveryTime: "Within 30 min",
    featured: false,
    imageQuery: "poha Indian breakfast"
  },
  {
    id: "idli-sambar",
    name: "Idli Sambar",
    description: "Steamed rice cakes served with warm lentil sambar and mild coconut chutney.",
    price: 70,
    category: "breakfast",
    type: "veg",
    dietType: "veg",
    cuisine: "South Indian",
    mealType: "Individual meal",
    available: true,
    deliveryTime: "Within 30 min",
    featured: false,
    imageQuery: "idli sambar"
  },
  {
    id: "egg-bhurji-paratha",
    name: "Egg Bhurji Paratha",
    description: "Spiced scrambled eggs cooked with onion, tomato, and green chillies, served with 2 warm parathas.",
    price: 95,
    category: "breakfast",
    type: "nonveg",
    dietType: "nonveg",
    cuisine: "Punjabi",
    mealType: "Individual meal",
    available: true,
    deliveryTime: "Within 30 min",
    featured: false,
    imageQuery: "egg bhurji paratha Indian"
  },

  /* ---- Brunch ---- */
  {
    id: "masala-dosa",
    name: "Masala Dosa",
    description: "Crisp golden crepe filled with spiced potato filling, served with sambar and chutney.",
    price: 95,
    category: "brunch",
    type: "veg",
    dietType: "veg",
    cuisine: "South Indian",
    mealType: "Individual meal",
    available: true,
    deliveryTime: "Within 1 hour",
    featured: true, // Placeholder pick for Chef's Picks on explore.html
    imageQuery: "masala dosa"
  },
  {
    id: "misal-pav",
    name: "Misal Pav",
    description: "Spiced sprouted moth bean curry topped with crunchy farsan and onion, served with 2 soft pav.",
    price: 95,
    category: "brunch",
    categories: ["brunch", "evening-snacks"],
    type: "veg",
    dietType: "veg",
    cuisine: "Maharashtrian",
    mealType: "Individual meal",
    available: true,
    deliveryTime: "Within 30 min",
    featured: false,
    imageQuery: "misal pav Maharashtrian food"
  },

  /* ---- Lunch ---- */
  {
    id: "dal-tadka-thali",
    name: "Dal Tadka Thali",
    description: "Yellow dal tempered with garlic and cumin, served with soft rotis and steamed rice.",
    price: 120,
    category: "lunch",
    type: "veg",
    dietType: "veg",
    cuisine: "North Indian Home",
    mealType: "Individual meal",
    available: true,
    deliveryTime: "Within 1 hour",
    featured: true, // Placeholder pick for Chef's Picks on explore.html
    imageQuery: "dal tadka thali"
  },
  {
    id: "chole-bhature",
    name: "Chole Bhature",
    description: "Tangy spiced chickpea curry paired with 2 fluffy golden bhature, onion rings, and pickle.",
    price: 130,
    category: "lunch",
    type: "veg",
    dietType: "veg",
    cuisine: "Punjabi",
    mealType: "Individual meal",
    available: true,
    deliveryTime: "Within 1 hour",
    featured: false,
    imageQuery: "chole bhature Punjabi meal"
  },
  {
    id: "rajma-chawal",
    name: "Rajma Chawal",
    description: "Slow-simmered red kidney beans in homestyle tomato-ginger gravy with steamed rice.",
    price: 110,
    category: "lunch",
    type: "veg",
    dietType: "veg",
    cuisine: "North Indian Home",
    mealType: "Individual meal",
    available: true,
    deliveryTime: "Within 30 min",
    featured: false,
    imageQuery: "rajma chawal"
  },
  {
    id: "litti-chokha",
    name: "Litti Chokha",
    description: "Roasted whole-wheat sattu-stuffed littis brushed with ghee, served with smoky mashed chokha.",
    price: 110,
    category: "lunch",
    type: "veg",
    dietType: "veg",
    cuisine: "Bihari",
    mealType: "Individual meal",
    available: true,
    deliveryTime: "Within 1 hour",
    featured: false,
    imageQuery: "litti chokha Bihari food"
  },
  {
    id: "aloo-posto-rice",
    name: "Aloo Posto with Rice",
    description: "Classic Bengali potatoes simmered in a mild poppy-seed paste, served with warm steamed rice.",
    price: 135,
    category: "lunch",
    type: "veg",
    dietType: "veg",
    cuisine: "Bengali",
    mealType: "Individual meal",
    available: true,
    deliveryTime: "Within 1 hour",
    featured: false,
    imageQuery: "aloo posto Bengali rice"
  },
  {
    id: "paneer-butter-masala-thali",
    name: "Paneer Butter Masala Thali",
    description: "Soft paneer cubes in a comforting tomato gravy with rotis and jeera rice.",
    price: 210,
    category: "lunch",
    type: "veg",
    dietType: "veg",
    cuisine: "Punjabi",
    mealType: "Individual meal",
    available: true,
    deliveryTime: "Scheduled",
    featured: false,
    imageQuery: "paneer butter masala thali"
  },
  {
    id: "chicken-curry-thali",
    name: "Chicken Curry Thali",
    description: "Slow-cooked homestyle chicken curry served with 3 soft rotis, steamed rice, and salad.",
    price: 175,
    category: "lunch",
    type: "nonveg",
    dietType: "nonveg",
    cuisine: "North Indian Home",
    mealType: "Individual meal",
    available: true,
    deliveryTime: "Within 1 hour",
    featured: false,
    imageQuery: "Indian chicken curry thali"
  },
  {
    id: "egg-curry-rice",
    name: "Egg Curry with Rice",
    description: "Boiled eggs simmered in comforting onion-tomato gravy paired with warm steamed rice.",
    price: 120,
    category: "lunch",
    type: "nonveg",
    dietType: "nonveg",
    cuisine: "North Indian Home",
    mealType: "Individual meal",
    available: true,
    deliveryTime: "Within 1 hour",
    featured: false,
    imageQuery: "Indian egg curry rice"
  },

  /* ---- Dinner ---- */
  {
    id: "roti-sabzi-thali",
    name: "Roti Sabzi Thali",
    description: "Fresh phulka rotis paired with homestyle seasonal sabzi and simple dal.",
    price: 105,
    category: "dinner",
    type: "veg",
    dietType: "veg",
    cuisine: "North Indian Home",
    mealType: "Individual meal",
    available: true,
    deliveryTime: "Within 1 hour",
    featured: false,
    imageQuery: "roti sabzi thali"
  },
  {
    id: "dal-baati-churma",
    name: "Dal Baati Churma",
    description: "Baked whole-wheat baatis paired with spiced panchmel dal and lightly sweetened churma.",
    price: 150,
    category: "dinner",
    type: "veg",
    dietType: "veg",
    cuisine: "Rajasthani",
    mealType: "Individual meal",
    available: true,
    deliveryTime: "Within 1 hour",
    featured: false,
    imageQuery: "dal baati churma Rajasthani"
  },
  {
    id: "ker-sangri",
    name: "Ker Sangri",
    description: "Traditional Rajasthani dry sabzi of wild desert berries and beans tossed in aromatic spices.",
    price: 140,
    category: "dinner",
    type: "veg",
    dietType: "veg",
    cuisine: "Rajasthani",
    mealType: "Individual meal",
    available: true,
    deliveryTime: "Within 1 hour",
    featured: false,
    imageQuery: "ker sangri Rajasthani sabzi"
  },
  {
    id: "jeera-rice-dal",
    name: "Jeera Rice with Dal",
    description: "Cumin-scented basmati rice served alongside warm, lightly spiced homemade dal.",
    price: 95,
    category: "dinner",
    type: "veg",
    dietType: "veg",
    cuisine: "North Indian Home",
    mealType: "Individual meal",
    available: false,
    deliveryTime: "Scheduled",
    featured: false,
    imageQuery: "jeera rice dal"
  },
  {
    id: "chicken-biryani",
    name: "Chicken Dum Biryani",
    description: "Fragrant basmati rice layered with spiced tender chicken, served with cooling raita.",
    price: 195,
    category: "dinner",
    type: "nonveg",
    dietType: "nonveg",
    cuisine: "North Indian Home",
    mealType: "Individual meal",
    available: true,
    deliveryTime: "Within 1 hour",
    featured: false,
    imageQuery: "chicken biryani raita"
  },
  {
    id: "fish-curry-rice",
    name: "Bengali Fish Curry & Rice",
    description: "Light mustard-scented homestyle fish curry served with warm steamed rice.",
    price: 210,
    category: "dinner",
    type: "nonveg",
    dietType: "nonveg",
    cuisine: "Bengali",
    mealType: "Individual meal",
    available: true,
    deliveryTime: "Within 1 hour",
    featured: false,
    imageQuery: "Bengali fish curry rice"
  },

  /* ---- Salads ---- */
  {
    id: "cucumber-onion-salad",
    name: "Cucumber Onion Salad",
    description: "Crisp sliced cucumber and red onion finished with lemon juice and light seasoning.",
    price: 45,
    category: "salads",
    type: "veg",
    dietType: "veg",
    cuisine: "North Indian Home",
    mealType: "Salad",
    available: true,
    deliveryTime: "Within 30 min",
    featured: false,
    imageQuery: "cucumber onion salad"
  },
  {
    id: "sprouts-chaat",
    name: "Sprouts Chaat",
    description: "Fresh steamed sprouts tossed with onion, tomato, coriander, and a hint of lime.",
    price: 65,
    category: "salads",
    type: "veg",
    dietType: "veg",
    cuisine: "Maharashtrian",
    mealType: "Salad",
    available: true,
    deliveryTime: "Within 30 min",
    featured: false,
    imageQuery: "sprouts chaat"
  },

  /* ---- Fresh Fruits ---- */
  {
    id: "seasonal-fruit-bowl",
    name: "Seasonal Fruit Bowl",
    description: "Chilled assortment of freshly cut seasonal fruits, lightly packed for hostel desks.",
    price: 75,
    category: "fresh-fruits",
    type: "veg",
    dietType: "veg",
    cuisine: "North Indian Home",
    mealType: "Fruit",
    available: true,
    deliveryTime: "Within 30 min",
    featured: false,
    imageQuery: "seasonal fruit bowl"
  },
  {
    id: "apple-banana-duo",
    name: "Apple & Banana Duo",
    description: "Washed fresh apple and ripe banana packed together for a quick hostel snack.",
    price: 50,
    category: "fresh-fruits",
    type: "veg",
    dietType: "veg",
    cuisine: "North Indian Home",
    mealType: "Fruit",
    available: true,
    deliveryTime: "Within 30 min",
    featured: false,
    imageQuery: "apple banana fruit"
  },
  {
    id: "fresh-papaya-chunks",
    name: "Fresh Papaya Chunks",
    description: "Sweet, freshly diced ripe papaya served chilled in a clean single-serve box.",
    price: 55,
    category: "fresh-fruits",
    type: "veg",
    dietType: "veg",
    cuisine: "North Indian Home",
    mealType: "Fruit",
    available: true,
    deliveryTime: "Within 30 min",
    featured: false,
    imageQuery: "fresh papaya bowl"
  },
  {
    id: "pomegranate-cup",
    name: "Pomegranate Cup",
    description: "Ready-to-eat ruby pomegranate pearls, hygienically peeled and packed.",
    price: 70,
    category: "fresh-fruits",
    type: "veg",
    dietType: "veg",
    cuisine: "North Indian Home",
    mealType: "Fruit",
    available: true,
    deliveryTime: "Within 30 min",
    featured: false,
    imageQuery: "pomegranate seeds cup"
  },

  /* ---- Evening Snacks (Fresh & Packaged) ---- */
  {
    id: "samosa",
    name: "Samosa",
    description: "Crisp pastry triangles filled with spiced potato and peas, served with chutney.",
    price: 40,
    category: "evening-snacks",
    type: "veg",
    dietType: "veg",
    cuisine: "Street Food",
    mealType: "Snack",
    available: true,
    deliveryTime: "Within 30 min",
    featured: false,
    imageQuery: "samosa"
  },
  {
    id: "veg-momos",
    name: "Veg Momos",
    description: "Soft steamed vegetable momos served hot with tangy red tomato chutney.",
    price: 85,
    category: "evening-snacks",
    type: "veg",
    dietType: "veg",
    cuisine: "Street Food",
    mealType: "Snack",
    available: true,
    deliveryTime: "Within 30 min",
    featured: true, // Placeholder pick for Chef's Picks on explore.html
    imageQuery: "veg momos"
  },
  {
    id: "chicken-momos",
    name: "Chicken Momos",
    description: "Juicy steamed chicken momos served hot with tangy red tomato-garlic chutney.",
    price: 95,
    category: "evening-snacks",
    type: "nonveg",
    dietType: "nonveg",
    cuisine: "Street Food",
    mealType: "Snack",
    available: true,
    deliveryTime: "Within 30 min",
    featured: false,
    imageQuery: "steamed chicken momos chutney"
  },
  {
    id: "mishti-doi",
    name: "Mishti Doi",
    description: "Chilled Bengali sweetened caramelized curd served in a neat single-serve cup.",
    price: 55,
    category: "evening-snacks",
    type: "veg",
    dietType: "veg",
    cuisine: "Bengali",
    mealType: "Snack",
    available: true,
    deliveryTime: "Within 30 min",
    featured: false,
    imageQuery: "mishti doi Bengali sweet curd"
  },
  {
    id: "namkeen-mixture-pack",
    name: "Namkeen Mixture Pack",
    description: "Crunchy sealed pack of classic Indian sev, peanuts, and spiced mixture.",
    price: 35,
    category: "evening-snacks",
    type: "veg",
    dietType: "veg",
    cuisine: "Gujarati",
    mealType: "Snack",
    available: true,
    deliveryTime: "Within 30 min",
    featured: false,
    imageQuery: "Indian namkeen mixture snack"
  },
  {
    id: "tea-biscuits-pack",
    name: "Digestive & Tea Biscuits",
    description: "Sealed pack of crisp everyday biscuits—ideal with evening chai or study breaks.",
    price: 30,
    category: "evening-snacks",
    type: "veg",
    dietType: "veg",
    cuisine: "North Indian Home",
    mealType: "Snack",
    available: true,
    deliveryTime: "Within 30 min",
    featured: false,
    imageQuery: "tea biscuits pack"
  },
  {
    id: "homestyle-slice-cake",
    name: "Slice Cake Pack",
    description: "Soft packaged vanilla and fruit slice cake, individually wrapped for freshness.",
    price: 45,
    category: "evening-snacks",
    type: "veg",
    dietType: "veg",
    cuisine: "North Indian Home",
    mealType: "Snack",
    available: true,
    deliveryTime: "Within 30 min",
    featured: false,
    imageQuery: "sliced pound cake snack"
  },
  {
    id: "roasted-makhana",
    name: "Masala Roasted Makhana",
    description: "Lightly roasted fox nuts tossed in mild spices inside a resealable snack pouch.",
    price: 60,
    category: "evening-snacks",
    type: "veg",
    dietType: "veg",
    cuisine: "Bihari",
    mealType: "Snack",
    available: true,
    deliveryTime: "Within 30 min",
    featured: false,
    imageQuery: "roasted makhana fox nuts"
  }
];

/* Placeholder prices & choices for the "Customise Your Thali" modal */
const THALI_OPTIONS = {
  rotis: {
    min: 0,
    max: 6,
    defaultQty: 2,
    pricePerExtra: 10 // Price per roti above or below the default 2
  },
  rice: [
    { id: "none", label: "None", price: 0 },
    { id: "half", label: "Half", price: 20 },
    { id: "full", label: "Full", price: 40 }
  ],
  dal: {
    includedPrice: 0,
    types: [
      { id: "plain", label: "Plain", price: 0 },
      { id: "tadka", label: "Tadka", price: 15 }
    ]
  },
  sabzi: [
    { id: "sabzi-1", label: "Seasonal Dry Sabzi (Placeholder)", price: 0 },
    { id: "sabzi-2", label: "Homestyle Gravy Sabzi (Placeholder)", price: 20 }
  ],
  salad: { price: 15 },
  curd: { price: 20 },
  addons: [
    { id: "extra-dal", label: "Extra Dal", price: 30 },
    { id: "pickle", label: "Pickle", price: 10 },
    { id: "papad", label: "Papad", price: 10 },
    { id: "sweet", label: "Sweet", price: 35 }
  ]
};
