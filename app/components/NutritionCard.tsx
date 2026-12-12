import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { api, NutriScoreGrade, NutritionFacts, Recipe } from '../lib/api';
import { colors, fonts, radii, shadows, spacing } from '../lib/theme';

const GRADES: NutriScoreGrade[] = ['A', 'B', 'C', 'D', 'E'];

// Couleurs de l'échelle Nutri-Score (vert foncé → rouge orangé).
export const GRADE_COLORS: Record<NutriScoreGrade, string> = {
  A: '#038141',
  B: '#85BB2F',
  C: '#FECB02',
  D: '#EE8100',
  E: '#E63E11',
};

const fmt = (v: number, digits = 0) =>
  v.toLocaleString('fr-FR', { maximumFractionDigits: digits, minimumFractionDigits: 0 });

/**
 * Bloc « Nutrition » de la fiche : Nutri-Score estimé, calories et protéines
 * par portion, et détail du calcul (valeurs pour 100 g, poids par ingrédient).
 */
export function NutritionCard({ recipe }: { recipe: Recipe }) {
  const queryClient = useQueryClient();
  const [showDetail, setShowDetail] = useState(false);
  const facts = recipe.nutrition_facts ?? null;

  const compute = useMutation({
    mutationFn: () => api.computeNutrition(recipe.id),
    onSuccess: (next) => {
      queryClient.setQueryData<Recipe>(['recipe', recipe.id], (prev) =>
        prev ? { ...prev, nutrition_facts: next } : prev,
      );
    },
  });

  if (!facts) {
    return (
      <View style={styles.empty}>
        <Text style={styles.caption}>Calories, protéines et Nutri-Score pas encore calculés pour cette recette.</Text>
        <Pressable
          onPress={() => compute.mutate()}
          disabled={compute.isPending}
          style={({ pressed }) => [styles.button, pressed && { opacity: 0.8 }]}
        >
          {compute.isPending ? (
            <ActivityIndicator color={colors.onAccent} size="small" />
          ) : (
            <Text style={styles.buttonText}>Calculer</Text>
          )}
        </Pressable>
        {compute.isError ? <Text style={styles.error}>{(compute.error as Error).message}</Text> : null}
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.row}>
        <NutriScoreBadge grade={facts.nutriscore?.grade ?? null} />
        <Figure value={fmt(facts.per_serving.kcal)} unit="kcal" label="par portion" />
        <Figure value={fmt(facts.per_serving.protein_g, 1)} unit="g" label="protéines / portion" />
      </View>

      {facts.nutriscore ? null : (
        <Text style={styles.caption}>Nutri-Score non calculé : trop d’ingrédients non reconnus.</Text>
      )}

      <Pressable onPress={() => setShowDetail((v) => !v)} hitSlop={8}>
        <Text style={styles.link}>{showDetail ? 'Masquer le détail' : 'Voir le détail du calcul'}</Text>
      </Pressable>

      {showDetail ? <Detail facts={facts} onRecompute={() => compute.mutate()} recomputing={compute.isPending} /> : null}
    </View>
  );
}

function NutriScoreBadge({ grade }: { grade: NutriScoreGrade | null }) {
  return (
    <View style={styles.badge} accessibilityLabel={grade ? `Nutri-Score estimé ${grade}` : 'Nutri-Score indisponible'}>
      <Text style={styles.badgeTitle}>NUTRI-SCORE</Text>
      <View style={styles.badgeLetters}>
        {GRADES.map((g) => {
          const active = g === grade;
          return (
            <View
              key={g}
              style={[
                styles.letter,
                { backgroundColor: GRADE_COLORS[g], opacity: grade && !active ? 0.35 : grade ? 1 : 0.2 },
                active && styles.letterActive,
              ]}
            >
              <Text style={[styles.letterText, active && styles.letterTextActive]}>{g}</Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}

/**
 * Version compacte pour les cartes de la liste : les 5 lettres en petit,
 * celle de la recette agrandie.
 */
export function NutriScoreMini({ grade, compact = false }: { grade: NutriScoreGrade; compact?: boolean }) {
  return (
    <View style={styles.mini} accessibilityLabel={`Nutri-Score estimé ${grade}`}>
      {GRADES.map((g) => {
        const active = g === grade;
        return (
          <View
            key={g}
            style={[
              compact ? styles.miniLetterCompact : styles.miniLetter,
              { backgroundColor: GRADE_COLORS[g] },
              !active && { opacity: 0.4 },
              active && (compact ? styles.miniLetterActiveCompact : styles.miniLetterActive),
            ]}
          >
            {active && <Text style={[styles.miniText, compact && styles.miniTextCompact]}>{g}</Text>}
          </View>
        );
      })}
    </View>
  );
}

function Figure({ value, unit, label }: { value: string; unit: string; label: string }) {
  return (
    <View style={styles.figure}>
      <Text style={styles.figureValue}>
        {value}
        <Text style={styles.figureUnit}> {unit}</Text>
      </Text>
      <Text style={styles.figureLabel}>{label}</Text>
    </View>
  );
}

function Detail({
  facts,
  onRecompute,
  recomputing,
}: {
  facts: NutritionFacts;
  onRecompute: () => void;
  recomputing: boolean;
}) {
  const p = facts.per_100g;
  const per100: [string, string][] = [
    ['Énergie', `${fmt(p.kcal)} kcal`],
    ['Protéines', `${fmt(p.protein_g, 1)} g`],
    ['Sucres', `${fmt(p.sugars_g, 1)} g`],
    ['Acides gras saturés', `${fmt(p.sat_fat_g, 1)} g`],
    ['Sel', `${fmt(p.salt_g, 2)} g`],
    ['Fibres', `${fmt(p.fiber_g, 1)} g`],
    ['Fruits, légumes, légumineuses', `${fmt(p.fvl_pct)} %`],
  ];
  return (
    <View style={styles.detail}>
      <Text style={styles.detailTitle}>Pour 100 g</Text>
      {per100.map(([k, v]) => (
        <View key={k} style={styles.detailRow}>
          <Text style={styles.detailKey}>{k}</Text>
          <View style={styles.leader} />
          <Text style={styles.detailValue}>{v}</Text>
        </View>
      ))}

      <Text style={[styles.detailTitle, { marginTop: spacing.sm }]}>Ingrédients pris en compte</Text>
      {facts.lines.map((l, i) => (
        <View key={i} style={styles.detailRow}>
          <Text style={[styles.detailKey, !l.ciqual_name && styles.unmatched]} numberOfLines={2}>
            {l.ciqual_name ?? `${l.name} (non reconnu)`}
          </Text>
          <View style={styles.leader} />
          <Text style={styles.detailValue}>{fmt(l.grams)} g</Text>
        </View>
      ))}
      <Text style={styles.caption}>
        {Math.round(facts.coverage * 100)} % du poids rattaché à la table · total {fmt(facts.total_weight_g)} g
      </Text>

      <Pressable onPress={onRecompute} disabled={recomputing} hitSlop={8}>
        <Text style={styles.link}>{recomputing ? 'Recalcul…' : 'Recalculer'}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: spacing.sm },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'stretch', gap: spacing.md },
  badge: {
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    gap: 6,
    justifyContent: 'center',
    ...shadows.soft,
  },
  badgeTitle: { fontFamily: fonts.bold, fontSize: 10, letterSpacing: 0.8, color: colors.textMuted },
  badgeLetters: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  letter: { width: 24, height: 28, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  letterActive: { width: 34, height: 40, borderRadius: 10, borderWidth: 2, borderColor: colors.surface },
  letterText: { fontFamily: fonts.bold, fontSize: 13, color: '#FFFFFF' },
  letterTextActive: { fontSize: 20 },
  mini: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    backgroundColor: colors.surface,
    borderRadius: radii.pill,
    paddingHorizontal: 5,
    paddingVertical: 4,
    ...shadows.soft,
  },
  miniLetter: { width: 9, height: 14, borderRadius: 3 },
  miniLetterCompact: { width: 7, height: 12, borderRadius: 3 },
  miniLetterActive: { width: 22, height: 24, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
  miniLetterActiveCompact: { width: 19, height: 21, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  miniText: { fontFamily: fonts.bold, fontSize: 14, color: '#FFFFFF' },
  miniTextCompact: { fontSize: 12 },
  figure: {
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    justifyContent: 'center',
    ...shadows.soft,
  },
  figureValue: { fontSize: 22, fontFamily: fonts.display, color: colors.accent },
  figureUnit: { fontSize: 13, fontFamily: fonts.semibold, color: colors.accent },
  figureLabel: { fontFamily: fonts.regular, fontSize: 11, color: colors.textMuted },
  caption: { fontFamily: fonts.regular, fontSize: 12, color: colors.textMuted, lineHeight: 17 },
  link: { fontFamily: fonts.semibold, fontSize: 13, color: colors.accent, textDecorationLine: 'underline' },
  empty: { gap: spacing.sm, alignItems: 'flex-start' },
  button: {
    backgroundColor: colors.accent,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.lg,
    paddingVertical: 9,
    minWidth: 100,
    alignItems: 'center',
    ...shadows.button,
  },
  buttonText: { color: colors.onAccent, fontSize: 14, fontFamily: fonts.bold },
  error: { fontFamily: fonts.regular, fontSize: 12, color: colors.danger },
  detail: {
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    padding: spacing.md,
    gap: 4,
  },
  detailTitle: { fontFamily: fonts.bold, fontSize: 13, color: colors.text, marginBottom: 2 },
  detailRow: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm },
  detailKey: { flexShrink: 1, fontFamily: fonts.regular, fontSize: 13, color: colors.text },
  // Ligne pointillée discrète qui relie le libellé à sa valeur.
  leader: {
    flex: 1,
    minWidth: spacing.lg,
    borderBottomWidth: 1,
    borderStyle: 'dotted',
    borderColor: colors.border,
    marginBottom: 4,
  },
  detailValue: { fontFamily: fonts.semibold, fontSize: 13, color: colors.text },
  unmatched: { color: colors.textMuted, fontStyle: 'italic' },
});
