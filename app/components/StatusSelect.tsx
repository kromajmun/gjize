import { useRef, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { CheckIcon, ChevronDownIcon } from './Icons';
import { RECIPE_STATUSES, statusMeta, type RecipeStatus } from '../lib/api';
import { colors, fonts, radii, spacing } from '../lib/theme';

/**
 * Statut de la recette en menu déroulant : une pastille compacte (point de
 * couleur + libellé + chevron) qui ouvre la liste sous elle. « Planifiée »
 * est posé automatiquement par le planning : affiché seulement s'il est actif,
 * et jamais sélectionnable à la main.
 */
export function StatusSelect({
  value,
  onChange,
  disabled,
}: {
  value: RecipeStatus;
  onChange: (status: RecipeStatus) => void;
  disabled?: boolean;
}) {
  const buttonRef = useRef<View>(null);
  const [anchor, setAnchor] = useState<{ top: number; left: number } | null>(null);
  const current = statusMeta(value);

  const open = () =>
    buttonRef.current?.measureInWindow((x, y, _w, height) => setAnchor({ top: y + height + 6, left: x }));
  const close = () => setAnchor(null);

  return (
    <>
      <Pressable
        ref={buttonRef}
        onPress={open}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={`Statut : ${current.label}. Changer le statut`}
        style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
          styles.trigger,
          (hovered || anchor) && styles.triggerHovered,
          pressed && { opacity: 0.8 },
        ]}
      >
        <View style={[styles.dot, { backgroundColor: current.color }]} />
        <Text style={styles.triggerText}>{current.label}</Text>
        <ChevronDownIcon color={colors.textMuted} size={14} />
      </Pressable>
      <Modal visible={anchor !== null} transparent animationType="fade" onRequestClose={close}>
        <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel="Fermer le menu" />
        {anchor && (
          <View style={[styles.menu, { top: anchor.top, left: anchor.left }]} accessibilityRole="menu">
            {RECIPE_STATUSES.filter((o) => !o.auto || o.value === value).map((o) => {
              const active = o.value === value;
              return (
                <Pressable
                  key={o.value}
                  disabled={o.auto}
                  onPress={() => {
                    close();
                    if (!active) onChange(o.value);
                  }}
                  accessibilityRole="menuitem"
                  accessibilityState={{ selected: active }}
                  style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
                    styles.item,
                    (pressed || hovered) && !o.auto && styles.itemHovered,
                  ]}
                >
                  <View style={[styles.dot, { backgroundColor: o.color }]} />
                  <Text style={[styles.itemText, active && styles.itemTextActive]}>{o.label}</Text>
                  {active ? <CheckIcon color={colors.accent} size={14} /> : null}
                </Pressable>
              );
            })}
          </View>
        )}
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  trigger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 26,
    paddingLeft: 10,
    paddingRight: 8,
    borderRadius: radii.chip,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    transitionDuration: '150ms',
  } as object,
  triggerHovered: { borderColor: colors.accent },
  triggerText: { fontFamily: fonts.semibold, fontSize: 12, color: colors.text },
  dot: { width: 8, height: 8, borderRadius: 4 },
  menu: {
    position: 'absolute',
    minWidth: 180,
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    paddingVertical: spacing.xs,
    boxShadow: `0px 4px 0px ${colors.border}`,
  } as object,
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
  },
  itemHovered: { backgroundColor: colors.accentMuted },
  itemText: { flex: 1, fontFamily: fonts.semibold, fontSize: 14, color: colors.text },
  itemTextActive: { color: colors.accent },
});
