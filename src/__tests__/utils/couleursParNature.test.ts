// ── Couleurs des séries « Par nature » (page Patrimoine, v2.4) ─────────────
//
// Deux séries jamais de la même couleur ; une nature garde sa couleur
// d'avant ; jamais la couleur du Total.

import { describe, it, expect } from "vitest";
import { couleursParNature } from "@/utils/couleursParNature";
import { couleurStable, TYPE_COLORS } from "@/config/colors";
import { CATEGORIES_EPARGNE } from "@/config/categoriesEpargne";
import { ORDRE_PAR_NATURE } from "@/calculs/calculPatrimoine";
import { COULEUR_TOTAL } from "@/hooks/useCouleurs";

const distinctes = (m: Map<string, string>) => new Set([...m.values()].map((c) => c.toLowerCase())).size === m.size;

describe("couleursParNature", () => {
  it("sans catégorie : chaque nature garde sa couleur d'avant (repli stable)", () => {
    const m = couleursParNature(["Epargne", "Liquidité", "Immobilier"], [COULEUR_TOTAL]);
    for (const n of ["Epargne", "Liquidité", "Immobilier"]) expect(m.get(n)).toBe(couleurStable(n, TYPE_COLORS));
    expect(distinctes(m)).toBe(true);
  });

  it("contre-épreuve : le repli stable seul donne la même couleur à plusieurs catégories", () => {
    const stables = CATEGORIES_EPARGNE.map((c) => couleurStable(c, TYPE_COLORS));
    expect(new Set(stables).size).toBeLessThan(stables.length);
  });

  it("toutes les séries possibles : 8 couleurs différentes, aucune celle du Total", () => {
    const m = couleursParNature(ORDRE_PAR_NATURE, [COULEUR_TOTAL]);
    expect(m.size).toBe(8);
    expect(distinctes(m)).toBe(true);
    expect([...m.values()].map((c) => c.toLowerCase())).not.toContain(COULEUR_TOTAL.toLowerCase());
  });

  it("une nature garde sa couleur, avec ou sans catégories à côté", () => {
    const sans = couleursParNature(["Epargne", "Liquidité", "Immobilier"], [COULEUR_TOTAL]);
    const avec = couleursParNature([...CATEGORIES_EPARGNE, "Liquidité", "Immobilier"], [COULEUR_TOTAL]);
    expect(avec.get("Liquidité")).toBe(sans.get("Liquidité"));
    expect(avec.get("Immobilier")).toBe(sans.get("Immobilier"));
    expect(distinctes(avec)).toBe(true);
  });

  it("même liste → mêmes couleurs (rien d'aléatoire)", () => {
    expect([...couleursParNature(ORDRE_PAR_NATURE, [COULEUR_TOTAL])])
      .toEqual([...couleursParNature(ORDRE_PAR_NATURE, [COULEUR_TOTAL])]);
  });

  it("une couleur interdite n'est jamais donnée, majuscules ou non", () => {
    const stable = couleurStable("Liquidité", TYPE_COLORS);
    const m = couleursParNature(["Liquidité", "PER"], [stable.toUpperCase()]);
    expect(m.get("Liquidité")!.toLowerCase()).not.toBe(stable.toLowerCase());
    expect(distinctes(m)).toBe(true);
  });
});
