// ── Lecture d'un classeur au format public ───────────────────────────────
//
// Lot B.3. Contrat complet dans `docs/FORMAT_FICHIER_SOURCE.md`.
//
// LA RÈGLE QUI GOUVERNE TOUT CE FICHIER : rien n'est deviné, rien n'est
// ignoré en silence. Une ligne qu'on ne sait pas lire est REJETÉE et NOMMÉE —
// feuille, ligne, colonne. Une ligne acceptée mais douteuse produit un
// AVERTISSEMENT nommé. Un montant illisible ne devient jamais 0.
//
// Le lecteur ne pose rien dans le store : il rend un rapport. C'est l'écran
// d'aperçu qui le montre, et c'est la personne qui décide d'appliquer.

import * as XLSX from "xlsx";
import { CLASSES as CLASSES_VOCABULAIRE } from "@/config/vocabulaire";
import {
  CATEGORIES_EPARGNE, CATEGORIE_PAR_DEFAUT, type CategorieEpargne,
} from "@/config/categoriesEpargne";
import {
  normaliserCle,
  nettoyerTexte,
  lireDate,
  lireNombre,
  lireMois,
  arrondir,
} from "@/services/lectureValeurs";
import { lireConfigBrute } from "@/services/lectureParametres";
import { validerConfig, lireTaux } from "@/services/validerConfig";
import { mensualiteDepuisTaux, calculerPret } from "@/calculs/calculPret";
import { construireRegles } from "@/calculs/regles";
import type { Config, Transaction } from "@/types";
import type { Anomalie } from "@/types/anomalie";
import { configVide, type BudgetConfig } from "@/types/budgetConfig";

// ─────────────────────────────────────────────────────────────────────────
// TYPES
// ─────────────────────────────────────────────────────────────────────────

/** Une transaction lue, au format que le reste de l'application attend. */
export interface TransactionLue {
  label: string;
  compte: string;
  type: string;
  date: string;
  montant: number;
  cat1: string;
  cat2: string;
  cat3: string;
  cat4: string;
  ville: string;
  dc: string;
  /**
   * La ligne portait un `Montant brut` — décision D1.
   *
   * Le montant ci-dessus est alors le montant AVANT partage : le taux de
   * participation du compte lui est appliqué dans une seconde passe, une fois
   * la feuille `Paramètres` lue.
   */
  estBrut?: true;
  /**
   * F10 — la ligne portait AUSSI un `Montant` (le fichier l'a calculé). Gardé
   * le temps de comparer avec le calcul de l'outil, puis retiré.
   */
  montantFichier?: number;
  /** F10 — où signaler un écart de concordance. Retiré avec `montantFichier`. */
  origine?: { feuille: string; ligne: number };
}

/** Un mois de paie lu. */
export interface PaieLue {
  mk: string;
  entreprise: string;
  brut: number;
  cotSal: number;
  indem: number;
  retenues: number;
  net: number;
}

// ── Patrimoine (soldes mensuels par compte) — D-1, plan 33 ─────────────

/** Colonne « Epargne/Liquidité » de la feuille `Patrimoine`. */
export type NaturePatrimoine = "Epargne" | "Liquidité" | "Immobilier";

/** v2.4 — colonne facultative « Catégorie » (voir `config/categoriesEpargne`). */
export type { CategorieEpargne };

/** Le solde d'un compte à une fin de mois : une ligne gardée. */
export interface ReleveSoldeLu {
  /** Colonne « Ordre » (1, 2… 4.1) : ordre d'affichage. `null` si absente. */
  ordre: number | null;
  /** Colonne « Transaction » : le nom du compte. */
  compte: string;
  nature: NaturePatrimoine;
  /** Colonne « Banque » — « Immobilier » peut y figurer aussi. */
  banque: string;
  /** Mois du relevé, « 2026-09 ». Le jour est ignoré : 01/06 et 30/06 = juin. */
  mk: string;
  /** Date du relevé, « 2026-09-30 ». */
  date: string;
  /** Le solde, au centime. Peut être négatif (découvert). */
  montant: number;
  /**
   * v2.4 — la catégorie du compte, sur ses relevés d'ÉPARGNE seulement. Une
   * par compte : la même sur tous ses relevés. La clé n'existe pas quand la
   * feuille n'a pas la colonne « Catégorie » (fichier v2.3), ni sur un relevé
   * de liquidité ou d'immobilier.
   */
  categorie?: CategorieEpargne;
}

/**
 * Ce que la feuille `Patrimoine` a donné, ligne par ligne.
 *
 * Toujours : lignesLues = gardees + futures + nonSaisies + ignorees.
 * Une ligne sans nom de compte n'est pas comptée (ligne vide, total…).
 */
export interface CompteursPatrimoine {
  /** Lignes sous l'en-tête qui portent un nom de compte. */
  lignesLues: number;
  /** Relevés gardés (un par compte et par mois). */
  gardees: number;
  /** Date pas encore dépassée : l'échéancier du prêt, prérempli. */
  futures: number;
  /** Montant vide : pas encore saisi. Jamais compté comme 0. */
  nonSaisies: number;
  /** Écartées AVEC un avertissement : montant, date ou nature illisible, doublon. */
  ignorees: number;
}

/** La feuille `Patrimoine`, lue. */
export interface PatrimoineLu {
  /** Triés par mois, puis par ordre, puis par nom de compte. */
  releves: ReleveSoldeLu[];
  /** Comptes distincts parmi les relevés gardés. */
  nbComptes: number;
  /** Mois du dernier relevé gardé, « 2026-09 » ; « » s'il n'y en a aucun. */
  dernierMois: string;
  compteurs: CompteursPatrimoine;
}

/** Réglages de la lecture. Utilisés par les tests ; l'application n'en passe aucun. */
export interface OptionsLecture {
  /**
   * « Aujourd'hui », en AAAA-MM-JJ. Par défaut : la date du jour, en heure
   * locale. Seule la feuille `Patrimoine` s'en sert (règle « date dépassée »).
   */
  aujourdhui?: string;
}

/** Ce que la feuille `Paramètres` a déclaré. Chaque champ peut manquer. */
export interface ParametresLus {
  versionFormat: number | null;
  couverture: { debut: string; fin: string } | null;
  pret: {
    montant: number; mensualite: number; echeances: number;
    premiereEcheance?: string; tauxAnnuel?: number; dateDebut?: string;
  } | null;
  soldes: Record<string, number>;
  /**
   * Lot C.2 — ce que les tableaux `Comptes`, `Types`, `Catégories` et
   * `Employeurs` déclarent, une fois validé.
   *
   * `estVide` vaut vrai quand la feuille ne déclare rien : c'est le cas d'un
   * fichier au format v1, et ce n'est pas une erreur. Mais l'appelant doit
   * pouvoir le DIRE plutôt que de laisser croire à une configuration lue.
   */
  config: BudgetConfig;
}

/**
 * Un problème, situé. C'est la brique de tout le rapport.
 *
 * Déclaré dans `types/anomalie.ts` depuis le lot C.1 : la validation de la
 * configuration en produit aussi, et elle n'a pas à importer ses types du
 * lecteur de classeur. Ré-exporté ici pour que les appelants existants ne
 * changent pas d'import.
 */
export type { Anomalie };

export interface CompteursImport {
  lignesLues: number;
  acceptees: number;
  rejetees: number;
  ignorees: number;
  avertissements: number;
}

export interface RapportImport {
  transactions: TransactionLue[];
  paie: PaieLue[];
  parametres: ParametresLus;
  anomalies: Anomalie[];
  /** Nombre d'anomalies au-delà du plafond d'affichage. */
  anomaliesNonListees: number;
  compteurs: CompteursImport;
  /** Feuilles lues, dans l'ordre. */
  feuillesLues: string[];
  /**
   * D-1 — la feuille `Patrimoine`, FACULTATIVE.
   *
   * ⚠️ La clé n'existe que si la feuille existe. Sans elle, le rapport est
   * exactement celui d'avant : pas de clé, pas d'anomalie, mêmes compteurs.
   * Feuille présente mais illisible → clé présente, relevés vides, et un
   * avertissement qui dit pourquoi.
   */
  patrimoine?: PatrimoineLu;
}

/** Une erreur qui empêche toute lecture. Le fichier n'est pas exploitable. */
export class ErreurClasseur extends Error {}

// ─────────────────────────────────────────────────────────────────────────
// CONSTANTES DU FORMAT
// ─────────────────────────────────────────────────────────────────────────

const CLASSES: readonly string[] = CLASSES_VOCABULAIRE;
const CLASSES_NORM = new Map(CLASSES.map((c) => [normaliserCle(c), c]));

/** Au-delà, les anomalies sont comptées mais plus listées. */
const PLAFOND_ANOMALIES = 200;

const COLONNES_TX = {
  date: "Date",
  compte: "Compte",
  type: "Type",
  montant: "Montant",
  montantBrut: "Montant brut",
  sens: "Sens",
  classe: "Classe",
  categorie: "Catégorie",
  // Filtres Enseigne / Événement (20/10/2026) : nouveaux noms en tête, anciens
  // noms toujours acceptés — un modèle déjà téléchargé continue de marcher.
  // Les deux noms dans le même fichier : refusé, le fichier est ambigu.
  sousCategorie: ["Enseigne", "Sous-catégorie"],
  detail: ["Événement", "Détail"],
  libelle: "Libellé",
  ville: "Ville",
  previsionnel: "Prévisionnel",
} as const;

const OBLIGATOIRES_TX = ["date", "compte", "type", "sens"] as const;

const COLONNES_PAIE = {
  mois: "Mois",
  employeur: "Employeur",
  brut: "Brut",
  cotisations: "Cotisations salariales",
  indemnites: "Indemnités",
  retenues: "Autres retenues",
  net: "Net",
} as const;

const OBLIGATOIRES_PAIE = ["mois", "employeur", "brut", "cotisations"] as const;

/**
 * Feuille `Patrimoine` — trouvées par leur NOM, l'ordre est libre.
 * « Date dépassée », « Annee » et « mois » (formules du classeur) ne sont pas
 * lues : l'outil refait leur calcul.
 */
const COLONNES_PATRIMOINE = {
  ordre: "Ordre",
  compte: "Transaction",
  nature: "Epargne/Liquidité",
  banque: "Banque",
  date: "Date",
  montant: "Montant",
  // v2.4 — facultative : sans elle, la feuille se lit comme en v2.3.
  categorie: "Catégorie",
} as const;

/** Facultatifs : « Ordre » (ordre d'affichage) et « Catégorie » (v2.4). */
const OBLIGATOIRES_PATRIMOINE = ["compte", "nature", "banque", "date", "montant"] as const;

/** La ligne d'en-tête est cherchée dans ces premières lignes. */
const LIGNES_ENTETE_PATRIMOINE = 50;

const NATURES_PATRIMOINE = new Map<string, NaturePatrimoine>([
  ["epargne", "Epargne"],
  ["liquidite", "Liquidité"],
  ["immobilier", "Immobilier"],
]);

/**
 * Clé de comparaison d'une catégorie : casse, accents et apostrophe courbe
 * libres ; un tiret vaut une espace ; les espaces autour d'une virgule ou
 * d'une parenthèse ne comptent pas.
 * Exemple : « Assurance-vie » = « Assurance vie » ; « Bourse (CTO,PEA) » =
 * « Bourse (CTO, PEA) ».
 */
function cleCategorie(v: unknown): string {
  return normaliserCle(v)
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[-\u2010-\u2014]/g, " ")
    .replace(/\s+/g, " ")
    .replace(/\s*([,()])\s*/g, "$1")
    .trim();
}

const CATEGORIES_PAR_CLE = new Map<string, CategorieEpargne>(
  CATEGORIES_EPARGNE.map((c) => [cleCategorie(c), c]),
);

// ─────────────────────────────────────────────────────────────────────────
// RECONNAISSANCE DES FEUILLES
// ─────────────────────────────────────────────────────────────────────────

/** Normalise un nom de feuille et gère les tirets longs des libellés. */
function normNom(n: string): string {
  return normaliserCle(n).replace(/[–—]/g, "-");
}

const RE_TX_PUBLIC = /^transactions( \d{4})?$/;
const RE_TX_ANCIEN = /^transactions \d{4}$/;

/**
 * Retrouve une feuille par son nom normalisé.
 *
 * ⚠️ Deux feuilles qui ne diffèrent que par la casse sont un CONFLIT, pas un
 * choix. Excel l'interdit, mais un fichier produit par un script le permet —
 * mesuré : SheetJS accepte `Transactions` et `transactions` dans le même
 * classeur. « La première gagne » serait un choix silencieux.
 */
function feuilleUnique(wb: XLSX.WorkBook, cible: string): string | null {
  const candidats = wb.SheetNames.filter((n) => normNom(n) === normNom(cible));
  if (candidats.length > 1) {
    throw new ErreurClasseur(
      `Deux feuilles portent le même nom à la casse près : « ${candidats.join(" » et « ")} ». ` +
        `Renommez-en une : le fichier est ambigu.`
    );
  }
  return candidats[0] ?? null;
}

/** Toutes les feuilles de transactions du format public, triées. */
function feuillesTransactions(wb: XLSX.WorkBook): string[] {
  const trouvees = wb.SheetNames.filter((n) => RE_TX_PUBLIC.test(normNom(n)));
  const vues = new Map<string, string[]>();
  for (const n of trouvees) {
    const cle = normNom(n);
    vues.set(cle, [...(vues.get(cle) ?? []), n]);
  }
  for (const [, noms] of vues) {
    if (noms.length > 1) {
      throw new ErreurClasseur(
        `Deux feuilles portent le même nom à la casse près : « ${noms.join(" » et « ")} ». ` +
          `Renommez-en une : le fichier est ambigu.`
      );
    }
  }
  return trouvees.sort((a, b) => normNom(a).localeCompare(normNom(b)));
}

export type FormatDetecte = "public" | "ancien";

/**
 * Décide du format sur la STRUCTURE, jamais sur le nom du fichier.
 *
 * 1. une feuille `Transactions` ou `Transactions AAAA` dont la LIGNE 1 porte
 *    au moins Date, Compte et Montant → format public ;
 * 2. sinon une feuille `Transactions AAAA` → ancien format, lu par position ;
 * 3. sinon refus, en disant ce qui a été trouvé et ce qui était attendu.
 */
export function detecterFormat(wb: XLSX.WorkBook): FormatDetecte {
  for (const nom of feuillesTransactions(wb)) {
    const entetes = new Set(ligne1(wb.Sheets[nom]).map(normaliserCle));
    if (entetes.has("date") && entetes.has("compte") && entetes.has("montant")) return "public";
  }
  if (wb.SheetNames.some((n) => RE_TX_ANCIEN.test(normNom(n)))) return "ancien";

  // Lot D.6 — la feuille est là, mais pas ses colonnes : le dire. Avant, le
  // message annonçait « aucune feuille reconnue… trouvées : Transactions »,
  // ce qui contredisait ce que la personne avait sous les yeux.
  const presente = feuillesTransactions(wb)[0];
  if (presente) {
    const trouvees = ligne1(wb.Sheets[presente]).map((v) => String(v ?? "").trim()).filter(Boolean);
    const cles = new Set(trouvees.map(normaliserCle));
    const manquent = ["Date", "Compte", "Montant"].filter((c) => !cles.has(normaliserCle(c)));
    throw new ErreurClasseur(
      `La feuille « ${presente} » est bien là, mais sa ligne 1 n'a pas ` +
        `${manquent.length > 1 ? "les colonnes" : "la colonne"} ${manquent.join(", ")}. ` +
        `Colonnes trouvées : ${trouvees.join(", ") || "aucune"}.`
    );
  }

  throw new ErreurClasseur(
    `Aucune feuille de transactions reconnue. Feuilles trouvées : ` +
      `${wb.SheetNames.join(", ") || "aucune"}. ` +
      `Le format public attend une feuille « Transactions » dont la ligne 1 porte au moins ` +
      `les colonnes Date, Compte et Montant.`
  );
}

function ligne1(ws: XLSX.WorkSheet | undefined): unknown[] {
  if (!ws) return [];
  const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: true, defval: null });
  return (rows[0] as unknown[]) ?? [];
}

// ─────────────────────────────────────────────────────────────────────────
// LECTURE
// ─────────────────────────────────────────────────────────────────────────

class Collecteur {
  readonly anomalies: Anomalie[] = [];
  nonListees = 0;
  private nbAvertissements = 0;

  ajouter(a: Anomalie): void {
    if (a.gravite === "avertissement") this.nbAvertissements++;
    if (this.anomalies.length < PLAFOND_ANOMALIES) this.anomalies.push(a);
    else this.nonListees++;
  }

  get avertissements(): number {
    return this.nbAvertissements;
  }
}

/**
 * Associe chaque colonne connue à son index, depuis la ligne 1.
 *
 * Un champ peut avoir PLUSIEURS noms (le nouveau, puis l'ancien) : on prend
 * celui qui est présent. Les deux présents à la fois, c'est un conflit, pas
 * un choix — « le premier gagne » serait silencieux.
 * Exemple : « Enseigne » et « Sous-catégorie » dans la même feuille → refus.
 */
function indexerColonnes(
  entetes: unknown[],
  dictionnaire: Record<string, string | readonly string[]>,
  feuille?: string
): Record<string, number> {
  const parNom = new Map<string, number>();
  entetes.forEach((e, i) => {
    const cle = normaliserCle(e);
    if (cle && !parNom.has(cle)) parNom.set(cle, i);
  });
  const out: Record<string, number> = Object.create(null);
  for (const [champ, libelles] of Object.entries(dictionnaire)) {
    const noms: readonly string[] = typeof libelles === "string" ? [libelles] : libelles;
    const trouves = noms.filter((n) => parNom.has(normaliserCle(n)));
    if (trouves.length > 1) {
      throw new ErreurClasseur(
        `${feuille ? `Feuille « ${feuille} » : ` : ""}les colonnes « ${trouves.join(" » et « ")} » ` +
          `sont toutes les deux présentes en ligne 1. Ce sont deux noms de la même colonne ` +
          `(« ${noms[0]} » est le nouveau nom). Gardez-en une seule : le fichier est ambigu.`
      );
    }
    if (trouves.length === 1) out[champ] = parNom.get(normaliserCle(trouves[0]))!;
  }
  return out;
}

function estVide(r: unknown[]): boolean {
  return !r || r.every((c) => c == null || nettoyerTexte(c) === "");
}

/**
 * Lit toutes les feuilles de transactions et les AGRÈGE.
 *
 * Le classeur de l'auteur porte `Transactions 2025` et `Transactions 2026` :
 * agréger est le cas réel, pas une extension théorique. Les doublons stricts
 * sont CONSERVÉS mais signalés, avec leurs deux emplacements : deux opérations
 * identiques le même jour existent vraiment (deux cafés, deux tickets), et les
 * effacer retirait de vraies dépenses. Un import qui duplique un fichier entier,
 * lui, produit des avertissements en masse qui le rendent visible.
 */
function lireTransactions(
  wb: XLSX.WorkBook,
  col: Collecteur,
  compteurs: CompteursImport,
  finReleve: string | null
) {
  const feuilles = feuillesTransactions(wb);
  const out: TransactionLue[] = [];
  const vues = new Map<string, string>();
  // F12 — lignes prévisionnelles écartées faute de `Fin de relevé`.
  const prevSansFin = { lignes: 0, montant: 0 };

  for (const nom of feuilles) {
    const rows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[nom], {
      header: 1,
      raw: true,
      defval: null,
    });
    if (!rows.length) {
      col.ajouter({ gravite: "avertissement", feuille: nom, message: "Feuille vide — ignorée." });
      continue;
    }

    const idx = indexerColonnes(rows[0] as unknown[], COLONNES_TX, nom);
    const manquantes = OBLIGATOIRES_TX.filter((c) => idx[c] === undefined);
    if (manquantes.length) {
      throw new ErreurClasseur(
        `Feuille « ${nom} » : colonne(s) obligatoire(s) absente(s) en ligne 1 — ` +
          `${manquantes.map((m) => COLONNES_TX[m]).join(", ")}. ` +
          `L'en-tête doit être en ligne 1, les colonnes nommées, l'ordre libre.`
      );
    }
    // Format v2, décision D1 : il faut l'une des deux colonnes de montant.
    // `Montant` seul est le format v1, qui continue de fonctionner sans être
    // retouché ; `Montant brut` seul suffit à un fichier neuf.
    if (idx.montant === undefined && idx.montantBrut === undefined) {
      throw new ErreurClasseur(
        `Feuille « ${nom} » : il faut une colonne « ${COLONNES_TX.montant} » ou ` +
          `« ${COLONNES_TX.montantBrut} » en ligne 1. La première porte le montant déjà ` +
          `imputé, la seconde le montant avant partage — l'outil lui applique alors le ` +
          `taux de participation du compte.`
      );
    }

    const lire = (r: unknown[], champ: keyof typeof COLONNES_TX) =>
      idx[champ] === undefined ? null : r[idx[champ]];

    for (let i = 1; i < rows.length; i++) {
      const r = rows[i] as unknown[];
      const ligne = i + 1;

      if (estVide(r)) { compteurs.ignorees++; continue; }
      compteurs.lignesLues++;

      // ── F12 : une ligne prévisionnelle ÉCHUE compte ───────────────────
      // Échue = datée au plus tard à la `Fin de relevé` déclarée. Jamais
      // l'horloge de la machine : le même fichier donne les mêmes chiffres
      // tous les jours. Une ligne échue est lue comme une ligne constatée, avec
      // les mêmes contrôles ; les autres restent de côté, comme avant.
      if (normaliserCle(lire(r, "previsionnel")) === "x") {
        const d = lireDate(lire(r, "date"));
        const echue = finReleve !== null && d !== null && d <= finReleve;
        if (!echue) {
          compteurs.ignorees++;
          compteurs.lignesLues--;
          if (finReleve === null) {
            prevSansFin.lignes++;
            const m = lireNombre(lire(r, "montantBrut")) ?? lireNombre(lire(r, "montant"));
            if (m !== null && m > 0) prevSansFin.montant = arrondir(prevSansFin.montant + m);
          }
          continue;
        }
      }

      const brutDate = lire(r, "date");
      const brutCompte = lire(r, "compte");
      const brutMontant = lire(r, "montant");
      const brutMontantBrut = lire(r, "montantBrut");
      if (
        (brutDate == null || nettoyerTexte(brutDate) === "") &&
        (brutCompte == null || nettoyerTexte(brutCompte) === "") &&
        (brutMontant == null || nettoyerTexte(brutMontant) === "") &&
        (brutMontantBrut == null || nettoyerTexte(brutMontantBrut) === "")
      ) {
        compteurs.ignorees++;
        compteurs.lignesLues--;
        continue;
      }

      const rejet = (colonne: string, message: string) => {
        compteurs.rejetees++;
        col.ajouter({ gravite: "rejet", feuille: nom, ligne, colonne, message });
      };

      const date = lireDate(brutDate);
      if (!date) {
        rejet(COLONNES_TX.date,
          `Date illisible : « ${nettoyerTexte(brutDate) || "(vide)"} ». ` +
          `Attendu une date, ou JJ/MM/AAAA, ou AAAA-MM-JJ.`);
        continue;
      }

      const compte = nettoyerTexte(brutCompte);
      if (!compte) { rejet(COLONNES_TX.compte, "Compte vide."); continue; }

      const type = nettoyerTexte(lire(r, "type"));
      if (!type) { rejet(COLONNES_TX.type, "Type vide."); continue; }

      // ── Décision D1 : `Montant brut` l'emporte quand il est rempli ─────
      //
      // Rempli, l'outil lui applique le taux de participation du compte, dans
      // une seconde passe — le taux vient de la feuille `Paramètres`, qui
      // n'est lue qu'après. Vide, `Montant` est pris tel quel : il est déjà
      // imputé, comme au format v1.
      //
      // ⚠️ Jamais de colonne détournée : c'est la présence d'une colonne
      // NOUVELLE qui distingue les deux régimes, et l'outil n'a donc jamais à
      // deviner lequel s'applique (§8.1 du format).
      const aUnBrut = brutMontantBrut != null && nettoyerTexte(brutMontantBrut) !== "";
      const colonneMontant = aUnBrut ? COLONNES_TX.montantBrut : COLONNES_TX.montant;
      const brutLu = aUnBrut ? brutMontantBrut : brutMontant;
      const montant = lireNombre(brutLu);
      if (montant === null) {
        rejet(colonneMontant,
          `Montant illisible : « ${nettoyerTexte(brutLu) || "(vide)"} ». ` +
          `Il n'est PAS remplacé par 0 : la ligne est écartée.`);
        continue;
      }
      if (montant <= 0) {
        rejet(colonneMontant,
          `Montant nul ou négatif : ${montant}. Le montant est toujours positif ; ` +
          `c'est la colonne Sens qui dit Débit ou Crédit.`);
        continue;
      }

      const sensBrut = nettoyerTexte(lire(r, "sens"));
      const sensNorm = normaliserCle(sensBrut);
      let dc: string;
      if (sensNorm === "debit") dc = "Débit";
      else if (sensNorm === "credit") dc = "Crédit";
      else {
        rejet(COLONNES_TX.sens,
          `Sens illisible : « ${sensBrut || "(vide)"} ». Attendu « Débit » ou « Crédit », ` +
          `écrits en toutes lettres.`);
        continue;
      }

      const classeBrut = nettoyerTexte(lire(r, "classe"));
      let cat1 = "";
      if (classeBrut) {
        const trouvee = CLASSES_NORM.get(normaliserCle(classeBrut));
        if (!trouvee) {
          rejet(COLONNES_TX.classe,
            `Classe inconnue : « ${classeBrut} ». Attendu ${CLASSES.join(", ")}, ou rien.`);
          continue;
        }
        if (dc === "Crédit") {
          col.ajouter({
            gravite: "avertissement", feuille: nom, ligne, colonne: COLONNES_TX.classe,
            message: `Classe « ${classeBrut} » ignorée : cette ligne est une recette, ` +
                     `et une recette n'est pas une dépense à classer.`,
          });
        } else {
          cat1 = trouvee;
        }
      }

      const cat2 = nettoyerTexte(lire(r, "categorie"));
      if (dc === "Débit" && !cat2) {
        col.ajouter({
          gravite: "avertissement", feuille: nom, ligne, colonne: COLONNES_TX.categorie,
          message: "Dépense sans catégorie : elle compte dans les dépenses et les soldes, " +
                   "mais n'apparaîtra pas dans l'écran Budget mensuel.",
        });
      }

      const label = nettoyerTexte(lire(r, "libelle"));
      const cle = [date, normaliserCle(compte), normaliserCle(type), montant, normaliserCle(label)].join("|");
      const deja = vues.get(cle);
      if (deja) {
        // C.7 — décision alignée sur l'ancien tableur : une opération identique
        // répétée le même jour (deux tickets, deux cafés à 0,40 €) est RÉELLE.
        // On la CONSERVE et on signale, au lieu de la rejeter en silence. Un
        // import de fichier dupliqué reste visible : il produit l'avertissement
        // pour chacune de ses lignes.
        col.ajouter({
          gravite: "avertissement", feuille: nom, ligne, colonne: COLONNES_TX.date,
          message:
            `Doublon strict de ${deja} — même date, même compte, même type, même montant, ` +
            `même libellé. La ligne est CONSERVÉE (deux opérations identiques le même jour ` +
            `arrivent). Si c'est un import en double, retirez-la.`,
        });
      }
      vues.set(cle, `${nom} ligne ${ligne}`);

      // F10 — les deux colonnes remplies : le `Montant` du fichier est gardé
      // pour être comparé au calcul de l'outil, une fois les taux connus.
      const montantFichier = aUnBrut ? lireNombre(brutMontant) : null;

      out.push({
        label, compte, type, date, montant, cat1, cat2,
        ...(aUnBrut ? { estBrut: true as const } : {}),
        ...(montantFichier !== null
          ? { montantFichier, origine: { feuille: nom, ligne } }
          : {}),
        cat3: nettoyerTexte(lire(r, "sousCategorie")),
        cat4: nettoyerTexte(lire(r, "detail")),
        ville: nettoyerTexte(lire(r, "ville")),
        dc,
      });
      compteurs.acceptees++;
    }
  }

  if (prevSansFin.lignes > 0) {
    col.ajouter({
      gravite: "avertissement", feuille: feuilles[0] ?? "Transactions",
      colonne: COLONNES_TX.previsionnel,
      message:
        `${prevSansFin.lignes} ligne(s) prévisionnelle(s) écartée(s) ` +
        `(${prevSansFin.montant.toFixed(2).replace(".", ",")} €). Sans « Fin de relevé » ` +
        `dans la feuille Paramètres, l'outil ne sait pas lesquelles sont échues. ` +
        `Déclarez-la pour compter celles dont la date est passée.`,
    });
  }

  if (!out.length) {
    throw new ErreurClasseur(
      `Aucune transaction exploitable. ${compteurs.rejetees} ligne(s) rejetée(s), ` +
        `${compteurs.ignorees} ignorée(s). Le détail est dans la liste ci-dessous.`
    );
  }

  out.sort((a, b) => a.date.localeCompare(b.date));
  return { transactions: out, feuilles };
}

/** Lit la feuille `Paie`, si elle existe. Son absence n'est pas une erreur. */
function lirePaie(wb: XLSX.WorkBook, col: Collecteur, compteurs: CompteursImport): PaieLue[] {
  const nom = feuilleUnique(wb, "Paie");
  if (!nom) return [];

  const rows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[nom], {
    header: 1, raw: true, defval: null,
  });
  if (!rows.length) return [];

  const idx = indexerColonnes(rows[0] as unknown[], COLONNES_PAIE);
  const manquantes = OBLIGATOIRES_PAIE.filter((c) => idx[c] === undefined);
  if (manquantes.length) {
    throw new ErreurClasseur(
      `Feuille « ${nom} » : colonne(s) obligatoire(s) absente(s) en ligne 1 — ` +
        `${manquantes.map((m) => COLONNES_PAIE[m]).join(", ")}.`
    );
  }

  const lire = (r: unknown[], champ: keyof typeof COLONNES_PAIE) =>
    idx[champ] === undefined ? null : r[idx[champ]];

  const parMois = new Map<string, { p: PaieLue; ligne: number }>();
  const enDoublon = new Set<string>();

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i] as unknown[];
    const ligne = i + 1;
    if (estVide(r)) { compteurs.ignorees++; continue; }
    compteurs.lignesLues++;

    const rejet = (colonne: string, message: string) => {
      compteurs.rejetees++;
      col.ajouter({ gravite: "rejet", feuille: nom, ligne, colonne, message });
    };

    const mk = lireMois(lire(r, "mois"));
    if (!mk) {
      rejet(COLONNES_PAIE.mois,
        `Mois illisible : « ${nettoyerTexte(lire(r, "mois")) || "(vide)"} ». Attendu AAAA-MM.`);
      continue;
    }
    const entreprise = nettoyerTexte(lire(r, "employeur"));
    if (!entreprise) { rejet(COLONNES_PAIE.employeur, "Employeur vide."); continue; }

    const brut = lireNombre(lire(r, "brut"));
    if (brut === null || brut < 0) {
      rejet(COLONNES_PAIE.brut, `Brut illisible ou négatif. Il n'est pas remplacé par 0.`);
      continue;
    }
    const cotSal = lireNombre(lire(r, "cotisations"));
    if (cotSal === null || cotSal < 0) {
      rejet(COLONNES_PAIE.cotisations, `Cotisations illisibles ou négatives.`);
      continue;
    }

    const indem = idx.indemnites === undefined ? 0 : lireNombre(lire(r, "indemnites")) ?? 0;
    const retenues = idx.retenues === undefined ? 0 : lireNombre(lire(r, "retenues")) ?? 0;
    const net = arrondir(brut - cotSal + indem - retenues);

    // La colonne Net, si elle existe, ne sert PAS au calcul : elle contrôle.
    // Une valeur affichée qui ne vient pas d'un calcul vérifiable serait un
    // retour en arrière.
    if (idx.net !== undefined) {
      const declare = lireNombre(lire(r, "net"));
      if (declare !== null && Math.abs(declare - net) > 1) {
        col.ajouter({
          gravite: "avertissement", feuille: nom, ligne, colonne: COLONNES_PAIE.net,
          message: `Net déclaré ${declare} €, net recalculé ${net} €. C'est le calcul qui ` +
                   `fait foi : brut − cotisations + indemnités − autres retenues.`,
        });
      }
    }

    const deja = parMois.get(mk);
    if (deja) {
      enDoublon.add(mk);
      compteurs.rejetees += 2;
      compteurs.acceptees--;
      col.ajouter({
        gravite: "rejet", feuille: nom, ligne, colonne: COLONNES_PAIE.mois,
        message: `Le mois ${mk} apparaît déjà ligne ${deja.ligne}. Les DEUX lignes sont ` +
                 `écartées : additionner en silence doublerait le salaire du mois.`,
      });
      continue;
    }
    parMois.set(mk, { p: { mk, entreprise, brut, cotSal, indem, retenues, net }, ligne });
    compteurs.acceptees++;
  }

  for (const mk of enDoublon) parMois.delete(mk);
  return [...parMois.values()].map((v) => v.p).sort((a, b) => a.mk.localeCompare(b.mk));
}

/** Retrouve un petit tableau par sa cellule d'en-tête, où qu'elle soit. */
function tableauParEnTete(grille: unknown[][], enTete: string): [string, unknown, number][] {
  const cible = normaliserCle(enTete);
  for (let r = 0; r < grille.length; r++) {
    const ligne = grille[r] ?? [];
    for (let c = 0; c < ligne.length; c++) {
      if (normaliserCle(ligne[c]) !== cible) continue;
      const out: [string, unknown, number][] = [];
      for (let i = r + 1; i < grille.length; i++) {
        const cle = nettoyerTexte((grille[i] ?? [])[c]);
        if (cle) out.push([cle, (grille[i] ?? [])[c + 1], i + 1]);
      }
      return out;
    }
  }
  return [];
}

/**
 * F12 — la `Fin de relevé`, lue sans rien signaler. Même règle que
 * `lireParametres` : les deux bornes lisibles, et dans l'ordre, ou rien.
 */
function lireFinDeReleve(wb: XLSX.WorkBook): string | null {
  const nom = feuilleUnique(wb, "Paramètres");
  if (!nom) return null;
  const grille = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[nom], {
    header: 1, raw: true, defval: null,
  });
  const params = new Map<string, unknown>();
  for (const [cle, valeur] of tableauParEnTete(grille, "Paramètre")) {
    params.set(normNom(cle), valeur);
  }
  const debut = lireDate(params.get(normNom("Début de relevé")) ?? null);
  const fin = lireDate(params.get(normNom("Fin de relevé")) ?? null);
  return debut && fin && fin >= debut ? fin : null;
}

/** Lit la feuille `Paramètres`, si elle existe. */
function lireParametres(wb: XLSX.WorkBook, col: Collecteur): ParametresLus {
  const vide: ParametresLus = {
    versionFormat: null, couverture: null, pret: null, soldes: {}, config: configVide(),
  };
  const nom = feuilleUnique(wb, "Paramètres");
  if (!nom) return vide;

  const grille = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[nom], {
    header: 1, raw: true, defval: null,
  });

  const params = new Map<string, { v: unknown; ligne: number }>();
  for (const [cle, valeur, ligne] of tableauParEnTete(grille, "Paramètre")) {
    params.set(normNom(cle), { v: valeur, ligne });
  }
  const lireParam = (cle: string) => params.get(normNom(cle));

  const versionFormat = lireNombre(lireParam("Version du format")?.v ?? null);

  // ── Bornes de relevé : les deux, ou aucune ───────────────────────────
  const dParam = lireParam("Début de relevé");
  const fParam = lireParam("Fin de relevé");
  let couverture: ParametresLus["couverture"] = null;
  if (dParam || fParam) {
    const debut = lireDate(dParam?.v ?? null);
    const fin = lireDate(fParam?.v ?? null);
    if (!debut || !fin) {
      col.ajouter({
        gravite: "avertissement", feuille: nom,
        ligne: (dParam ?? fParam)?.ligne,
        colonne: "Valeur",
        message: "Bornes de relevé incomplètes ou illisibles — il faut « Début de relevé » ET " +
                 "« Fin de relevé ». La couverture sera déduite des transactions, ce qui écarte " +
                 "le premier et le dernier mois des moyennes.",
      });
    } else if (fin < debut) {
      col.ajouter({
        gravite: "avertissement", feuille: nom, ligne: fParam?.ligne, colonne: "Valeur",
        message: `Fin de relevé (${fin}) antérieure au début (${debut}) — bornes ignorées.`,
      });
    } else {
      couverture = { debut, fin };
    }
  }

  // ── Prêt : tout ou rien, en deux formes (E.1) ────────────────────────
  // Forme « mensualité » (historique) : montant + mensualité + échéances.
  // Forme « taux » (v2.1) : montant + taux annuel + durée (mois) — la
  // mensualité est calculée. Les deux présentes doivent concorder à 1 €
  // près (E2), sinon le bloc entier est refusé.
  const montant = lireNombre(lireParam("Prêt - montant")?.v ?? null);
  const mensualite = lireNombre(lireParam("Prêt - mensualité")?.v ?? null);
  const echeances = lireNombre(lireParam("Prêt - nombre d'échéances")?.v ?? null);
  const tauxAnnuel = lireTaux(lireParam("Prêt - taux annuel")?.v ?? null);
  const dureeMois = lireNombre(lireParam("Prêt - durée (mois)")?.v ?? null);

  // ── La date du prêt — lot F.1, décision O5 ───────────────────────────
  // `date de début` et `première échéance` sont deux noms du MÊME mois :
  // celui de l'échéance n° 1. Une valeur écrite mais illisible est dite,
  // jamais devinée ; deux valeurs qui se contredisent refusent le bloc.
  const brutDebut = lireParam("Prêt - date de début")?.v ?? null;
  const brutPremiere = lireParam("Prêt - première échéance")?.v ?? null;
  const ecrit = (v: unknown) => v != null && nettoyerTexte(v) !== "";
  const moisDebut = lireMois(brutDebut);
  const moisPremiere = lireMois(brutPremiere);
  let dateIllisible = false;
  for (const [libelle, brut, mois] of [
    ["date de début", brutDebut, moisDebut],
    ["première échéance", brutPremiere, moisPremiere],
  ] as const) {
    if (ecrit(brut) && !mois) {
      dateIllisible = true;
      col.ajouter({
        gravite: "avertissement", feuille: nom, colonne: "Valeur",
        message:
          `Prêt — ${libelle} illisible : « ${nettoyerTexte(brut)} ». Écrivez un ` +
          `mois (AAAA-MM) ou une date. Le bloc Prêt entier est ignoré.`,
      });
    }
  }
  const datesContradictoires = !!moisDebut && !!moisPremiere && moisDebut !== moisPremiere;
  if (datesContradictoires) {
    col.ajouter({
      gravite: "avertissement", feuille: nom, colonne: "Valeur",
      message:
        `Bloc Prêt incohérent — « date de début » dit ${moisDebut}, « première ` +
        `échéance » dit ${moisPremiere}. Ce sont deux noms du même mois (celui de ` +
        `l'échéance n° 1) : le bloc entier est refusé. Gardez-en une seule.`,
    });
  }
  const moisPret = moisDebut ?? moisPremiere;
  const dateDebut = moisPret ?? "";
  const premiere = moisPremiere ?? "";

  const formeTaux =
    montant !== null && montant > 0 &&
    tauxAnnuel !== null &&
    dureeMois !== null && dureeMois > 0;
  const formeMensualite =
    montant !== null && montant > 0 &&
    mensualite !== null && mensualite > 0 &&
    echeances !== null && echeances > 0;

  let pret: ParametresLus["pret"] = null;

  if (dateIllisible || datesContradictoires) {
    // Déjà dit plus haut : le bloc est ignoré, rien n'est deviné.
  } else if (formeTaux && !moisPret) {
    // O5 — la forme « taux » calcule l'échéancier depuis sa date (F1). Sans
    // date, elle produirait une position inventée : refusée, et dit.
    col.ajouter({
      gravite: "avertissement", feuille: nom, colonne: "Valeur",
      message:
        "Bloc Prêt incomplet — la forme « taux » demande aussi « Prêt — date de " +
        "début » (le mois de la première échéance). Sans elle, l'outil ne peut pas " +
        "situer votre prêt : le bloc entier est ignoré.",
    });
  } else if (formeTaux) {
    const mensualiteCalc = mensualiteDepuisTaux(montant!, tauxAnnuel!, dureeMois!);
    if (formeMensualite && Math.abs(mensualiteCalc - mensualite!) > 1) {
      col.ajouter({
        gravite: "avertissement", feuille: nom, colonne: "Valeur",
        message:
          `Bloc Prêt incohérent — la forme « taux » donne une mensualité de ` +
          `${mensualiteCalc.toFixed(2)} €, la forme « mensualité » en déclare ` +
          `${mensualite!.toFixed(2)} €. Écart supérieur à 1 € : le bloc entier est ` +
          `refusé. Corrigez l'une des deux, ou n'en gardez qu'une.`,
      });
    } else {
      pret = {
        montant: montant!, mensualite: mensualiteCalc, echeances: dureeMois!,
        tauxAnnuel: tauxAnnuel!,
        ...(dateDebut ? { dateDebut } : {}),
        ...(premiere ? { premiereEcheance: premiere } : {}),
      };
    }
  } else if (formeMensualite) {
    pret = {
      montant: montant!, mensualite: mensualite!, echeances: echeances!,
      // F1 : la date, quand elle est donnée, situe aussi un prêt de forme
      // « mensualité ». Sans elle, la position est estimée (F8).
      ...(dateDebut ? { dateDebut } : {}),
      ...(premiere ? { premiereEcheance: premiere } : {}),
    };
  } else {
    const nbChamps =
      [montant, mensualite, echeances, tauxAnnuel, dureeMois].filter((x) => x !== null).length +
      (dateDebut ? 1 : 0);
    if (nbChamps > 0) {
      col.ajouter({
        gravite: "avertissement", feuille: nom, colonne: "Valeur",
        message:
          "Bloc Prêt incomplet — il faut soit (montant, date de début, taux annuel, " +
          "durée), soit (montant, mensualité, nombre d'échéances). Le bloc entier est ignoré : un " +
          "montant réel accolé à une valeur par défaut produirait un échéancier " +
          "crédible et faux.",
      });
    }
  }

  // ── La configuration déclarée (lot C.2) ──────────────────────────────
  //
  // Le tableau des soldes de départ du format v1 EST le tableau des comptes,
  // à deux colonnes. Il n'y en a donc qu'un, et c'est lui qui donne les
  // soldes — après validation, pas avant. Voir §4.6 du contrat.
  const brute = lireConfigBrute(grille, nom, lireParam, (a) => col.ajouter(a));
  const { config, anomalies } = validerConfig(brute);
  for (const a of anomalies) col.ajouter(a);

  const soldes: Record<string, number> = Object.create(null);
  for (const c of config.comptes) {
    if (c.soldeDepart !== null) soldes[c.libelle] = c.soldeDepart;
  }

  return { versionFormat, couverture, pret, soldes, config };
}

/**
 * Applique le taux de participation aux lignes qui portent un `Montant brut`.
 *
 * ⚠️ UNE SECONDE PASSE, et pas un calcul en ligne. Le taux vient du tableau
 * `Comptes` de la feuille `Paramètres`, qui n'est lue qu'APRÈS les
 * transactions. Faire l'inverse — lire les paramètres d'abord — aurait
 * réordonné toutes les anomalies du rapport, dont l'ordre est vérifié par les
 * tests du lot B.
 *
 * Décision D1. Un compte non déclaré n'a pas de taux : son montant brut est
 * pris tel quel, à 100 %. L'avertissement « compte absent du tableau
 * Comptes » le dit déjà — inutile de le redire ici.
 *
 * Le partage lui-même n'émet AUCUNE anomalie, et c'est délibéré. Dire « 2
 * lignes ont été partagées selon leur taux » est une INFORMATION : rien ne
 * cloche, l'outil a fait ce que le fichier demandait. L'aperçu d'import le
 * dit dans le bloc « Configuration lue ».
 *
 * F10 (lot F.2bis) — DEUX avertissements, parce que là quelque chose cloche :
 *  - le `Montant` que le fichier a calculé ne correspond pas au calcul de
 *    l'outil (un taux changé sans recalcul du fichier) ;
 *  - un compte déclaré avec un taux n'a aucune ligne en `Montant brut` : le
 *    taux ne s'appliquera jamais, en silence.
 */
function appliquerParticipation(
  transactions: TransactionLue[],
  config: BudgetConfig,
  feuille: string,
  col: Collecteur
): void {
  const taux = new Map(
    config.comptes.map((c) => [normaliserCle(c.libelle), c.participation])
  );

  // F10 — concordance : un écart par COMPTE, chiffré, jamais un par ligne
  // (la leçon du plafond de 200 anomalies, lot C.2).
  const discordances = new Map<
    string,
    { lignes: number; premiere: { feuille: string; ligne: number }; calcule: number; lu: number }
  >();

  for (const t of transactions) {
    if (t.estBrut) {
      t.montant = arrondir(t.montant * (taux.get(normaliserCle(t.compte)) ?? 1));
      if (t.montantFichier !== undefined && Math.abs(t.montant - t.montantFichier) > 0.005) {
        const d = discordances.get(t.compte);
        if (d) d.lignes++;
        else discordances.set(t.compte, {
          lignes: 1, premiere: t.origine!, calcule: t.montant, lu: t.montantFichier,
        });
      }
    }
    delete t.montantFichier;
    delete t.origine;
  }

  const eur = (x: number) => `${x.toFixed(2).replace(".", ",")} €`;
  for (const [compte, d] of discordances) {
    col.ajouter({
      gravite: "avertissement", feuille: d.premiere.feuille, ligne: d.premiere.ligne,
      colonne: COLONNES_TX.montant,
      message:
        `« ${compte} » : sur ${d.lignes} ligne(s), le « Montant » du fichier ne ` +
        `correspond pas au « Montant brut » × le taux de participation déclaré. ` +
        `Première : ${eur(d.lu)} dans le fichier, ${eur(d.calcule)} calculé par l'outil. ` +
        `L'outil garde SON calcul. Le taux a-t-il changé sans que le fichier soit recalculé ?`,
    });
  }

  // F10 — un taux déclaré qui ne s'appliquera jamais : le compte n'a aucune
  // ligne en `Montant brut`, ses montants sont pris tels quels.
  const parCompte = new Map<string, { lignes: number; avecBrut: number }>();
  for (const t of transactions) {
    const k = normaliserCle(t.compte);
    const c = parCompte.get(k) ?? { lignes: 0, avecBrut: 0 };
    c.lignes++;
    if (t.estBrut) c.avecBrut++;
    parCompte.set(k, c);
  }
  for (const c of config.comptes) {
    if (typeof c.participation !== "number" || c.participation === 1) continue;
    const vu = parCompte.get(normaliserCle(c.libelle));
    if (!vu || vu.avecBrut > 0) continue;
    col.ajouter({
      gravite: "avertissement", feuille, colonne: COLONNES_TX.montantBrut,
      message:
        `« ${c.libelle} » est déclaré à ${Math.round(c.participation * 100)} % de ` +
        `participation, mais aucune de ses ${vu.lignes} ligne(s) n'a de « Montant brut ». ` +
        `Le taux ne s'applique pas : ses montants sont pris tels quels. Saisissez le ` +
        `montant payé en entier dans « Montant brut » pour que l'outil applique le taux.`,
    });
  }
}

/**
 * Signale les comptes qui portent des transactions sans être déclarés.
 *
 * ⚠️ UN AVERTISSEMENT PAR COMPTE, CHIFFRÉ — pas un par ligne. Avant le lot
 * C.2, un compte non reconnu produisait un avertissement à CHAQUE ligne : sur
 * un classeur réel, 306 lignes sur un même compte saturaient le plafond de
 * 200 anomalies et chassaient de la liste tout le reste. Le message dit
 * maintenant combien de lignes et combien d'euros sont concernés.
 *
 * ⚠️ LOT C.4 — LE SECOND MESSAGE A DISPARU, PARCE QU'IL EST DEVENU FAUX.
 *
 * Jusqu'au lot C.3, un compte absent de la liste écrite dans `accounts.ts`
 * n'avait PAS de solde : `useBalances` appliquait des règles nommées compte
 * par compte. L'avertissement le disait, et il disait vrai.
 *
 * Depuis le C.4, un compte non déclaré a bel et bien un solde — calculé sur
 * ses propres crédits et débits. Il n'a simplement ni taux, ni compte lié, ni
 * solde de départ. Garder l'ancien message aurait été pire que se taire : un
 * avertissement faux apprend à ignorer les avertissements.
 *
 * Il ne reste donc qu'une référence : le tableau `Comptes`, quand il existe.
 * Quand il n'existe pas, l'aperçu d'import le dit déjà une fois, en toutes
 * lettres — inutile de le répéter compte par compte.
 */
function signalerComptesNonDeclares(
  transactions: TransactionLue[],
  config: BudgetConfig,
  feuille: string,
  col: Collecteur
): void {
  if (config.comptes.length === 0) return;
  const connus = new Set(config.comptes.map((c) => normaliserCle(c.libelle)));

  const inconnus = new Map<string, { lignes: number; montant: number }>();
  for (const t of transactions) {
    if (connus.has(normaliserCle(t.compte))) continue;
    const e = inconnus.get(t.compte) ?? { lignes: 0, montant: 0 };
    e.lignes++;
    e.montant = arrondir(e.montant + t.montant);
    inconnus.set(t.compte, e);
  }

  for (const [compte, e] of inconnus) {
    const chiffre = `${e.lignes} ligne${e.lignes > 1 ? "s" : ""}, ${e.montant.toFixed(2)} €`;
    col.ajouter({
      gravite: "avertissement",
      feuille,
      colonne: COLONNES_TX.compte,
      message:
        `« ${compte} » porte des transactions (${chiffre}) mais n'est pas déclaré dans le ` +
        `tableau Comptes de la feuille Paramètres. Il n'aura ni taux de participation, ` +
        `ni compte lié, ni solde de départ.`,
    });
  }
}

/**
 * F.2 — contrôle de cohérence du prêt, dans l'aperçu d'import.
 * Un avertissement, jamais un rejet : l'import a lieu, et l'écart est dit.
 */
function signalerPretIncoherent(
  transactions: TransactionLue[],
  parametres: ParametresLus,
  col: Collecteur
): void {
  const p = parametres.pret;
  if (!p) return;
  const config: Config = {
    init: {},
    demo: false,
    ...(parametres.config.estVide ? {} : { parametrage: parametres.config }),
    pret: {
      montant: p.montant, mensualite: p.mensualite, echeances: p.echeances,
      ...(p.tauxAnnuel != null ? { taux_annuel: p.tauxAnnuel } : {}),
      ...(p.dateDebut ? { date_debut: p.dateDebut } : {}),
    },
  };
  const tx: Transaction[] = transactions.map((t) => ({ ...t, monthKey: t.date.slice(0, 7) }));
  const { controle } = calculerPret(tx, config, construireRegles(config));
  if (controle.etat !== "diverge") return;
  col.ajouter({
    gravite: "avertissement", feuille: "Paramètres", colonne: "Valeur",
    message: controle.message,
  });
}

/** La date du jour en heure LOCALE, comme AUJOURDHUI() d'Excel. */
function aujourdhuiLocal(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Un relevé gardé, avec sa ligne et le texte brut de sa « Catégorie ». */
interface ReleveEnCours {
  releve: ReleveSoldeLu;
  ligne: number;
  brutCategorie: string;
}

/**
 * v2.4 — donne à chaque compte d'épargne SA catégorie, la même sur tous ses
 * relevés. Ne sert que si la feuille a la colonne « Catégorie ».
 *
 * Règles (une catégorie ne change pas d'un mois à l'autre) :
 *   - une case vide ne dit rien : elle ne contredit pas les autres lignes ;
 *   - aucune valeur reconnue : « Autre épargne » ;
 *   - deux valeurs reconnues différentes : la plus récente est gardée, avec
 *     un avertissement ;
 *   - une valeur inconnue : ignorée, avec un avertissement ;
 *   - une catégorie sur un relevé qui n'est pas de l'épargne : ignorée, avec
 *     un avertissement.
 * Un avertissement par compte et par cas, jamais un par ligne : une valeur
 * mal écrite sur 24 mois donne un message, pas 24. Aucun relevé n'est écarté :
 * les compteurs et les montants ne changent pas.
 */
function attribuerCategories(gardes: ReleveEnCours[], col: Collecteur, feuille: string): void {
  const parCompte = new Map<string, ReleveEnCours[]>();
  for (const g of gardes) {
    const liste = parCompte.get(g.releve.compte);
    if (liste) liste.push(g);
    else parCompte.set(g.releve.compte, [g]);
  }
  const avertir = (ligne: number, message: string) =>
    col.ajouter({ gravite: "avertissement", feuille, ligne, colonne: COLONNES_PATRIMOINE.categorie, message });
  const lignesDe = (l: ReleveEnCours[]) => {
    const n = l.map((x) => x.ligne).sort((a, b) => a - b);
    return n.length === 1 ? `ligne ${n[0]}` : `lignes ${n.slice(0, -1).join(", ")} et ${n[n.length - 1]}`;
  };

  for (const [compte, liste] of parCompte) {
    const epargne = liste.filter((g) => g.releve.nature === "Epargne");

    const horsEpargne = liste.filter((g) => g.releve.nature !== "Epargne" && g.brutCategorie !== "");
    if (horsEpargne.length) {
      avertir(Math.min(...horsEpargne.map((g) => g.ligne)),
        `Catégorie ignorée pour « ${compte} » (${lignesDe(horsEpargne)}) : elle ne sert qu'à un ` +
        `compte d'épargne. Videz la case, ou mettez Epargne dans « ${COLONNES_PATRIMOINE.nature} ».`);
    }

    const inconnues = new Map<string, ReleveEnCours[]>();
    const reconnues: { g: ReleveEnCours; categorie: CategorieEpargne }[] = [];
    for (const g of epargne) {
      if (g.brutCategorie === "") continue;
      const categorie = CATEGORIES_PAR_CLE.get(cleCategorie(g.brutCategorie));
      if (categorie) reconnues.push({ g, categorie });
      else {
        const l = inconnues.get(g.brutCategorie);
        if (l) l.push(g);
        else inconnues.set(g.brutCategorie, [g]);
      }
    }
    for (const [valeur, l] of inconnues) {
      avertir(Math.min(...l.map((g) => g.ligne)),
        `Catégorie inconnue pour « ${compte} » : « ${valeur} » (${lignesDe(l)}). Elle est ignorée. ` +
        `Attendu : ${CATEGORIES_EPARGNE.join(", ")}, ou une case vide.`);
    }

    // La plus récente : date la plus grande ; à date égale, la ligne la plus basse.
    reconnues.sort((a, b) => a.g.releve.date.localeCompare(b.g.releve.date) || a.g.ligne - b.g.ligne);
    const retenue = reconnues.length ? reconnues[reconnues.length - 1] : null;
    const distinctes = [...new Set(reconnues.map((x) => x.categorie))];
    if (retenue && distinctes.length > 1) {
      const autres = reconnues.filter((x) => x.categorie !== retenue.categorie);
      avertir(Math.min(...autres.map((x) => x.g.ligne)),
        `« ${compte} » a plusieurs catégories : ${distinctes.map((c) => `« ${c} »`).join(", ")}. ` +
        `Une catégorie ne change pas d'un mois à l'autre : la plus récente est gardée, ` +
        `« ${retenue.categorie} » (ligne ${retenue.g.ligne}).`);
    }

    const categorie = retenue ? retenue.categorie : CATEGORIE_PAR_DEFAUT;
    for (const g of epargne) g.releve.categorie = categorie;
  }
}

/**
 * D-1 — lit la feuille `Patrimoine`, si elle existe. Son absence n'est pas une
 * erreur : rend `null`, et le rapport ne change pas.
 *
 * Recopié du site privé (`parsePatrimoineSheet`, après P6), au style de ce
 * lecteur : chaque ligne écartée pour une raison anormale est NOMMÉE (feuille,
 * ligne, colonne). La feuille est facultative : tout est AVERTISSEMENT, rien ne
 * bloque l'import.
 *
 * Une ligne est gardée si : nom du compte rempli ET montant lisible ET date
 * dépassée ET nature connue.
 *
 * ⚠️ « DATE DÉPASSÉE » SE JUGE SUR L'HORLOGE — décision Q1 du plan 33.
 * C'est l'exception à la règle de F12 (« jamais l'horloge ») : la feuille
 * porte sa propre colonne « Date dépassée », `AUJOURDHUI() > Date`, et l'outil
 * refait le même calcul. Le 28/10/2026, le relevé du 31/10/2026 n'est pas pris ;
 * il le sera le 01/11/2026. L'échéancier du prêt, prérempli jusqu'en 2042,
 * reste donc de côté.
 *
 * Montant vide = « pas encore saisi » : jamais 0, et pas de message — les
 * lignes des mois à venir sont préparées vides, c'est normal. Montant écrit
 * mais illisible : écarté AVEC un avertissement (constat P5 du privé). Il est
 * lu par `lireNombre`, comme une transaction : « 1 234,56 » tapé en texte est
 * lu (décision Q2).
 */
function lirePatrimoine(
  wb: XLSX.WorkBook,
  col: Collecteur,
  aujourdhui: string
): PatrimoineLu | null {
  const candidats = wb.SheetNames.filter((n) => normNom(n) === normNom("Patrimoine"));
  if (!candidats.length) return null;

  const compteurs: CompteursPatrimoine = {
    lignesLues: 0, gardees: 0, futures: 0, nonSaisies: 0, ignorees: 0,
  };
  const vide = (): PatrimoineLu => ({ releves: [], nbComptes: 0, dernierMois: "", compteurs });

  // Q3 — deux feuilles à la casse près : la feuille est ignorée, l'import
  // passe. (Pour la paie, le fichier entier est refusé ; mais cette feuille-ci
  // est facultative, elle ne doit jamais bloquer.)
  if (candidats.length > 1) {
    col.ajouter({
      gravite: "avertissement", feuille: candidats.join(" / "),
      message:
        `Deux feuilles portent le même nom à la casse près : « ${candidats.join(" » et « ")} ». ` +
        `Les soldes ne sont pas lus. Renommez-en une.`,
    });
    return vide();
  }

  const nom = candidats[0];
  const ws = wb.Sheets[nom];
  const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: true, defval: null });
  // Numéro de ligne tel que le tableur l'affiche, même si la plage de la
  // feuille ne commence pas en ligne 1 (segments Excel au-dessus du tableau).
  const premiere = ws?.["!ref"] ? XLSX.utils.decode_range(ws["!ref"]).s.r + 1 : 1;

  // Ligne d'en-tête CHERCHÉE : la première qui porte « Transaction » ET
  // « Montant ». Les lignes au-dessus (titre, segments) sont ignorées.
  const iEntete = rows.slice(0, LIGNES_ENTETE_PATRIMOINE).findIndex((r) => {
    const cles = (r ?? []).map(normaliserCle);
    return cles.includes(normaliserCle(COLONNES_PATRIMOINE.compte)) &&
      cles.includes(normaliserCle(COLONNES_PATRIMOINE.montant));
  });
  if (iEntete < 0) {
    col.ajouter({
      gravite: "avertissement", feuille: nom,
      message:
        `Les soldes ne sont pas lus : ligne d'en-tête introuvable. Il faut, dans les ` +
        `${LIGNES_ENTETE_PATRIMOINE} premières lignes, une ligne avec les colonnes ` +
        `« ${COLONNES_PATRIMOINE.compte} » et « ${COLONNES_PATRIMOINE.montant} ».`,
    });
    return vide();
  }

  const idx = indexerColonnes(rows[iEntete] as unknown[], COLONNES_PATRIMOINE, nom);
  const manquantes = OBLIGATOIRES_PATRIMOINE.filter((c) => idx[c] === undefined);
  if (manquantes.length) {
    col.ajouter({
      gravite: "avertissement", feuille: nom, ligne: premiere + iEntete,
      message:
        `Les soldes ne sont pas lus : colonne(s) absente(s) de la ligne d'en-tête — ` +
        `${manquantes.map((m) => COLONNES_PATRIMOINE[m]).join(", ")}.`,
    });
    return vide();
  }

  const lire = (r: unknown[], champ: keyof typeof COLONNES_PATRIMOINE) =>
    idx[champ] === undefined ? null : r[idx[champ]];

  const parCompteMois = new Map<string, ReleveEnCours>();

  for (let i = iEntete + 1; i < rows.length; i++) {
    const r = (rows[i] ?? []) as unknown[];
    const ligne = premiere + i;

    const compte = nettoyerTexte(lire(r, "compte"));
    if (!compte) continue;
    compteurs.lignesLues++;

    const ecarter = (colonne: string, message: string) => {
      compteurs.ignorees++;
      col.ajouter({ gravite: "avertissement", feuille: nom, ligne, colonne, message });
    };

    const brutMontant = lire(r, "montant");
    if (brutMontant == null || nettoyerTexte(brutMontant) === "") {
      compteurs.nonSaisies++;
      continue;
    }
    const montant = lireNombre(brutMontant);
    if (montant === null) {
      ecarter(COLONNES_PATRIMOINE.montant,
        `Montant illisible : « ${nettoyerTexte(brutMontant)} ». Il n'est PAS remplacé ` +
        `par 0 : le solde de « ${compte} » est ignoré pour cette ligne.`);
      continue;
    }

    const brutDate = lire(r, "date");
    const date = lireDate(brutDate);
    if (!date) {
      ecarter(COLONNES_PATRIMOINE.date,
        `Date illisible : « ${nettoyerTexte(brutDate) || "(vide)"} ». ` +
        `Attendu une date, ou JJ/MM/AAAA, ou AAAA-MM-JJ.`);
      continue;
    }

    // Date pas encore dépassée : l'échéancier du prêt, prérempli. Normal,
    // donc compté sans message.
    if (date >= aujourdhui) {
      compteurs.futures++;
      continue;
    }

    const brutNature = nettoyerTexte(lire(r, "nature"));
    const nature = NATURES_PATRIMOINE.get(normaliserCle(brutNature));
    if (!nature) {
      ecarter(COLONNES_PATRIMOINE.nature,
        `Nature inconnue : « ${brutNature || "(vide)"} ». Attendu Epargne, Liquidité ` +
        `ou Immobilier.`);
      continue;
    }

    const releve: ReleveSoldeLu = {
      ordre: lireNombre(lire(r, "ordre")),
      compte,
      nature,
      banque: nettoyerTexte(lire(r, "banque")),
      mk: date.slice(0, 7),
      date,
      montant,
    };

    // Un seul solde par compte et par mois : le plus récent. À date égale,
    // la ligne la plus basse (la dernière saisie).
    const cle = `${compte}\u0000${releve.mk}`;
    const deja = parCompteMois.get(cle);
    if (deja) {
      const garderNouveau = releve.date >= deja.releve.date;
      const [gardee, ecartee] = garderNouveau ? [ligne, deja.ligne] : [deja.ligne, ligne];
      compteurs.ignorees++;
      col.ajouter({
        gravite: "avertissement", feuille: nom, ligne: ecartee, colonne: COLONNES_PATRIMOINE.date,
        message:
          `Deux soldes pour « ${compte} » en ${releve.mk} (lignes ${Math.min(gardee, ecartee)} ` +
          `et ${Math.max(gardee, ecartee)}). Seul le plus récent est gardé : ligne ${gardee}.`,
      });
      if (!garderNouveau) continue;
    }
    parCompteMois.set(cle, { releve, ligne, brutCategorie: nettoyerTexte(lire(r, "categorie")) });
  }

  // v2.4 — la catégorie, une par compte, seulement si la colonne existe.
  if (idx.categorie !== undefined) attribuerCategories([...parCompteMois.values()], col, nom);

  const releves = [...parCompteMois.values()].map((v) => v.releve).sort((a, b) =>
    a.mk.localeCompare(b.mk) ||
    (a.ordre ?? Infinity) - (b.ordre ?? Infinity) ||
    a.compte.localeCompare(b.compte)
  );
  compteurs.gardees = releves.length;

  return {
    releves,
    nbComptes: new Set(releves.map((r) => r.compte)).size,
    dernierMois: releves.length ? releves[releves.length - 1].mk : "",
    compteurs,
  };
}

// ─────────────────────────────────────────────────────────────────────────
// POINT D'ENTRÉE
// ─────────────────────────────────────────────────────────────────────────

/**
 * Lit un classeur au format public et rend un rapport complet.
 *
 * Lève `ErreurClasseur` seulement quand il n'y a rien d'exploitable : format
 * non reconnu, colonne obligatoire absente, aucune transaction valide. Tout le
 * reste vit dans le rapport, ligne par ligne.
 */
export function lireClasseurPublic(
  wb: XLSX.WorkBook,
  options: OptionsLecture = {}
): RapportImport {
  const col = new Collecteur();
  const compteurs: CompteursImport = {
    lignesLues: 0, acceptees: 0, rejetees: 0, ignorees: 0, avertissements: 0,
  };

  // F12 — la `Fin de relevé` est lue AVANT les transactions, en silence : elle
  // dit quelles lignes prévisionnelles sont échues. Ses anomalies éventuelles
  // sont émises plus bas, par `lireParametres`, une seule fois.
  const { transactions, feuilles } = lireTransactions(wb, col, compteurs, lireFinDeReleve(wb));
  const paie = lirePaie(wb, col, compteurs);
  const parametres = lireParametres(wb, col);

  // ⚠️ APRÈS la lecture des paramètres, elle aussi : le taux de participation
  // vient du tableau `Comptes` (D1).
  appliquerParticipation(transactions, parametres.config, feuilles[0] ?? "Transactions", col);

  // ⚠️ APRÈS la lecture des paramètres, et pas pendant celle des
  // transactions : c'est le tableau `Comptes` qui dit désormais quels comptes
  // sont déclarés, et il n'est connu qu'ici.
  signalerComptesNonDeclares(transactions, parametres.config, feuilles[0] ?? "Transactions", col);

  // F.2 — l'aperçu d'import dit, lui aussi, quand les transactions ne
  // concordent pas avec le prêt déclaré. Même calcul que l'écran Prêt : une
  // seule source, sinon les deux messages divergent le jour où l'un change.
  signalerPretIncoherent(transactions, parametres, col);

  // D-1 — la feuille `Patrimoine`, lue EN DERNIER : ses avertissements ne
  // peuvent pas chasser ceux des transactions du plafond d'affichage.
  const patrimoine = lirePatrimoine(wb, col, options.aujourdhui ?? aujourdhuiLocal());

  compteurs.avertissements = col.avertissements;

  return {
    transactions,
    paie,
    parametres,
    anomalies: col.anomalies,
    anomaliesNonListees: col.nonListees,
    compteurs,
    feuillesLues: feuilles,
    // Clé ajoutée SEULEMENT si la feuille existe : sans elle, rapport identique.
    ...(patrimoine ? { patrimoine } : {}),
  };
}
