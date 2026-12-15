// ── Patrimoine, v2.4 : « Par nature » sépare l'épargne en ses catégories ──
//
// Jeu fictif (helpers/patrimoineFictif.ts), catégories ajoutées comme le
// lecteur les pose (sur les relevés d'épargne seulement, « Autre épargne » si
// la case est vide). Septembre 2026 (k = 11), dernier mois complet :
//   Banque A - Livret                 6 100,00  → Livret d'épargne
//   Banque B - Titres + Compte titres 2 550 + 500 = 3 050  → Bourse (CTO, PEA)
//   Assurance-vie Banque C            1 000 + 20 × 6 = 1 120  → Assurance vie
//   Appartement - capital remboursé   3 600,00  → Autre épargne (case vide)
//   Banque A - Courant                1 110,25  → Liquidité
//   Total = 14 980,25.
// Aucun montant réel.

import { describe, it, expect } from "vitest";
import {
  calculerPatrimoine, cleNature, construireGrille, naturesOrdonnees, ORDRE_PAR_NATURE,
  type OptionsPatrimoine,
} from "@/calculs/calculPatrimoine";
import type { CategorieEpargne, ReleveSoldeLu } from "@/services/lectureClasseur";
import { REGLES_DEMO } from "../helpers/parametrageDemo";
import {
  relevesFictifs, LIVRET_A, TITRES_B, COMPTE_TITRES_B, ASSURANCE_VIE_C, APPARTEMENT, COURANT_A,
} from "../helpers/patrimoineFictif";

const R = REGLES_DEMO;
const opts: OptionsPatrimoine = { inclureImmobilier: true, period: "all", transactions: [] };

const CATEGORIES: Record<string, CategorieEpargne> = {
  [LIVRET_A]: "Livret d'épargne",
  [TITRES_B]: "Bourse (CTO, PEA)",
  [COMPTE_TITRES_B]: "Bourse (CTO, PEA)",
  [ASSURANCE_VIE_C]: "Assurance vie",
};

/** Comme le lecteur avec la colonne : chaque relevé d'épargne a une catégorie. */
const avecCategories = (): ReleveSoldeLu[] =>
  relevesFictifs().map((r) =>
    r.nature === "Epargne" ? { ...r, categorie: CATEGORIES[r.compte] ?? "Autre épargne" } : r);

/** Un relevé inventé, pour les petits cas. */
function rel(compte: string, nature: ReleveSoldeLu["nature"], montant: number, categorie?: CategorieEpargne): ReleveSoldeLu {
  return {
    ordre: null, compte, nature, banque: "Banque Z", mk: "2026-09", date: "2026-09-30", montant,
    ...(categorie ? { categorie } : {}),
  };
}

describe("cleNature : la clé d'une série « Par nature »", () => {
  it("épargne avec catégorie → la catégorie ; sans → « Epargne »", () => {
    expect(cleNature({ nature: "Epargne", categorie: "PER" })).toBe("PER");
    expect(cleNature({ nature: "Epargne" })).toBe("Epargne");
  });
  it("une catégorie hors épargne ne compte pas", () => {
    expect(cleNature({ nature: "Liquidité", categorie: "PER" })).toBe("Liquidité");
    expect(cleNature({ nature: "Immobilier", categorie: "Assurance vie" })).toBe("Immobilier");
  });
});

describe("ordre des séries", () => {
  it("ORDRE_PAR_NATURE : les 5 catégories, puis Epargne, Liquidité, Immobilier", () => {
    expect(ORDRE_PAR_NATURE).toEqual([
      "PER", "Assurance vie", "Bourse (CTO, PEA)", "Livret d'épargne", "Autre épargne",
      "Epargne", "Liquidité", "Immobilier",
    ]);
  });

  it("toutes les séries présentes, données dans le désordre → l'ordre demandé", () => {
    const g = construireGrille([
      rel("Maison", "Immobilier", 100),
      rel("Courant", "Liquidité", 10),
      rel("Divers", "Epargne", 5, "Autre épargne"),
      rel("Livret", "Epargne", 20, "Livret d'épargne"),
      rel("PEA", "Epargne", 30, "Bourse (CTO, PEA)"),
      rel("AV", "Epargne", 40, "Assurance vie"),
      rel("Retraite", "Epargne", 50, "PER"),
    ]);
    expect(naturesOrdonnees(g)).toEqual([
      "PER", "Assurance vie", "Bourse (CTO, PEA)", "Livret d'épargne", "Autre épargne",
      "Liquidité", "Immobilier",
    ]);
  });

  it("une épargne sans catégorie au milieu des autres : « Epargne », avant Liquidité", () => {
    const g = construireGrille([rel("Courant", "Liquidité", 10), rel("X", "Epargne", 5), rel("Retraite", "Epargne", 50, "PER")]);
    expect(naturesOrdonnees(g)).toEqual(["PER", "Epargne", "Liquidité"]);
  });

  it("la catégorie d'un compte = celle de son relevé le plus récent", () => {
    const g = construireGrille([
      { ...rel("AV", "Epargne", 40, "PER"), mk: "2026-08", date: "2026-08-31" },
      rel("AV", "Epargne", 45, "Assurance vie"),
    ]);
    expect(g.comptes[0].categorie).toBe("Assurance vie");
    expect(naturesOrdonnees(g)).toEqual(["Assurance vie"]);
  });
});

describe("fichier sans catégorie : comme avant", () => {
  it("séries Epargne et Liquidité ; aucune catégorie dans les comptes", () => {
    const res = calculerPatrimoine(relevesFictifs(), opts, R);
    expect(res.natures).toEqual(["Epargne", "Liquidité"]);
    expect(res.comptes.every((c) => !("categorie" in c))).toBe(true);
  });
});

describe("fichier avec catégories", () => {
  const avant = calculerPatrimoine(relevesFictifs(), opts, R);
  const apres = calculerPatrimoine(avecCategories(), opts, R);

  it("légende : les catégories présentes dans l'ordre, puis Liquidité", () => {
    expect(apres.natures).toEqual(["Assurance vie", "Bourse (CTO, PEA)", "Livret d'épargne", "Autre épargne", "Liquidité"]);
  });

  it("septembre 2026 : une valeur par catégorie, comptée à la main", () => {
    expect(apres.dernierMoisComplet).toBe("2026-09");
    const sept = apres.serieParNature.find((l) => l.mk === "2026-09")!;
    expect(sept["Assurance vie"]).toBe(1120);
    expect(sept["Bourse (CTO, PEA)"]).toBe(3050);
    expect(sept["Livret d'épargne"]).toBe(6100);
    expect(sept["Autre épargne"]).toBe(3600);
    expect(sept["Liquidité"]).toBe(1110.25);
    expect(sept.total).toBe(14980.25);
    expect("Epargne" in sept).toBe(false);
  });

  it("chaque mois : catégories + Liquidité = total ; catégories = l'ancienne série Epargne", () => {
    expect(apres.serieParNature.map((l) => l.mk)).toEqual(avant.serieParNature.map((l) => l.mk));
    apres.serieParNature.forEach((l, i) => {
      const cats = ["Assurance vie", "Bourse (CTO, PEA)", "Livret d'épargne", "Autre épargne"]
        .reduce((s, k) => s + Number(l[k]), 0);
      expect(cats).toBeCloseTo(Number(avant.serieParNature[i].Epargne), 2);
      expect(cats + Number(l["Liquidité"])).toBeCloseTo(l.total, 2);
      expect(l["Liquidité"]).toBe(avant.serieParNature[i]["Liquidité"]);
    });
  });

  it("les 6 KPI, les banques, les variations et la répartition ne changent pas", () => {
    expect(apres.kpis).toEqual(avant.kpis);
    expect(apres.serieParBanque).toEqual(avant.serieParBanque);
    expect(apres.variations).toEqual(avant.variations);
    expect(apres.repartition).toEqual(avant.repartition);
  });

  it("tableau des comptes : mêmes chiffres, la catégorie en plus sur l'épargne", () => {
    const sansCategorie = apres.comptes.map((c) => {
      const x = { ...c };
      delete x.categorie;
      return x;
    });
    expect(sansCategorie).toEqual(avant.comptes);
    const cat = Object.fromEntries(apres.comptes.map((c) => [c.compte, c.categorie]));
    expect(cat[COURANT_A]).toBeUndefined();
    expect(cat[APPARTEMENT]).toBe("Autre épargne");
    expect(cat[COMPTE_TITRES_B]).toBe("Bourse (CTO, PEA)");
    expect(apres.comptes.map(cleNature)).toEqual([
      "Liquidité", "Livret d'épargne", "Bourse (CTO, PEA)", "Autre épargne", "Bourse (CTO, PEA)", "Assurance vie",
    ]);
  });
});

describe("clic sur la légende : même clé que la série", () => {
  const tout = calculerPatrimoine(avecCategories(), opts, R);

  it("Bourse (CTO, PEA) : ses 2 comptes, et le total = la série Bourse, mois par mois", () => {
    const res = calculerPatrimoine(avecCategories(), { ...opts, selection: { par: "nature", valeurs: ["Bourse (CTO, PEA)"] } }, R);
    expect(res.selection).toEqual(["Bourse (CTO, PEA)"]);
    expect(res.comptesSerie).toEqual([TITRES_B, COMPTE_TITRES_B]);
    expect(res.natures).toEqual(tout.natures); // la légende garde tout
    for (const l of res.serieParNature) {
      const ref = tout.serieParNature.find((x) => x.mk === l.mk)!;
      expect(l.total).toBe(ref["Bourse (CTO, PEA)"]);
    }
    expect(res.kpis!.total).toBe(3050);
    expect(res.kpis!.liquidites).toBe(0);
  });

  it("deux catégories se cumulent", () => {
    const res = calculerPatrimoine(avecCategories(), {
      ...opts, selection: { par: "nature", valeurs: ["Assurance vie", "Livret d'épargne"] },
    }, R);
    expect(res.comptesSerie).toEqual([LIVRET_A, ASSURANCE_VIE_C]);
    expect(res.kpis!.total).toBe(1120 + 6100);
  });

  it("« Epargne » n'existe plus quand le fichier a des catégories : filtre ignoré", () => {
    const res = calculerPatrimoine(avecCategories(), { ...opts, selection: { par: "nature", valeurs: ["Epargne"] } }, R);
    expect(res.selection).toEqual([]);
    expect(res.kpis).toEqual(tout.kpis);
  });

  it("une catégorie sur un fichier sans catégorie : filtre ignoré ; « Epargne » marche comme avant", () => {
    const sans = calculerPatrimoine(relevesFictifs(), { ...opts, selection: { par: "nature", valeurs: ["PER"] } }, R);
    expect(sans.selection).toEqual([]);
    const ep = calculerPatrimoine(relevesFictifs(), { ...opts, selection: { par: "nature", valeurs: ["Epargne"] } }, R);
    expect(ep.selection).toEqual(["Epargne"]);
    expect(ep.kpis!.total).toBe(14980.25 - 1110.25);
  });
});

describe("un compte qui change de nature ou de banque en route : filtré tout entier", () => {
  /** Un relevé de fin de mois, 2026-01 à 2026-04. */
  const r = (compte: string, m: number, nature: ReleveSoldeLu["nature"], banque: string, montant: number,
    categorie?: CategorieEpargne): ReleveSoldeLu => ({
    ordre: null, compte, nature, banque, mk: `2026-0${m}`, date: `2026-0${m}-28`, montant,
    ...(categorie ? { categorie } : {}),
  });
  // X : PER en janvier et février, puis Liquidité. Y : PER tous les mois.
  const jeu = [1, 2, 3, 4].flatMap((m) => [
    m <= 2 ? r("X", m, "Epargne", "Banque A", 1000, "PER") : r("X", m, "Liquidité", "Banque A", 50),
    r("Y", m, "Epargne", "Banque A", 100, "PER"),
  ]);

  it("« PER » garde Y seul (X est rangé en Liquidité, comme dans la série) ; avril reste complet", () => {
    const tout = calculerPatrimoine(jeu, opts, R);
    expect(tout.serieParNature.find((l) => l.mk === "2026-04")!.PER).toBe(100);
    const res = calculerPatrimoine(jeu, { ...opts, selection: { par: "nature", valeurs: ["PER"] } }, R);
    expect(res.comptesSerie).toEqual(["Y"]);
    expect(res.dernierMoisComplet).toBe("2026-04");
    expect(res.kpis!.total).toBe(100);
  });

  it("« Liquidité » garde X tout entier, ses mois en PER compris", () => {
    const res = calculerPatrimoine(jeu, { ...opts, selection: { par: "nature", valeurs: ["Liquidité"] } }, R);
    expect(res.comptesSerie).toEqual(["X"]);
    expect(res.serieParCompte.map((l) => l.X)).toEqual([1000, 1000, 50, 50]);
    expect(res.kpis!.total).toBe(50);
  });

  it("par banque : un compte passé de la banque A à la banque B suit la banque B", () => {
    const jeuB = [1, 2, 3, 4].flatMap((m) => [
      r("Z", m, "Liquidité", m <= 2 ? "Banque A" : "Banque B", 10),
      r("W", m, "Liquidité", "Banque A", 20),
    ]);
    const a = calculerPatrimoine(jeuB, { ...opts, selection: { par: "banque", valeurs: ["Banque A"] } }, R);
    expect(a.comptesSerie).toEqual(["W"]);
    expect(a.dernierMoisComplet).toBe("2026-04");
    const b = calculerPatrimoine(jeuB, { ...opts, selection: { par: "banque", valeurs: ["Banque B"] } }, R);
    expect(b.comptesSerie).toEqual(["Z"]);
    expect(b.serieParCompte).toHaveLength(4);
  });
});

describe("interrupteur immobilier", () => {
  it("coupé : le bien (banque « Immobilier ») sort, et « Autre épargne » avec lui", () => {
    const res = calculerPatrimoine(avecCategories(), { ...opts, inclureImmobilier: false }, R);
    expect(res.natures).toEqual(["Assurance vie", "Bourse (CTO, PEA)", "Livret d'épargne", "Liquidité"]);
  });
});
