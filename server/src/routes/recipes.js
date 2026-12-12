import { Router } from 'express';
import {
  listRecipes,
  getRecipeById,
  deleteRecipe,
  updateRecipe,
  listRecipeComments,
  createRecipeComment,
  deleteRecipeComment,
} from '../db/supabase.js';
import { refreshRecipeNutrition } from '../pipeline/nutrition.js';

export const recipesRouter = Router();

recipesRouter.get('/recipes', async (_req, res) => {
  try {
    const recipes = await listRecipes();
    res.json({ recipes });
  } catch (err) {
    console.error('[recipes] list :', err);
    res.status(500).json({ error: err.message });
  }
});

recipesRouter.get('/recipes/:id', async (req, res) => {
  try {
    const recipe = await getRecipeById(req.params.id);
    if (!recipe) return res.status(404).json({ error: 'Recette introuvable.' });
    res.json({ recipe });
  } catch (err) {
    console.error('[recipes] get :', err);
    res.status(500).json({ error: err.message });
  }
});

recipesRouter.patch('/recipes/:id', async (req, res) => {
  try {
    const { status, meal_type: mealType, seasons, diets, nutrition, is_favorite: isFavorite } = req.body ?? {};
    if ([status, mealType, seasons, diets, nutrition, isFavorite].every((v) => v === undefined)) {
      return res.status(400).json({
        error: 'Aucun champ à mettre à jour (status, meal_type, seasons, diets, nutrition ou is_favorite).',
      });
    }
    const recipe = await updateRecipe(req.params.id, { status, mealType, seasons, diets, nutrition, isFavorite });
    if (!recipe) return res.status(404).json({ error: 'Recette introuvable.' });
    res.json({ recipe });
  } catch (err) {
    console.error('[recipes] patch :', err);
    res.status(400).json({ error: err.message });
  }
});

// Recalcule les valeurs nutritionnelles (calories, protéines, Nutri-Score).
recipesRouter.post('/recipes/:id/nutrition', async (req, res) => {
  try {
    const recipe = await getRecipeById(req.params.id);
    if (!recipe) return res.status(404).json({ error: 'Recette introuvable.' });
    const nutritionFacts = await refreshRecipeNutrition(recipe);
    res.json({ nutrition_facts: nutritionFacts });
  } catch (err) {
    console.error('[recipes] nutrition :', err);
    res.status(500).json({ error: err.message });
  }
});

recipesRouter.delete('/recipes/:id', async (req, res) => {
  try {
    await deleteRecipe(req.params.id);
    res.json({ ok: true });
  } catch (err) {
    console.error('[recipes] delete :', err);
    res.status(500).json({ error: err.message });
  }
});

// --- Commentaires ------------------------------------------------------------

recipesRouter.get('/recipes/:id/comments', async (req, res) => {
  try {
    const comments = await listRecipeComments(req.params.id);
    res.json({ comments });
  } catch (err) {
    console.error('[recipes] list comments :', err);
    res.status(500).json({ error: err.message });
  }
});

// POST /recipes/:id/comments { body }
recipesRouter.post('/recipes/:id/comments', async (req, res) => {
  try {
    const comment = await createRecipeComment({ recipeId: req.params.id, body: req.body?.body });
    res.status(201).json({ comment });
  } catch (err) {
    console.error('[recipes] create comment :', err);
    res.status(400).json({ error: err.message });
  }
});

recipesRouter.delete('/recipes/:id/comments/:commentId', async (req, res) => {
  try {
    await deleteRecipeComment({ recipeId: req.params.id, commentId: req.params.commentId });
    res.json({ ok: true });
  } catch (err) {
    console.error('[recipes] delete comment :', err);
    res.status(500).json({ error: err.message });
  }
});
