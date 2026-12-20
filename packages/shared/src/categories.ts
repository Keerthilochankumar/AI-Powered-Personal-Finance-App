export type BudgetBucket = 'needs' | 'wants' | 'savings';

export interface CategoryMeta {
  id: string;
  label: string;
  color: string;
  icon: string;
  bucket: BudgetBucket;
}

export const EXPENSE_CATEGORY_IDS = [
  'housing',
  'groceries',
  'transportation',
  'utilities',
  'shopping',
  'entertainment',
  'subscriptions',
  'healthcare',
  'dining',
  'travel',
  'other',
] as const;

export type ExpenseCategoryId = (typeof EXPENSE_CATEGORY_IDS)[number];

export const EXPENSE_CATEGORIES: Record<ExpenseCategoryId, CategoryMeta> = {
  housing: {
    id: 'housing',
    label: 'Housing',
    color: '#FF6B4A',
    icon: 'Home',
    bucket: 'needs',
  },
  groceries: {
    id: 'groceries',
    label: 'Groceries',
    color: '#2DD4BF',
    icon: 'ShoppingBasket',
    bucket: 'needs',
  },
  transportation: {
    id: 'transportation',
    label: 'Transportation',
    color: '#38BDF8',
    icon: 'Car',
    bucket: 'needs',
  },
  utilities: {
    id: 'utilities',
    label: 'Utilities',
    color: '#60A5FA',
    icon: 'Zap',
    bucket: 'needs',
  },
  shopping: {
    id: 'shopping',
    label: 'Shopping',
    color: '#C084FC',
    icon: 'ShoppingBag',
    bucket: 'wants',
  },
  entertainment: {
    id: 'entertainment',
    label: 'Entertainment',
    color: '#F472B6',
    icon: 'Film',
    bucket: 'wants',
  },
  subscriptions: {
    id: 'subscriptions',
    label: 'Subscriptions',
    color: '#FB923C',
    icon: 'Repeat',
    bucket: 'wants',
  },
  healthcare: {
    id: 'healthcare',
    label: 'Healthcare',
    color: '#34D399',
    icon: 'HeartPulse',
    bucket: 'needs',
  },
  dining: {
    id: 'dining',
    label: 'Dining',
    color: '#FBBF24',
    icon: 'Utensils',
    bucket: 'wants',
  },
  travel: {
    id: 'travel',
    label: 'Travel',
    color: '#818CF8',
    icon: 'Plane',
    bucket: 'wants',
  },
  other: {
    id: 'other',
    label: 'Other',
    color: '#94A3B8',
    icon: 'CircleDot',
    bucket: 'wants',
  },
};

export const EXPENSE_CATEGORY_LIST: CategoryMeta[] = EXPENSE_CATEGORY_IDS.map(
  (id) => EXPENSE_CATEGORIES[id],
);

export const INCOME_SOURCE_IDS = [
  'salary',
  'freelance',
  'bonus',
  'investments',
  'rental',
  'side_hustle',
  'other',
] as const;

export type IncomeSourceId = (typeof INCOME_SOURCE_IDS)[number];

export const INCOME_SOURCES: Record<IncomeSourceId, CategoryMeta> = {
  salary: {
    id: 'salary',
    label: 'Salary',
    color: '#2DD4BF',
    icon: 'Briefcase',
    bucket: 'savings',
  },
  freelance: {
    id: 'freelance',
    label: 'Freelance',
    color: '#38BDF8',
    icon: 'Laptop',
    bucket: 'savings',
  },
  bonus: {
    id: 'bonus',
    label: 'Bonus',
    color: '#FBBF24',
    icon: 'Award',
    bucket: 'savings',
  },
  investments: {
    id: 'investments',
    label: 'Investments',
    color: '#34D399',
    icon: 'TrendingUp',
    bucket: 'savings',
  },
  rental: {
    id: 'rental',
    label: 'Rental',
    color: '#818CF8',
    icon: 'Building2',
    bucket: 'savings',
  },
  side_hustle: {
    id: 'side_hustle',
    label: 'Side Hustle',
    color: '#FF6B4A',
    icon: 'Sparkles',
    bucket: 'savings',
  },
  other: {
    id: 'other',
    label: 'Other',
    color: '#94A3B8',
    icon: 'CircleDollarSign',
    bucket: 'savings',
  },
};

export const INCOME_SOURCE_LIST: CategoryMeta[] = INCOME_SOURCE_IDS.map(
  (id) => INCOME_SOURCES[id],
);

export function getCategoryMeta(
  category: string,
  type: 'expense' | 'income' = 'expense',
): CategoryMeta {
  const normalized = category.trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (type === 'income') {
    return (
      INCOME_SOURCES[normalized as IncomeSourceId] ?? INCOME_SOURCES.other
    );
  }
  return (
    EXPENSE_CATEGORIES[normalized as ExpenseCategoryId] ??
    EXPENSE_CATEGORIES.other
  );
}
