import {
  ProductLibraries,
  ProductLibraryAttribute,
  ProductLibraryCategory
} from '../src/types/productStudio';
import {
  INITIAL_CATEGORIES,
  INITIAL_ACCESSORY_CATEGORIES,
  INITIAL_CUSTOMIZATION_GROUPS
} from './readyMadeData';

export function buildDefaultAccessoryCategories(): ProductLibraryCategory[] {
  return (INITIAL_ACCESSORY_CATEGORIES || []).map((c, idx) => ({
    id: c.id || `cat-acc-${idx + 1}`,
    slug: c.slug,
    name_en: c.name_en,
    name_bn: c.name_bn,
    scope: 'accessories' as const,
    description_en: c.description_en || '',
    description_bn: c.description_bn || '',
    icon: c.icon,
    image_url: c.image_url,
    sort_order: 40 + idx,
    active: true
  }));
}

export function buildDefaultFabricMaterialCategories(): ProductLibraryCategory[] {
  return [
    {
      id: 'cat-fabric-cotton',
      slug: 'cotton',
      name_en: 'Cotton',
      name_bn: 'কটন (সুতি)',
      scope: 'fabric',
      description_en: 'Breathable Giza, Egyptian, Poplin, and Oxford cottons',
      description_bn: 'আরামদায়ক মিশরীয় কটন, পপলিন ও অক্সফোর্ড কাপড়',
      sort_order: 30,
      active: true
    },
    {
      id: 'cat-fabric-linen',
      slug: 'linen',
      name_en: 'Linen',
      name_bn: 'লিনেন',
      scope: 'fabric',
      description_en: 'Pure Irish flax and blended breathable summer linens',
      description_bn: 'গরমের উপযোগী প্রিমিয়াম লিনেন কাপড়',
      sort_order: 31,
      active: true
    },
    {
      id: 'cat-fabric-silk',
      slug: 'silk',
      name_en: 'Pure Silk',
      name_bn: 'র সিল্ক',
      scope: 'fabric',
      description_en: 'Mulberry raw silk and lustrous festive textiles',
      description_bn: 'মালবেরি সিল্ক ও উৎসবের অভিজাত কাপড়',
      sort_order: 32,
      active: true
    },
    {
      id: 'cat-fabric-wool-blend',
      slug: 'wool_blend',
      name_en: 'Merino Wool & Suiting',
      name_bn: 'মেরিনো উল ও স্যুটিং',
      scope: 'fabric',
      description_en: 'Structured suiting twill, tropical poly-wool, and blazer cloths',
      description_bn: 'প্যান্ট, কোট ও ব্লেজারের প্রিমিয়াম স্যুটিং কাপড়',
      sort_order: 33,
      active: true
    },
    {
      id: 'cat-fabric-khadi',
      slug: 'khadi',
      name_en: 'Heritage Khadi',
      name_bn: 'তাঁতের খাদি',
      scope: 'fabric',
      description_en: 'Authentic handloom khadi and artisan woven textiles',
      description_bn: 'ঐতিহ্যবাহী খাদি ও তাঁতের কাপড়',
      sort_order: 34,
      active: true
    },
    {
      id: 'cat-fabric-brocade-jamdani',
      slug: 'brocade_jamdani',
      name_en: 'Jamdani & Brocade',
      name_bn: 'জামদানি ও ব্রোকেড',
      scope: 'fabric',
      description_en: 'Dhakai jamdani, zari brocade, and ceremonial weaves',
      description_bn: 'ঢাকাই জামদানি, জরি ব্রোকেড ও উৎসবের বুনন',
      sort_order: 35,
      active: true
    },
    {
      id: 'cat-fabric-georgette-chiffon',
      slug: 'georgette_chiffon',
      name_en: 'Georgette & Chiffon',
      name_bn: 'জর্জেট ও শিফন',
      scope: 'fabric',
      description_en: 'Flowing lightweight georgette and chiffon drapes',
      description_bn: 'হালকা ও ভাঁজপড়া জর্জেট ও শিফন কাপড়',
      sort_order: 36,
      active: true
    },
    {
      id: 'cat-fabric-twill-poplin',
      slug: 'twill_poplin',
      name_en: 'Twill & Poplin',
      name_bn: 'টুইল ও পপলিন',
      scope: 'fabric',
      description_en: 'Crisp cotton twill, herringbone, and smooth poplin weaves',
      description_bn: 'মসৃণ কটন টুইল ও পপলিন কাপড়',
      sort_order: 37,
      active: true
    }
  ];
}

export function buildDefaultLibraryAttributes(): ProductLibraryAttribute[] {
  return [
    // Fabric Patterns / Weaves
    { id: 'attr-pat-solid', group: 'fabric_pattern', key: 'Solid', name_en: 'Solid', name_bn: 'এক রঙা সলিড', sort_order: 1, active: true },
    { id: 'attr-pat-bengal-stripe', group: 'fabric_pattern', key: 'Bengal Stripe', name_en: 'Bengal Stripe', name_bn: 'বেঙ্গল স্ট্রাইপ', sort_order: 2, active: true },
    { id: 'attr-pat-gingham-check', group: 'fabric_pattern', key: 'Gingham Check', name_en: 'Gingham Check', name_bn: 'গিংহাম চেক', sort_order: 3, active: true },
    { id: 'attr-pat-houndstooth', group: 'fabric_pattern', key: 'Houndstooth', name_en: 'Houndstooth', name_bn: 'হাউন্ডসটুথ', sort_order: 4, active: true },
    { id: 'attr-pat-floral-jaal', group: 'fabric_pattern', key: 'Floral Jaal', name_en: 'Floral Jaal', name_bn: 'ফ্লোরাল জাল', sort_order: 5, active: true },
    { id: 'attr-pat-paisley', group: 'fabric_pattern', key: 'Paisley', name_en: 'Paisley', name_bn: 'কলকা প্রিন্ট', sort_order: 6, active: true },
    { id: 'attr-pat-herringbone', group: 'fabric_pattern', key: 'Herringbone', name_en: 'Herringbone', name_bn: 'হেরিংবোন', sort_order: 7, active: true },
    { id: 'attr-pat-dobby', group: 'fabric_pattern', key: 'Dobby Textured', name_en: 'Dobby Textured', name_bn: 'ডবি টেক্সচার্ড', sort_order: 8, active: true },

    // Fabric Seasons
    { id: 'attr-sea-all', group: 'fabric_season', key: 'All-Season', name_en: 'All-Season', name_bn: 'সব ঋতুর উপযোগী', sort_order: 1, active: true },
    { id: 'attr-sea-summer', group: 'fabric_season', key: 'Summer Cool', name_en: 'Summer Cool', name_bn: 'গ্রীষ্মকালীন আরামদায়ক', sort_order: 2, active: true },
    { id: 'attr-sea-festive', group: 'fabric_season', key: 'Festive / Wedding', name_en: 'Festive / Wedding', name_bn: 'উৎসব ও বিয়ের পোশাক', sort_order: 3, active: true },
    { id: 'attr-sea-winter', group: 'fabric_season', key: 'Winter Warm', name_en: 'Winter Warm', name_bn: 'শীতকালীন উষ্ণ', sort_order: 4, active: true },

    // Fabric Opacity / Lining
    { id: 'attr-opa-opaque', group: 'fabric_opacity', key: 'Opaque (No lining needed)', name_en: 'Opaque (No lining needed)', name_bn: 'স্বচ্ছ নয় (আস্তর লাগবে না)', recommends_lining: false, sort_order: 1, active: true },
    { id: 'attr-opa-semi', group: 'fabric_opacity', key: 'Semi-Sheer (Lining recommended)', name_en: 'Semi-Sheer (Lining recommended)', name_bn: 'হালকা স্বচ্ছ (আস্তর সুপারিশকৃত)', recommends_lining: true, sort_order: 2, active: true },
    { id: 'attr-opa-sheer', group: 'fabric_opacity', key: 'Sheer', name_en: 'Sheer', name_bn: 'স্বচ্ছ (আস্তর প্রয়োজন)', recommends_lining: true, sort_order: 3, active: true },

    // Design Category Types
    { id: 'attr-dt-collar', group: 'design_type', key: 'collar_style', name_en: 'Collar Style', name_bn: 'কলার স্টাইল', sort_order: 1, active: true },
    { id: 'attr-dt-sleeve', group: 'design_type', key: 'sleeve_style', name_en: 'Sleeve Style', name_bn: 'হাতার স্টাইল', sort_order: 2, active: true },
    { id: 'attr-dt-cuff', group: 'design_type', key: 'cuff_style', name_en: 'Cuff Style', name_bn: 'কাফ স্টাইল', sort_order: 3, active: true },
    { id: 'attr-dt-fit', group: 'design_type', key: 'fit', name_en: 'Fit & Silhouette', name_bn: 'ফিট ও কাট', sort_order: 4, active: true },
    { id: 'attr-dt-neckline', group: 'design_type', key: 'neckline', name_en: 'Neckline', name_bn: 'গলার ডিজাইন', sort_order: 5, active: true },
    { id: 'attr-dt-length', group: 'design_type', key: 'length', name_en: 'Length', name_bn: 'দৈর্ঘ্য', sort_order: 6, active: true },
    { id: 'attr-dt-embroidery', group: 'design_type', key: 'embroidery', name_en: 'Embroidery / Work', name_bn: 'এমব্রয়ডারি / কাজ', sort_order: 7, active: true },
    { id: 'attr-dt-button', group: 'design_type', key: 'button_style', name_en: 'Button & Placket', name_bn: 'বোতাম ও প্ল্যাকেট', sort_order: 8, active: true },
    { id: 'attr-dt-pocket', group: 'design_type', key: 'pocket_style', name_en: 'Pocket Style', name_bn: 'পকেট স্টাইল', sort_order: 9, active: true },
    { id: 'attr-dt-monogram', group: 'design_type', key: 'monogram', name_en: 'Monogram', name_bn: 'মনোগ্রাম', sort_order: 10, active: true },
    { id: 'attr-dt-packaging', group: 'design_type', key: 'gift_packaging', name_en: 'Packaging / Add-on', name_bn: 'প্যাকেজিং / অ্যাড-অন', sort_order: 11, active: true },

    // Color Families
    { id: 'attr-cf-white', group: 'color_family', key: 'White', name_en: 'White', name_bn: 'সাদা', sort_order: 1, active: true },
    { id: 'attr-cf-black', group: 'color_family', key: 'Black', name_en: 'Black', name_bn: 'কালো', sort_order: 2, active: true },
    { id: 'attr-cf-blue', group: 'color_family', key: 'Blue', name_en: 'Blue', name_bn: 'নীল', sort_order: 3, active: true },
    { id: 'attr-cf-red', group: 'color_family', key: 'Red', name_en: 'Red', name_bn: 'লাল', sort_order: 4, active: true },
    { id: 'attr-cf-green', group: 'color_family', key: 'Green', name_en: 'Green', name_bn: 'সবুজ', sort_order: 5, active: true },
    { id: 'attr-cf-gold', group: 'color_family', key: 'Gold', name_en: 'Gold', name_bn: 'সোনালী', sort_order: 6, active: true },
    { id: 'attr-cf-grey', group: 'color_family', key: 'Grey', name_en: 'Grey', name_bn: 'ধূসর', sort_order: 7, active: true },
    { id: 'attr-cf-beige', group: 'color_family', key: 'Beige', name_en: 'Beige', name_bn: 'বেইজ', sort_order: 8, active: true },
    { id: 'attr-cf-purple', group: 'color_family', key: 'Purple', name_en: 'Purple', name_bn: 'বেগুনি', sort_order: 9, active: true },
    { id: 'attr-cf-pink', group: 'color_family', key: 'Pink', name_en: 'Pink', name_bn: 'গোলাপি', sort_order: 10, active: true },
    { id: 'attr-cf-brown', group: 'color_family', key: 'Brown', name_en: 'Brown', name_bn: 'বাদামী', sort_order: 11, active: true },
    { id: 'attr-cf-yellow', group: 'color_family', key: 'Yellow', name_en: 'Yellow', name_bn: 'হলুদ', sort_order: 12, active: true },
    { id: 'attr-cf-custom', group: 'color_family', key: 'Custom', name_en: 'Custom', name_bn: 'কাস্টম', sort_order: 13, active: true }
  ];
}

export function buildDefaultProductLibraries(): ProductLibraries {
  const readyMadeCats: ProductLibraryCategory[] = (INITIAL_CATEGORIES || []).map((c, idx) => ({
    id: c.id || `cat-rm-${idx + 1}`,
    slug: c.slug,
    name_en: c.name_en,
    name_bn: c.name_bn,
    scope: 'ready_made' as const,
    description_en: c.description_en || '',
    description_bn: c.description_bn || '',
    icon: c.icon,
    image_url: c.image_url,
    sort_order: idx + 1,
    active: true
  }));

  const bespokeCats: ProductLibraryCategory[] = [
    {
      id: 'cat-bespoke-traditional',
      slug: 'traditional',
      name_en: 'Traditional',
      name_bn: 'ঐতিহ্যবাহী',
      scope: 'bespoke' as const,
      description_en: 'Bespoke Panjabi, Sherwani, and heritage garments',
      description_bn: 'কাস্টম পাঞ্জাবি, শেরওয়ানি ও ঐতিহ্যবাহী পোশাক',
      sort_order: 20,
      active: true
    },
    {
      id: 'cat-bespoke-formal',
      slug: 'formal-wear',
      name_en: 'Formal Wear',
      name_bn: 'ফর্মাল ওয়্যার',
      scope: 'bespoke' as const,
      description_en: 'Tailored dress shirts, trousers, blazers, and office attire',
      description_bn: 'কাস্টম ফর্মাল শার্ট, প্যান্ট ও অফিস পোশাক',
      sort_order: 21,
      active: true
    },
    {
      id: 'cat-bespoke-ethnic',
      slug: 'ethnic-women',
      name_en: 'Ethnic & Women',
      name_bn: 'মহিলা ও এথনিক',
      scope: 'bespoke' as const,
      description_en: 'Three-piece kameez, salwar, blouse, and kurti tailoring',
      description_bn: 'থ্রি-পিস, সালোয়ার কামিজ, ব্লাউজ ও কুর্তি সেলাই',
      sort_order: 22,
      active: true
    },
    {
      id: 'cat-bespoke-kids',
      slug: 'kids-tailoring',
      name_en: 'Kids Tailoring',
      name_bn: 'শিশুদের পোশাক',
      scope: 'bespoke' as const,
      description_en: 'Festive and casual custom garments for kids',
      description_bn: 'শিশুদের উৎসব ও দৈনন্দিন কাস্টম পোশাক',
      sort_order: 23,
      active: true
    }
  ];

  const defaultSizes = [
    { id: 'size-xs', code: 'XS', label_en: 'Extra Small (XS)', label_bn: 'এক্সট্রা স্মল (XS)', group: 'adult' as const, default_measurements: { chest: '36"', waist: '30"', length: '27"', shoulder: '16.5"', sleeve: '23"' }, sort_order: 1, active: true },
    { id: 'size-s', code: 'S', label_en: 'Small (S)', label_bn: 'স্মল (S)', group: 'adult' as const, default_measurements: { chest: '38"', waist: '32"', length: '28"', shoulder: '17"', sleeve: '24"' }, sort_order: 2, active: true },
    { id: 'size-m', code: 'M', label_en: 'Medium (M)', label_bn: 'মিডিয়াম (M)', group: 'adult' as const, default_measurements: { chest: '40"', waist: '34"', length: '29"', shoulder: '17.5"', sleeve: '24.5"' }, sort_order: 3, active: true },
    { id: 'size-l', code: 'L', label_en: 'Large (L)', label_bn: 'লার্জ (L)', group: 'adult' as const, default_measurements: { chest: '42"', waist: '36"', length: '30"', shoulder: '18.5"', sleeve: '25"' }, sort_order: 4, active: true },
    { id: 'size-xl', code: 'XL', label_en: 'Extra Large (XL)', label_bn: 'এক্সট্রা লার্জ (XL)', group: 'adult' as const, default_measurements: { chest: '44"', waist: '38"', length: '31"', shoulder: '19"', sleeve: '25.5"' }, sort_order: 5, active: true },
    { id: 'size-xxl', code: 'XXL', label_en: 'Double XL (XXL)', label_bn: 'ডাবল এক্সএল (XXL)', group: 'adult' as const, default_measurements: { chest: '46"', waist: '40"', length: '32"', shoulder: '20"', sleeve: '26"' }, sort_order: 6, active: true },
    { id: 'size-38', code: '38', label_en: 'Size 38 (Panjabi / Shirt)', label_bn: 'সাইজ ৩৮', group: 'numeric' as const, default_measurements: { chest: '38"', length: '40"', shoulder: '17"', sleeve: '24"' }, sort_order: 10, active: true },
    { id: 'size-40', code: '40', label_en: 'Size 40 (Panjabi / Shirt)', label_bn: 'সাইজ ৪০', group: 'numeric' as const, default_measurements: { chest: '40"', length: '42"', shoulder: '17.5"', sleeve: '24.5"' }, sort_order: 11, active: true },
    { id: 'size-42', code: '42', label_en: 'Size 42 (Panjabi / Shirt)', label_bn: 'সাইজ ৪২', group: 'numeric' as const, default_measurements: { chest: '42"', length: '44"', shoulder: '18.5"', sleeve: '25"' }, sort_order: 12, active: true },
    { id: 'size-44', code: '44', label_en: 'Size 44 (Panjabi / Shirt)', label_bn: 'সাইজ ৪৪', group: 'numeric' as const, default_measurements: { chest: '44"', length: '45"', shoulder: '19"', sleeve: '25.5"' }, sort_order: 13, active: true },
    { id: 'size-46', code: '46', label_en: 'Size 46 (Panjabi / Shirt)', label_bn: 'সাইজ ৪৬', group: 'numeric' as const, default_measurements: { chest: '46"', length: '46"', shoulder: '20"', sleeve: '26"' }, sort_order: 14, active: true },
    { id: 'size-free', code: 'Free Size', label_en: 'Free Size', label_bn: 'ফ্রি সাইজ', group: 'custom' as const, default_measurements: {}, sort_order: 18, active: true },
    { id: 'size-kids-4y', code: '3-4Y', label_en: 'Kids 3–4 Years', label_bn: 'শিশু ৩–৪ বছর', group: 'kids' as const, default_measurements: { chest: '24"', length: '21"', shoulder: '11"', sleeve: '13"' }, sort_order: 20, active: true },
    { id: 'size-kids-6y', code: '5-6Y', label_en: 'Kids 5–6 Years', label_bn: 'শিশু ৫–৬ বছর', group: 'kids' as const, default_measurements: { chest: '26"', length: '24"', shoulder: '12"', sleeve: '15"' }, sort_order: 21, active: true },
    { id: 'size-kids-8y', code: '7-8Y', label_en: 'Kids 7–8 Years', label_bn: 'শিশু ৭–৮ বছর', group: 'kids' as const, default_measurements: { chest: '28"', length: '27"', shoulder: '13"', sleeve: '17"' }, sort_order: 22, active: true },
    { id: 'size-kids-10y', code: '9-10Y', label_en: 'Kids 9–10 Years', label_bn: 'শিশু ৯–১০ বছর', group: 'kids' as const, default_measurements: { chest: '30"', length: '30"', shoulder: '14"', sleeve: '19"' }, sort_order: 23, active: true }
  ];

  const defaultColors = [
    { id: 'clr-ivory-white', name_en: 'Ivory White', name_bn: 'আইভরি সাদা', hex: '#F8F6F0', family: 'White', sort_order: 1, active: true },
    { id: 'clr-jet-black', name_en: 'Jet Black', name_bn: 'জেট কালো', hex: '#141414', family: 'Black', sort_order: 2, active: true },
    { id: 'clr-midnight-navy', name_en: 'Midnight Navy', name_bn: 'মিডনাইট নেভি', hex: '#1B2A4A', family: 'Blue', sort_order: 3, active: true },
    { id: 'clr-royal-maroon', name_en: 'Royal Maroon', name_bn: 'রয়্যাল মেরুন', hex: '#6B1D2C', family: 'Red', sort_order: 4, active: true },
    { id: 'clr-emerald-green', name_en: 'Emerald Green', name_bn: 'পান্না সবুজ', hex: '#0F5132', family: 'Green', sort_order: 5, active: true },
    { id: 'clr-champagne-gold', name_en: 'Champagne Gold', name_bn: 'শ্যাম্পেইন গোল্ড', hex: '#C8A96B', family: 'Gold', sort_order: 6, active: true },
    { id: 'clr-charcoal-grey', name_en: 'Charcoal Grey', name_bn: 'চারকোল ধূসর', hex: '#374151', family: 'Grey', sort_order: 7, active: true },
    { id: 'clr-sky-blue', name_en: 'Sky Blue', name_bn: 'আকাশী নীল', hex: '#7DD3FC', family: 'Blue', sort_order: 8, active: true },
    { id: 'clr-olive-sage', name_en: 'Olive Sage', name_bn: 'অলিভ সেজ', hex: '#556B2F', family: 'Green', sort_order: 9, active: true },
    { id: 'clr-sand-beige', name_en: 'Sand Beige', name_bn: 'স্যান্ড বেইজ', hex: '#D6C4A8', family: 'Beige', sort_order: 10, active: true },
    { id: 'clr-deep-plum', name_en: 'Deep Plum', name_bn: 'ডিপ প্লাম', hex: '#4C1D4B', family: 'Purple', sort_order: 11, active: true },
    { id: 'clr-rose-blush', name_en: 'Rose Blush', name_bn: 'রোজ ব্লাশ', hex: '#E195A4', family: 'Pink', sort_order: 12, active: true }
  ];

  const defaultDesignTemplates = (INITIAL_CUSTOMIZATION_GROUPS || []).map((g, idx) => ({
    id: g.id,
    name_en: g.name_en,
    name_bn: g.name_bn,
    scope: 'all' as const,
    type: g.type,
    required: g.required,
    sort_order: g.sort_order ?? idx + 1,
    options: (g.options || []).map((opt) => ({
      id: opt.id,
      label_en: opt.label_en,
      label_bn: opt.label_bn,
      price_adjustment: opt.price_adjustment || 0,
      image_url: opt.image_url,
      is_default: Boolean(opt.is_default),
      active: opt.active !== false
    }))
  }));

  return {
    categories: [
      ...readyMadeCats,
      ...buildDefaultAccessoryCategories(),
      ...bespokeCats,
      ...buildDefaultFabricMaterialCategories()
    ],
    sizes: defaultSizes,
    colors: defaultColors,
    design_templates: defaultDesignTemplates,
    attributes: buildDefaultLibraryAttributes()
  };
}

