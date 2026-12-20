import { Router } from 'express';
import {
  listRecipes,
  getRecipeById,
  deleteRecipe,
  updateRecipe,
  listRecipeComments,
  createRecipeComment,
  deleteRecipeComment,
  applyRecipeChanges,
} from '../db/supabase.js';
import { refreshRecipeNutrition } from '../pipeline/nutrition.js';
import { chatAboutRecipe } from '../pipeline/chat.js';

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
    const { status, meal_type: mealType, seasons, diets, is_favorite: isFavorite } = req.body ?? {};
    if ([status, mealType, seasons, diets, isFavorite].every((v) => v === undefined)) {
      return res.status(400).json({
        error: 'Aucun champ à mettre à jour (status, meal_type, seasons, diets ou is_favorite).',
      });
    }
    const recipe = await updateRecipe(req.params.id, { status, mealType, seasons, diets, isFavorite });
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

// --- Chat Claude ---------------------------------------------------------------

// POST /recipes/:id/chat { messages: [{ role: 'user' | 'assistant', content }] }
// → { reply, proposal } — proposal : modification à enregistrer, ou null.
recipesRouter.post('/recipes/:id/chat', async (req, res) => {
  try {
    const recipe = await getRecipeById(req.params.id);
    if (!recipe) return res.status(404).json({ error: 'Recette introuvable.' });
    const result = await chatAboutRecipe(recipe, req.body?.messages);
    res.json(result);
  } catch (err) {
    console.error('[recipes] chat :', err);
    res.status(err.status ? 502 : 400).json({ error: err.status ? 'Claude ne répond pas, réessaie dans un instant.' : err.message });
  }
});

// POST /recipes/:id/apply-changes { title?, servings?, ingredients?, steps? }
// Enregistre une proposition du chat, puis recalcule la nutrition si besoin.
recipesRouter.post('/recipes/:id/apply-changes', async (req, res) => {
  try {
    const { title, servings, ingredients, steps } = req.body ?? {};
    let recipe = await applyRecipeChanges(req.params.id, { title, servings, ingredients, steps });
    if (!recipe) return res.status(404).json({ error: 'Recette introuvable.' });
    if (ingredients !== undefined || servings !== undefined) {
      try {
        recipe.nutrition_facts = await refreshRecipeNutrition(recipe);
      } catch (nutritionErr) {
        // La modification est enregistrée : seule la nutrition reste à l'ancienne valeur.
        console.warn(`[recipes] apply-changes nutrition : ${nutritionErr.message}`);
      }
    }
    res.json({ recipe });
  } catch (err) {
    console.error('[recipes] apply-changes :', err);
    res.status(400).json({ error: err.message });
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
