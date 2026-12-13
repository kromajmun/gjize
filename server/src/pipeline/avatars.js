// Photos de profil des comptes sources, pour la modale « Comptes » de l'app.
//
// - YouTube : yt-dlp lit la page publique de la chaîne et renvoie son avatar.
// - Instagram : API officielle Meta (Instagram Graph API, endpoint « Business
//   Discovery »). Elle ne renvoie que les comptes professionnels (Créateur ou
//   Entreprise), ce qui couvre la plupart des comptes de recettes ; les comptes
//   personnels gardent l'initiale dans l'app. Nécessite INSTAGRAM_GRAPH_TOKEN et
//   INSTAGRAM_BUSINESS_ID (voir server/.env.example) ; sans eux, Instagram est
//   ignoré. On n'utilise jamais les cookies d'import, pour ne pas risquer le
//   blocage du compte.
// Aucun appel payant (l'API Graph est gratuite, limitée à ~200 appels/heure).

import youtubeDlExec from 'youtube-dl-exec';
import { getAccountAvatar, saveAccountAvatar, uploadThumbnailFromUrl } from '../db/supabase.js';

const AVATAR_SIZE = 176; // px : affiché en 46 px, net en ×3

/** URL de l'avatar d'une chaîne YouTube (ou null), en taille réduite. */
export async function fetchYoutubeAvatar(channelUrl) {
  const info = await youtubeDlExec(channelUrl, {
    dumpSingleJson: true,
    flatPlaylist: true,
    playlistItems: '0', // les infos de la chaîne, sans lister ses vidéos
    noWarnings: true,
  });
  const thumbs = info?.thumbnails ?? [];
  const avatar = thumbs.find((t) => t.id === 'avatar_uncropped') ?? thumbs.find((t) => /avatar/.test(t.id ?? ''));
  if (!avatar?.url) return null;
  // Les images yt3.googleusercontent.com se redimensionnent via le suffixe « =s<taille>… ».
  return avatar.url.replace(/=s\d*[^/]*$/, `=s${AVATAR_SIZE}-c-k-c0x00ffffff-no-rj`);
}

export function instagramGraphConfigured() {
  return Boolean(process.env.INSTAGRAM_GRAPH_TOKEN && process.env.INSTAGRAM_BUSINESS_ID);
}

/**
 * URL de la photo d'un compte Instagram professionnel via Business Discovery,
 * ou null si le compte est personnel / introuvable.
 * L'URL renvoyée est signée et expire au bout de quelques jours : à copier aussitôt.
 */
export async function fetchInstagramAvatar(username) {
  const version = process.env.INSTAGRAM_GRAPH_VERSION || 'v23.0';
  const igId = process.env.INSTAGRAM_BUSINESS_ID;
  const params = new URLSearchParams({
    fields: `business_discovery.username(${username}){profile_picture_url}`,
    access_token: process.env.INSTAGRAM_GRAPH_TOKEN,
  });
  const res = await fetch(`https://graph.facebook.com/${version}/${igId}?${params}`);
  const body = await res.json().catch(() => ({}));
  if (res.ok) return body?.business_discovery?.profile_picture_url ?? null;

  const err = body?.error ?? {};
  // 110 / sous-code 2207013 : compte personnel ou pseudo inexistant → pas de photo, définitif.
  if (err.code === 110 || err.error_subcode === 2207013 || /cannot be found|Invalid user id/i.test(err.message ?? '')) {
    return null;
  }
  // 190 = jeton invalide/expiré, 4/17/32/613 = limite d'appels : on réessaiera plus tard.
  // L'erreur remonte sans enregistrer : le compte n'est pas marqué comme vérifié.
  throw new Error(`Graph API ${res.status} (code ${err.code ?? '?'}) : ${err.message ?? 'erreur inconnue'}`);
}

/**
 * Récupère et enregistre la photo d'un compte s'il n'a jamais été vérifié
 * (ou toujours, avec force). Best-effort : ne lève jamais.
 * @returns l'URL stockée, ou null
 */
export async function refreshAccountAvatar({ platform, handle, url }, { force = false } = {}) {
  if (!handle) return null;
  if (platform === 'instagram') {
    // Pseudo Instagram valide seulement (sinon c'est un nom affiché, inutilisable).
    if (!instagramGraphConfigured() || !/^[\w.]{1,30}$/.test(handle)) return null;
  } else if (platform !== 'youtube') {
    return null;
  }
  const key = handle.toLowerCase();
  try {
    if (!force) {
      const existing = await getAccountAvatar(platform, key);
      if (existing) return existing.avatar_url;
    }
    const remote =
      platform === 'youtube'
        ? await fetchYoutubeAvatar(url || `https://www.youtube.com/@${handle}`)
        : await fetchInstagramAvatar(key);
    // Copie dans Supabase Storage : URL stable, sans dépendre d'un CDN (celui
    // d'Instagram signe ses URL et les fait expirer).
    const copied = remote ? await uploadThumbnailFromUrl(`avatar:${platform}:${key}`, remote) : null;
    // Si la copie échoue, l'URL YouTube reste utilisable ; celle d'Instagram expirerait.
    const stored = copied ?? (platform === 'youtube' ? remote : null);
    await saveAccountAvatar(platform, key, stored);
    return stored;
  } catch (err) {
    console.warn(`[avatar] ${platform}:${key} : ${err.message?.split('\n')[0]}`);
    return null;
  }
}
