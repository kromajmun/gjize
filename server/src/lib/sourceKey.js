/**
 * Clé stable d'un lien source, pour reconnaître une recette déjà importée
 * malgré les variantes d'un même lien :
 *  - Instagram : /reel/, /reels/, /p/, /tv/ + paramètres de partage (igsh, dmpr…)
 *  - YouTube   : watch?v=, youtu.be/, /shorts/, /embed/, paramètres t=, si=…
 *  - Web       : domaine sans www + chemin, sans paramètres ni slash final.
 * Renvoie aussi `needle`, un fragment court à chercher en base (ilike).
 */
export function sourceKey(rawUrl) {
  let u;
  try {
    u = new URL(String(rawUrl).trim());
  } catch {
    return null;
  }
  const host = u.hostname.toLowerCase().replace(/^(www|m)\./, '');

  if (host.endsWith('instagram.com')) {
    const m = u.pathname.match(/\/(?:reels?|p|tv)\/([\w-]+)/i);
    if (m) return { key: `instagram:${m[1]}`, needle: m[1] };
  }

  if (host === 'youtu.be' || host.endsWith('youtube.com')) {
    const id =
      (host === 'youtu.be' ? u.pathname.slice(1).split('/')[0] : null) ||
      u.searchParams.get('v') ||
      u.pathname.match(/\/(?:shorts|embed|live)\/([\w-]{6,})/i)?.[1];
    if (id) return { key: `youtube:${id}`, needle: id };
  }

  const pathname = u.pathname.replace(/\/+$/, '').toLowerCase();
  return { key: `web:${host}${pathname}`, needle: `${host}${pathname}`.slice(-60) };
}
