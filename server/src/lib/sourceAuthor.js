/**
 * Auteur d'une vidéo source (compte Instagram, chaîne YouTube), à partir des
 * métadonnées yt-dlp. Sert au petit lien « @compte » sous la photo d'une recette.
 *
 * - Instagram : `channel` = nom d'utilisateur (`uploader` est le nom affiché,
 *   `uploader_id` un identifiant numérique).
 * - YouTube : `uploader_id` = @handle, `uploader_url` / `channel_url` = la chaîne.
 *
 * @returns {{ name: string, url: string | null } | null}
 */
export function authorFromInfo(platform, info) {
  if (!info) return null;
  if (platform === 'instagram') {
    const handle = typeof info.channel === 'string' ? info.channel.trim() : '';
    if (/^[\w.]{1,30}$/.test(handle)) return { name: handle, url: `https://www.instagram.com/${handle}/` };
    const name = typeof info.uploader === 'string' ? info.uploader.trim() : '';
    return name ? { name, url: null } : null;
  }
  if (platform === 'youtube') {
    const handle = typeof info.uploader_id === 'string' && info.uploader_id.startsWith('@') ? info.uploader_id.slice(1) : '';
    const name = handle || (typeof info.channel === 'string' && info.channel.trim()) || (info.uploader ?? '').trim();
    if (!name) return null;
    const url = info.uploader_url || info.channel_url || (handle ? `https://www.youtube.com/@${handle}` : null);
    return { name, url: typeof url === 'string' && url.startsWith('https://') ? url : null };
  }
  return null;
}
