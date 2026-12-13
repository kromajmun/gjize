import { Image, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, fonts, radii, spacing } from '../lib/theme';

const catTrash = require('../assets/images/cat-trash.png');

/** Confirmation de suppression d'une recette, illustrée du chat noir qui fouille la poubelle. */
export function DeleteRecipeModal({
  visible,
  recipeTitle,
  pending,
  error,
  onCancel,
  onConfirm,
}: {
  visible: boolean;
  recipeTitle: string;
  pending: boolean;
  error?: string | null;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      {/* Fond et carte cliquables (fermer / ne pas fermer) mais sans curseur main :
          la main est réservée aux deux boutons. */}
      <Pressable style={[styles.backdrop, noPointer]} onPress={pending ? undefined : onCancel}>
        {/* Pressable vide : un clic dans la carte ne ferme pas la modale. */}
        <Pressable style={[styles.card, noPointer]} onPress={() => {}} accessibilityRole="alert">
          <Image source={catTrash} style={styles.illustration} resizeMode="contain" accessibilityIgnoresInvertColors />
          <Text style={styles.title}>Supprimer cette recette ?</Text>
          <Text style={styles.body}>
            <Text style={styles.recipeName}>{recipeTitle}</Text> partira à la poubelle, avec toutes ses infos et vos
            notes perso. Attention, on ne pourra rien récupérer.
          </Text>
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <View style={styles.actions}>
            <Pressable
              onPress={onCancel}
              disabled={pending}
              style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
                styles.cancel,
                hovered && styles.cancelHovered,
                pressed && { opacity: 0.7 },
              ]}
            >
              <Text style={styles.cancelText}>Garder la recette</Text>
            </Pressable>
            <Pressable
              onPress={onConfirm}
              disabled={pending}
              style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
                styles.confirm,
                hovered && !pending && styles.confirmHovered,
                (pressed || pending) && { opacity: 0.8 },
              ]}
            >
              <Text style={styles.confirmText}>{pending ? 'Suppression…' : 'Supprimer'}</Text>
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const noPointer = { cursor: 'default' } as object;

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: colors.overlay,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  card: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    padding: spacing.xl,
    gap: spacing.sm,
    alignItems: 'center',
  },
  illustration: { width: 164, height: Math.round((164 * 640) / 567), marginBottom: spacing.xs },
  recipeName: { fontFamily: fonts.semibold, fontStyle: 'italic', color: colors.text },
  title: { fontSize: 22, fontFamily: fonts.display, color: colors.text, textAlign: 'center' },
  body: {
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textMuted,
    textAlign: 'center',
  },
  error: { fontFamily: fonts.regular, fontSize: 13, color: colors.danger, textAlign: 'center' },
  actions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md, alignSelf: 'stretch' },
  cancel: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: spacing.md,
    borderRadius: radii.pill,
    borderWidth: 1.5,
    borderColor: colors.border,
  },
  cancelHovered: { backgroundColor: colors.bg },
  cancelText: { color: colors.text, fontFamily: fonts.semibold, fontSize: 15 },
  confirm: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: spacing.md,
    borderRadius: radii.pill,
    backgroundColor: colors.danger,
  },
  confirmHovered: { opacity: 0.9 },
  confirmText: { color: colors.onAccent, fontFamily: fonts.bold, fontSize: 15 },
});
