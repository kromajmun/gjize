import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ActivityIndicator, Alert, Image, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { api, RecipeComment } from '../lib/api';
import { TrashIcon } from './Icons';
import { colors, focusRing, fonts, radii, spacing, shadows } from '../lib/theme';
import { useFocus } from '../lib/useFocus';

const MAX_LENGTH = 2000;

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });

/** Commentaires personnels sur une recette : liste + saisie, sous les étapes. */
export function RecipeComments({
  recipeId,
  extraAction,
}: {
  recipeId: string;
  extraAction?: React.ReactNode; // à gauche de la ligne du bouton « Ajouter »
}) {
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
      if (window.confirm('Supprimer cette note ?')) deleteMutation.mutate(comment.id);
      return;
    }
    Alert.alert('Supprimer', 'Supprimer cette note ?', [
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
        <Text style={styles.error}>Impossible de charger les notes : {(error as Error).message}</Text>
      ) : comments && comments.length > 0 ? (
        comments.map((c) => (
          <View key={c.id} style={styles.comment}>
            <View style={styles.commentHeader}>
              <Text style={styles.commentDate}>{formatDate(c.created_at)}</Text>
              <Pressable
                onPress={() => confirmDelete(c)}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel="Supprimer la note"
                style={({ pressed }) => pressed && { opacity: 0.5 }}
              >
                <TrashIcon color={colors.textMuted} />
              </Pressable>
            </View>
            <Text style={styles.commentBody}>{c.body}</Text>
          </View>
        ))
      ) : null}

      {/* Chat noir accoudé au champ, qui lorgne les sushis posés dedans. */}
      <View style={[styles.inputWrap, !comments?.length && styles.inputWrapAlone]}>
        <TextInput
          value={draft}
          onChangeText={setDraft}
          placeholder="Ajouter une note…"
          placeholderTextColor={colors.textMuted}
          multiline
          maxLength={MAX_LENGTH}
          {...focusProps}
          style={[styles.input, focusRing.none, focused && focusRing.bordered]}
          editable={!addMutation.isPending}
        />
        <Image source={SUSHI_IMAGE} style={styles.sushi} accessibilityElementsHidden />
        <Image source={CAT_IMAGE} style={styles.cat} accessibilityElementsHidden />
      </View>
      {addMutation.error && <Text style={styles.error}>{(addMutation.error as Error).message}</Text>}
      <View style={styles.footer}>
      {extraAction}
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
    </View>
  );
}

const CAT_IMAGE = require('../assets/images/cat-sushi.png');
const SUSHI_IMAGE = require('../assets/images/sushi-plate.png');
const CAT_WIDTH = 140;
const CAT_HEIGHT = Math.round((CAT_WIDTH * 460) / 552);
const PAW_OVERLAP = 34; // pixels dont les pattes descendent sur le champ
const SUSHI_WIDTH = 96;
const SUSHI_HEIGHT = Math.round((SUSHI_WIDTH * 277) / 438);
const SUSHI_RIGHT = 52;
const SUSHI_TOP = PAW_OVERLAP + 2;
// Hauteur du titre « Notes perso » et de son écart, au-dessus de ce bloc.
const SECTION_TITLE_SPACE = 44;
// Écart entre le titre et le champ quand il n'y a pas encore de note.
const ALONE_GAP = spacing.lg;
// Espace au-dessus de la section (sous le trait de séparation).
const SECTION_PADDING_TOP = 16;
/** Sans note, le titre est collé au champ et la tête du chat dépasse au-dessus
 *  du titre : marge à ajouter au-dessus du titre pour qu'elle ne touche pas le trait. */
export const NOTES_ALONE_TITLE_OFFSET = Math.max(
  0,
  CAT_HEIGHT - PAW_OVERLAP - SECTION_TITLE_SPACE - ALONE_GAP - SECTION_PADDING_TOP + 18,
);

const styles = StyleSheet.create({
  container: { gap: spacing.sm },
  // Place au-dessus du champ pour la tête du chat.
  inputWrap: { position: 'relative', marginTop: CAT_HEIGHT - PAW_OVERLAP },
  // Sans commentaire, le champ suit directement le titre de section : la tête
  // du chat remonte à droite du titre au lieu de laisser un trou.
  inputWrapAlone: { marginTop: ALONE_GAP },
  // Le corps du chat est coupé net (bord de l'affiche) : on l'aligne sur le bord droit du champ.
  cat: { position: 'absolute', pointerEvents: 'none', right: 0, top: -(CAT_HEIGHT - PAW_OVERLAP), width: CAT_WIDTH, height: CAT_HEIGHT },
  sushi: { position: 'absolute', pointerEvents: 'none', right: SUSHI_RIGHT, top: SUSHI_TOP, width: SUSHI_WIDTH, height: SUSHI_HEIGHT },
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
    // Le texte s'arrête avant l'assiette de sushis.
    paddingRight: SUSHI_RIGHT + SUSHI_WIDTH + spacing.md,
    paddingVertical: spacing.md,
    fontFamily: fonts.regular,
    fontSize: 15,
    color: colors.text,
    minHeight: SUSHI_TOP + SUSHI_HEIGHT + spacing.md,
    textAlignVertical: 'top',
    lineHeight: 20,
  },
  // Action annexe à gauche, « Ajouter » toujours calé à droite.
  footer: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  submit: {
    marginLeft: 'auto',
    backgroundColor: colors.accent,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.xl,
    paddingVertical: 10,
    ...shadows.button,
  },
  submitDisabled: { opacity: 0.4 },
  submitText: { color: colors.onAccent, fontFamily: fonts.bold, fontSize: 14 },
});
