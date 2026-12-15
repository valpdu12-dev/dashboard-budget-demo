// ── Couleurs des séries « Par nature » de la page Patrimoine ──────────────
//
// v2.4 — l'épargne peut se séparer en catégories (PER, Assurance vie…). Le
// repli stable (`couleurStable`) donnait à plusieurs catégories la même
// couleur : son calcul tombe parfois sur la même case de la palette.
//
// Règle : deux séries affichées ensemble n'ont jamais la même couleur.
//   1. Une nature (Epargne, Liquidité, Immobilier) garde sa couleur stable,
//      comme avant : un fichier sans catégorie s'affiche à l'identique.
//   2. Une catégorie prend, dans l'ordre d'affichage, la première couleur de
//      DONUT_COLORS encore libre.
//   3. Une couleur déjà prise, ou interdite (celle du Total), n'est jamais
//      redonnée.
// Aucune table par nom : la couleur dépend de la liste des séries, pas d'un
// libellé connu du code. La liste des séries est la même, page filtrée ou
// non : une série garde sa couleur quand on clique la légende.

import { couleurStable, DONUT_COLORS, TYPE_COLORS } from "@/config/colors";
import { CATEGORIES_EPARGNE } from "@/config/categoriesEpargne";

/** Toutes les couleurs candidates, sans doublon : DONUT_COLORS d'abord. */
const CANDIDATES: readonly string[] = [...new Set([...DONUT_COLORS, ...TYPE_COLORS])];

const estCategorie = (s: string) => (CATEGORIES_EPARGNE as readonly string[]).includes(s);

/**
 * La couleur de chaque série « Par nature ».
 *
 * @param series les séries, dans l'ordre d'affichage.
 * @param interdites couleurs à ne jamais donner (ex. celle de la courbe Total).
 *
 * Exemple : Assurance vie, Bourse (CTO, PEA), Livret d'épargne, Liquidité →
 * Liquidité garde sa couleur stable ; les trois catégories prennent les trois
 * premières couleurs libres de DONUT_COLORS.
 */
export function couleursParNature(
  series: readonly string[],
  interdites: readonly string[] = [],
): Map<string, string> {
  const prises = new Set(interdites.map((c) => c.toLowerCase()));
  const out = new Map<string, string>();
  const libre = (): string => {
    const c = CANDIDATES.find((x) => !prises.has(x.toLowerCase()));
    // Plus de séries que de couleurs : impossible ici (8 séries au plus).
    return c ?? CANDIDATES[out.size % CANDIDATES.length];
  };
  const donner = (s: string, c: string) => {
    out.set(s, c);
    prises.add(c.toLowerCase());
  };

  // 1. Les natures d'abord : elles gardent leur couleur d'avant.
  for (const s of series) {
    if (estCategorie(s) || out.has(s)) continue;
    const stable = couleurStable(s, TYPE_COLORS);
    donner(s, prises.has(stable.toLowerCase()) ? libre() : stable);
  }
  // 2. Puis les catégories, dans l'ordre d'affichage.
  for (const s of series) {
    if (!estCategorie(s) || out.has(s)) continue;
    donner(s, libre());
  }
  return out;
}
