// Demo-only sample kitchen (never used with Supabase): categories, a few recipes and a stocked pantry.
// Written out by hand (no parser import) so the demo seed doesn't pull the kitchen logic into the main bundle.
import type { DB } from './types'
import { DEFAULT_RECIPE_CATEGORIES, DEFAULT_SHOP_CATEGORIES } from './defaults'

export function seedKitchenDemo(db: DB) {
  const t = new Date().toISOString()
  const uid = () => crypto.randomUUID()
  const base = { created_at: t, updated_at: t }
  DEFAULT_RECIPE_CATEGORIES.forEach((c, i) => db.kitchen_categories.push({ id: uid(), kind: 'recipe', ...c, position: i + 1, hidden: false, created_by: null, ...base }))
  DEFAULT_SHOP_CATEGORIES.forEach((c, i) => db.kitchen_categories.push({ id: uid(), kind: 'shop', ...c, position: i + 1, hidden: false, created_by: null, ...base }))
  const cat = (kind: 'recipe' | 'shop', name: string) => db.kitchen_categories.find((c) => c.kind === kind && c.name === name)!.id
  const ing = (name: string, shop: string, extra: Record<string, any> = {}) => {
    const row = {
      id: uid(), name, name_key: name.toLowerCase(), aliases: [], default_unit: null, shop_category_id: cat('shop', shop),
      grams_per_unit: null, grams_per_ml: null, price: null, price_quantity: null, price_unit: null, price_updated_at: null,
      nutrition: null, low_stock: null, low_stock_unit: null, notes: null, archived: false, created_by: null, ...base, ...extra,
    }
    db.ingredients.push(row as any)
    return row.id
  }
  const I = {
    spaghetti: ing('Spaghetti', 'Pasta, Rice & Grains', { price: 2.2, price_quantity: 500, price_unit: 'g', nutrition: { kcal: 359, protein: 12.5, carbs: 71, fat: 1.5, fibre: 3 } }),
    pancetta: ing('Pancetta', 'Meat & Fish', { price: 4.5, price_quantity: 150, price_unit: 'g' }),
    egg: ing('Egg', 'Dairy & Eggs', { grams_per_unit: 60, price: 6, price_quantity: 12, price_unit: 'pc', low_stock: 2, low_stock_unit: 'pc', nutrition: { kcal: 143, protein: 12.6, carbs: 0.7, fat: 9.5, fibre: 0 } }),
    parmesan: ing('Parmesan', 'Dairy & Eggs', { price: 9, price_quantity: 250, price_unit: 'g' }),
    pepper: ing('Black pepper', 'Other'),
    salt: ing('Salt', 'Other'),
    sourdough: ing('Sourdough bread', 'Bakery'),
    avocado: ing('Avocado', 'Fruit & Vegetables', { price: 1.8, price_quantity: 1, price_unit: 'pc' }),
    lemon: ing('Lemon', 'Fruit & Vegetables'),
    tomato: ing('Tomato', 'Fruit & Vegetables'),
    cucumber: ing('Cucumber', 'Fruit & Vegetables'),
    feta: ing('Feta', 'Dairy & Eggs'),
    olive: ing('Kalamata olive', 'Pasta, Rice & Grains'),
    oil: ing('Olive oil', 'Pasta, Rice & Grains', { grams_per_ml: 0.91 }),
  }
  type L = [raw: string, qty: number | null, unit: string | null, name: string, note: string | null, ingId: string]
  const recipe = (title: string, cats: string[], extra: Record<string, any>, lines: L[], steps: string[]) => {
    const id = uid()
    db.recipes.push({
      id, title, description: null, cover_path: null, photo_paths: [], category_ids: cats.map((c) => cat('recipe', c)), tags: [], cuisine: null,
      prep_minutes: null, cook_minutes: null, total_minutes: null, difficulty: null, servings: 2, steps: steps.map((text) => ({ text })), tips: null,
      nutrition: null, source_url: null, favourite_by: [], archived_at: null, version: 1, created_by: null, updated_by: null, ...base, ...extra,
    } as any)
    lines.forEach(([text, quantity, unit, name, note, ingId], i) => {
      db.recipe_ingredients.push({ id: uid(), recipe_id: id, position: i + 1, section: null, ingredient_id: ingId, name, raw_text: text, quantity, quantity_max: null, unit, note, optional: false, to_taste: quantity == null, ...base })
    })
  }
  recipe('Spaghetti carbonara', ['Dinner', 'Quick Meals'], { cuisine: 'Italian', prep_minutes: 10, cook_minutes: 15, difficulty: 'medium', description: 'Silky, peppery and ready in 25 minutes.' }, [
    ['200 g spaghetti', 200, 'g', 'spaghetti', null, I.spaghetti], ['100 g pancetta, diced', 100, 'g', 'pancetta', 'diced', I.pancetta], ['2 eggs', 2, 'pc', 'eggs', null, I.egg],
    ['50 g parmesan, grated', 50, 'g', 'parmesan', 'grated', I.parmesan], ['black pepper to taste', null, null, 'black pepper', null, I.pepper],
  ], ['Boil the spaghetti in salted water.', 'Fry the pancetta until crisp.', 'Whisk eggs and parmesan; toss with the hot pasta off the heat.', 'Finish with plenty of black pepper.'])
  recipe('Avocado toast', ['Breakfast', 'Quick Meals', 'Healthy Meals'], { prep_minutes: 5, cook_minutes: 3, difficulty: 'easy' }, [
    ['2 slices sourdough bread', 2, 'slice', 'sourdough bread', null, I.sourdough], ['1 avocado', 1, 'pc', 'avocado', null, I.avocado], ['½ lemon', 0.5, 'pc', 'lemon', null, I.lemon], ['salt to taste', null, null, 'salt', null, I.salt],
  ], ['Toast the bread.', 'Mash the avocado with lemon and salt.', 'Spread and serve.'])
  recipe('Greek salad', ['Lunch', 'Healthy Meals'], { cuisine: 'Greek', prep_minutes: 10, difficulty: 'easy' }, [
    ['2 tomatoes', 2, 'pc', 'tomatoes', null, I.tomato], ['1 cucumber', 1, 'pc', 'cucumber', null, I.cucumber], ['100 g feta', 100, 'g', 'feta', null, I.feta],
    ['50 g kalamata olives', 50, 'g', 'kalamata olives', null, I.olive], ['2 tbsp olive oil', 2, 'tbsp', 'olive oil', null, I.oil],
  ], ['Chop the vegetables.', 'Top with feta and olives.', 'Dress with olive oil.'])
  const soon = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10)
  const pantry = (name: string, ingId: string, quantity: number, unit: string, location: string, expires_on: string | null = null) =>
    db.pantry_items.push({ id: uid(), ingredient_id: ingId, name, quantity, unit, category_id: db.ingredients.find((x) => x.id === ingId)!.shop_category_id, location, expires_on, finished_at: null, notes: null, created_by: null, updated_by: null, ...base } as any)
  pantry('Spaghetti', I.spaghetti, 300, 'g', 'cupboard')
  pantry('Egg', I.egg, 6, 'pc', 'fridge', soon)
  pantry('Olive oil', I.oil, 500, 'ml', 'cupboard')
  pantry('Salt', I.salt, 1, 'pack', 'cupboard')
}
