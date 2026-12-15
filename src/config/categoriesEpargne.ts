// v2.4 — les catégories d'un compte d'épargne (colonne facultative
// « Catégorie » de la feuille `Patrimoine`, format §4 bis).
//
// Ici, et non dans le lecteur : la page et le jeu mémorisé s'en servent, et
// le lecteur (qui charge la bibliothèque Excel) ne tourne que dans le worker.

/** Ce que contient un compte d'épargne. « Autre épargne » = pas de catégorie. */
export type CategorieEpargne =
  | "PER" | "Assurance vie" | "Bourse (CTO, PEA)" | "Livret d'épargne" | "Autre épargne";

/** Les catégories, dans l'ordre d'affichage. */
export const CATEGORIES_EPARGNE: readonly CategorieEpargne[] = [
  "PER", "Assurance vie", "Bourse (CTO, PEA)", "Livret d'épargne", "Autre épargne",
];

/** Catégorie d'un compte d'épargne sans catégorie lisible. */
export const CATEGORIE_PAR_DEFAUT: CategorieEpargne = "Autre épargne";
