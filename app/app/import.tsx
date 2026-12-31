import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import {
  Image,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { clearPendingImport, createImport, getPendingImport, runImport } from '../lib/pendingImport';
import { CatRain } from '../components/CatRain';
import { DotWaveLoader } from '../components/DotWaveLoader';
import { CloseIcon, ExternalLinkIcon, GlobeIcon, InstagramLogo, YouTubeLogo } from '../components/Icons';
import { colors, focusRing, radii, spacing, fonts, shadows } from '../lib/theme';
import { useFocus } from '../lib/useFocus';

const PUSHEEN_GIFS = [
  'https://pusheen.com/wp-content/uploads/2017/10/tumblr_owum6vsKMa1qhy6c9o1_1280.gif',
  'https://pusheen.com/wp-content/uploads/2021/04/How_To_Make_the_Perfect_Birthday_Cake.gif',
  'https://pusheen.com/wp-content/uploads/2020/11/Pusheens-Guide-to-Baking-Substitutions.gif',
  'https://pusheen.com/wp-content/uploads/2020/11/Baking-for-Hamsters-1.gif',
  'https://pusheen.com/wp-content/uploads/2015/03/tumblr_nl86t1fj2w1qhy6c9o1_r2_1280.gif',
  'https://pusheen.com/wp-content/uploads/2021/12/Pusheen_vs_Udon.gif',
  'https://pusheen.com/wp-content/uploads/2015/08/tumblr_nsktwmmPYl1qhy6c9o2_r1_540.gif',
];

// Étapes simulées côté client : le serveur ne stream pas son avancement, on
// affiche les phases dans l'ordre où le pipeline les exécute, avec des durées
// indicatives. La dernière reste affichée jusqu'à la réponse finale.
const IMPORT_STEPS_VIDEO = [
  { label: 'Téléchargement de la vidéo…', delayMs: 0 },
  { label: "Transcription de l'audio…", delayMs: 6000 },
  { label: 'Extraction de la recette par Claude…', delayMs: 16000 },
  { label: 'Sauvegarde…', delayMs: 26000 },
];

const IMPORT_STEPS_WEB = [
  { label: 'Récupération de la page…', delayMs: 0 },
  { label: 'Extraction de la recette par Claude…', delayMs: 2000 },
  { label: 'Sauvegarde…', delayMs: 8000 },
];

// Couvre youtu.be, youtube.com, instagram.com (incluant sous-domaines reel/p/etc.).
const VIDEO_URL_RE = /^https?:\/\/(?:[\w-]+\.)*(?:youtube\.com|youtu\.be|instagram\.com)\//i;
// Dimensions max de la modale (sur grand écran).
const CARD_MAX_WIDTH = 680;
const CARD_MAX_HEIGHT = 900;

const ANY_HTTP_URL_RE = /^https?:\/\/[^\s/]+\.[^\s/]+/i;

function isVideoUrl(u: string) {
  return VIDEO_URL_RE.test(u);
}

/** Plateforme du lien, pour l'afficher avec son logo pendant l'import. */
function sourceOf(u: string): { name: string; logo: React.ReactNode } {
  if (/^https?:\/\/(?:[\w-]+\.)*(?:youtube\.com|youtu\.be)\//i.test(u)) {
    return { name: 'YouTube', logo: <YouTubeLogo size={32} /> };
  }
  if (/^https?:\/\/(?:[\w-]+\.)*instagram\.com\//i.test(u)) {
    return { name: 'Instagram', logo: <InstagramLogo size={32} /> };
  }
  let host = 'Page web';
  try {
    host = new URL(u).hostname.replace(/^www\./, '');
  } catch {}
  return { name: host, logo: <GlobeIcon size={26} color={colors.accent} /> };
}

/**
 * Le lien en cours d'import, en lecture seule : logo + plateforme + URL.
 * Un clic ouvre la source dans un nouvel onglet (navigateur sur mobile).
 */
function SourceLink({ url }: { url: string }) {
  const { name, logo } = sourceOf(url);
  return (
    <Pressable
      onPress={() => Linking.openURL(url)}
      accessibilityRole="link"
      accessibilityLabel={`Ouvrir la source sur ${name} : ${url}`}
      style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
        styles.source,
        hovered && styles.sourceHovered,
        pressed && styles.buttonPressed,
      ]}
    >
      <View style={styles.sourceLogo}>{logo}</View>
      <View style={styles.sourceText}>
        <Text style={styles.sourceName} numberOfLines={1}>
          {name}
        </Text>
        <Text style={styles.sourceUrl} numberOfLines={1} ellipsizeMode="middle">
          {url}
        </Text>
      </View>
      <ExternalLinkIcon color={colors.accent} size={20} />
    </Pressable>
  );
}

type SharedParams = { url?: string | string[]; text?: string | string[]; title?: string | string[] };

/**
 * Lien reçu du menu Partager (/import?url=…). Android met souvent le lien dans
 * `text`, au milieu d'une phrase : on prend le premier lien trouvé.
 */
function sharedLink({ url, text, title }: SharedParams): string | null {
  for (const value of [url, text, title].flat()) {
    const link = value?.match(/https?:\/\/[^\s<>"]+/i)?.[0].replace(/[.,;:!?»]+$/, '');
    if (link && ANY_HTTP_URL_RE.test(link)) return link;
  }
  return null;
}

// Mode démo (dev uniquement) : /import?demo=instagram|youtube|web affiche la
// modale « en cours d'import » sans appeler le serveur, pour travailler le
// design sans payer d'import ni ajouter de fausse recette en base.
const DEMO_URLS: Record<string, string> = {
  instagram: 'https://www.instagram.com/reels/DNpWfIUo1vY/',
  youtube: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
  web: 'https://www.marmiton.org/recettes/recette_gratin-dauphinois_11427.aspx',
};

export default function ImportScreen() {
  const { demo, ...shared } = useLocalSearchParams<{ demo?: string } & SharedParams>();
  const demoUrl = __DEV__ && demo ? DEMO_URLS[demo] ?? DEMO_URLS.instagram : null;
  // Lien partagé pas encore importé : l'import attend un appui sur le bouton.
  const [sharedUrl, setSharedUrl] = useState(() => sharedLink(shared));
  const [url, setUrl] = useState(demoUrl ?? sharedUrl ?? '');
  const [notes, setNotes] = useState('');
  const urlFocus = useFocus();
  const notesFocus = useFocus();
  const [stepIndex, setStepIndex] = useState(0);
  const [gifUrl, setGifUrl] = useState<string | null>(null);
  const router = useRouter();
  const queryClient = useQueryClient();
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();

  const mutation = useMutation({
    mutationFn: runImport,
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['recipes'] });
      if (data.saved_id) {
        // Fidélité passée en query params : affichée temporairement sur la fiche,
        // perdue au prochain refresh / lors d'une navigation depuis la liste.
        router.replace({
          pathname: '/recipe/[id]',
          params: {
            id: data.saved_id,
            ...(data.already_imported ? { already_imported: '1' } : {}),
            ...(data.recipe.fidelity ? { fidelity: data.recipe.fidelity } : {}),
            ...(data.recipe.fidelity_comment ? { fidelity_comment: data.recipe.fidelity_comment } : {}),
          },
        });
      } else {
        router.back();
      }
    },
  });

  // Page rechargée pendant un import : on le reprend, sauf si un autre lien
  // vient d'être partagé.
  useEffect(() => {
    const pendingImport = demoUrl ? null : getPendingImport();
    if (!pendingImport || (sharedUrl && sharedUrl !== pendingImport.url)) return;
    setSharedUrl(null);
    setUrl(pendingImport.url);
    setNotes(pendingImport.notes ?? '');
    mutation.mutate(pendingImport);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const trimmedUrl = url.trim();
  const trimmedNotes = notes.trim();
  const isVideo = isVideoUrl(trimmedUrl);
  const importSteps = isVideo ? IMPORT_STEPS_VIDEO : IMPORT_STEPS_WEB;

  const pending = mutation.isPending || demoUrl !== null;

  useEffect(() => {
    if (!pending) return;
    setStepIndex(0);
    setGifUrl(PUSHEEN_GIFS[Math.floor(Math.random() * PUSHEEN_GIFS.length)]);
    const timers = importSteps.slice(1).map((step, i) =>
      setTimeout(() => setStepIndex(i + 1), step.delayMs),
    );
    return () => timers.forEach(clearTimeout);
  }, [pending, importSteps]);

  const isValidUrl = ANY_HTTP_URL_RE.test(trimmedUrl);

  const startImport = () => {
    // Le lien partagé quitte l'adresse : recharger la page reprendra l'import.
    if (sharedUrl) router.setParams({ url: undefined, text: undefined, title: undefined });
    setSharedUrl(null);
    mutation.mutate(createImport(trimmedUrl, trimmedNotes || undefined));
  };

  // Pendant l'import, on ne ferme pas la modale par mégarde.
  const close = () => {
    if (mutation.isPending) return;
    // Lien partagé abandonné : un import précédent encore en cours reste à reprendre.
    if (!sharedUrl) clearPendingImport();
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  const cardStyle = {
    width: Math.min(window.width - spacing.lg * 2, CARD_MAX_WIDTH),
    maxHeight: Math.min(window.height - insets.top - insets.bottom - spacing.xl * 2, CARD_MAX_HEIGHT),
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={[styles.overlay, { paddingTop: insets.top, paddingBottom: insets.bottom }]}
    >
      {/* Toucher le fond sombre ferme la modale */}
      <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel="Fermer" />
      <CatRain />

      <View style={[styles.card, cardStyle]}>
        <View style={styles.header}>
          <Text style={styles.pageTitle}>Importer une recette</Text>
          <Pressable
            onPress={close}
            disabled={mutation.isPending}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Fermer"
            style={[styles.close, mutation.isPending && styles.buttonDisabled]}
          >
            <CloseIcon color={colors.accent} size={22} />
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {mutation.isError && (
            <View style={[styles.statusBox, styles.statusError]}>
              <Text style={styles.statusTitle}>Échec de l'import</Text>
              <Text style={styles.statusText}>{(mutation.error as Error).message}</Text>
            </View>
          )}

          {pending ? (
            <SourceLink url={trimmedUrl} />
          ) : (
            <>
              <Text style={styles.label}>Lien à importer</Text>
              <TextInput
                value={url}
                onChangeText={setUrl}
                placeholder="https://www.youtube.com/watch?v=..."
                placeholderTextColor={colors.textMuted}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
                {...urlFocus.focusProps}
                style={[styles.input, focusRing.none, urlFocus.focused && focusRing.bordered]}
              />
              <Text style={styles.hint}>Vidéo YouTube / Instagram, ou page web (Marmiton, Cuisine AZ, 750g…).</Text>
            </>
          )}

          {!pending && (
            <>
              <Text style={styles.label}>Notes (optionnel)</Text>
              <TextInput
                value={notes}
                onChangeText={setNotes}
                placeholder="Recette en commentaire, adaptation, exclusion, précision…"
                placeholderTextColor={colors.textMuted}
                multiline
                maxLength={2000}
                {...notesFocus.focusProps}
                style={[styles.input, styles.notesInput, focusRing.none, notesFocus.focused && focusRing.bordered]}
              />
              {notes.length >= 1800 && (
                <Text style={[styles.hint, notes.length >= 2000 && { color: colors.accent }]}>
                  {notes.length} / 2000
                </Text>
              )}
              <Text style={styles.notesHelp}>
                Ce que tu écris ici prime sur la vidéo / la page.{'\n\n'}
                • Recette en commentaire : recopie ingrédients + étapes{'\n'}
                • Adapter : « remplace le beurre par 100 g d'huile d'olive »{'\n'}
                • Exclure : « ignore le glaçage », « sans oignons »{'\n'}
                • Préciser : « pour 4 personnes », « prep 15 min »{'\n\n'}
                Si tu ajoutes un ingrédient, donne la quantité — Claude ne la devinera pas.
              </Text>
            </>
          )}

          {pending ? (
            <View style={styles.progressBox}>
              <DotWaveLoader
                title={importSteps[stepIndex].label}
                subtitle={isVideo ? 'Compte une trentaine de secondes.' : 'Quelques secondes à peine.'}
              />
              {gifUrl && (
                <Image source={{ uri: gifUrl }} style={styles.progressGif} resizeMode="contain" />
              )}
            </View>
          ) : (
            <Pressable
              onPress={startImport}
              disabled={!isValidUrl}
              style={({ pressed }) => [
                styles.button,
                !isValidUrl && styles.buttonDisabled,
                pressed && styles.buttonPressed,
              ]}
            >
              <Text style={styles.buttonText}>Importer la recette</Text>
            </Pressable>
          )}
        </ScrollView>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    // Même fond que « On mange quoi ? ».
    backgroundColor: 'rgba(59, 10, 24, 0.7)',
  },
  card: {
    borderRadius: radii.lg,
    overflow: 'hidden',
    backgroundColor: colors.bg,
    boxShadow: `0px 6px 0px ${colors.text}`,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.xl,
    paddingBottom: spacing.sm,
  },
  close: {
    width: 40,
    height: 40,
    borderRadius: radii.sm + 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    paddingHorizontal: spacing.xl,
    paddingBottom: spacing.xl,
    gap: spacing.md,
  },
  pageTitle: {
    flex: 1,
    fontFamily: fonts.display,
    fontSize: 30,
    letterSpacing: -0.5,
    color: colors.accent,
  },
  label: { fontSize: 14, fontFamily: fonts.semibold, color: colors.text },
  input: {
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    fontFamily: fonts.regular,
    fontSize: 16,
    color: colors.text,
  },
  hint: { fontFamily: fonts.regular, fontSize: 12, color: colors.textMuted },
  notesInput: {
    minHeight: 96,
    paddingTop: spacing.md,
    textAlignVertical: 'top',
    lineHeight: 20,
  },
  notesHelp: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.textMuted,
    lineHeight: 17,
  },
  button: {
    backgroundColor: colors.accent,
    paddingVertical: 16,
    borderRadius: radii.pill,
    alignItems: 'center',
    marginTop: spacing.md,
    ...shadows.button,
  },
  buttonDisabled: { opacity: 0.4 },
  buttonPressed: { opacity: 0.85 },
  buttonText: { color: colors.onAccent, fontSize: 16, fontFamily: fonts.bold },
  statusBox: {
    backgroundColor: colors.accentMuted,
    padding: spacing.md,
    borderRadius: radii.md,
    marginTop: spacing.md,
    gap: spacing.xs,
  },
  statusError: {
    backgroundColor: colors.dangerMuted,
  },
  statusTitle: { fontSize: 14, fontFamily: fonts.semibold, color: colors.text },
  statusText: { fontFamily: fonts.regular, fontSize: 13, color: colors.text, lineHeight: 18 },
  source: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  // Légère ombre au survol : le bloc « se soulève », il est cliquable.
  sourceHovered: { boxShadow: '0px 4px 14px rgba(59, 10, 24, 0.12)' },
  sourceLogo: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  sourceText: { flex: 1, minWidth: 0, gap: 2 },
  sourceName: { fontFamily: fonts.bold, fontSize: 16, color: colors.text },
  sourceUrl: { fontFamily: fonts.regular, fontSize: 13, color: colors.textMuted },
  progressBox: {
    gap: spacing.md,
  },
  progressGif: {
    width: '100%',
    height: 300,
  },
});
