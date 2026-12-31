# Gjize — Journal de développement

> Application d'import et d'organisation de recettes depuis des vidéos YouTube/Instagram et des pages web (JSON-LD schema.org).

Ce fichier documente l'avancement, les décisions techniques et tout ce qui ne se déduit pas de la simple lecture du code.

---

## État actuel

**Phase : V1 fonctionnelle bout-en-bout — déploiements en cours**

| Composant | Statut |
|-----------|--------|
| Structure du projet | ✅ |
| Backend Express (Railway) | ✅ Live sur `gjize-production.up.railway.app` |
| Base de données Supabase | ✅ Schéma appliqué, persistance OK |
| App Expo (iOS / Android / Web) | ✅ Code prêt |
| App Android standalone (APK via EAS) | 🔧 En cours — eas.json configuré, build à lancer |
| App Web responsive (Railway) | ✅ Live sur `gjize-web-production.up.railway.app`, SPA mode |
| Catégorisation (meal_type auto + status manuel) | ✅ V1.1 |
| Catalogue ingrédients normalisé (recherche, regroupement) | ✅ V1.2 |
| Filtres + tri + recherche sur la liste de recettes | ✅ V1.3 |
| Import depuis pages web (JSON-LD schema.org/Recipe) | ✅ V1.4 |
| Notes utilisateur à l'import (commentaires, adaptations, exclusions) | ✅ V1.5 |
| Planning des repas (accueil calendrier semaine/mois, midi/soir) | ✅ V2.0 — table `meal_plans` |
| Fiche recette : four, partage, classement en icônes, cases à cocher, commentaires | ✅ V2.3 — table `recipe_comments` |
| Valeurs nutritionnelles estimées (kcal, protéines / portion, Nutri-Score 2023) — table CIQUAL 2025 | ✅ V2.4 — `recipes.nutrition_facts`, `ingredients.ciqual_code` |
| Mode cuisine (une étape à la fois, écran allumé via expo-keep-awake, minuteurs d'un tap, ingrédients de l'étape, lecture à voix haute via expo-speech) | ✅ V2.5 — route `cuisine/[id]` |
| Liste de courses depuis le planning (rayons par règles, quantités fusionnées, portions par repas, cases cochées) | ✅ V2.6 — route `courses`, table `shopping_items` |
| Liste de courses : glisser un article vers un autre rayon (mémorisé pour l'ingrédient), rayons repliés une fois cochés, ajouts dans « Autres », lien Drive Leclerc | ✅ V2.7 — colonnes `ingredients.aisle`, `shopping_items.aisle` |
| Chat « Clawde » sur la fiche recette (bouton chat robot flottant, questions + modifications proposées par Claude Haiku 5.5, enregistrées en un clic ; lit la transcription d'origine à la demande via l'outil `read_transcript` ; ~0,001 $ / message) | ✅ V2.8 — routes `POST /recipes/:id/chat` et `/apply-changes` |
| Import depuis le menu Partager (site installé : Android via `share_target`, iPhone via un Raccourci) | 🔧 Code prêt, à tester sur téléphone |
| Test sur Instagram | ⏳ |

---

## Architecture

```
Gjize/
├── server/          # Backend Express (Railway)
│   └── src/
│       ├── index.js              # Entrée Express + CORS
│       ├── config.js             # Variables d'env validées
│       ├── routes/
│       │   ├── import.js         # POST /import-recipe
│       │   └── recipes.js        # GET /recipes, GET /recipes/:id, DELETE /recipes/:id
│       ├── pipeline/
│       │   ├── download.js       # yt-dlp → audio mp3 (mono 16kHz) + detectPlatform
│       │   ├── transcribe.js     # Whisper via fetch natif (undici)
│       │   ├── scrape.js         # Pages web → JSON-LD schema.org/Recipe (cheerio)
│       │   └── extract.js        # Claude Sonnet 4.6 + tool use (vidéo OU JSON-LD)
│       └── db/
│           └── supabase.js       # Client + saveRecipe / listRecipes / getRecipe / delete
├── supabase/
│   └── schema.sql                # Schéma à coller dans le SQL Editor
└── app/             # App Expo
    ├── app/
    │   ├── _layout.tsx           # Stack + QueryClient
    │   ├── index.tsx             # Liste des recettes (FlatList)
    │   ├── import.tsx            # Saisie d'URL + import
    │   └── recipe/[id].tsx       # Fiche détaillée + supprimer
    └── lib/
        ├── api.ts                # Wrapper fetch vers le backend
        └── theme.ts              # Couleurs / spacing
```

---

## Bugs rencontrés (et fixés)

### 1. Whisper : `ECONNRESET` sur le upload
**Symptôme** : le SDK OpenAI échoue à uploader l'audio, même sur un fichier valide < 25 Mo.
**Cause** : le SDK OpenAI v4 retombe sur `node-fetch` en interne, et son upload multipart se fait couper sur certains réseaux (les serveurs voient un upload en streaming sans `Content-Length` connu d'avance).
**Fix** : bypass complet du SDK pour `transcribe.js`, utilisation du `fetch` natif de Node 20 (basé sur undici) avec `FormData` standard et un retry exponentiel (`transcribe.js`).

### 2. Supabase : `Node.js 20 detected without native WebSocket support`
**Cause** : le SDK Supabase v2.45+ exige un transport WebSocket explicite si Node < 22, même quand on n'utilise pas le module realtime.
**Fix** : `npm install ws` + `realtime: { transport: WebSocket }` à la création du client (`db/supabase.js`).

### 3. YouTube : `Requested format is not available` sur Railway après rotation cookies
**Symptôme** : juste après avoir rotaté les cookies YouTube (qui résolvaient bien le bot check précédent), yt-dlp échoue avec "Requested format is not available" sur certains Shorts.
**Cause** : yt-dlp n'avait pas de runtime JavaScript déclaré (debug : `JS runtimes: none`), donc il ne pouvait pas résoudre le "n-sig challenge" de YouTube. Sans ça, les URLs des formats audio-only sont vides (skipped : "missing a URL. YouTube is forcing SABR streaming") et seul le format 18 (mp4 muxed ~10 Mo) reste accessible — qui lui-même n'est pas toujours dispo selon la vidéo / IP.
**Fix** : passer `jsRuntimes: 'node'` à yt-dlp via youtube-dl-exec, plus `remoteComponents: 'ejs:github'` en safety net. Le binaire `node` est déjà dans nixpacks (`nodejs_20`), donc dispo en prod sans changement infra. Résultat : format 251 (opus audio-only ~500 Ko) maintenant accessible → import plus rapide ET plus fiable qu'avec le mp4 muxed.
**Pattern de détection** : `requested format is not available` ajouté à `AUTH_ERROR_PATTERNS.youtube` pour que si le cas revient (par ex. après expiration cookies), l'utilisateur reçoive un message actionnable au lieu d'un générique "Échec".
**Révisé le 2026-12-02** : ce pattern faisait afficher « I'm not a bot, remplace tes cookies » alors que les cookies étaient en cause. Il est sorti des patterns d'auth et devient `YT_NO_FORMATS_PATTERN` (+ `page needs to be reloaded`) avec son propre message. Cf. bug #6.

### 4. Instagram : `Postprocessing: WARNING: unable to obtain file audio codec with ffprobe`
**Symptôme** : l'import Instagram échoue avec le message générique "Cette URL est peut-être privée ou inaccessible", alors que les cookies sont valides (l'étape `dumpSingleJson` passe, les métadonnées sont bien récupérées).
**Cause** : le sélecteur `bestaudio*/best` prenait un format **sans piste audio**. Instagram expose pour un même Reel : une piste DASH audio-only m4a (~200 Ko), 3 mp4 progressifs aux codecs `unknown`, et 8 rendus DASH **video-only** VP9. `bestaudio*` = "meilleur format *contenant* de l'audio", et il classe les mp4 `unknown` (codecs non connus, donc supposés avoir de l'audio) au-dessus de la piste audio réelle. Selon la liste de formats servie par Instagram (qui varie avec l'IP — datacenter Railway ≠ IP résidentielle), yt-dlp retombait sur un rendu video-only, et ffprobe n'y trouvait évidemment aucun codec audio. Erreur reproduite à l'identique en forçant `-f dash-<id>v` (video-only) sur la même URL.
**Fix** : sélecteur `bestaudio/bestaudio*/best`. `bestaudio` (sans `*`) ne matche QUE les formats audio-only → piste audio garantie ; les deux crans suivants conservent l'ancien comportement en fallback (Shorts sans audio-only pur, puis anti-"Requested format is not available"). Effet de bord bienvenu : 209 Ko téléchargés au lieu de 6,8 Mo sur l'URL testée, import de bout en bout en ~2,4 s.
**Message d'erreur** : `NO_AUDIO_PATTERN` ajouté dans `pipeline/download.js` — si ffprobe ne trouve pas d'audio malgré tout (post photo, carrousel, vidéo muette), l'utilisateur reçoit un message qui dit ça, au lieu d'être envoyé sur la fausse piste des cookies.
**Suite** : ce message d'erreur est devenu un fallback — cf. « Import sans audio : repli sur la description » plus bas. Un média muet n'échoue plus, il s'importe depuis sa légende.

---

### 5. Instagram : vidéo sonore importée comme « média muet », étapes déduites

**Symptôme** : import du Reel `/p/DbH-JbTRuEM/` (glace au melon) réussi, mais `fidelity_comment` annonce « les étapes de préparation ont été déduites […] il n'y a pas de transcription audio » — alors que la vidéo a un audio qui détaille les étapes. En base : `raw_transcript = null`, donc Whisper n'a jamais été appelé.

**Cause** : `downloadAudio()` traitait un **échec de téléchargement** comme une **preuve d'absence d'audio**. Trois portes menaient au même `noAudio = true` silencieux : le `catch` de `retryViaFullMedia()` (l'erreur yt-dlp était logguée puis oubliée), `hasAudioStream()` qui renvoyait `false` sur n'importe quelle erreur ffprobe, et `NO_MEDIA_PATTERN` qui court-circuitait le retry. L'import continuait alors sur la description seule, et Claude — à qui on annonçait « aucune piste audio » — déduisait les étapes manquantes.

Preuves rassemblées : la ligne en base a une `thumbnail_url` et une description exploitée → le premier appel yt-dlp (`dumpSingleJson`) avait réussi depuis Railway. Or yt-dlp lève `No video formats found!` même en mode `-J` (`raise_no_formats` est appelé depuis `process_video_result`), donc Instagram avait bien renvoyé des formats : la branche `NO_MEDIA` est exclue, l'échec est venu du téléchargement lui-même. En local avec les mêmes cookies, le Reel expose un DASH m4a de 492 Ko et l'ancien sélecteur le récupérait sans problème — le problème est spécifique à l'environnement Railway (liste de formats réduite sur IP datacenter, ou 403/rate-limit en cours de stream). La cause exacte reste indéterminée faute d'avoir la stderr de prod : elle n'était pas remontée.

**Fix** — l'absence d'audio doit être **prouvée**, jamais déduite d'un échec :
- Les **métadonnées font foi** : `pickAudioCandidates()` lit `info.formats` et écarte uniquement les formats explicitement `acodec: 'none'`. Zéro candidat (carrousel, tous rendus video-only) = muet prouvé sans rien télécharger.
- **Un format_id explicite par tentative**, du plus léger au plus lourd, au lieu du sélecteur `bestaudio` → `bestaudio*` → `best` qui s'arrête au premier cran qui matche et n'essaie jamais les suivants. Deux passes sur la liste, backoff 2 s (un 403 Instagram est transitoire, un média muet ne l'est pas).
- **ffprobe : erreur ≠ absence d'audio.** `hasAudioStream()` throw désormais si ffprobe échoue, au lieu de répondre « pas d'audio ».
- **`silent` vs `failed`** : `noAudio` n'est posé que si TOUS les candidats ont été téléchargés *et* vérifiés sans piste audio. Si un seul n'a pas pu être vérifié, on remonte une erreur (« Impossible de récupérer l'audio de cette vidéo, réessaie ») et **aucune recette n'est créée** — mieux vaut un import raté qu'une recette aux étapes inventées.
- **Observabilité** : stderr yt-dlp complète dans les logs à chaque format qui échoue, extrait des 2 dernières lignes dans le message d'erreur renvoyé à l'app. Sans ça, ce diagnostic était impossible à faire depuis la réponse de l'app.

**Au passage** : `NO_MEDIA_PATTERN` cherchait `there'?s no video in this post` alors que yt-dlp écrit « There **is** no video in this post » (`extractor/instagram.py`) — le pattern ne matchait jamais. Corrigé, et déplacé sur l'appel métadonnées (c'est là qu'il se déclenche réellement).

---

### 6. YouTube : les cookies provoquent « Requested format is not available »
**Symptôme** : Short `CPnJcVENvLs` en échec sur Railway dès l'appel métadonnées (`-J`), message affiché « I'm not a bot ».
**Diagnostic** : en local (IP résidentielle), le même Short passe **sans** cookies (31 formats, audio-only 139/140/249/251) et échoue **avec** les cookies du compte dédié : « Some mweb client https formats have been skipped… SABR-only streaming experiment for your account », puis « The page needs to be reloaded ». Hypothèse forte : avec une session connectée, yt-dlp écarte les clients qui ne supportent pas l'auth (ceux qui marchent sans PO Token), et YouTube bascule le compte en SABR-only. (Le yt-dlp local était vieux de 8 mois, ce qui a aussi fait échouer le n-challenge ; Railway installe la dernière release à chaque build.)
**Fix** :
- **Repli sans cookies** : si l'appel métadonnées YouTube échoue avec cookies, on retente sans. S'il passe, toute la suite de l'import se fait sans cookies (et rien n'est renvoyé dans Storage).
- **Avertissements yt-dlp conservés pour YouTube** (`noWarnings` retiré) : c'est là que yt-dlp explique pourquoi des formats manquent.
- **Messages distincts** : « aucun format lisible » ≠ « vérification anti-bot ». En cas de double échec, le message dit ce que chaque essai a donné.
**Si ça persiste** : la combinaison qui marche est « IP résidentielle + sans cookies » → proxy résidentiel.
**Revu le 2026-12-19** : rechute sur `6Oze4TBbtYs` juste après une rotation des cookies (« avec cookies : aucun format lisible / sans cookies : vérification anti-bot »). Client `tv` ajouté (`mweb,tv,default,web_safari`) : il accepte les cookies sans exiger de PO Token. Le message de double échec ne conseille plus de re-exporter les cookies quand YouTube les a acceptés (SABR-only) : ça ne change rien dans ce cas. Si `tv` ne suffit pas : PO Token (plugin bgutil) ou proxy résidentiel.

---

## Décisions techniques

### Modèle Claude : Sonnet 4.6
- ID exact : `claude-sonnet-4-6`. Pricing : $3 / $15 par million de tokens (input/output).
- L'extraction de recette est une tâche structurée, pas du raisonnement profond → Sonnet suffit largement et coûte ~5× moins cher qu'Opus.

### Tool use plutôt que JSON brut
Le `save_recipe` tool a un `input_schema` strict. Plus fiable que demander "réponds en JSON" — Claude pouvait halluciner des virgules manquantes ou wrap le JSON dans du markdown.

### Prompt caching (5 min)
Le prompt système (~1.5k tokens d'instructions) est cacheable via `cache_control: { type: 'ephemeral' }`. À partir du 2e import dans la même fenêtre de 5 min, on lit le cache plutôt que d'envoyer à nouveau le système → ~90% d'économie sur l'input.

### Whisper via `fetch` natif (pas le SDK OpenAI)
Cf bug #1. L'OpenAI SDK reste utilisé en dépendance pour le helper `toFile`, mais on l'a finalement supprimé du code de transcription au profit d'un appel direct à `https://api.openai.com/v1/audio/transcriptions`.

### Whisper : aucune langue forcée (auto-détection)
**Problème** : on passait `language: 'fr'` à Whisper. Sur un Reel germanophone (compte balkanique d'Allemagne — la description parlait de `Schichtkäse`), Whisper n'a pas le droit de répondre « ce n'est pas du français » : il doit produire du français, donc il rend une bouillie phonétique (`dankez`, `colde`, `l'hivernier`, `dans l'oven`). Diagnostiqué en lisant le `raw_transcript` stocké en base, pas le commentaire de fidélité.
**Fix** : ne plus envoyer le paramètre `language` du tout — Whisper détecte la langue parlée. Claude extrait la recette en français quelle que soit la langue du transcript (règle 1 du prompt système), donc rien à changer en aval.
**Contrepartie** : sur un audio très court ou très bruité, l'auto-détection peut glisser de langue, là où `fr` forcé garantissait du français sur les vidéos françaises. Compromis assumé : une détection qui glisse est rare, une transcription fausse sur toute vidéo non francophone était systématique.

### Whisper : pas d'amorce de vocabulaire (paramètre `prompt` retiré le 2026-12-30)
**Avant** : on passait le titre + la description de la vidéo dans le paramètre `prompt` de Whisper, pour réduire les confusions phonétiques sur les noms d'ingrédients ("pâte filo" → "patte de vélo").
**Problème** : Whisper peut imiter le style de l'amorce au lieu d'écouter. Sur le Reel `/reels/DhQxEpcRsi0/` (rillettes de tournesol, recette expliquée à l'oral), `raw_transcript` ne contenait que « sous-titres de Camille 👩‍🍳 Abonne-toi pour d'autres recettes… » et Claude a déduit des étapes fausses. Même audio, même modèle : sans amorce, recette transcrite presque en entier (2 essais identiques) ; avec une amorce simulée (description d'origine non disponible), début remplacé ou liste d'ingrédients en boucle.
**Fix** : ne plus envoyer `prompt`. Claude reçoit toujours la description, qui l'aide à rattraper un nom d'ingrédient mal entendu.
**Limite connue** : sur un audio sans voix, Whisper peut toujours inventer un faux générique (« Sous-titres réalisés par la communauté d'Amara.org »). Aucun filtre pour l'instant : ce texte est traité comme une vraie transcription.

### App passe uniquement par le serveur, pas directement par Supabase
- Évite de gérer la clé anon Supabase + les politiques RLS en V1 (mono-user, pas d'auth).
- Centralise la logique métier (filtres, validations, futurs hooks).
- Quand on ajoutera l'auth, on filtrera côté serveur via `user_id`.

### CORS permissif (`*`)
Pour la V1 — l'app web Expo doit pouvoir appeler le backend depuis n'importe quelle origine en dev. À durcir quand on aura un domaine Railway en prod.

### Pas de TikTok en V1
yt-dlp gère YouTube et Instagram public — c'est ce dont l'utilisateur a besoin.

### Pas d'auth en V1
Toutes les recettes ont `user_id = null`. Quand on ajoutera l'auth (Supabase magic link probablement), il suffira de scoper `listRecipes` par user_id côté serveur.

### Expo SDK 54 + expo-router v6
- Routing fichier (un fichier = un écran) → moins de boilerplate qu'avec react-navigation.
- TypeScript par défaut, types pour les routes via `experiments.typedRoutes: true`.
- Build Web en mode SPA (`web.output: "single"`) — un seul `index.html`, routing client. Choix forcé par les routes dynamiques (`/recipe/[id]`) dont les IDs sont inconnus à la compilation.

### Distribution Android : APK preview via EAS Build
- Profil `preview` dans `eas.json` avec `android.buildType: "apk"` (vs `app-bundle` qui ne s'installe pas hors Play Store).
- Variable `EXPO_PUBLIC_API_URL` injectée directement dans `eas.json` par profil — le `.env` étant gitignored, il n'est pas visible côté serveur EAS.
- Build cloud, ~15 min, lien APK à télécharger et installer manuellement (sideload). Pas besoin de payer pour Play Store en V1.

### Distribution Web : Railway (2e service)
- Choix de Railway plutôt que Vercel/Netlify pour garder l'écosystème homogène (1 plateforme = 1 dashboard).
- Service séparé du backend, root directory = `app/`, build via `expo export --platform web`, serve avec le package `serve` en mode SPA (`-s`).
- Configuration via `app/nixpacks.toml` pour reproductibilité.

### Import depuis le menu Partager (site installé)
- `/import?url=…` (ou `text=` / `title=`) pré-remplit l'écran d'import avec le premier lien trouvé. L'import ne part **pas** tout seul : on peut ajouter des notes, et un lien ouvert par erreur ne coûte rien.
- **Android** : `share_target` dans `app/public/manifest.json`. Gjizë apparaît dans Partager une fois le site installé depuis Chrome. Après une modification du manifest, Android peut tarder à la prendre en compte : désinstaller puis réinstaller le site.
- **iPhone** : Safari ne gère pas `share_target`. À la place, un raccourci dans l'app Raccourcis :
  1. Nouveau raccourci « Importer dans Gjizë », option « Afficher dans la feuille de partage », types acceptés : URL et texte.
  2. Action « Obtenir les URL de l'entrée » (entrée du raccourci).
  3. Action « Encoder l'URL » (mode Encoder) sur ce résultat : sans elle, un lien qui contient `&` serait coupé.
  4. Action « Ouvrir les URL » : `https://gjize-web-production.up.railway.app/import?url=` suivi du texte encodé.
  - L'import s'ouvre dans Safari, pas dans l'icône de l'écran d'accueil. Les recettes sont sur le serveur, donc visibles des deux côtés.

### Responsivité desktop
- `maxWidth: 720` (640 sur l'import) + `alignSelf: 'center'` sur les conteneurs principaux des 3 écrans.
- Invisible sur mobile (largeur écran < maxWidth), centre proprement le contenu sur grand écran. Pas de media queries CSS, fait avec les flex props natives de RN — ça marche pareil sur web et natif.

### Auth via cookies (Instagram **et** YouTube — compte dédié)
- **Pourquoi** : yt-dlp en anonyme se fait jeter — Instagram avec "rate-limit reached or login required" (la tendance long-terme est claire : Instagram exige une session), et YouTube depuis Railway avec "Sign in to confirm you're not a bot" (les IP datacenter sont bloquées de plus en plus agressivement par YouTube).
- **Pattern utilisé** : un compte dédié à Gjize sur chaque plateforme (créé sur un email à part). Ses cookies de session sont uploadés dans Supabase Storage et lus par le serveur. Le compte principal de l'utilisateur n'est jamais exposé.
- **Stockage** : bucket privé `secrets` (Supabase Storage), fichiers `instagram_cookies.txt` et `youtube_cookies.txt` au format Netscape. Accessibles uniquement via la `service_role` key côté serveur.
- **Pas d'endpoint admin** : la rotation se fait directement via l'interface web Supabase (Dashboard > Storage > secrets > replace). Pas de UI custom à maintenir.
- **Cache TTL 1 min par plateforme** : le serveur retélécharge le fichier au plus toutes les 60s. Une nouvelle version est donc prise en compte rapidement après l'upload. L'absence du fichier est aussi cachée pour ne pas re-tenter Storage à chaque import.
- **Obligatoire vs optionnel** :
  - Instagram : **obligatoire**. Sans cookies, le pipeline coupe court avec un message d'upload.
  - YouTube : **optionnel mais utilisés si présents**. Si l'appel métadonnées échoue avec cookies, repli automatique sans cookies (cf. bug #6). Si le bot check apparaît, le serveur invalide le cache et demande à l'utilisateur d'uploader (ou rotater) `youtube_cookies.txt`.
- **Détection d'expiration** : si yt-dlp échoue avec un pattern d'auth, le serveur invalide le cache de la plateforme concernée et renvoie un message actionnable à l'app ("Cookies Instagram expirés…" / "YouTube demande une vérification 'I'm not a bot'…").
- **Espérance de vie** : quelques jours à quelques semaines. Refaire la procédure de rotation quand l'erreur apparaît.
- **Renvoi des cookies renouvelés** : yt-dlp réécrit le fichier local avec les cookies que la plateforme renouvelle au fil des requêtes. Avant, le cache rechargeait la version d'origine depuis Storage toutes les 60 s et ces renouvellements étaient perdus. Désormais, après chaque import **réussi**, `persistRefreshedCookies(platform)` renvoie le fichier local dans Storage (non bloquant). Garde-fous : jamais après un échec, jamais si le cookie de session a disparu (`sessionid` / `SID`…), jamais si Storage a changé depuis la dernière lecture (upload manuel prioritaire). Et `getCookiesPath` ne réécrase plus le fichier local tant que Storage n'a pas bougé.
- **Code** : `getCookiesPath(platform)` / `invalidateCookiesCache(platform)` / `persistRefreshedCookies(platform)` dans `server/src/db/supabase.js`.

#### Procédure de rotation des cookies (à faire à chaque expiration)
**Règle d'or** : la session exportée ne doit plus **jamais** être utilisée par un navigateur. YouTube renouvelle les cookies d'une session ouverte dans un onglet, ce qui invalide la copie envoyée au serveur ; se déconnecter tue la session côté plateforme. D'où la fenêtre privée, fermée juste après l'export (méthode recommandée par la doc yt-dlp).

1. Ouvre une **nouvelle fenêtre de navigation privée** dans Chrome (et autorise l'extension "Get cookies.txt LOCALLY" en navigation privée : `chrome://extensions` > Détails > « Autoriser en mode navigation privée »).
2. Connecte-toi avec le **compte Gjize dédié à la plateforme** (pas le compte principal).
3. YouTube : va sur `https://www.youtube.com/robots.txt` (un seul onglet ouvert dans la fenêtre privée). Instagram : reste sur `instagram.com`, ferme les éventuels pop-ups.
4. Clique sur l'extension > "Export" au format **Netscape** (.txt).
5. **Ferme la fenêtre privée immédiatement**, sans te déconnecter et sans continuer à naviguer.
6. Va dans Supabase Dashboard > **Storage** > bucket **`secrets`**.
7. Si le fichier (`instagram_cookies.txt` ou `youtube_cookies.txt`) existe déjà : clique dessus > **Replace**. Sinon : drag-and-drop le fichier exporté en le **renommant** au bon nom.
8. C'est tout — le serveur prendra en compte la nouvelle version au prochain import (max 1 min).

#### Pour garder les comptes dédiés "actifs"
- Utilise le compte de temps en temps, mais **dans une autre session** que celle exportée (ex. app Instagram / YouTube sur le téléphone). Ne jamais rouvrir la session exportée dans un navigateur, ni s'y déconnecter.
- Suivre / s'abonner à quelques comptes cuisine populaires augmente la vraisemblance du profil.

### Catalogue d'ingrédients V1.2 : tables normalisées + recherche
- **Modèle DB** : `ingredients` (`canonical_name` UNIQUE) + table de jointure `recipe_ingredients` avec `raw_name`/`quantity`/`unit`/`position`. Le jsonb `recipes.ingredients` reste source de vérité pour l'affichage de la fiche (pas de jointure pour rien) ; les tables relationnelles servent à l'agrégation (catalogue + recherche par ingrédient).
- **Pourquoi `canonical_name`** : "courgettes jaunes", "courgette", "1 grosse courgette" doivent toutes mapper sur la même entité pour permettre `Courgette · 5 recettes`. Claude renvoie ce champ pendant l'extraction au même moment que `name`/`quantity`/`unit`. Règles : singulier, lowercase, on ne sur-simplifie pas les composés ("huile d'olive" reste "huile d'olive", pas "huile").
- **Recherche** : ILIKE `%q%` sur `canonical_name`. Pas de full-text/trigram pour l'instant — pour ~100 ingrédients la perf est négligeable et la simplicité l'emporte.
- **Migration des recettes existantes** : `node server/scripts/migrate-ingredients.js`. Stratégie 1-shot : un seul appel Claude avec tous les noms uniques de toutes les recettes pour obtenir un mapping `name → canonical_name` global, puis remplissage des tables. Idempotent (skip les recettes déjà liées).
- **Lecture côté app** : `getRecipeById` joint `recipe_ingredients` + `ingredients` pour exposer `ingredient_id` à l'UI. Si la jointure est vide (recette pré-migration), l'app retombe sur le jsonb. Les ingrédients tappables (couleur accent) signalent qu'on peut naviguer vers `/ingredients/:id`.
- **Navigation** : refonte en bottom tabs (`(tabs)/index` + `(tabs)/ingredients`). Le Stack racine garde `import`, `recipe/[id]` et `ingredients/[id]` au-dessus pour les vues détaillées.

### Filtres / tri / recherche V1.3 : tout côté client

- **Pourquoi côté client** : `listRecipes` plafonne à 100 entrées, c'est négligeable. On évite un aller-retour réseau à chaque keystroke / changement de pill, et on garde l'écran réactif quand le réseau est lent.
- **Axes** : 4 contrôles cumulables — recherche par titre (substring case-insensitive), filtre statut (`Toutes` / `À tester` / `Validées`), filtre type de plat (`Tous types` / `Plats` / `Desserts` / `Sauces` / `Boissons`), tri (`Plus récentes` / `Plus anciennes` / `A → Z`).
- **Cumul** : un seul `useMemo` applique tous les filtres en chaîne puis trie. Pas de logique async, pas de cache, le réétat dérivé est instantané.
- **Tri alphabétique** : `localeCompare(b, 'fr', { sensitivity: 'base' })` — gère les accents (é équivalent à e pour le classement) et la casse. Important pour ne pas voir "Île flottante" relégué après "Zucchini".
- **UI** : barre de recherche + une seule rangée de 3 dropdowns (Statut / Type / Tri). Chaque dropdown ouvre une `Modal` plein écran avec backdrop semi-opaque et carte centrée listant les options ; l'option courante est marquée d'un check. Choix dropdown plutôt que pills horizontales pour économiser l'espace vertical (gain ~80px) et garder le header compact même quand on ajoutera d'autres axes. Header sticky (sorti de la `FlatList`, pas en `ListHeaderComponent`) pour ne pas perdre le focus du `TextInput` au re-render.
- **Empty state contextualisé** : "Aucune recette" si la base est vide, "Rien ne correspond" si les filtres excluent tout.

### Catégorisation V1.1 : `meal_type` auto + `status` manuel
- **`meal_type`** (`plat` | `dessert` | `sauce` | `boisson`) : extrait automatiquement par Claude pendant `extractRecipe`. Enum strict côté tool schema → pas d'incohérences ("italien" / "italienne" / "Italie"). Défaut `plat` si Claude est en panne.
- **`status`** (`to_test` | `validated`) : entièrement manuel, défaut DB `to_test` à l'import. Toggle d'un tap dans la fiche détaillée.
- **Pourquoi pas plus d'axes** (cuisine, régime, tags libres) : risque d'incohérences pour peu de gain — l'utilisateur sait déjà végétaliser, fusionne souvent les cuisines, et redoute la dérive sémantique des tags libres.
- **Schéma DB** : valeurs ASCII (`to_test` / `validated`) pour éviter les pièges encoding/comparaison ; mapping vers labels FR ("À tester" / "Validée") fait dans l'UI uniquement.
- **Endpoint** : `PATCH /recipes/:id` accepte `{ status, meal_type }` partiel. Toggle status dans la fiche utilise un optimistic update React Query.

### Import web V1.4 : JSON-LD-first, pas de fallback

- **Détection** : `detectPlatform(url)` renvoie maintenant `'web'` pour toute URL http(s) qui n'est ni YouTube ni Instagram. Plus de white-list de domaines — le pipeline tente le scraping et remonte une erreur claire si ça ne passe pas.
- **Stratégie** : aller chercher la balise `<script type="application/ld+json">` qui contient un noeud `@type: "Recipe"` (schema.org). 90%+ des gros sites de recettes français l'exposent (Marmiton, Cuisine AZ, 750g, Cuisine Actuelle, etc.). Mapping direct des champs : `name`, `recipeIngredient`, `recipeInstructions` (avec `HowToStep` / `HowToSection`), `prepTime` / `cookTime` (ISO 8601), `recipeYield`, `image`.
- **Pourquoi pas de fallback HTML/LLM** : décision V1 pour rester simple — si pas de JSON-LD, on remonte une erreur explicite à l'utilisateur ("aucune donnée structurée trouvée"). On verra plus tard si le besoin de fallback se confirme.
- **Pourquoi quand même Claude** : `recipeIngredient` schema.org est une liste de strings brutes ("200 g de farine", "Pour la pâte", "2 œufs"). Sans LLM, on n'a ni `canonical_name` (le catalogue normalisé V1.2 ne marche plus) ni détection des titres de section, ni `meal_type`. Un appel Claude court avec un system prompt dédié (`extractRecipeFromJsonLd`) gère la normalisation. Le titre, les étapes et les durées sont passés tels quels — Claude est instruit de les recopier sans inventer.
- **Coût** : ordre de grandeur identique à un import vidéo (~$0.002 par recette web pour Sonnet 4.6), donc 0 transcription Whisper → moins cher qu'un import vidéo.
- **`raw_transcript`** : la colonne sert maintenant aussi à stocker le JSON-LD source sérialisé pour les imports web (utile si on améliore le prompt Claude plus tard). À ne pas renommer pour ne pas casser les requêtes — sémantiquement c'est devenu `raw_content`.
- **User-Agent** : envoi d'un UA Chrome desktop pour ne pas se faire jeter en 403 par certains sites.
- **Thumbnail** : extraite depuis `image` du JSON-LD (string, array, ou `ImageObject`) puis fallback `<meta property="og:image">`. Upload Supabase Storage identique au pipeline vidéo (`uploadThumbnailFromUrl`).
- **Schema DB** : `source_platform` accepte maintenant `'web'` en plus de `'youtube'` / `'instagram'`. ALTER idempotent dans `schema.sql` à ré-exécuter.

### Notes utilisateur à l'import V1.5

- **Quoi** : un champ texte libre optionnel à côté de l'URL dans l'écran d'import. S'il est rempli, il est transmis à Claude (vidéo OU JSON-LD) sous la forme d'un bloc "Notes utilisateur (à appliquer en priorité)" en fin de message.
- **Pourquoi un seul champ** : couvre 4 cas en un seul mécanisme — (1) recette dans un commentaire épinglé que Whisper ne récupère pas, (2) adaptations diététiques ("version vegan", "sans gluten"), (3) exclusions ("ignore le glaçage", "sans oignons"), (4) précisions ("4 personnes", "prep 15 min"). Plus simple que de scraper les commentaires côté serveur, plus général aussi.
- **Garde-fou prompt** : règle ajoutée aux deux system prompts — "applique fidèlement les notes mais N'INVENTE PAS de quantité ou d'étape qui n'est ni dans la source ni dans les notes". Le tool schema `save_recipe` reste inchangé.
- **Capé à 2000 caractères côté serveur** (`routes/import.js`) pour limiter le bruit dans le prompt. Si vide / absent, aucun bloc n'est ajouté au message — le cache prompt système reste hit.
- **Body de `/import-recipe`** : `{ url, notes? }`. L'app envoie `notes` uniquement quand l'utilisateur a rempli le champ (`undefined` sinon).

### Reprise d'un import après une coupure (2026-12-31)

- **Problème** : changer d'appli ou verrouiller l'écran coupe la requête. L'app affichait « Échec de l'import » alors que le serveur continuait, et une relance créait un doublon (le verrou par lien était libéré à la fermeture de la connexion).
- **Serveur** (`routes/import.js`) : le verrou par lien tient jusqu'à la fin réelle de l'import. Chaque import porte un `importId` créé par l'app ; une demande avec un `importId` connu reçoit le résultat du premier import (gardé 2 h en mémoire), avec ou sans notes.
- **App** (`lib/pendingImport.ts`) : l'import en cours est mémorisé (localStorage sur le web). Au retour au premier plan ou après une erreur réseau, l'app renvoie la même demande ; après un rechargement (moins d'1 h), l'accueil rouvre l'écran d'import. Seule une vraie réponse d'erreur du serveur, ou ~1 min sans réseau au premier plan, affiche un échec.
- **Limite** : si le serveur redémarre, l'`importId` est oublié et l'import repart de zéro (doublon possible seulement avec des notes, si la recette venait d'être enregistrée).

### Auto-évaluation de fidélité à l'import V1.5

- **Quoi** : Claude renvoie à chaque import `fidelity` (`high` | `medium` | `low`) + `fidelity_comment` (1-2 phrases en français) qui décrit ce qu'il a inféré ou complété.
- **Pourquoi catégoriel et pas /10** : les LLMs s'auto-notent toujours 8-9/10 et le score n'est pas calibré entre runs. 3 niveaux discrets + un commentaire texte sont plus actionnables (le commentaire est l'info qui compte vraiment).
- **Pas persisté en DB** : volontairement éphémère. Renvoyé dans `ImportResponse.recipe`, passé via query params à `/recipe/[id]`, affiché en bandeau dismissable en haut de la fiche. Disparaît au prochain refresh ou si on arrive depuis la liste — pas de bruit visuel à long terme.
- **Garde-fou prompt** : "un commentaire utile vaut mieux qu'un score flatteur, c'est cet avis qui sera affiché à l'utilisateur". Les deux champs sont `required` dans le tool schema pour forcer Claude à les remplir.
- **UI** : 3 styles (vert = `high`, rouille = `medium`, rouge = `low`), border-left + fond teinté, ✕ pour fermer.

### Import sans audio : repli sur la description

- **Déclencheur** : un Reel Instagram (`/p/Db8uK-spNK9/`) dont l'audio n'apportait rien renvoyait « Aucune piste audio dans le média téléchargé » — import refusé, alors que la légende contenait la recette.
- **Quoi** : `downloadAudio()` ne throw plus sur l'absence d'audio. Elle renvoie `{ audioFiles: [], noAudio: true, metadata }` ; `routes/import.js` saute Whisper et appelle `extractRecipe(null, metadata, notes)`, qui accepte désormais une source unique (transcription **ou** description ≥ 20 caractères).
- **On épuise l'audio avant de l'abandonner** : `extractAudioAnyFormat()` essaie les formats candidats un par un (format_id explicite, du plus léger au plus lourd), en deux passes espacées de 2 s. C'est **ffprobe** qui tranche à chaque fois, pas yt-dlp. Cf. bug #5 pour le détail et pour la raison de fond : un téléchargement raté n'est pas une preuve d'absence d'audio.
- **`silent` vs `failed`** : `noAudio` n'est posé qu'après avoir téléchargé et vérifié TOUS les candidats sans y trouver de piste audio. Un seul candidat non vérifiable → erreur remontée, pas d'import dégradé.
- **Posts photo / carrousel** : détectés en amont, sur les métadonnées — soit `pickAudioCandidates()` ne trouve aucun format (carrousel d'images : import sur la légende), soit l'appel `dumpSingleJson` lui-même échoue sur « There is no video in this post » (photo seule : rien à importer, message dédié).
- **Consigne dans le message utilisateur, pas dans le prompt système** : le bloc « Transcription parlée : aucune… » est ajouté côté message pour que le prompt système reste identique d'un import à l'autre (cache hit préservé).
- **Étapes vides plutôt que déduites** : la consigne interdit d'inventer un ingrédient, une quantité **ou une étape**. Une légende qui ne décrit aucune préparation donne donc légitimement `steps: []`, et Claude le dit dans `fidelity_comment` (affiché en bandeau ; un import description-only sort logiquement en `medium`/`low`). Corollaire côté code : `isRecipe` n'exige des étapes que s'il y a une transcription (`stepsRequired = hasTranscript`) — sinon le 422 ferait perdre la liste d'ingrédients, qui est justement ce qu'on pouvait sauver.
- **Garde-fou** : si le média n'a ni audio ni description ni titre, on échoue avant l'appel Claude (message dédié). Et si Claude ne trouve pas de recette dans la description, le 422 propose d'utiliser les notes utilisateur.

### Thème : ivoire chaud + accent rouille
Couleurs définies dans `app/lib/theme.ts`. Volontairement pas le défaut "cream + serif italics" qui sort de tous les modèles génératifs — palette de cuisine méditerranéenne, sobre et lisible.

---

## Variables d'environnement

### Backend (`server/.env`)
| Variable | Source |
|----------|--------|
| `ANTHROPIC_API_KEY` | console.anthropic.com → Plans & Billing (recharger pour utiliser l'API) |
| `OPENAI_API_KEY` | platform.openai.com → API Keys |
| `SUPABASE_URL` | supabase.com → Project Settings → API |
| `SUPABASE_SERVICE_KEY` | Idem (clé `service_role`) |
| `PORT` | Railway l'injecte, défaut 3000 en local |

### App (`app/.env`)
| Variable | Valeur |
|----------|--------|
| `EXPO_PUBLIC_API_URL` | `http://localhost:3000` (web), `http://192.168.x.x:3000` (iPhone), `https://....up.railway.app` (prod) |

---

## Endpoints backend

| Méthode | Route | Réponse |
|---------|-------|---------|
| `GET` | `/health` | `{ status, model, whisper, supabase_enabled }` |
| `POST` | `/import-recipe` | `{ recipe, saved_id }` — body `{ url, notes?, importId? }` |
| `GET` | `/recipes` | `{ recipes: [...] }` — liste antéchronologique |
| `GET` | `/recipes/:id` | `{ recipe }` — recette complète + ingredients/steps + recipe_ingredients (joint) |
| `PATCH` | `/recipes/:id` | `{ recipe }` — body `{ status?, meal_type? }` (partiel) |
| `DELETE` | `/recipes/:id` | `{ ok: true }` |
| `GET` | `/ingredients` | `{ ingredients: [{ id, canonical_name, display_name, recipe_count }] }` — query param optionnel `?q=` pour filtrer (ILIKE) |
| `GET` | `/ingredients/:id` | `{ ingredient, recipes }` — détail + recettes liées |

---

## Coûts mesurés

Sur la première vidéo testée (Short YouTube, ~1 min, 1160 Ko d'audio compressé) :
- Whisper : ~$0.006
- Claude (3000 input, 500 output) : ~$0.017
- **Total : ~$0.023 par import**

Avec 5$ chargés sur chaque API : ~290 imports avant de devoir recharger. À 2 imports/semaine, ça tient ~3 ans sur ce solde initial.

---

## Roadmap

- [x] Structure projet + documentation
- [x] Backend Express + healthcheck
- [x] Pipeline yt-dlp + ffmpeg + chunking
- [x] Whisper transcription (avec retry et fetch natif)
- [x] Claude tool use + prompt caching
- [x] Endpoint POST /import-recipe orchestré
- [x] Test bout-en-bout sur YouTube ✅
- [x] Schéma Supabase + persistance
- [x] Endpoints GET/DELETE /recipes
- [x] App Expo (3 écrans + thème + API client)
- [x] Tester l'app sur Android via Expo Go
- [x] Déploiement backend Railway
- [x] Pointer l'app prod sur l'URL Railway
- [x] App responsive desktop (maxWidth centré)
- [x] Build APK Android standalone via EAS (preview profile)
- [x] Déploiement web Railway (2e service depuis app/)
- [x] Stockage des miniatures dans Supabase Storage (vs CDN direct)
- [x] Catégorisation V1.1 : `meal_type` auto à l'import + `status` manuel (à tester / validée)
- [x] Catalogue ingrédients V1.2 : tables normalisées, recherche, page dédiée, ingrédients tappables sur la fiche recette
- [x] Auth Instagram via cookies depuis Supabase Storage (compte dédié, rotation manuelle via dashboard)
- [x] Auth YouTube via cookies (optionnel) — même mécanisme, contourne le bot check sur IP Railway
- [x] Filtres / tri / recherche sur la liste de recettes (V1.3)
- [x] Import depuis pages web via JSON-LD schema.org/Recipe (V1.4)
- [x] Notes utilisateur à l'import : champ texte libre transmis à Claude (V1.5)
- [ ] Tester l'import sur une URL Instagram réelle
- [ ] (Plus tard) Auth Supabase magic link, multi-user
- [ ] (Plus tard) Collections, partage entre devices
- [ ] (Plus tard) Custom domain pour l'app web (gjize.app ?)

---

## Notes pour la suite

- **Re-extraction** : le `raw_transcript` est conservé en DB, donc si on améliore le prompt Claude, on peut re-extraire toutes les recettes existantes sans repayer Whisper.
- **Déduplication URL** : si la même URL est importée 2× (par soi-même ou un autre user), on pourrait servir directement l'extraction existante. À ajouter quand on aura l'auth.
- **Mode hors-ligne** : à l'avenir on pourrait cacher les recettes localement avec `expo-sqlite` pour qu'elles soient consultables sans connexion. Pas une priorité V1.
- **Image hero** : la miniature est désormais re-uploadée dans Supabase Storage (bucket public `thumbnails`) pendant l'import. Le pointage direct vers le CDN YouTube/Instagram était fragile — Instagram signe ses URLs avec une expiration de quelques heures, et `maxresdefault.jpg` YouTube renvoie parfois 404. Cache CDN Supabase 7j, fallback sur l'URL d'origine si l'upload échoue.
  - Helper : `uploadThumbnailFromUrl()` dans `db/supabase.js`.
  - Migration des recettes existantes : `node server/scripts/migrate-thumbnails.js` (script idempotent).

---

## Valeurs nutritionnelles (V2.4)

**Source** : table CIQUAL 2025 de l'ANSES (https://doi.org/10.57745/RDMHWY, licence Etalab 2.0), convertie en `server/data/ciqual.json` (3 484 aliments, ~700 Ko) par `node scripts/build-ciqual.js <Table Ciqual 2025_FR….xlsx>`. À relancer à chaque nouvelle version de la table.

**Calcul** (`server/src/pipeline/nutrition.js`) :
1. Présélection locale de 15 aliments CIQUAL par ligne d'ingrédient (recouvrement de mots, synonymes de cuisine, malus plats composés/préemballés).
2. Claude **Haiku 5.5** (`config.anthropicNutritionModel`, réflexion coupée) choisit l'aliment et convertit la ligne en grammes ; il estime aussi les portions si la recette ne les donne pas. Le code retenu est mémorisé dans `ingredients.ciqual_code` et reproposé en tête pour les recettes suivantes.
3. Calcul déterministe : somme pondérée → kcal et protéines par portion, valeurs pour 100 g, Nutri-Score 2023 (`nutriscore.js`, seuils de l'implémentation Open Food Facts ; algorithme « boissons » pour `meal_type = boisson`). Fruits/légumes/légumineuses = sous-groupes CIQUAL 0201, 0203, 0204.

**Limites assumées** (affichées « estimation » dans l'app) : poids crus sans perte d'eau à la cuisson, quantités « à goût » estimées. Pas de Nutri-Score si moins de 70 % du poids est rattaché à CIQUAL.

**Déclenchement** : à l'import (best-effort, n'empêche pas l'import), `POST /recipes/:id/nutrition` (bouton « Calculer » / « Recalculer » de la fiche), et `node scripts/backfill-nutrition.js [--all] [--dry-run] [--limit=N]` pour l'existant.

---

## Coûts Claude

- **Tous les appels passent par `server/src/lib/claude.js` → `createMessage(label, params)`**, qui logge chaque appel : tokens (entrée, sortie, cache lu/écrit) et coût estimé, plus le total depuis le démarrage du process. Exemple : `[claude] nutrition      claude-haiku-5-5  in 3 500 · out 900 · cache r 0 w 0  ≈ 0,0008 $ (total 0,0123 $)`. Grille de prix en dur dans ce fichier (`PRICES`) : à mettre à jour si on change de modèle.
- **Modèles** : Sonnet 4.6 pour l'import et les classements (`config.anthropicModel`), Haiku 5.5 pour le rattachement CIQUAL (`config.anthropicNutritionModel`).
- **Scripts de rattrapage** (`backfill-*`, `migrate-ingredients`) : avant le premier appel, ils annoncent le nombre d'appels et le coût estimé et demandent « Continuer ? (o/N) » (`scripts/lib/confirm.js`). `--yes` saute la question (obligatoire hors terminal interactif). Ils affichent le coût réel à la fin. Attention : `--dry-run` n'écrit rien en base mais **les appels à Claude sont facturés**.
- Ordres de grandeur estimés : import ≈ quelques centimes, nutrition ≈ 0,15 centime par recette, tags ≈ 1,4 centime, temps ≈ 1,1 centime, portions ≈ 0,5 centime.
- Plafond de dépense mensuel et alertes : à régler dans la console Anthropic (Limits / Billing).
