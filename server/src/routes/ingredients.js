import { Router } from 'express';
import {
  listIngredients,
  resolveIngredientEntry,
  listRecipesByIngredient,
  matchRecipesByIngredients,
} from '../db/supabase.js';

export const ingredientsRouter = Router();

ingredientsRouter.get('/ingredients', async (req, res) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q : undefined;
    const ingredients = await listIngredients({ query: q });
    res.json({ ingredients });
  } catch (err) {
    console.error('[ingredients] list :', err);
    res.status(500).json({ error: err.message });
  }
});

ingredientsRouter.get('/ingredients/:id', async (req, res) => {
  try {
    const entry = await resolveIngredientEntry(req.params.id);
    if (!entry) return res.status(404).json({ error: 'Ingrédient introuvable.' });
    const { ingredient, ingredientIds } = entry;
    const recipes = await listRecipesByIngredient(ingredientIds);
    res.json({ ingredient, recipes });
  } catch (err) {
    console.error('[ingredients] get :', err);
    res.status(500).json({ error: err.message });
  }
});

// « Avec ce que j'ai dans le frigo » : body { ids: string[] } (ids de GET /ingredients).
ingredientsRouter.post('/ingredients/match', async (req, res) => {
  try {
    const ids = Array.isArray(req.body?.ids)
      ? req.body.ids.filter((id) => typeof id === 'string').slice(0, 50)
      : [];
    if (ids.length === 0) return res.status(400).json({ error: 'Aucun ingrédient sélectionné.' });
    const matches = await matchRecipesByIngredients(ids);
    res.json({ matches });
  } catch (err) {
    console.error('[ingredients] match :', err);
    res.status(500).json({ error: err.message });
  }
});
