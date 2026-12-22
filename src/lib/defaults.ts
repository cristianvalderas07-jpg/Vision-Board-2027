// Default categories — the same lists migration 009 inserts in Supabase (kept in step by hand).
export const DEFAULT_CALENDAR_CATEGORIES: { name: string; color: string; icon: string }[] = [
  { name: 'Dates & Romance', color: '#c0607a', icon: 'heart' },
  { name: 'Work', color: '#5b7fa6', icon: 'briefcase' },
  { name: 'University', color: '#7d6bb3', icon: 'graduation-cap' },
  { name: 'Travel', color: '#3f9c9c', icon: 'plane' },
  { name: 'Fitness', color: '#5e9e5a', icon: 'dumbbell' },
  { name: 'Food & Restaurants', color: '#d08a3c', icon: 'utensils' },
  { name: 'Activities & Experiences', color: '#b9933a', icon: 'sparkles' },
  { name: 'Personal', color: '#8a8f99', icon: 'user' },
  { name: 'Important', color: '#c2412d', icon: 'alert-circle' },
]
export const DEFAULT_PLACE_CATEGORIES: { name: string; color: string; icon: string }[] = [
  { name: 'Restaurants', color: '#d0643c', icon: 'utensils' },
  { name: 'Cafés & Brunch', color: '#a3794f', icon: 'coffee' },
  { name: 'Bars & Nightlife', color: '#8a4fb0', icon: 'wine' },
  { name: 'Parks & Nature', color: '#4f9a55', icon: 'trees' },
  { name: 'Beaches', color: '#2f9bb8', icon: 'waves' },
  { name: 'Activities', color: '#c99a2e', icon: 'ticket' },
  { name: 'Museums & Culture', color: '#6a6fc2', icon: 'landmark' },
  { name: 'Shopping', color: '#c25a8c', icon: 'shopping-bag' },
  { name: 'Romantic Places', color: '#d04f6a', icon: 'heart' },
  { name: 'Travel & Getaways', color: '#3f86c2', icon: 'plane' },
  { name: 'Other', color: '#7c8aa5', icon: 'map-pin' },
]

// Our Kitchen — the same lists migration 010 inserts (kept in step by hand).
export const DEFAULT_RECIPE_CATEGORIES: { name: string; color: string; icon: string }[] = [
  { name: 'Breakfast', color: '#d9a441', icon: 'sunrise' },
  { name: 'Lunch', color: '#7aa65a', icon: 'sandwich' },
  { name: 'Dinner', color: '#c0603c', icon: 'utensils' },
  { name: 'Snacks', color: '#b9873a', icon: 'cookie' },
  { name: 'Desserts', color: '#c2607e', icon: 'cake-slice' },
  { name: 'Drinks', color: '#4f8fb5', icon: 'cup-soda' },
  { name: 'Meal Prep', color: '#6b7fa8', icon: 'boxes' },
  { name: 'Quick Meals', color: '#d08a3c', icon: 'timer' },
  { name: 'Healthy Meals', color: '#4f9a6a', icon: 'leaf' },
  { name: 'Special Occasions', color: '#8a5fb0', icon: 'party-popper' },
]
export const DEFAULT_SHOP_CATEGORIES: { name: string; color: string; icon: string }[] = [
  { name: 'Fruit & Vegetables', color: '#5e9e5a', icon: 'carrot' },
  { name: 'Meat & Fish', color: '#c0603c', icon: 'fish' },
  { name: 'Dairy & Eggs', color: '#d9b441', icon: 'egg' },
  { name: 'Bakery', color: '#b9873a', icon: 'croissant' },
  { name: 'Pasta, Rice & Grains', color: '#c99a2e', icon: 'wheat' },
  { name: 'Frozen', color: '#4f8fb5', icon: 'snowflake' },
  { name: 'Drinks', color: '#3f9c9c', icon: 'cup-soda' },
  { name: 'Snacks', color: '#c2607e', icon: 'cookie' },
  { name: 'Cleaning & Household', color: '#7d6bb3', icon: 'spray-can' },
  { name: 'Other', color: '#7c8aa5', icon: 'shopping-basket' },
]

// Our Finances — the shared default categories migration 011 inserts (kept in step by hand).
export const DEFAULT_FIN_CATEGORIES: { kind: 'income' | 'expense'; name: string; color: string; icon: string }[] = [
  { kind: 'income', name: 'Salary', color: '#4f9a6a', icon: 'briefcase' }, { kind: 'income', name: 'Freelance', color: '#3f9c9c', icon: 'laptop' },
  { kind: 'income', name: 'Investments', color: '#6b7fa8', icon: 'trending-up' }, { kind: 'income', name: 'Gifts', color: '#c2607e', icon: 'gift' },
  { kind: 'income', name: 'Refunds', color: '#7aa65a', icon: 'undo-2' }, { kind: 'income', name: 'Other income', color: '#7c8aa5', icon: 'plus-circle' },
  { kind: 'expense', name: 'Housing', color: '#8a5fb0', icon: 'home' }, { kind: 'expense', name: 'Utilities', color: '#4f8fb5', icon: 'plug' },
  { kind: 'expense', name: 'Groceries', color: '#5e9e5a', icon: 'shopping-cart' }, { kind: 'expense', name: 'Restaurants', color: '#c0603c', icon: 'utensils' },
  { kind: 'expense', name: 'Transport', color: '#6b7fa8', icon: 'bus' }, { kind: 'expense', name: 'Fuel', color: '#b9873a', icon: 'fuel' },
  { kind: 'expense', name: 'Shopping', color: '#c2607e', icon: 'shopping-bag' }, { kind: 'expense', name: 'Health', color: '#4f9a6a', icon: 'heart-pulse' },
  { kind: 'expense', name: 'Entertainment', color: '#d08a3c', icon: 'film' }, { kind: 'expense', name: 'Travel', color: '#3f9c9c', icon: 'plane' },
  { kind: 'expense', name: 'Subscriptions', color: '#7d6bb3', icon: 'repeat' }, { kind: 'expense', name: 'Education', color: '#4f8fb5', icon: 'graduation-cap' },
  { kind: 'expense', name: 'Personal care', color: '#c99a2e', icon: 'sparkles' }, { kind: 'expense', name: 'Gifts', color: '#c2607e', icon: 'gift' },
  { kind: 'expense', name: 'Pets', color: '#b9873a', icon: 'paw-print' }, { kind: 'expense', name: 'Other', color: '#7c8aa5', icon: 'circle-ellipsis' },
]

/** Same 12 as migration 012 */
export const DEFAULT_EXPERIENCE_CATEGORIES: { name: string; color: string; icon: string }[] = [
  { name: 'Travel', color: '#3f9c9c', icon: 'plane' }, { name: 'Adventures', color: '#c0603c', icon: 'mountain' },
  { name: 'Romantic', color: '#c2607e', icon: 'heart' }, { name: 'Food & restaurants', color: '#d08a3c', icon: 'utensils' },
  { name: 'Nature', color: '#5e9e5a', icon: 'trees' }, { name: 'Culture', color: '#8a5fb0', icon: 'landmark' },
  { name: 'Entertainment', color: '#d0a23c', icon: 'ticket' }, { name: 'Personal growth', color: '#4f9a6a', icon: 'sprout' },
  { name: 'Learning', color: '#4f8fb5', icon: 'graduation-cap' }, { name: 'Celebrations', color: '#c99a2e', icon: 'party-popper' },
  { name: 'Challenges', color: '#b9573a', icon: 'flag' }, { name: 'Other', color: '#7c8aa5', icon: 'circle-ellipsis' },
]
