import { useRef, useState } from 'react';
import * as Linking from 'expo-linking';
import { Modal, Platform, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import { CopyIcon, LinkIcon, MessengerIcon, ShareIcon } from './Icons';
import { IconButton } from './IconButton';
import { colors, fonts, radii, spacing } from '../lib/theme';

const MENU_WIDTH = 248;

/**
 * Conversation Messenger où l'on partage les recettes (ouverte directement
 * sur ordinateur). Messenger ne permet pas d'y pré-remplir un message : le
 * lien est copié, il reste à le coller.
 */
const MESSENGER_THREAD_URL = 'https://www.messenger.com/e2ee/t/7521153537935708';

/**
 * Lien partageable vers la fiche. Sur le web, l'origine courante (l'app web est
 * servie en SPA, la route /recipe/:id s'ouvre directement). Sur mobile,
 * EXPO_PUBLIC_WEB_URL si renseignée, sinon le lien profond gjize://.
 */
function recipeUrl(recipeId: string): string {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    return `${window.location.origin}/recipe/${recipeId}`;
  }
  const webUrl = process.env.EXPO_PUBLIC_WEB_URL?.replace(/\/$/, '');
  return webUrl ? `${webUrl}/recipe/${recipeId}` : Linking.createURL(`/recipe/${recipeId}`);
}

export const isMobileWeb = () =>
  Platform.OS === 'web' &&
  typeof navigator !== 'undefined' &&
  /android|iphone|ipad|ipod/i.test(navigator.userAgent);

export async function copyToClipboard(text: string): Promise<boolean> {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return false;
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // API refusée (permission, contexte non sécurisé) : ancienne méthode.
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {}
    document.body.removeChild(area);
    return ok;
  }
}

/**
 * Bouton « Partager » à côté du cœur des favoris : ouvre un petit menu ancré
 * sous le bouton avec « Copier le lien » et « Partager à Gros chat / Catou ».
 * `onFeedback` affiche un message de confirmation (toast) côté écran.
 */
export function ShareMenu({
  recipeId,
  recipeTitle,
  onFeedback,
  size = 'md',
  bare = false,
}: {
  recipeId: string;
  recipeTitle: string;
  onFeedback: (message: string) => void;
  size?: 'md' | 'sm';
  bare?: boolean;
}) {
  const url = recipeUrl(recipeId);

  const copyLink = async () => {
    if (await copyToClipboard(url)) {
      onFeedback('Lien copié dans le presse-papier');
      return;
    }
    if (Platform.OS === 'web') {
      // Copie impossible : on affiche le lien pour un copier-coller manuel.
      onFeedback(url);
      return;
    }
    // Mobile natif (pas de module presse-papier) : la feuille de partage du
    // système propose « Copier ».
    Share.share({ message: url, url, title: recipeTitle }).catch(() => {});
  };

  const shareOnMessenger = async () => {
    // Message prêt à coller (Messenger ne sait pas pré-remplir le texte).
    const message = `🍳 ${recipeTitle}, on se le fait ? ${url}`;
    const deepLink = `fb-messenger://share/?link=${encodeURIComponent(url)}`;
    if (Platform.OS !== 'web') {
      try {
        await Linking.openURL(deepLink);
      } catch {
        // Messenger absent : on retombe sur la feuille de partage système.
        Share.share({ message, title: recipeTitle }).catch(() => {});
      }
      return;
    }
    if (isMobileWeb()) {
      window.location.href = deepLink;
      return;
    }
    // Ordinateur : Messenger n'a pas de lien de partage sans app Facebook
    // déclarée, donc on copie le message et on ouvre la conversation dans un onglet.
    const copied = await copyToClipboard(message);
    window.open(MESSENGER_THREAD_URL, '_blank', 'noopener');
    onFeedback(copied ? 'Message copié : colle-le dans la conversation' : message);
  };

  return (
    <ShareMenuButton
      buttonLabel="Partager la recette"
      copyLabel="Copier le lien"
      onCopy={copyLink}
      onMessenger={shareOnMessenger}
      size={size}
      bare={bare}
    />
  );
}

/**
 * Même menu pour un texte brut (la liste de courses) : « Copier la liste »
 * copie le texte, « Partager à Gros chat / Catou » le copie et ouvre la
 * conversation Messenger (le lien de partage Messenger n'accepte qu'une URL,
 * pas un texte). Sur mobile natif, la feuille de partage du système.
 */
export function TextShareMenu({
  buttonLabel,
  copyLabel,
  title,
  getText,
  onFeedback,
}: {
  buttonLabel: string;
  copyLabel: string;
  title: string;
  getText: () => string;
  onFeedback: (message: string) => void;
}) {
  const copy = async () => {
    const text = getText();
    if (await copyToClipboard(text)) {
      onFeedback('Liste copiée dans le presse-papier');
      return;
    }
    if (Platform.OS !== 'web') Share.share({ message: text, title }).catch(() => {});
    else onFeedback('Copie impossible dans ce navigateur');
  };

  const shareOnMessenger = async () => {
    const text = getText();
    if (Platform.OS !== 'web') {
      Share.share({ message: text, title }).catch(() => {});
      return;
    }
    const copied = await copyToClipboard(text);
    window.open(MESSENGER_THREAD_URL, '_blank', 'noopener');
    onFeedback(copied ? 'Liste copiée : colle-la dans la conversation' : 'Copie impossible dans ce navigateur');
  };

  return (
    <ShareMenuButton
      buttonLabel={buttonLabel}
      copyLabel={copyLabel}
      copyIcon={<CopyIcon color={colors.accent} />}
      onCopy={copy}
      onMessenger={shareOnMessenger}
    />
  );
}

/** Bouton carré + menu ancré dessous : « copier » / « Partager à Gros chat / Catou ». */
function ShareMenuButton({
  buttonLabel,
  copyLabel,
  copyIcon = <LinkIcon color={colors.accent} />,
  onCopy,
  onMessenger,
  size = 'md',
  bare = false,
}: {
  buttonLabel: string;
  copyLabel: string;
  copyIcon?: React.ReactNode;
  onCopy: () => void | Promise<void>;
  onMessenger: () => void | Promise<void>;
  size?: 'md' | 'sm';
  bare?: boolean;
}) {
  const buttonRef = useRef<View>(null);
  const [anchor, setAnchor] = useState<{ top: number; right: number } | null>(null);

  const open = () => {
    buttonRef.current?.measureInWindow((x, y, width, height) => {
      const viewportWidth =
        Platform.OS === 'web' && typeof window !== 'undefined' ? window.innerWidth : x + width;
      setAnchor({ top: y + height + 8, right: Math.max(spacing.md, viewportWidth - (x + width)) });
    });
  };
  const close = () => setAnchor(null);
  const run = (action: () => void | Promise<void>) => () => {
    close();
    action();
  };

  return (
    <>
      <IconButton
        ref={buttonRef}
        onPress={open}
        label={buttonLabel}
        tooltip="Partager"
        hideTooltipWhenActive
        size={size}
        bare={bare}
        active={anchor !== null}
        icon={({ active }) => (
          <ShareIcon color={active ? colors.onAccent : colors.accent} size={size === 'sm' ? 16 : 20} />
        )}
      />
      <Modal visible={anchor !== null} transparent animationType="fade" onRequestClose={close}>
        <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel="Fermer le menu" />
        {anchor && (
          <View style={[styles.menu, { top: anchor.top, right: anchor.right }]}>
            <MenuItem icon={copyIcon} label={copyLabel} onPress={run(onCopy)} />
            <View style={styles.separator} />
            <MenuItem
              icon={<MessengerIcon color={colors.accent} />}
              label="Partager à Gros chat / Catou"
              onPress={run(onMessenger)}
            />
          </View>
        )}
      </Modal>
    </>
  );
}

function MenuItem({ icon, label, onPress }: { icon: React.ReactNode; label: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="menuitem"
      style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
        styles.item,
        (pressed || hovered) && styles.itemActive,
      ]}
    >
      {icon}
      <Text style={styles.itemText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  menu: {
    position: 'absolute',
    width: MENU_WIDTH,
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    paddingVertical: spacing.xs,
    boxShadow: `0px 4px 0px ${colors.border}`,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  itemActive: { backgroundColor: colors.accentMuted },
  itemText: { fontFamily: fonts.semibold, fontSize: 15, color: colors.text },
  separator: { height: 1, backgroundColor: colors.border, marginHorizontal: spacing.md },
});
