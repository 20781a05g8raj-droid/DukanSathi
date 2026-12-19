export type ProductAvatarCategory =
  | 'grain'
  | 'dairy'
  | 'oil'
  | 'drink'
  | 'tea'
  | 'snack'
  | 'soap'
  | 'spice'
  | 'sweet'
  | 'health'
  | 'care'
  | 'egg'
  | 'default';

export interface ProductAvatarStyle {
  category: ProductAvatarCategory;
  initials: string;
  bgClass: string;
  textClass: string;
  ringClass: string;
  iconBgClass: string;
}

const PALETTES: Record<
  Exclude<ProductAvatarCategory, 'default'>,
  Pick<ProductAvatarStyle, 'bgClass' | 'textClass' | 'ringClass' | 'iconBgClass'>
> = {
  grain: {
    bgClass: 'bg-amber-50',
    textClass: 'text-amber-900',
    ringClass: 'border-amber-200/80',
    iconBgClass: 'bg-amber-100/80 text-amber-800',
  },
  dairy: {
    bgClass: 'bg-sky-50',
    textClass: 'text-sky-900',
    ringClass: 'border-sky-200/80',
    iconBgClass: 'bg-sky-100/80 text-sky-800',
  },
  oil: {
    bgClass: 'bg-yellow-50',
    textClass: 'text-yellow-900',
    ringClass: 'border-yellow-200/80',
    iconBgClass: 'bg-yellow-100/80 text-yellow-800',
  },
  drink: {
    bgClass: 'bg-cyan-50',
    textClass: 'text-cyan-900',
    ringClass: 'border-cyan-200/80',
    iconBgClass: 'bg-cyan-100/80 text-cyan-800',
  },
  tea: {
    bgClass: 'bg-emerald-50',
    textClass: 'text-emerald-900',
    ringClass: 'border-emerald-200/80',
    iconBgClass: 'bg-emerald-100/80 text-emerald-800',
  },
  snack: {
    bgClass: 'bg-orange-50',
    textClass: 'text-orange-900',
    ringClass: 'border-orange-200/80',
    iconBgClass: 'bg-orange-100/80 text-orange-800',
  },
  soap: {
    bgClass: 'bg-indigo-50',
    textClass: 'text-indigo-900',
    ringClass: 'border-indigo-200/80',
    iconBgClass: 'bg-indigo-100/80 text-indigo-800',
  },
  spice: {
    bgClass: 'bg-red-50',
    textClass: 'text-red-900',
    ringClass: 'border-red-200/80',
    iconBgClass: 'bg-red-100/80 text-red-800',
  },
  sweet: {
    bgClass: 'bg-rose-50',
    textClass: 'text-rose-900',
    ringClass: 'border-rose-200/80',
    iconBgClass: 'bg-rose-100/80 text-rose-800',
  },
  health: {
    bgClass: 'bg-teal-50',
    textClass: 'text-teal-900',
    ringClass: 'border-teal-200/80',
    iconBgClass: 'bg-teal-100/80 text-teal-800',
  },
  care: {
    bgClass: 'bg-violet-50',
    textClass: 'text-violet-900',
    ringClass: 'border-violet-200/80',
    iconBgClass: 'bg-violet-100/80 text-violet-800',
  },
  egg: {
    bgClass: 'bg-stone-100',
    textClass: 'text-stone-900',
    ringClass: 'border-stone-200',
    iconBgClass: 'bg-stone-200/80 text-stone-700',
  },
};

const FALLBACK_PALETTES: Array<
  Pick<ProductAvatarStyle, 'bgClass' | 'textClass' | 'ringClass' | 'iconBgClass'>
> = [
  PALETTES.tea,
  PALETTES.grain,
  PALETTES.dairy,
  PALETTES.snack,
  PALETTES.soap,
  PALETTES.health,
  PALETTES.care,
];

const CATEGORY_RULES: Array<{ category: Exclude<ProductAvatarCategory, 'default'>; pattern: RegExp }> = [
  {
    category: 'tea',
    pattern: /\b(tea|chai|chiya|coffee|nescafe|bru|green\s*tea|matcha)\b/i,
  },
  {
    category: 'dairy',
    pattern: /\b(milk|dudh|curd|dahi|butter|ghee|paneer|cheese|amul|ddc|yogurt|lassi)\b/i,
  },
  {
    category: 'oil',
    pattern: /\b(oil|tel|mustard|tori|sunflower|soyabean|refine|refined|dalda|olive|coconut\s*oil|kesh|amla)\b/i,
  },
  {
    category: 'drink',
    pattern: /\b(water|pani|paani|coke|cola|pepsi|sprite|fanta|dew|juice|frooti|real|red\s*bull|drink|soda|energy|sting|squash)\b/i,
  },
  {
    category: 'grain',
    pattern: /\b(rice|chawal|chamal|basmati|mansuli|atta|flour|pitho|maida|suji|besan|dal|daal|lentil|chana|rajma|beans|wheat|gehu|oats|poha|chiura|grain)\b/i,
  },
  {
    category: 'snack',
    pattern: /\b(biscuit|cookie|oreo|parle|marie|tiger|noodle|noodles|wai\s*wai|maggie|maggi|chowmein|ramen|pasta|chips|lays|kurkure|namkeen|bhujia|mixture|puff|bread|roti|rusk|popcorn|snack|crisp)\b/i,
  },
  {
    category: 'soap',
    pattern: /\b(soap|sabun|detergent|surf|rin|tide|ariel|wheel|harpic|vim|liquid|wash|shampoo|conditioner|bleach|cleaner|phenyl|colin|sanit)\b/i,
  },
  {
    category: 'spice',
    pattern: /\b(masala|spice|haldi|turmeric|besar|jeera|cumin|chilli|mirch|khursani|salt|namak|nun|pepper|coriander|dhaniya|garam|achar|pickle|sauce|ketchup|soy|vinegar)\b/i,
  },
  {
    category: 'sweet',
    pattern: /\b(sugar|chini|jaggery|gud|chaku|honey|maha|jam|chocolate|cadbury|dairy\s*milk|kitkat|candy|toffee|sweet|mithai|cake|pastry|glucose)\b/i,
  },
  {
    category: 'health',
    pattern: /\b(medicine|tablet|capsule|syrup|balm|vicks|zandu|amrit|dettol|savlon|bandage|ors|pain|chyawanprash|ayur|health|vitamin|glucon|honitus|pudinhara)\b/i,
  },
  {
    category: 'care',
    pattern: /\b(paste|toothpaste|colgate|pepsodent|sensodyne|brush|cream|lotion|powder|talc|ponds|fair|nivea|vaseline|lip|face|wash|boro|deo|perfume|razor|blade|pad|diaper)\b/i,
  },
  {
    category: 'egg',
    pattern: /\b(egg|eggs|anda|phul)\b/i,
  },
];

function stableHash(input: string): number {
  let hash = 0;
  for (let i = 0; i < input.length; i++) {
    hash = (hash * 31 + input.charCodeAt(i)) >>> 0;
  }
  return hash;
}

export function extractProductInitials(name: string, company?: string): string {
  const cleanName = (name || '').trim();
  const cleanCompany = (company || '').trim();
  const source = cleanName || cleanCompany;
  if (!source) return 'PR';

  // Split by spaces / hyphens / slashes / dots while ignoring empty fragments
  const words = source
    .split(/[\s\-_/.()]+/)
    .map((w) => w.trim())
    .filter((w) => w.length > 0 && !/^\d+(g|gm|kg|ml|l|ltr|pc|pcs|pack|pkt)?$/i.test(w));

  const targetWords = words.length > 0 ? words : [source];
  if (targetWords.length >= 2) {
    const first = Array.from(targetWords[0])[0] ?? '';
    const second = Array.from(targetWords[1])[0] ?? '';
    return `${first}${second}`.toUpperCase();
  }

  const chars = Array.from(targetWords[0]);
  return chars.slice(0, 2).join('').toUpperCase() || 'PR';
}

export function detectProductAvatarCategory(
  name: string,
  company?: string,
  unit?: string
): ProductAvatarCategory {
  const combined = `${name || ''} ${company || ''}`.trim();
  for (const rule of CATEGORY_RULES) {
    if (rule.pattern.test(combined)) {
      return rule.category;
    }
  }
  if (unit === 'litre') return 'drink';
  if (unit === 'kg') return 'grain';
  return 'default';
}

export function getProductAvatarStyle(
  name: string,
  company?: string,
  unit?: string
): ProductAvatarStyle {
  const category = detectProductAvatarCategory(name, company, unit);
  const initials = extractProductInitials(name, company);
  const palette =
    category !== 'default'
      ? PALETTES[category]
      : FALLBACK_PALETTES[stableHash(`${name}|${company || ''}`.toLowerCase()) % FALLBACK_PALETTES.length];

  return {
    category,
    initials,
    ...palette,
  };
}
