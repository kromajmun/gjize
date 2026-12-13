-- Schéma Gjize — à coller dans Supabase → SQL Editor → New query → Run
-- Idempotent : peut être ré-exécuté sans casser l'existant.

create extension if not exists "pgcrypto";

create table if not exists recipes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  source_url text not null,
  source_platform text check (source_platform in ('youtube', 'instagram', 'web')),
  title text not null,
  servings integer,
  prep_time_minutes integer,
  cook_time_minutes integer,
  ingredients jsonb not null,
  steps jsonb not null,
  thumbnail_url text,
  raw_transcript text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists recipes_user_idx on recipes(user_id, created_at desc);

-- V1.3 : ajout de 'web' à source_platform (import de pages web via JSON-LD).
-- ALTER idempotent pour mettre à jour la contrainte sur les bases existantes.
alter table recipes
  drop constraint if exists recipes_source_platform_check;
alter table recipes
  add constraint recipes_source_platform_check
  check (source_platform in ('youtube', 'instagram', 'web'));

-- Catégorisation V1.1 : type de plat (auto à l'import) + statut (manuel).
-- V1.4 : statuts étendus — to_test (À tester), planned (Planifiée),
-- validated (Validée), rejected (Non validée).
-- ALTER idempotent pour pouvoir ré-exécuter ce fichier sur une base existante.
alter table recipes add column if not exists meal_type text;
alter table recipes add column if not exists status text;

alter table recipes
  drop constraint if exists recipes_meal_type_check;
alter table recipes
  add constraint recipes_meal_type_check
  check (meal_type in ('plat', 'dessert', 'sauce', 'boisson'));

alter table recipes
  drop constraint if exists recipes_status_check;
alter table recipes
  add constraint recipes_status_check
  check (status in ('to_test', 'planned', 'validated', 'rejected'));

alter table recipes alter column meal_type set default 'plat';
alter table recipes alter column status set default 'to_test';

update recipes set meal_type = 'plat' where meal_type is null;
update recipes set status = 'to_test' where status is null;

alter table recipes alter column meal_type set not null;
alter table recipes alter column status set not null;

create index if not exists recipes_meal_type_idx on recipes(meal_type);
create index if not exists recipes_status_idx on recipes(status);

-- ----------------------------------------------------------------------------
-- V1.2 — Ingrédients normalisés.
-- "ingredients" = catalogue déduplé (canonical_name unique).
-- "recipe_ingredients" = relation N-N avec quantité/unité spécifiques à la recette.
-- Le champ jsonb recipes.ingredients est conservé comme source d'affichage de la
-- fiche (pas de jointure pour l'écran détail) ; les nouvelles tables servent à
-- l'agrégation (page liste + recherche par ingrédient).
-- ----------------------------------------------------------------------------

create table if not exists ingredients (
  id uuid primary key default gen_random_uuid(),
  canonical_name text not null unique,
  display_name text not null,
  created_at timestamptz not null default now()
);

create index if not exists ingredients_canonical_name_idx on ingredients(canonical_name);

create table if not exists recipe_ingredients (
  id uuid primary key default gen_random_uuid(),
  recipe_id uuid not null references recipes(id) on delete cascade,
  ingredient_id uuid not null references ingredients(id) on delete cascade,
  raw_name text,
  quantity numeric,
  unit text,
  position integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists recipe_ingredients_recipe_idx on recipe_ingredients(recipe_id);
create index if not exists recipe_ingredients_ingredient_idx on recipe_ingredients(ingredient_id);

alter table ingredients enable row level security;
alter table recipe_ingredients enable row level security;

drop policy if exists "ingredients readable by all" on ingredients;
create policy "ingredients readable by all" on ingredients
  for select using (true);

drop policy if exists "users see own recipe_ingredients" on recipe_ingredients;
create policy "users see own recipe_ingredients" on recipe_ingredients
  for all using (
    exists (select 1 from recipes r where r.id = recipe_id and (r.user_id is null or r.user_id = auth.uid()))
  );

create table if not exists collections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now()
);

create table if not exists recipe_collections (
  recipe_id uuid references recipes(id) on delete cascade,
  collection_id uuid references collections(id) on delete cascade,
  primary key (recipe_id, collection_id)
);

-- Row-Level Security : un user ne voit que ses propres recettes/collections.
-- Le serveur Railway utilise la service_role key qui bypasse RLS, c'est OK.

alter table recipes enable row level security;
alter table collections enable row level security;
alter table recipe_collections enable row level security;

drop policy if exists "users see own recipes" on recipes;
create policy "users see own recipes" on recipes
  for all using (auth.uid() = user_id);

drop policy if exists "users see own collections" on collections;
create policy "users see own collections" on collections
  for all using (auth.uid() = user_id);

drop policy if exists "users see own recipe_collections" on recipe_collections;
create policy "users see own recipe_collections" on recipe_collections
  for all using (
    exists (select 1 from recipes r where r.id = recipe_id and r.user_id = auth.uid())
  );

-- ----------------------------------------------------------------------------
-- Storage : bucket public pour les miniatures de recettes.
-- Le serveur Railway téléchargera les thumbnails depuis YouTube/Instagram et
-- les ré-uploadera ici → URLs stables et permanentes (Instagram expire sinon).
-- ----------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'thumbnails',
  'thumbnails',
  true,
  5242880, -- 5 Mo, large pour des miniatures
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Lecture publique (le bucket public le permet déjà, mais on est explicite).
drop policy if exists "public read thumbnails" on storage.objects;
create policy "public read thumbnails" on storage.objects
  for select using (bucket_id = 'thumbnails');

-- ----------------------------------------------------------------------------
-- Storage : bucket privé pour les "secrets" applicatifs (cookies yt-dlp etc.).
-- Accès uniquement via la service_role key (= le serveur Railway).
-- Aucune policy d'accès public, jamais.
-- ----------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'secrets',
  'secrets',
  false,
  1048576, -- 1 Mo, largement suffisant pour un cookies.txt
  array['text/plain']
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- ----------------------------------------------------------------------------
-- V2.0 — Planning des repas (calendrier).
-- Une ligne = une recette prévue un jour donné, au midi ou au soir.
-- Plusieurs recettes possibles sur le même créneau (plat + dessert…).
-- ----------------------------------------------------------------------------

create table if not exists meal_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  recipe_id uuid not null references recipes(id) on delete cascade,
  planned_date date not null,
  slot text not null default 'soir' check (slot in ('midi', 'soir')),
  created_at timestamptz not null default now()
);

create index if not exists meal_plans_date_idx on meal_plans(planned_date);

alter table meal_plans enable row level security;

drop policy if exists "users see own meal_plans" on meal_plans;
create policy "users see own meal_plans" on meal_plans
  for all using (user_id is null or auth.uid() = user_id);

-- ----------------------------------------------------------------------------
-- V2.1 — Critères de recherche : saisons, régimes, profil nutritionnel.
-- Déduits par Claude à l'import (et rattrapés par scripts/backfill-tags.js),
-- modifiables à la main depuis la fiche. NULL = pas encore classée.
--   seasons   : sous-ensemble de printemps / ete / automne / hiver
--               (les 4 = toute l'année)
--   diets     : sous-ensemble de vegetarien / vegan / sans_gluten / sans_lactose
--   nutrition : healthy | equilibre | gourmand
-- ----------------------------------------------------------------------------

alter table recipes add column if not exists seasons text[];
alter table recipes add column if not exists diets text[];
alter table recipes add column if not exists nutrition text;

alter table recipes drop constraint if exists recipes_seasons_check;
alter table recipes add constraint recipes_seasons_check
  check (seasons <@ array['printemps', 'ete', 'automne', 'hiver']::text[]);

alter table recipes drop constraint if exists recipes_diets_check;
alter table recipes add constraint recipes_diets_check
  check (diets <@ array['vegetarien', 'vegan', 'sans_gluten', 'sans_lactose']::text[]);

alter table recipes drop constraint if exists recipes_nutrition_check;
alter table recipes add constraint recipes_nutrition_check
  check (nutrition in ('healthy', 'equilibre', 'gourmand'));

-- ----------------------------------------------------------------------------
-- V2.2 — Favoris : un simple drapeau sur la recette, basculé depuis la fiche
-- ou la carte, et filtrable dans l'onglet Recettes.
-- ----------------------------------------------------------------------------

alter table recipes add column if not exists is_favorite boolean not null default false;

create index if not exists recipes_is_favorite_idx on recipes(is_favorite) where is_favorite;

-- ----------------------------------------------------------------------------
-- V2.3 — Commentaires sur une recette : notes libres ajoutées depuis la fiche
-- (« moins de sucre la prochaine fois », « 25 min suffisent »…).
-- ----------------------------------------------------------------------------

create table if not exists recipe_comments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  recipe_id uuid not null references recipes(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);

create index if not exists recipe_comments_recipe_idx on recipe_comments(recipe_id, created_at);

alter table recipe_comments enable row level security;

drop policy if exists "users see own recipe_comments" on recipe_comments;
create policy "users see own recipe_comments" on recipe_comments
  for all using (user_id is null or auth.uid() = user_id);

-- ----------------------------------------------------------------------------
-- V2.4 — Temps de repos + temps estimés.
--   rest_time_minutes : attente passive (frigo, levée, marinade, infusion,
--                       refroidissement) ; 0 = aucune. NULL = jamais analysé.
--   times_estimated   : vrai si la préparation ou la cuisson a été estimée par
--                       Claude faute d'être donnée par la source.
-- Remplis à l'import et rattrapés par scripts/backfill-times.js.
-- ----------------------------------------------------------------------------

alter table recipes add column if not exists rest_time_minutes integer;
alter table recipes add column if not exists times_estimated boolean not null default false;

-- ----------------------------------------------------------------------------
-- V2.4 — Valeurs nutritionnelles estimées (table CIQUAL de l'ANSES).
--   recipes.nutrition_facts : calories/protéines par portion, valeurs pour
--     100 g, Nutri-Score 2023, détail par ingrédient. Calculé par le serveur
--     (src/pipeline/nutrition.js) à l'import, rattrapé par
--     scripts/backfill-nutrition.js. NULL = pas encore calculé.
--   ingredients.ciqual_code : aliment CIQUAL retenu pour cet ingrédient,
--     réutilisé d'une recette à l'autre pour rester cohérent.
-- ----------------------------------------------------------------------------

alter table recipes add column if not exists nutrition_facts jsonb;
alter table ingredients add column if not exists ciqual_code text;

-- ----------------------------------------------------------------------------
-- V2.6 — Liste de courses générée depuis le planning.
--   meal_plans.servings           : portions prévues pour ce repas (NULL = celles
--                                   de la recette). Les quantités de la liste
--                                   sont mises à l'échelle en conséquence.
--   meal_plans.shopping_excluded  : repas retiré de la liste de courses
--                                   (« mardi soir je mange dehors »).
--   shopping_items                : état de la liste d'une semaine (lundi =
--                                   week_start) : ingrédients cochés (item_key
--                                   renseigné) et articles ajoutés à la main
--                                   (label renseigné, item_key NULL).
-- La liste elle-même n'est pas stockée : le serveur la recalcule depuis le
-- planning à chaque ouverture (routes/shopping.js).
-- ----------------------------------------------------------------------------

alter table meal_plans add column if not exists servings integer check (servings is null or servings between 1 and 50);
alter table meal_plans add column if not exists shopping_excluded boolean not null default false;

create table if not exists shopping_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  week_start date not null,
  item_key text,
  label text check (label is null or char_length(label) between 1 and 120),
  checked boolean not null default false,
  created_at timestamptz not null default now(),
  check ((item_key is null) <> (label is null))
);

-- Index unique non partiel (les NULL restent distincts) : permet l'upsert
-- `on conflict (week_start, item_key)` des cases cochées.
create unique index if not exists shopping_items_week_key_idx
  on shopping_items(week_start, item_key);
create index if not exists shopping_items_week_idx on shopping_items(week_start);

alter table shopping_items enable row level security;

drop policy if exists "users see own shopping_items" on shopping_items;
create policy "users see own shopping_items" on shopping_items
  for all using (user_id is null or auth.uid() = user_id);

-- ----------------------------------------------------------------------------
-- V2.7 — Auteur de la source (compte Instagram, chaîne YouTube), affiché en
-- petit lien sous la photo de la recette. Renseigné à l'import depuis les
-- métadonnées yt-dlp ; les recettes existantes : scripts/backfill-source-authors.js.
-- ----------------------------------------------------------------------------

alter table recipes add column if not exists source_author text check (source_author is null or char_length(source_author) between 1 and 100);
alter table recipes add column if not exists source_author_url text;

-- ----------------------------------------------------------------------------
-- V2.8 — Photos de profil des comptes sources (modale « Comptes » de la liste).
-- Une ligne par compte vérifié ; avatar_url NULL = pas de photo trouvée
-- (YouTube via yt-dlp ; Instagram via l'API Graph, comptes pros seulement).
-- Rempli à l'import et par scripts/backfill-avatars.js.
-- ----------------------------------------------------------------------------

create table if not exists source_accounts (
  platform text not null check (platform in ('instagram', 'youtube', 'web')),
  handle text not null, -- en minuscules, comme recipes.source_author
  avatar_url text,
  checked_at timestamptz not null default now(),
  primary key (platform, handle)
);

alter table source_accounts enable row level security;

drop policy if exists "source_accounts readable by all" on source_accounts;
create policy "source_accounts readable by all" on source_accounts
  for select using (true);

-- ----------------------------------------------------------------------------
-- V2.7 — Liste de courses : rayon choisi à la main.
--   ingredients.aisle    : rayon imposé pour cet ingrédient (clé de
--                          server/src/catalog/aisles.js), toutes semaines
--                          confondues. NULL = rayon déduit des règles.
--   shopping_items.aisle : rayon d'un article ajouté à la main. NULL = « En plus ».
-- ----------------------------------------------------------------------------

alter table ingredients add column if not exists aisle text;
alter table shopping_items add column if not exists aisle text;
