import { Router } from 'express';
import {
  addShoppingExtra,
  deleteShoppingExtra,
  listShoppingItems,
  listShoppingPlans,
  setShoppingCheck,
  updateShoppingExtra,
} from '../db/supabase.js';
import { buildShoppingList, scaleOf } from '../shopping/buildList.js';

export const shoppingRouter = Router();

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** YYYY-MM-DD + n jours, sans fuseau horaire (dates calendaires). */
function addDaysISO(iso, n) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// GET /shopping-list?week=YYYY-MM-DD(lundi)&from=YYYY-MM-DD
// La liste couvre `from` → dimanche de la semaine (`from` = aujourd'hui côté
// app, pour ne pas racheter les repas passés ; par défaut le lundi).
shoppingRouter.get('/shopping-list', async (req, res) => {
  try {
    const week = String(req.query.week ?? '');
    if (!DATE_RE.test(week)) throw new Error('week attendu au format YYYY-MM-DD.');
    const to = addDaysISO(week, 6);
    const fromParam = String(req.query.from ?? week);
    const from = DATE_RE.test(fromParam) && fromParam > week && fromParam <= to ? fromParam : week;

    const [plans, state] = await Promise.all([listShoppingPlans({ from, to }), listShoppingItems(week)]);
    const { aisles, extras } = buildShoppingList({ plans, state });

    const meals = plans
      .filter((p) => p.recipes)
      .map((p) => ({
        id: p.id,
        recipe_id: p.recipe_id,
        title: p.recipes.title,
        thumbnail_url: p.recipes.thumbnail_url,
        date: p.planned_date,
        slot: p.slot,
        servings: p.servings,
        recipe_servings: p.recipes.servings,
        scale: scaleOf(p),
        excluded: p.shopping_excluded,
      }));

    res.json({ week, from, to, meals, aisles, extras });
  } catch (err) {
    console.error('[shopping] list :', err);
    res.status(400).json({ error: err.message });
  }
});

// PATCH /shopping-list/checks { week, key, checked }
shoppingRouter.patch('/shopping-list/checks', async (req, res) => {
  try {
    const { week, key, checked } = req.body ?? {};
    await setShoppingCheck({ weekStart: week, itemKey: key, checked });
    res.json({ ok: true });
  } catch (err) {
    console.error('[shopping] check :', err);
    res.status(400).json({ error: err.message });
  }
});

// POST /shopping-list/extras { week, label }
shoppingRouter.post('/shopping-list/extras', async (req, res) => {
  try {
    const { week, label } = req.body ?? {};
    const extra = await addShoppingExtra({ weekStart: week, label });
    res.status(201).json({ extra: { id: extra.id, label: extra.label, checked: extra.checked } });
  } catch (err) {
    console.error('[shopping] extra add :', err);
    res.status(400).json({ error: err.message });
  }
});

// PATCH /shopping-list/extras/:id { checked }
shoppingRouter.patch('/shopping-list/extras/:id', async (req, res) => {
  try {
    const extra = await updateShoppingExtra(req.params.id, req.body ?? {});
    res.json({ extra: { id: extra.id, label: extra.label, checked: extra.checked } });
  } catch (err) {
    console.error('[shopping] extra update :', err);
    res.status(400).json({ error: err.message });
  }
});

shoppingRouter.delete('/shopping-list/extras/:id', async (req, res) => {
  try {
    await deleteShoppingExtra(req.params.id);
    res.json({ ok: true });
  } catch (err) {
    console.error('[shopping] extra delete :', err);
    res.status(500).json({ error: err.message });
  }
});
