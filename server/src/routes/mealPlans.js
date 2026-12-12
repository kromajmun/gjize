import { Router } from 'express';
import { listMealPlans, createMealPlan, updateMealPlan, deleteMealPlan } from '../db/supabase.js';

export const mealPlansRouter = Router();

// GET /meal-plans?from=YYYY-MM-DD&to=YYYY-MM-DD
mealPlansRouter.get('/meal-plans', async (req, res) => {
  try {
    const mealPlans = await listMealPlans({ from: String(req.query.from ?? ''), to: String(req.query.to ?? '') });
    res.json({ meal_plans: mealPlans });
  } catch (err) {
    console.error('[meal-plans] list :', err);
    res.status(400).json({ error: err.message });
  }
});

// POST /meal-plans { recipe_id, date, slot, servings? }
mealPlansRouter.post('/meal-plans', async (req, res) => {
  try {
    const { recipe_id: recipeId, date, slot, servings } = req.body ?? {};
    const mealPlan = await createMealPlan({ recipeId, date, slot, servings });
    res.status(201).json({ meal_plan: mealPlan });
  } catch (err) {
    console.error('[meal-plans] create :', err);
    res.status(400).json({ error: err.message });
  }
});

// PATCH /meal-plans/:id { servings?, shopping_excluded? }
mealPlansRouter.patch('/meal-plans/:id', async (req, res) => {
  try {
    const mealPlan = await updateMealPlan(req.params.id, req.body ?? {});
    res.json({ meal_plan: mealPlan });
  } catch (err) {
    console.error('[meal-plans] update :', err);
    res.status(400).json({ error: err.message });
  }
});

mealPlansRouter.delete('/meal-plans/:id', async (req, res) => {
  try {
    await deleteMealPlan(req.params.id);
    res.json({ ok: true });
  } catch (err) {
    console.error('[meal-plans] delete :', err);
    res.status(500).json({ error: err.message });
  }
});
