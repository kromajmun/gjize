import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ActivityIndicator, Alert, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { api, RecipeComment } from '../lib/api';
import { ChefCatPeek, CHEF_CAT_RATIO } from './ChefCatPeek';
import { TrashIcon } from './Icons';
import { colors, focusRing, fonts, radii, spacing, shadows } from '../lib/theme';
import { useFocus } from '../lib/useFocus';

const MAX_LENGTH = 2000;

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });

/** Commentaires personnels sur une recette : liste + saisie, sous les étapes. */
export function RecipeComments({ recipeId }: { recipeId: string }) {
  const queryClient = useQueryClient();
  const queryKey = ['recipe-comments', recipeId];
  const [draft, setDraft] = useState('');
  const { focused, focusProps } = useFocus();

  const { data: comments, isLoading, error } = useQuery({
    queryKey,
    queryFn: () => api.listComments(recipeId),
  });

  const addMutation = useMutation({
    mutationFn: (body: string) => api.addComment(recipeId, body),
    onSuccess: (comment) => {
      queryClient.setQueryData<RecipeComment[]>(queryKey, (prev) => [...(prev ?? []), comment]);
      setDraft('');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (commentId: string) => api.deleteComment(recipeId, commentId),
    onMutate: async (commentId) => {
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData<RecipeComment[]>(queryKey);
      queryClient.setQueryData<RecipeComment[]>(queryKey, (prev) => prev?.filter((c) => c.id !== commentId));
      return { previous };
    },
    onError: (_err, _id, ctx) => {
      if (ctx?.previous) queryClient.setQueryData(queryKey, ctx.previous);
    },
  });

  const confirmDelete = (comment: RecipeComment) => {
    if (Platform.OS === 'web') {
      if (window.confirm('Supprimer ce commentaire ?')) deleteMutation.mutate(comment.id);
      return;
    }
    Alert.alert('Supprimer', 'Supprimer ce commentaire ?', [
      { text: 'Annuler', style: 'cancel' },
      { text: 'Supprimer', style: 'destructive', onPress: () => deleteMutation.mutate(comment.id) },
    ]);
  };

  const trimmed = draft.trim();
  const submit = () => {
    if (trimmed && !addMutation.isPending) addMutation.mutate(trimmed);
  };

  return (
    <View style={styles.container}>
      {isLoading ? (
        <ActivityIndicator color={colors.accent} style={{ alignSelf: 'flex-start' }} />
      ) : error ? (
        <Text style={styles.error}>Impossible de charger les commentaires : {(error as Error).message}</Text>
      ) : comments && comments.length > 0 ? (
        comments.map((c) => (
          <View key={c.id} style={styles.comment}>
            <View style={styles.commentHeader}>
              <Text style={styles.commentDate}>{formatDate(c.created_at)}</Text>
              <Pressable
                onPress={() => confirmDelete(c)}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel="Supprimer le commentaire"
                style={({ pressed }) => pressed && { opacity: 0.5 }}
              >
                <TrashIcon color={colors.textMuted} />
              </Pressable>
            </View>
            <Text style={styles.commentBody}>{c.body}</Text>
          </View>
        ))
      ) : null}

      {/* Chat cuisinier posé sur le champ : ses pattes recouvrent le bord. */}
      <View style={[styles.inputWrap, !comments?.length && styles.inputWrapAlone]}>
        <View style={styles.cat} pointerEvents="none">
          <ChefCatPeek width={CAT_WIDTH} />
        </View>
        <TextInput
          value={draft}
          onChangeText={setDraft}
          placeholder="Ajouter un commentaire…"
          placeholderTextColor={colors.textMuted}
          multiline
          maxLength={MAX_LENGTH}
          {...focusProps}
          style={[styles.input, focusRing.none, focused && focusRing.bordered]}
          editable={!addMutation.isPending}
        />
      </View>
      {addMutation.error && <Text style={styles.error}>{(addMutation.error as Error).message}</Text>}
      <Pressable
        onPress={submit}
        disabled={!trimmed || addMutation.isPending}
        style={({ pressed }) => [
          styles.submit,
          (!trimmed || addMutation.isPending) && styles.submitDisabled,
          pressed && { opacity: 0.85 },
        ]}
      >
        <Text style={styles.submitText}>{addMutation.isPending ? 'Enregistrement…' : 'Ajouter'}</Text>
      </Pressable>
    </View>
  );
}

const CAT_WIDTH = 80;
const CAT_HEIGHT = CAT_WIDTH * CHEF_CAT_RATIO;
const PAW_OVERLAP = 9; // pixels dont les pattes descendent sur le champ
// Hauteur du titre « Commentaires » et de son écart, au-dessus de ce bloc.
const SECTION_TITLE_SPACE = 44;

const styles = StyleSheet.create({
  container: { gap: spacing.sm },
  // Place au-dessus du champ pour la tête du chat.
  inputWrap: { position: 'relative', marginTop: CAT_HEIGHT - PAW_OVERLAP },
  // Sans commentaire, le champ suit directement le titre de section : la tête
  // du chat remonte à droite du titre au lieu de laisser un trou.
  inputWrapAlone: { marginTop: Math.max(spacing.sm, CAT_HEIGHT - PAW_OVERLAP - SECTION_TITLE_SPACE) },
  cat: { position: 'absolute', right: spacing.xl, top: -(CAT_HEIGHT - PAW_OVERLAP), zIndex: 1 },
  comment: {
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    gap: spacing.xs,
    ...shadows.soft,
  },
  commentHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  commentDate: {
    fontFamily: fonts.semibold,
    fontSize: 11,
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  commentBody: { fontFamily: fonts.regular, fontSize: 15, color: colors.text, lineHeight: 22 },
  error: { fontFamily: fonts.regular, fontSize: 13, color: colors.danger },
  input: {
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    fontFamily: fonts.regular,
    fontSize: 15,
    color: colors.text,
    minHeight: 80,
    textAlignVertical: 'top',
    lineHeight: 20,
  },
  submit: {
    alignSelf: 'flex-end',
    backgroundColor: colors.accent,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.xl,
    paddingVertical: 10,
    ...shadows.button,
  },
  submitDisabled: { opacity: 0.4 },
  submitText: { color: colors.onAccent, fontFamily: fonts.bold, fontSize: 14 },
});
