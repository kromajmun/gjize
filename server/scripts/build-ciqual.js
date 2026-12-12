// Convertit la table CIQUAL (ANSES, format .xlsx) en data/ciqual.json,
// version compacte utilisée par src/pipeline/nutrition.js.
//
// Source : « Table Ciqual 2025_FR_2025_11_03.xlsx »,
//   https://doi.org/10.57745/RDMHWY — licence Etalab 2.0 (Licence Ouverte),
//   © Anses, Table de composition nutritionnelle des aliments Ciqual 2025.
//
// Usage : depuis server/
//   node scripts/build-ciqual.js "/chemin/Table Ciqual 2025_FR_2025_11_03.xlsx" [version]
//
// Lecture du .xlsx sans dépendance : `unzip -p` (présent sur macOS/Linux) +
// parsing minimal du XML de la première feuille.

import { execFileSync } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';

const [, , xlsxPath, version = '2025'] = process.argv;
if (!xlsxPath) {
  console.error('Usage : node scripts/build-ciqual.js <fichier.xlsx> [version]');
  process.exit(1);
}

const readEntry = (entry) =>
  execFileSync('unzip', ['-p', xlsxPath, entry], { maxBuffer: 512 * 1024 * 1024 }).toString('utf8');

const decode = (s) =>
  s
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&amp;/g, '&');

const strings = [...readEntry('xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => decode(m[1]));
const sheet = readEntry('xl/worksheets/sheet1.xml');

const rows = [...sheet.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)].map((m) => {
  const cells = {};
  for (const c of m[1].matchAll(/<c r="([A-Z]+)\d+"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
    const [, col, attrs, body = ''] = c;
    const v = body.match(/<v>([\s\S]*?)<\/v>/);
    let value = v ? v[1] : decode(body);
    if (/t="s"/.test(attrs) && v) value = strings[Number(v[1])];
    cells[col] = value;
  }
  return cells;
});

// Repérage des colonnes par leur intitulé (les retours à la ligne varient).
const header = Object.fromEntries(Object.entries(rows[0]).map(([col, h]) => [col, h.replace(/\s+/g, ' ').trim()]));
const findCol = (test, label) => {
  const col = Object.keys(header).find((c) => test(header[c]));
  if (!col) throw new Error(`Colonne introuvable : ${label}`);
  return col;
};
const COLS = {
  group: findCol((h) => h === 'alim_grp_code', 'alim_grp_code'),
  subgroup: findCol((h) => h === 'alim_ssgrp_code', 'alim_ssgrp_code'),
  code: findCol((h) => h === 'alim_code', 'alim_code'),
  name: findCol((h) => h === 'alim_nom_fr', 'alim_nom_fr'),
  kj: findCol((h) => /^Energie, Règlement UE/.test(h) && /kJ/.test(h), 'énergie kJ (règlement UE)'),
  kcal: findCol((h) => /^Energie, Règlement UE/.test(h) && /kcal/.test(h), 'énergie kcal (règlement UE)'),
  // Énergie de repli (calcul « N x facteur Jones, avec fibres ») quand celle du
  // règlement UE est absente (ex. sirop d'agave).
  kjAlt: findCol((h) => /^Energie, N x facteur Jones, avec fibres/.test(h) && /kJ/.test(h), 'énergie kJ (Jones)'),
  kcalAlt: findCol((h) => /^Energie, N x facteur Jones, avec fibres/.test(h) && /kcal/.test(h), 'énergie kcal (Jones)'),
  protein: findCol((h) => /^Protéines, N x facteur de Jones/.test(h), 'protéines (Jones)'),
  sugars: findCol((h) => /^Sucres \(g/.test(h), 'sucres'),
  sat_fat: findCol((h) => /^AG saturés/.test(h), 'AG saturés'),
  salt: findCol((h) => /^Sel chlorure de sodium/.test(h), 'sel'),
  fiber: findCol((h) => /^Fibres alimentaires/.test(h), 'fibres'),
};

/** "12,5" → 12.5 ; "traces" et "< 0,2" → 0 ; "-" ou vide → null (inconnu). */
function num(raw) {
  const s = String(raw ?? '').trim();
  if (!s || s === '-') return null;
  if (/^traces?$/i.test(s) || s.startsWith('<')) return 0;
  const n = Number(s.replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

// Fruits, légumes, légumineuses au sens du Nutri-Score (hors pommes de terre
// et fruits à coque) : sous-groupes 0201 légumes, 0203 légumineuses, 0204 fruits.
const FVL_SUBGROUPS = new Set(['0201', '0203', '0204']);

const foods = [];
for (const row of rows.slice(1)) {
  const code = String(row[COLS.code] ?? '').trim();
  const name = String(row[COLS.name] ?? '').replace(/\s+/g, ' ').trim();
  if (!code || !name) continue;
  const subgroup = String(row[COLS.subgroup] ?? '').trim();
  foods.push({
    code,
    name,
    group: String(row[COLS.group] ?? '').trim(),
    subgroup,
    fvl: FVL_SUBGROUPS.has(subgroup),
    kcal: num(row[COLS.kcal]) ?? num(row[COLS.kcalAlt]),
    kj: num(row[COLS.kj]) ?? num(row[COLS.kjAlt]),
    protein: num(row[COLS.protein]),
    sugars: num(row[COLS.sugars]),
    sat_fat: num(row[COLS.sat_fat]),
    salt: num(row[COLS.salt]),
    fiber: num(row[COLS.fiber]),
  });
}

mkdirSync(new URL('../data/', import.meta.url), { recursive: true });
const out = new URL('../data/ciqual.json', import.meta.url);
writeFileSync(
  out,
  JSON.stringify({
    version,
    source: 'Anses, Table de composition nutritionnelle des aliments Ciqual — https://doi.org/10.57745/RDMHWY — Licence Etalab 2.0',
    foods,
  }),
);
const missingKcal = foods.filter((f) => f.kcal === null).length;
console.log(`${foods.length} aliments écrits dans data/ciqual.json (${missingKcal} sans énergie).`);
