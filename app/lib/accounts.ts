import type { RecipeSummary } from './api';

export type AccountPlatform = 'instagram' | 'youtube' | 'web';

/** Compte à l'origine d'une recette : profil Instagram, chaîne YouTube ou site web. */
export type Account = {
  key: string; // « instagram:armand_hasanpapaj » — unique, sert au filtre
  name: string;
  platform: AccountPlatform;
  url: string | null;
  avatarUrl: string | null; // photo de profil (YouTube, Instagram pro), sinon initiale
  recipeCount: number;
};

export const PLATFORM_LABEL: Record<AccountPlatform, string> = {
  instagram: 'Instagram',
  youtube: 'YouTube',
  web: 'Site web',
};

/** Nom de domaine lisible d'une page web (« marmiton.org »). */
export function hostOf(url: string): { host: string; origin: string } | null {
  try {
    const u = new URL(url);
    return { host: u.hostname.replace(/^www\./, ''), origin: u.origin };
  } catch {
    return null;
  }
}

/** Compte d'une recette, ou null si l'auteur est inconnu. Les pages web comptent par site. */
export function accountOf(
  r: Pick<RecipeSummary, 'source_platform' | 'source_url' | 'source_author' | 'source_author_url' | 'source_author_avatar_url'>,
) {
  if (r.source_platform === 'web') {
    const site = hostOf(r.source_url);
    return site
      ? { key: `web:${site.host}`, name: site.host, platform: 'web' as const, url: site.origin, avatarUrl: null }
      : null;
  }
  if (!r.source_author) return null;
  return {
    key: `${r.source_platform}:${r.source_author.toLowerCase()}`,
    name: r.source_author,
    platform: r.source_platform,
    url: r.source_author_url ?? null,
    avatarUrl: r.source_author_avatar_url ?? null,
  };
}

/** Tous les comptes présents, du plus fourni au moins fourni (puis par ordre alphabétique). */
export function listAccounts(recipes: RecipeSummary[]): Account[] {
  const byKey = new Map<string, Account>();
  for (const r of recipes) {
    const a = accountOf(r);
    if (!a) continue;
    const existing = byKey.get(a.key);
    if (existing) {
      existing.recipeCount++;
      existing.avatarUrl ??= a.avatarUrl;
    }
    else byKey.set(a.key, { ...a, recipeCount: 1 });
  }
  return [...byKey.values()].sort(
    (a, b) => b.recipeCount - a.recipeCount || a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' }),
  );
}
