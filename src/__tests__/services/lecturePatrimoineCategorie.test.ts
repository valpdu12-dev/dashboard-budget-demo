import { describe, it, expect } from "vitest";
import * as XLSX from "xlsx";
import { lireClasseurPublic, type RapportImport, type ReleveSoldeLu } from "@/services/lectureClasseur";
import { lirePatrimoineStocke } from "@/services/jeuDonnees";
import { CATEGORIES_EPARGNE } from "@/config/categoriesEpargne";

/**
 * Format v2.4 — la colonne facultative « Catégorie » de la feuille `Patrimoine`.
 *
 * Données fictives uniquement. « Aujourd'hui » est FIXÉ au 28/10/2026.
 *
 * Le jeu de base (en-tête en ligne 3, sous un titre et une ligne vide) :
 *
 *   ligne | compte             | nature     | date       | montant | Catégorie
 *   ------|--------------------|------------|------------|---------|-------------------
 *     4   | Banque A - Courant | Liquidité  | 31/08/2026 |  1200,5 |
 *     5   | Banque A - Courant | Liquidité  | 30/09/2026 |  1350   |
 *     6   | Livret Banque B    | Epargne    | 31/08/2026 |  5000   | Livret d'épargne
 *     7   | Livret Banque B    | Epargne    | 30/09/2026 |  5100   |                   ← vide : ne contredit rien
 *     8   | Contrat retraite   | Epargne    | 30/09/2026 |  8000   | PER
 *     9   | Placement C        | Epargne    | 30/09/2026 |  3000   |                   ← Autre épargne
 *    10   | Résidence          | Immobilier | 30/09/2026 | 60000   |
 *    11   | Compte-titres      | Epargne    | 30/09/2026 |  2000   | bourse (cto, pea) ← casse libre
 *    12   | Contrat B          | Epargne    | 30/09/2026 |  4000   | ASSURANCE VIE
 */

const AUJ = "2026-10-28";
const ENTETE_V23 = ["Ordre", "Transaction", "Epargne/Liquidité", "Banque", "Date", "Montant"];
const ENTETE_V24 = [...ENTETE_V23, "Catégorie"];

type Ligne = [number, string, string, string, string | null, number | null, string];

const BASE: Ligne[] = [
  [1, "Banque A - Courant", "Liquidité", "Banque A", "2026-08-31", 1200.5, ""],
  [1, "Banque A - Courant", "Liquidité", "Banque A", "2026-09-30", 1350, ""],
  [2, "Livret Banque B", "Epargne", "Banque B", "2026-08-31", 5000, "Livret d'épargne"],
  [2, "Livret Banque B", "Epargne", "Banque B", "2026-09-30", 5100, ""],
  [3, "Contrat retraite", "Epargne", "Assureur", "2026-09-30", 8000, "PER"],
  [4, "Placement C", "Epargne", "Banque C", "2026-09-30", 3000, ""],
  [5, "Résidence", "Immobilier", "Immobilier", "2026-09-30", 60000, ""],
  [6, "Compte-titres", "Epargne", "Banque C", "2026-09-30", 2000, "bourse (cto, pea)"],
  [7, "Contrat B", "Epargne", "Assureur", "2026-09-30", 4000, "ASSURANCE VIE"],
];

function serie(iso: string): number {
  const [a, m, j] = iso.split("-").map(Number);
  return (Date.UTC(a, m - 1, j) - Date.UTC(1899, 11, 30)) / 86_400_000;
}

/** La feuille : titre, ligne vide, en-tête en ligne 3. Sans la colonne : format v2.3. */
function feuille(lignes: Ligne[], avecCategorie = true, entete?: string[]): unknown[][] {
  const tete = entete ?? (avecCategorie ? ENTETE_V24 : ENTETE_V23);
  return [
    ["Suivi des soldes (fictif)"], [], tete,
    ...lignes.map(([o, c, n, b, d, m, cat]) => {
      const base = [o, c, n, b, d ? serie(d) : d, m];
      return avecCategorie ? [...base, cat] : base;
    }),
  ];
}

const TRANSACTIONS: unknown[][] = [
  ["Date", "Compte", "Type", "Montant", "Sens"],
  ["03/01/2026", "Banque A - Courant", "Virement extérieur", 1000, "Crédit"],
];

function lire(patrimoine: unknown[][]): RapportImport {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(TRANSACTIONS), "Transactions");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(patrimoine), "Patrimoine");
  const octets = XLSX.write(wb, { bookType: "xlsx", type: "array" });
  return lireClasseurPublic(XLSX.read(octets, { type: "array", cellDates: false }), { aujourdhui: AUJ });
}

const alertes = (r: RapportImport) =>
  r.anomalies.filter((a) => a.feuille.toLowerCase().includes("patrimoine"));

/** Catégorie de chaque relevé : « compte|mois|catégorie » (« - » = pas de clé). */
const categories = (r: RapportImport) =>
  r.patrimoine!.releves.map((x) => `${x.compte}|${x.mk}|${"categorie" in x ? x.categorie : "-"}`);

/** Le relevé sans sa catégorie, pour comparer à un fichier v2.3. */
const sansCategorie = (x: ReleveSoldeLu) => {
  const { categorie: _c, ...reste } = x;
  void _c;
  return reste;
};

/** Remplace la Catégorie des lignes données (numéros de ligne du tableur). */
function avec(categoriesParLigne: Record<number, string>, lignes: Ligne[] = BASE): Ligne[] {
  return lignes.map((l, i) => {
    const n = i + 4;
    return n in categoriesParLigne ? [...l.slice(0, 6), categoriesParLigne[n]] as Ligne : l;
  });
}

// ═══════════════════════════════════════════════════════════════════════
// Fichier v2.3 : rien ne change
// ═══════════════════════════════════════════════════════════════════════

describe("sans colonne Catégorie (fichier v2.3)", () => {
  const r = lire(feuille(BASE, false));

  it("aucun relevé n'a de clé categorie, aucune alerte", () => {
    expect(r.patrimoine!.releves.some((x) => "categorie" in x)).toBe(false);
    expect(alertes(r)).toEqual([]);
  });

  it("une colonne Catégorie vide partout donne les mêmes relevés, compteurs et alertes, plus les catégories", () => {
    const v24 = lire(feuille(BASE.map((l) => [...l.slice(0, 6), ""] as Ligne), true));
    expect(v24.patrimoine!.releves.map(sansCategorie)).toEqual(r.patrimoine!.releves);
    expect(v24.patrimoine!.compteurs).toEqual(r.patrimoine!.compteurs);
    expect(v24.patrimoine!.nbComptes).toBe(r.patrimoine!.nbComptes);
    expect(v24.patrimoine!.dernierMois).toBe(r.patrimoine!.dernierMois);
    expect(alertes(v24)).toEqual([]);
  });
});

// ═══════════════════════════════════════════════════════════════════════
// Le jeu de base, avec la colonne
// ═══════════════════════════════════════════════════════════════════════

describe("avec la colonne Catégorie", () => {
  const r = lire(feuille(BASE));

  it("une catégorie par compte d'épargne ; rien sur la liquidité et l'immobilier", () => {
    expect(categories(r)).toEqual([
      "Banque A - Courant|2026-08|-",
      "Livret Banque B|2026-08|Livret d'épargne",
      "Banque A - Courant|2026-09|-",
      "Livret Banque B|2026-09|Livret d'épargne",
      "Contrat retraite|2026-09|PER",
      "Placement C|2026-09|Autre épargne",
      "Résidence|2026-09|-",
      "Compte-titres|2026-09|Bourse (CTO, PEA)",
      "Contrat B|2026-09|Assurance vie",
    ]);
  });

  it("aucune alerte", () => {
    expect(alertes(r)).toEqual([]);
  });

  it("mêmes relevés, compteurs et montants que le même fichier sans la colonne", () => {
    const v23 = lire(feuille(BASE, false));
    expect(r.patrimoine!.releves.map(sansCategorie)).toEqual(v23.patrimoine!.releves);
    expect(r.patrimoine!.compteurs).toEqual(v23.patrimoine!.compteurs);
  });

  it("en-tête sans accent ni majuscule : « categorie » est reconnue", () => {
    const r2 = lire(feuille(BASE, true, [...ENTETE_V23, "categorie"]));
    expect(categories(r2)).toEqual(categories(r));
  });

  it("les cinq libellés sont reconnus, apostrophe courbe, accents, tiret et espaces libres", () => {
    const ecritures: [string, string][] = [
      ["PER", "PER"], ["per", "PER"],
      ["Assurance vie", "Assurance vie"],
      ["Bourse (CTO, PEA)", "Bourse (CTO, PEA)"],
      ["Livret d'épargne", "Livret d'épargne"], ["livret d’epargne", "Livret d'épargne"],
      ["Autre épargne", "Autre épargne"], ["AUTRE EPARGNE", "Autre épargne"],
      // Un tiret vaut une espace ; espaces libres autour d'une virgule ou d'une parenthèse.
      ["Assurance-vie", "Assurance vie"], ["assurance\u2013vie", "Assurance vie"],
      ["Bourse (CTO,PEA)", "Bourse (CTO, PEA)"], ["bourse ( cto , pea )", "Bourse (CTO, PEA)"],
      ["Autre-épargne", "Autre épargne"],
    ];
    for (const [ecrit, attendu] of ecritures) {
      const rx = lire(feuille(avec({ 8: ecrit })));
      expect(rx.patrimoine!.releves.find((x) => x.compte === "Contrat retraite")!.categorie).toBe(attendu);
      expect(alertes(rx)).toEqual([]);
    }
  });

  it("la liste est celle de l'application, dans cet ordre", () => {
    expect(CATEGORIES_EPARGNE).toEqual(["PER", "Assurance vie", "Bourse (CTO, PEA)", "Livret d'épargne", "Autre épargne"]);
  });
});

// ═══════════════════════════════════════════════════════════════════════
// Les avertissements : un par compte, jamais d'écart
// ═══════════════════════════════════════════════════════════════════════

describe("valeur inconnue", () => {
  // « Livret Banque B » : « Crypto » sur ses deux lignes, et pas d'autre valeur.
  const r = lire(feuille(avec({ 6: "Crypto", 7: "Crypto" })));
  const livret = r.patrimoine!.releves.filter((x) => x.compte === "Livret Banque B");

  it("un seul avertissement pour deux lignes, qui cite les deux", () => {
    const a = alertes(r);
    expect(a).toHaveLength(1);
    expect(a[0]).toMatchObject({ gravite: "avertissement", ligne: 6, colonne: "Catégorie" });
    expect(a[0].message).toContain("« Crypto »");
    expect(a[0].message).toContain("lignes 6 et 7");
  });

  it("la valeur est ignorée : le compte passe en « Autre épargne », rien n'est écarté", () => {
    expect(livret.map((x) => x.categorie)).toEqual(["Autre épargne", "Autre épargne"]);
    expect(livret.map((x) => x.montant)).toEqual([5000, 5100]);
    expect(r.patrimoine!.compteurs).toEqual(lire(feuille(BASE)).patrimoine!.compteurs);
  });

  it("une valeur reconnue sur une autre ligne du compte l'emporte", () => {
    const r2 = lire(feuille(avec({ 6: "Crypto", 7: "PER" })));
    expect(r2.patrimoine!.releves.filter((x) => x.compte === "Livret Banque B").map((x) => x.categorie))
      .toEqual(["PER", "PER"]);
    expect(alertes(r2)).toHaveLength(1);
  });

  it("« Bourse » seul n'est pas un libellé de la liste", () => {
    const r2 = lire(feuille(avec({ 11: "Bourse" })));
    expect(r2.patrimoine!.releves.find((x) => x.compte === "Compte-titres")!.categorie).toBe("Autre épargne");
    expect(alertes(r2)).toHaveLength(1);
  });
});

describe("une catégorie ne change pas d'un mois à l'autre", () => {
  it("deux valeurs : la plus récente est gardée, sur tous les relevés, avec un avertissement", () => {
    const r = lire(feuille(avec({ 6: "PER", 7: "Livret d'épargne" })));
    expect(r.patrimoine!.releves.filter((x) => x.compte === "Livret Banque B").map((x) => x.categorie))
      .toEqual(["Livret d'épargne", "Livret d'épargne"]);
    const a = alertes(r);
    expect(a).toHaveLength(1);
    expect(a[0]).toMatchObject({ ligne: 6, colonne: "Catégorie" });
    expect(a[0].message).toContain("« Livret d'épargne » (ligne 7)");
  });

  it("la plus récente se juge sur la DATE, pas sur l'ordre des lignes", () => {
    // Le mois le plus récent est écrit en premier.
    const lignes: Ligne[] = [
      [2, "Livret Banque B", "Epargne", "Banque B", "2026-09-30", 5100, "Livret d'épargne"],
      [2, "Livret Banque B", "Epargne", "Banque B", "2026-08-31", 5000, "PER"],
    ];
    const r = lire(feuille(lignes));
    expect(r.patrimoine!.releves.map((x) => x.categorie)).toEqual(["Livret d'épargne", "Livret d'épargne"]);
    expect(alertes(r)).toHaveLength(1);
  });

  it("la même valeur écrite autrement n'est pas un changement", () => {
    const r = lire(feuille(avec({ 6: "PER", 7: "per" })));
    expect(alertes(r)).toEqual([]);
  });

  it("une case vide ne contredit pas : la catégorie d'une seule ligne vaut pour le compte", () => {
    const r = lire(feuille(avec({ 6: "", 7: "PER" })));
    expect(r.patrimoine!.releves.filter((x) => x.compte === "Livret Banque B").map((x) => x.categorie))
      .toEqual(["PER", "PER"]);
    expect(alertes(r)).toEqual([]);
  });
});

describe("catégorie sur un compte qui n'est pas de l'épargne", () => {
  const r = lire(feuille(avec({ 4: "Livret d'épargne", 5: "Livret d'épargne", 10: "PER" })));

  it("ignorée : pas de clé categorie sur la liquidité ni sur l'immobilier", () => {
    expect(r.patrimoine!.releves.filter((x) => x.nature !== "Epargne").some((x) => "categorie" in x)).toBe(false);
  });

  it("un avertissement par compte", () => {
    const a = alertes(r);
    expect(a.map((x) => x.ligne)).toEqual([4, 10]);
    expect(a[0].message).toContain("« Banque A - Courant » (lignes 4 et 5)");
    expect(a.every((x) => x.colonne === "Catégorie" && x.gravite === "avertissement")).toBe(true);
  });

  it("les montants et les compteurs ne bougent pas", () => {
    const ref = lire(feuille(BASE));
    expect(r.patrimoine!.releves.map(sansCategorie)).toEqual(ref.patrimoine!.releves.map(sansCategorie));
    expect(r.patrimoine!.compteurs).toEqual(ref.patrimoine!.compteurs);
  });
});

describe("seules les lignes gardées comptent", () => {
  it("une catégorie sur une ligne future ou pas encore saisie n'est pas lue", () => {
    const lignes: Ligne[] = [
      [2, "Livret Banque B", "Epargne", "Banque B", "2026-09-30", 5100, ""],
      [2, "Livret Banque B", "Epargne", "Banque B", "2026-10-31", null, "PER"],
      [2, "Livret Banque B", "Epargne", "Banque B", "2026-11-30", 5200, "PER"],
    ];
    const r = lire(feuille(lignes));
    expect(r.patrimoine!.releves.map((x) => x.categorie)).toEqual(["Autre épargne"]);
    expect(alertes(r)).toEqual([]);
  });
});

// ═══════════════════════════════════════════════════════════════════════
// Le jeu mémorisé sur l'appareil
// ═══════════════════════════════════════════════════════════════════════

describe("jeu mémorisé : la catégorie voyage, les anciens jeux se relisent", () => {
  const lu = lire(feuille(BASE)).patrimoine!;
  const v23 = lire(feuille(BASE, false)).patrimoine!;

  it("un patrimoine v2.4 se relit à l'identique, catégories comprises", () => {
    expect(lirePatrimoineStocke(JSON.parse(JSON.stringify(lu)))).toEqual(lu);
  });

  it("un patrimoine sans catégorie (mémorisé avant v2.4) se relit sans clé categorie", () => {
    const relu = lirePatrimoineStocke(JSON.parse(JSON.stringify(v23)))!;
    expect(relu).toEqual(v23);
    expect(relu.releves.some((x) => "categorie" in x)).toBe(false);
  });

  it("une catégorie inconnue : tout est refusé", () => {
    const faux = JSON.parse(JSON.stringify(lu));
    faux.releves.find((x: ReleveSoldeLu) => x.categorie === "PER").categorie = "Crypto";
    expect(lirePatrimoineStocke(faux)).toBeNull();
  });

  it("une catégorie sur un relevé de liquidité : tout est refusé", () => {
    const faux = JSON.parse(JSON.stringify(lu));
    faux.releves.find((x: ReleveSoldeLu) => x.nature === "Liquidité").categorie = "PER";
    expect(lirePatrimoineStocke(faux)).toBeNull();
  });
});
