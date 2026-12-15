#!/usr/bin/env node
/**
 * Générateur des données de démonstration.
 *
 *   node scripts/generate-demo-data.mjs
 *
 * Produit dans `public/data/` :
 *   transactions.json  2 ans de mouvements (encodage dictionnaire)
 *   salary.json        5 ans de paie
 *   config.json        soldes de départ, prêt, couverture déclarée
 *   budgets.json       objectifs de budget par catégorie
 *   references.json    inflation INSEE et SMIC — données publiques, sourcées
 *   patrimoine.json    soldes de fin de mois par compte (feuille Patrimoine)
 *
 * ── DEUX RÈGLES NON NÉGOCIABLES ─────────────────────────────────────────
 *
 * 1. GRAINE FIXE. Deux exécutions donnent des fichiers identiques, octet
 *    pour octet. Aucun appel à `Date.now()`, `Math.random()` ni au fuseau
 *    horaire de la machine. Les bornes de période sont écrites en dur.
 *    Conséquence assumée : le « mois courant » de la démo reste septembre
 *    2026. Un jeu qui bouge à chaque exécution rendrait tout écart de test
 *    ininterprétable.
 *
 * 2. SEULE LA STRUCTURE DE CONFIGURATION EST RÉELLE (lot E, E4 révisé au
 *    lot G). Comptes, natures, taux et comptes liés reprennent une
 *    configuration réelle, RECOPIÉE À LA MAIN, sous des NOMS GÉNÉRIQUES
 *    (Banque A, Banque B…). Aucun nom réel n'entre ici. Tout le reste
 *    est inventé : montants, dates, libellés, marchands, villes et
 *    employeurs. Rien n'a été copié, transformé ni échantillonné depuis un
 *    classeur réel — ce script n'importe que de quoi ÉCRIRE, il ne peut lire
 *    aucun fichier.
 *
 * Seule exception à la règle 2, et c'est voulu : `references.json` contient
 * de VRAIES données publiques (inflation INSEE, SMIC), avec leur source et
 * leur date de consultation. Une comparaison du pouvoir d'achat n'a aucun
 * sens face à une inflation inventée.
 */

import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ICI = dirname(fileURLToPath(import.meta.url));
// SORTIE_DEMO permet de rediriger l'écriture vers un dossier temporaire —
// le garde-fou de reproductibilité (E.3) s'en sert pour régénérer sans
// toucher public/data/. Sans la variable, on écrit dans public/data/.
const SORTIE = process.env.SORTIE_DEMO || join(ICI, "..", "public", "data");

// ═══════════════════════════════════════════════════════════════════════
// 1. ALÉATOIRE REPRODUCTIBLE
// ═══════════════════════════════════════════════════════════════════════

const GRAINE = 20260915;

/** mulberry32 — court, rapide, suffisant pour un jeu de démonstration. */
function creerAleatoire(graine) {
  let a = graine >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const alea = creerAleatoire(GRAINE);

const entre = (min, max) => min + alea() * (max - min);
const entier = (min, max) => Math.floor(entre(min, max + 1));
const piocher = (liste) => liste[Math.floor(alea() * liste.length)];
const euros = (v) => Math.round(v * 100) / 100;
/** Vrai avec la probabilité p. */
const parfois = (p) => alea() < p;

// ═══════════════════════════════════════════════════════════════════════
// 2. PÉRIODE
// ═══════════════════════════════════════════════════════════════════════

const TX_PREMIER_MOIS = "2024-09";
const TX_DERNIER_MOIS = "2026-09";
const TX_DERNIER_JOUR = 15; // le dernier mois est volontairement partiel

const PAIE_PREMIER_MOIS = "2021-09";
const PAIE_DERNIER_MOIS = "2026-08";

/**
 * Mois intérieur SANS AUCUNE DÉPENSE — seul le salaire y tombe.
 * C'est le cas que traite la règle de couverture (docs/CONTRAT_COUVERTURE.md) :
 * un mois couvert sans dépense vaut 0 €, il compte au dénominateur des
 * moyennes, il n'est pas « absent ». Il doit être visible dans la démo.
 */
const MOIS_SANS_DEPENSE = "2025-07";

/** Mois volontairement incomplets — peu de lignes, comme un relevé partiel. */
const MOIS_INCOMPLETS = new Set(["2025-02", "2026-03"]);

function moisSuivant(mk) {
  const [y, m] = mk.split("-").map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
}

function listerMois(debut, fin) {
  const out = [];
  let mk = debut;
  while (mk <= fin) {
    out.push(mk);
    mk = moisSuivant(mk);
  }
  return out;
}

const joursDansMois = (mk) => {
  const [y, m] = mk.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
};

const MOIS_TX = listerMois(TX_PREMIER_MOIS, TX_DERNIER_MOIS);
const MOIS_PAIE = listerMois(PAIE_PREMIER_MOIS, PAIE_DERNIER_MOIS);

/** Date ISO dans le mois, en bornant le dernier mois (partiel). */
function dateDans(mk, jour) {
  const max = mk === TX_DERNIER_MOIS ? TX_DERNIER_JOUR : joursDansMois(mk);
  const j = Math.min(Math.max(1, jour), max);
  return `${mk}-${String(j).padStart(2, "0")}`;
}

// ═══════════════════════════════════════════════════════════════════════
// 3. VOCABULAIRE INVENTÉ
// ═══════════════════════════════════════════════════════════════════════

const COMPTE_PRINCIPAL = "Banque A - Courant";
const COMPTE_PART_COMMUNE = "Banque A - Part commune";
const COMPTE_APPLI = "Appli partagée - Part commune";
const COMPTE_JOINT_B = "Banque B - Compte joint";
const COMPTE_JOINT_C = "Banque C - Compte joint";
const COMPTE_TR = "Titres-restaurant";
const COMPTE_B_COURANT = "Banque B - Courant";
/**
 * Le compte d'où sortent les sorties d'épargne — lot F.3.
 *
 * Avant, la colonne Compte portait « Sortie Epargne » : un libellé de TYPE
 * écrit dans la colonne des comptes (D2). Le modèle téléchargeable s'en
 * plaignait à l'import. C'est désormais un compte déclaré, qui ne porte pas
 * de solde : l'argent sort d'une épargne que la démo ne suit pas, et arrive
 * sur le compte principal (« Compte crédité par les sorties d'épargne »).
 */
const COMPTE_SORTIE_EPARGNE = "Épargne hors suivi";

const VILLES = ["Villebourg", "Villebourg-sur-Rive", "Grandval", "Rocheville", ""];

const MARCHANDS_COURSES = ["Supermarché Centre", "Supermarché Ouest", "Boulangerie", "Primeur"];
const MARCHANDS_LOISIR = ["Cinéma", "Abonnement vidéo", "Librairie", "Sport en salle", "Concert"];
const MARCHANDS_TRANSPORT = ["Station-service", "Transport urbain", "Péage", "Parking"];
const MARCHANDS_SANTE = ["Pharmacie", "Cabinet médical", "Opticien", "Dentiste"];
const MARCHANDS_MAISON = ["Bricolage", "Jardinerie", "Ameublement", "Électroménager"];
const MARCHANDS_DIVERS = ["Coiffeur", "Pressing", "Fleuriste", "Café", "Restaurant", "Cadeau"];

// Employeurs INVENTÉS (E5) : des cabinets fictifs, aucune vraie entreprise.
// Ils n'apparaissent que dans l'historique de paie de la démonstration.
const EMPLOYEURS = ["Cabinet Vorentis", "Groupe Aldruvie", "Kessante Ingénierie", "Ternovex Conseil", "Malderim Systèmes"];

// ═══════════════════════════════════════════════════════════════════════
// 4. PRÊT IMMOBILIER (fictif, cohérent)
// ═══════════════════════════════════════════════════════════════════════

// Lot F.3 (décision O6) — le prêt se déclare en forme « taux » : montant,
// date de début, taux annuel, durée. La mensualité se CALCULE, comme dans
// l'application (`mensualiteDepuisTaux`) : 893,64 € au lieu des 893,60 €
// d'avant, qui correspondaient à un taux de 1,7995 %.
const PRET = {
  montant: 180000,
  tauxAnnuel: 0.018,
  echeances: 240,
  premiereEcheance: "2022-10",
  jour: 5,
};
{
  const r = PRET.tauxAnnuel / 12;
  PRET.mensualite =
    Math.round(((PRET.montant * r) / (1 - Math.pow(1 + r, -PRET.echeances))) * 100) / 100;
}

function tableauAmortissement() {
  const r = PRET.tauxAnnuel / 12;
  const lignes = [];
  let solde = PRET.montant;
  let mk = PRET.premiereEcheance;
  for (let k = 0; k < PRET.echeances; k++) {
    const interet = solde * r;
    const capital = PRET.mensualite - interet;
    solde = Math.max(0, solde - capital);
    lignes.push({ mk, interet: euros(interet), capital: euros(capital) });
    mk = moisSuivant(mk);
  }
  return lignes;
}

// ═══════════════════════════════════════════════════════════════════════
// 5. TRANSACTIONS
// ═══════════════════════════════════════════════════════════════════════

const transactions = [];

/** Ajoute une transaction. Les champs absents valent "". */
function tx({ compte, type, date, montant, cat1 = "", cat2 = "", cat3 = "", cat4 = "", ville = "", dc, label = "" }) {
  transactions.push({ compte, type, date, montant: euros(montant), cat1, cat2, cat3, cat4, ville, dc, label });
}

const amortissement = tableauAmortissement();
const echeanceParMois = new Map(amortissement.map((l) => [l.mk, l]));

for (const mk of MOIS_TX) {
  const vide = mk === MOIS_SANS_DEPENSE;
  const maigre = MOIS_INCOMPLETS.has(mk);
  const dernier = mk === TX_DERNIER_MOIS;

  // ── Salaire : toujours présent, même le mois sans dépense ──────────
  tx({
    compte: COMPTE_PRINCIPAL, type: "Salaire", date: dateDans(mk, 27),
    montant: entre(2870, 3070), cat3: "Salaire", dc: "Crédit", label: "Virement salaire",
  });

  if (vide) continue; // ← le mois sans aucune dépense s'arrête ici

  // ── Prêt immobilier : capital + intérêts, sur le compte joint C ────
  const ech = echeanceParMois.get(mk);
  if (ech) {
    tx({
      compte: COMPTE_JOINT_C, type: "Crédit Immobilier", date: dateDans(mk, PRET.jour),
      montant: ech.capital, cat2: "Immobilier", cat3: "Remboursement capital",
      dc: "Débit", label: "Échéance prêt — capital",
    });
    tx({
      compte: COMPTE_JOINT_C, type: "Intérêt du prêt", date: dateDans(mk, PRET.jour),
      montant: ech.interet, cat1: "Dépense Fixe", cat2: "Immobilier",
      cat3: "Intérêts", dc: "Débit", label: "Échéance prêt — intérêts",
    });
  }

  // ── Alimentation des comptes joints (sortent du compte principal) ──
  tx({
    compte: COMPTE_JOINT_C, type: "Transfert Banque A vers Banque C", date: dateDans(mk, 2),
    montant: 1160, cat2: "Comptes Bancaires", dc: "Crédit", label: "Alimentation compte joint",
  });
  tx({
    compte: COMPTE_JOINT_B, type: "Transfert Banque A vers Banque B", date: dateDans(mk, 2),
    montant: 300, cat2: "Comptes Bancaires", dc: "Crédit", label: "Alimentation compte joint",
  });

  // ── Charges fixes ──────────────────────────────────────────────────
  const fixes = [
    ["Frais de Copropriété", 168, "Immobilier", COMPTE_JOINT_C, 8],
    ["Assurance habitation", 22.4, "Assurances", COMPTE_PRINCIPAL, 10],
    ["Assurance auto", 47.9, "Assurances", COMPTE_PRINCIPAL, 12],
    ["Assurance prêt", 31.2, "Assurances", COMPTE_JOINT_C, 5],
    ["Electricité", entre(62, 118), "Immobilier", COMPTE_JOINT_C, 15],
    ["Internet et Forfait téléphone", 49.9, "Autre", COMPTE_PRINCIPAL, 6],
    ["Frais Bancaires", 3, "Banque", COMPTE_PRINCIPAL, 28],
    ["Abonnement transport", 88.8, "Transport", COMPTE_PRINCIPAL, 3],
    ["Impôt sur Revenu", 212, "Impots", COMPTE_PRINCIPAL, 18],
  ];
  for (const [type, montant, cat2, compte, jour] of fixes) {
    if (maigre && parfois(0.6)) continue;
    tx({
      compte, type, date: dateDans(mk, jour), montant,
      cat1: "Dépense Fixe", cat2, dc: "Débit", label: type,
    });
  }

  // ── Dépenses courantes ─────────────────────────────────────────────
  const nbCourses = maigre ? entier(1, 3) : dernier ? entier(3, 6) : entier(8, 14);
  for (let i = 0; i < nbCourses; i++) {
    tx({
      compte: parfois(0.6) ? COMPTE_JOINT_B : COMPTE_PART_COMMUNE,
      type: "courses", date: dateDans(mk, entier(1, 28)),
      montant: entre(11, 96), cat1: "Dépense Courante", cat2: "Alimentation",
      cat3: piocher(MARCHANDS_COURSES), ville: piocher(VILLES), dc: "Débit", label: "Achat carte",
    });
  }

  if (!maigre) {
    for (let i = 0; i < entier(6, 12); i++) {
      tx({
        compte: COMPTE_TR, type: "cantine", date: dateDans(mk, entier(1, 28)),
        montant: entre(7.5, 14.5), cat1: "Dépense Courante", cat2: "Alimentation",
        cat3: "Cantine", ville: piocher(VILLES), dc: "Débit", label: "Titre restaurant",
      });
    }
    for (let i = 0; i < entier(1, 3); i++) {
      tx({
        compte: COMPTE_PRINCIPAL, type: "Essence", date: dateDans(mk, entier(1, 28)),
        montant: entre(38, 82), cat1: "Dépense Courante", cat2: "Transport",
        cat3: piocher(MARCHANDS_TRANSPORT), ville: piocher(VILLES), dc: "Débit", label: "Carburant",
      });
    }
    if (parfois(0.55)) {
      tx({
        compte: COMPTE_PRINCIPAL, type: parfois(0.5) ? "Médecin" : "Pharmacie",
        date: dateDans(mk, entier(1, 28)), montant: entre(12, 75),
        cat1: "Dépense Courante", cat2: "Santé", cat3: piocher(MARCHANDS_SANTE),
        ville: piocher(VILLES), dc: "Débit", label: "Santé",
      });
    }
    if (parfois(0.35)) {
      tx({
        compte: COMPTE_PRINCIPAL, type: "Vêtement courant", date: dateDans(mk, entier(1, 28)),
        montant: entre(25, 130), cat1: "Dépense Courante", cat2: "Habillement",
        cat3: "Prêt-à-porter", ville: piocher(VILLES), dc: "Débit", label: "Habillement",
      });
    }
  }

  // ── Dépenses occasionnelles ────────────────────────────────────────
  const nbOcc = maigre ? 1 : dernier ? entier(1, 3) : entier(3, 7);
  const occasionnelles = [
    ["Restaurant", "Alimentation", MARCHANDS_DIVERS, 22, 95],
    ["Loisirs", "Loisir", MARCHANDS_LOISIR, 9, 68],
    ["Équipement", "Autre", MARCHANDS_MAISON, 18, 240],
    ["Cadeaux", "Autre", MARCHANDS_DIVERS, 15, 120],
  ];
  for (let i = 0; i < nbOcc; i++) {
    const [type, cat2, marchands, min, max] = piocher(occasionnelles);
    tx({
      compte: parfois(0.5) ? COMPTE_APPLI : COMPTE_PART_COMMUNE,
      type, date: dateDans(mk, entier(1, 28)), montant: entre(min, max),
      cat1: "Dépense Occasionnelle", cat2, cat3: piocher(marchands),
      ville: piocher(VILLES), dc: "Débit", label: type,
    });
  }

  // ── Épargne ────────────────────────────────────────────────────────
  if (!maigre) {
    tx({
      compte: COMPTE_PRINCIPAL, type: "Epargne Banque A", date: dateDans(mk, 26),
      montant: 150, cat2: "Comptes Bancaires", dc: "Débit", label: "Virement épargne",
    });
    tx({
      compte: COMPTE_PRINCIPAL, type: "Epargne Banque C", date: dateDans(mk, 26),
      montant: 200, cat2: "Comptes Bancaires", dc: "Débit", label: "Virement épargne",
    });
    tx({
      compte: COMPTE_PRINCIPAL, type: "Assurance-vie", date: dateDans(mk, 26),
      montant: 120, cat2: "Comptes Bancaires", dc: "Débit", label: "Versement assurance-vie",
    });
    if (parfois(0.3)) {
      tx({
        compte: COMPTE_PRINCIPAL, type: "Epargne Banque B", date: dateDans(mk, entier(10, 25)),
        montant: entre(50, 300), cat2: "Comptes Bancaires", dc: "Débit", label: "Virement épargne",
      });
    }
    if (parfois(0.2)) {
      tx({
        compte: COMPTE_APPLI, type: "Cagnotte partagée", date: dateDans(mk, entier(5, 25)),
        montant: entre(20, 90), cat2: "Comptes Bancaires", dc: "Débit", label: "Cagnotte",
      });
    }
  }

  // ── Compte secondaire : quelques achats, pour qu'il ne reste pas figé ──
  if (!maigre) {
    for (let i = 0; i < entier(0, 2); i++) {
      tx({
        compte: COMPTE_B_COURANT, type: "CB", date: dateDans(mk, entier(1, 28)),
        montant: entre(12, 70), cat1: "Dépense Occasionnelle", cat2: "Autre",
        cat3: piocher(MARCHANDS_DIVERS), ville: piocher(VILLES), dc: "Débit", label: "Achat carte",
      });
    }
  }

  // ── Sortie d'épargne, rare ─────────────────────────────────────────
  if (parfois(0.08)) {
    tx({
      compte: COMPTE_SORTIE_EPARGNE, type: "Sortie Epargne", date: dateDans(mk, entier(5, 25)),
      montant: entre(200, 900), cat2: "Comptes Bancaires", dc: "Crédit", label: "Retrait épargne",
    });
  }

  // ── Recettes annexes ───────────────────────────────────────────────
  tx({
    compte: COMPTE_TR, type: "Ticket Restaurant", date: dateDans(mk, 4),
    montant: entre(112, 132), cat2: "Comptes Bancaires", dc: "Crédit", label: "Dotation titres",
  });
  if (parfois(0.25)) {
    tx({
      compte: COMPTE_JOINT_B, type: "Virement extérieur", date: dateDans(mk, entier(5, 25)),
      montant: entre(40, 380), cat2: "Comptes Bancaires", dc: "Crédit", label: "Remboursement",
    });
  }
}

// ── Travail : une passe qui ne tire AUCUN nombre au hasard ─────────────
//
// Ajoutée après la boucle, comme les événements (§ 8 bis) : la suite aléatoire
// ne bouge pas, et toutes les lignes tirées plus haut restent identiques.
// Trois types : des fournitures et des cours (Dépense Courante), des vêtements
// de travail (Dépense Occasionnelle). Tout sur le compte principal.
const LIGNES_TRAVAIL = [
  // date, type, montant, classe, enseigne, libellé
  ["2024-10-07", "Fournitures", 18.4, "Dépense Courante", "Papeterie", "Fournitures de bureau"],
  ["2024-11-20", "Formation", 49, "Dépense Courante", "Plateforme de cours", "Cours en ligne"],
  ["2025-01-13", "Fournitures", 24.9, "Dépense Courante", "Papeterie", "Fournitures de bureau"],
  ["2025-01-22", "Vêtement Professionnels", 74.9, "Dépense Occasionnelle", "Vêtements de travail", "Tenue de travail"],
  ["2025-03-18", "Formation", 89, "Dépense Courante", "Plateforme de cours", "Cours en ligne"],
  ["2025-04-09", "Fournitures", 12.6, "Dépense Courante", "Papeterie", "Fournitures de bureau"],
  ["2025-09-03", "Fournitures", 31.5, "Dépense Courante", "Papeterie", "Fournitures de bureau"],
  ["2025-10-14", "Formation", 240, "Dépense Courante", "Organisme de formation", "Certification"],
  ["2026-01-15", "Fournitures", 16.8, "Dépense Courante", "Papeterie", "Fournitures de bureau"],
  ["2026-04-08", "Formation", 120, "Dépense Courante", "Organisme de formation", "Formation courte"],
  ["2026-05-11", "Fournitures", 22.3, "Dépense Courante", "Papeterie", "Fournitures de bureau"],
  ["2026-06-10", "Vêtement Professionnels", 59.9, "Dépense Occasionnelle", "Vêtements de travail", "Tenue de travail"],
  ["2026-08-20", "Formation", 39, "Dépense Courante", "Plateforme de cours", "Cours en ligne"],
  ["2026-09-04", "Fournitures", 27.9, "Dépense Courante", "Papeterie", "Fournitures de bureau"],
];
const FIN_DES_TRANSACTIONS = `${TX_DERNIER_MOIS}-${String(TX_DERNIER_JOUR).padStart(2, "0")}`;
for (const [date, type, montant, cat1, cat3, label] of LIGNES_TRAVAIL) {
  const mk = date.slice(0, 7);
  if (mk === MOIS_SANS_DEPENSE || MOIS_INCOMPLETS.has(mk) || date > FIN_DES_TRANSACTIONS || mk < TX_PREMIER_MOIS) {
    throw new Error(`Travail : la ligne du ${date} tombe hors des mois où la démo a des dépenses.`);
  }
  tx({ compte: COMPTE_PRINCIPAL, type, date, montant, cat1, cat2: "Travail", cat3, ville: "Villebourg", dc: "Débit", label });
}

transactions.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

// ═══════════════════════════════════════════════════════════════════════
// 6. PAIE — 5 ANS
// ═══════════════════════════════════════════════════════════════════════

/** Changements d'employeur, en dur pour rester reproductibles. */
const CHANGEMENTS = [
  { depuis: "2021-09", entreprise: EMPLOYEURS[0], base: 2180 },
  { depuis: "2022-06", entreprise: EMPLOYEURS[1], base: 2340 },
  { depuis: "2023-04", entreprise: EMPLOYEURS[2], base: 2520 },
  { depuis: "2024-05", entreprise: EMPLOYEURS[3], base: 2740 },
  { depuis: "2025-06", entreprise: EMPLOYEURS[4], base: 2890 },
];

function posteDuMois(mk) {
  let courant = CHANGEMENTS[0];
  for (const c of CHANGEMENTS) if (mk >= c.depuis) courant = c;
  return courant;
}

const paie = MOIS_PAIE.map((mk) => {
  const poste = posteDuMois(mk);
  const net = euros(poste.base * entre(0.985, 1.035));
  const cotSal = euros(net * entre(0.235, 0.255));
  const brut = euros(net + cotSal);
  const mois = Number(mk.slice(5));
  // Prime en juin et en décembre, comme beaucoup de conventions.
  const indem = mois === 6 || mois === 12 ? euros(entre(380, 950)) : 0;
  // Lot F.3 — le net retire aussi les « autres retenues », comme le lecteur
  // du format (brut − cotisations + indemnités − autres retenues). Avant, le
  // jeu tirait des retenues sans les retirer : un fichier refait depuis la
  // démo donnait un autre net. Tirage au même rang : rien d'autre ne bouge.
  const retenues = euros(entre(0, 42));
  return { mk, entreprise: poste.entreprise, brut, net: euros(net + indem - retenues), cotSal, indem, retenues };
});

const dernierePaie = paie[paie.length - 1];

const cotLast = [
  ["Sécurité sociale — maladie", euros(dernierePaie.brut * 0.0075)],
  ["Vieillesse plafonnée", euros(dernierePaie.brut * 0.069)],
  ["Vieillesse déplafonnée", euros(dernierePaie.brut * 0.004)],
  ["Retraite complémentaire", euros(dernierePaie.brut * 0.0387)],
  ["Assurance chômage", euros(dernierePaie.brut * 0.0)],
  ["CSG déductible", euros(dernierePaie.brut * 0.068)],
  ["CSG/CRDS non déductible", euros(dernierePaie.brut * 0.029)],
  ["Mutuelle", euros(dernierePaie.brut * 0.011)],
  ["Prévoyance", euros(dernierePaie.brut * 0.009)],
];

const patronLast = [
  ["Maladie — part employeur", euros(dernierePaie.brut * 0.13)],
  ["Vieillesse — part employeur", euros(dernierePaie.brut * 0.104)],
  ["Allocations familiales", euros(dernierePaie.brut * 0.0345)],
  ["Retraite complémentaire", euros(dernierePaie.brut * 0.0587)],
  ["Assurance chômage", euros(dernierePaie.brut * 0.0405)],
  ["Accidents du travail", euros(dernierePaie.brut * 0.0122)],
  ["Formation et apprentissage", euros(dernierePaie.brut * 0.0168)],
];

// ═══════════════════════════════════════════════════════════════════════
// 7. RÉFÉRENCES PUBLIQUES — VRAIES DONNÉES, SOURCÉES
// ═══════════════════════════════════════════════════════════════════════
//
// Ces séries ne sont PAS inventées. Comparer un salaire à une inflation
// imaginaire n'apprendrait rien à personne.

const CONSULTE_LE = "2026-09-15";

/** Inflation, moyenne annuelle, ensemble des ménages, France. Source INSEE. */
const INFLATION_ANNUELLE = {
  2013: 0.9, 2014: 0.5, 2015: 0.0, 2016: 0.2, 2017: 1.0,
  2018: 1.8, 2019: 1.1, 2020: 0.5, 2021: 1.6, 2022: 5.2,
  2023: 4.9, 2024: 2.0, 2025: 0.9,
};

/** Détail par grand poste — publié pour 2024 et 2025 seulement. */
const INFLATION_POSTES = {
  2024: { alimentation: 1.4, services: 2.7, energie: 2.3, transports: 2.5, manufactures: 0.0 },
  2025: { alimentation: 1.2, services: 2.3, energie: -5.6, transports: 0.5, manufactures: -0.3 },
};

const inflation = Object.entries(INFLATION_ANNUELLE).map(([year, taux]) => {
  const p = INFLATION_POSTES[year];
  return {
    year,
    rate_annual: taux,
    rate_alimentation: p ? p.alimentation : null,
    rate_services: p ? p.services : null,
    rate_energie: p ? p.energie : null,
    rate_transports: p ? p.transports : null,
    rate_produits_manufactures: p ? p.manufactures : null,
  };
});

const inflationByCategory = inflation.filter((i) => i.rate_alimentation !== null);

/**
 * SMIC MENSUEL — série reprise du tableau de bord d'origine.
 *
 * `net_monthly` et `date_effective` sont les valeurs de la table
 * `smic_history` de l'application réelle, recopiées sans modification :
 * la démo doit calculer le pouvoir d'achat avec la même référence que
 * l'original, sinon les deux ne se compareraient plus.
 *
 * `brut_monthly` et `brut_hourly` sont ajoutés ici — ils n'existent pas dans
 * la base d'origine. Ce sont les valeurs légales publiées, en vigueur au 1er
 * janvier de l'année, hors Mayotte. Ils servent de contrôle : le rapport
 * net/brut doit rester dans une plage plausible, et un test le vérifie.
 *
 * Ce que dit ce rapport, année par année :
 *   2013-2018  0,776 à 0,783   nets publiés de l'époque, avant le transfert
 *                              de cotisations vers la CSG
 *   2019-2026  0,7916          rapport stable, appliqué à la DERNIÈRE
 *                              revalorisation de l'année
 *
 * ⚠️ UNE EXCEPTION, dans la base d'origine. 2024 vaut 1 398,70 €, soit
 * 0,7916 × 1 766,92 € — le brut du 1er janvier. Les autres années d'après
 * 2019 utilisent la dernière revalorisation ; pour 2024 ce serait celle du
 * 01/11/2024 (1 801,80 € brut, soit 1 426,30 € net). La valeur n'est pas
 * recalculée ici : on ne corrige pas en silence la référence de l'original.
 * Signalé pour arbitrage côté privé.
 */
const SMIC = {
  2013: { net: 1120.43, effet: "01/01/2013", brut: 1430.22, horaire: 9.43 },
  2014: { net: 1128.70, effet: "01/01/2014", brut: 1445.38, horaire: 9.53 },
  2015: { net: 1135.99, effet: "01/01/2015", brut: 1457.52, horaire: 9.61 },
  2016: { net: 1141.61, effet: "01/01/2016", brut: 1466.62, horaire: 9.67 },
  2017: { net: 1149.07, effet: "01/01/2017", brut: 1480.30, horaire: 9.76 },
  2018: { net: 1173.60, effet: "01/01/2018", brut: 1498.47, horaire: 9.88 },
  2019: { net: 1204.19, effet: "01/01/2019", brut: 1521.22, horaire: 10.03 },
  2020: { net: 1219.00, effet: "01/01/2020", brut: 1539.42, horaire: 10.15 },
  2021: { net: 1258.00, effet: "01/01/2021", brut: 1554.58, horaire: 10.25 },
  2022: { net: 1329.05, effet: "01/01/2022", brut: 1603.12, horaire: 10.57 },
  2023: { net: 1383.20, effet: "01/01/2023", brut: 1709.28, horaire: 11.27 },
  2024: { net: 1398.70, effet: "01/01/2024", brut: 1766.92, horaire: 11.65 },
  2025: { net: 1426.30, effet: "01/01/2025", brut: 1801.80, horaire: 11.88 },
  2026: { net: 1478.00, effet: "01/01/2026", brut: 1823.03, horaire: 12.02 },
};

const smic = Object.entries(SMIC).map(([year, v]) => ({
  year,
  net_monthly: v.net,
  date_effective: v.effet,
  brut_monthly: v.brut,
  brut_hourly: v.horaire,
}));

const references = {
  _lisez_moi:
    "Données publiques réelles. Tout le reste du jeu de démonstration est inventé.",
  consulte_le: CONSULTE_LE,
  sources: [
    {
      serie: "inflation",
      libelle: "Indice des prix à la consommation — moyenne annuelle, ensemble des ménages, France",
      producteur: "INSEE",
      url: "https://www.insee.fr/fr/statistiques/8726461",
      note:
        "Taux 2013-2025. Détail par grand poste publié pour 2024 et 2025 seulement. " +
        "Série vérifiée sur insee.fr : identique, valeur par valeur, à celle du tableau de bord d'origine.",
    },
    {
      serie: "smic",
      libelle: "SMIC mensuel net (35 h, 151,67 h/mois), et brut de contrôle",
      producteur: "INSEE / valeurs légales publiées au Journal officiel",
      url: "https://www.insee.fr/fr/statistiques/1375188",
      note:
        "net_monthly et date_effective sont repris sans modification de la base de référence " +
        "du tableau de bord d'origine, pour que la démo calcule le pouvoir d'achat avec la même " +
        "référence. brut_monthly et brut_hourly sont ajoutés comme contrôle : valeurs légales en " +
        "vigueur au 1er janvier, hors Mayotte. Rapport net/brut : 0,776 à 0,783 avant 2019 (nets " +
        "publiés de l'époque), 0,7916 ensuite.",
    },
  ],
  inflation,
  inflationByCategory,
  smic,
};

// ═══════════════════════════════════════════════════════════════════════
// 8. CONFIGURATION, SOLDES, OBJECTIFS

// ═══════════════════════════════════════════════════════════════════════
// LA CONFIGURATION DE LA DÉMONSTRATION (lot C.4)
// ═══════════════════════════════════════════════════════════════════════

/** Identifiant interne : le libellé, sans casse ni accents. */
const idDe = (libelle) =>
  libelle.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim().toLowerCase();

const compte = (libelle, o) => ({
  id: idDe(libelle),
  libelle,
  organisme: o.organisme ?? null,
  participation: o.participation ?? 1,
  compteLie: o.compteLie ? idDe(o.compteLie) : null,
  sensRepercute: o.sensRepercute ?? null,
  porteUnSolde: o.porteUnSolde ?? true,
  couleur: o.couleur,
  soldeDepart: o.soldeDepart ?? null,
});

const categorie = (libelle, couleur) => ({ libelle, cle: idDe(libelle), couleur });

/** Les types de dépense du jeu, avec leur classe — relevés, jamais inventés. */
function typesDeDepense() {
  const classes = new Map();
  for (const t of transactions) {
    if (t.dc !== "Débit" || !t.cat1) continue;
    const vue = classes.get(t.type);
    if (vue !== undefined && vue !== t.cat1) {
      throw new Error(`Le type « ${t.type} » porte deux classes : ${vue} et ${t.cat1}.`);
    }
    classes.set(t.type, t.cat1);
  }
  return [...classes.keys()]
    .filter((l) => l !== "Intérêt du prêt")
    .sort((a, b) => a.localeCompare(b, "fr"))
    .map((l) => type(l, [], classes.get(l)));
}

const type = (libelle, natures, classeParDefaut = null) => ({
  libelle,
  cle: idDe(libelle),
  natures,
  classeParDefaut,
});

function parametrageDemo() {
  return {
    estVide: false,
    comptes: [
      compte(COMPTE_PRINCIPAL, {
        organisme: "Banque A", couleur: "#2563eb", soldeDepart: 4200,
      }),
      compte(COMPTE_PART_COMMUNE, {
        organisme: "Banque A", couleur: "#60a5fa", porteUnSolde: false,
        participation: 0.5, compteLie: COMPTE_PRINCIPAL, sensRepercute: "Débit",
      }),
      compte(COMPTE_APPLI, {
        organisme: "Banque A", couleur: "#93c5fd", porteUnSolde: false,
        participation: 0.5, compteLie: COMPTE_PRINCIPAL, sensRepercute: "Débit",
      }),
      compte(COMPTE_B_COURANT, {
        organisme: "Banque B", couleur: "#0891b2", soldeDepart: 2600,
      }),
      compte(COMPTE_JOINT_B, {
        organisme: "Banque B", couleur: "#059669", soldeDepart: 1350,
        participation: 0.5, compteLie: COMPTE_PRINCIPAL, sensRepercute: "Crédit",
      }),
      compte(COMPTE_JOINT_C, {
        organisme: "Banque C", couleur: "#d97706", soldeDepart: 980,
        compteLie: COMPTE_PRINCIPAL, sensRepercute: "Crédit",
      }),
      compte(COMPTE_TR, {
        organisme: "Titres-restaurant", couleur: "#dc2626", soldeDepart: 145,
      }),
      compte(COMPTE_SORTIE_EPARGNE, {
        couleur: "#94a3b8", porteUnSolde: false,
      }),
    ],
    types: [
      // Le remboursement de capital est À LA FOIS une entrée d'épargne et une
      // échéance de prêt. Deux natures sur un même type : ce n'est pas un
      // confort, c'est ce qui rend le rapprochement possible (§4.5 du contrat).
      type("Crédit Immobilier", ["epargne", "pret-capital"]),
      type("Intérêt du prêt", ["pret-interets"], "Dépense Fixe"),
      type("Epargne Banque A", ["epargne", "transfert-interne"]),
      type("Epargne Banque B", ["epargne"]),
      type("Epargne Banque C", ["epargne"]),
      type("Assurance-vie", ["epargne"]),
      type("Cagnotte partagée", ["epargne"]),
      type("Transfert Banque A vers Banque B", ["transfert-interne"]),
      type("Transfert Banque A vers Banque C", ["transfert-interne"]),
      // `Sortie Epargne` était un LIBELLÉ DE COMPTE utilisé comme un type.
      // C'est un type, et il ne l'est plus qu'ici (D2).
      type("Sortie Epargne", ["transfert-interne", "sortie-epargne"]),
      // Neutralise le compte lié : l'argent vient de l'extérieur, pas du
      // compte principal (D3b). 6 lignes, 1 172,71 € dans ce jeu.
      type("Virement extérieur", ["apport-exterieur"]),
      // Lot F.3 (F11 amendé) — tous les types de DÉPENSE sont déclarés, avec
      // leur classe. Un crédit sur l'un d'eux est un remboursement, et le
      // modèle téléchargeable porte la même table : une seule vérité. Les
      // classes sont relevées sur les transactions générées ci-dessus, pas
      // écrites une seconde fois à la main.
      ...typesDeDepense(),
    ],
    // Lot C.5 — les couleurs des postes de budget étaient une table écrite
    // dans `config/colors.ts`, avec les catégories de l'auteur. Elles sont
    // déclarées ici, comme le ferait n'importe quel fichier.
    categories: [
      categorie("Alimentation", "#e67e22"),
      categorie("Assurances", "#8e44ad"),
      categorie("Autre", "#95a5a6"),
      categorie("Banque", "#34495e"),
      categorie("Comptes Bancaires", "#7f8c8d"),
      categorie("Habillement", "#e84393"),
      categorie("Immobilier", "#2980b9"),
      categorie("Impots", "#c0392b"),
      categorie("Loisir", "#27ae60"),
      categorie("Santé", "#00cec9"),
      categorie("Transport", "#f39c12"),
      categorie("Travail", "#8d6e63"),
    ],
    employeurs: [],
    // Le compte qui reçoit les sorties d'épargne (D2). Sans lui, elles ne
    // sont créditées à aucun compte — et l'écran le dit.
    compteCreditSortiesEpargne: idDe(COMPTE_PRINCIPAL),
  };
}

// ═══════════════════════════════════════════════════════════════════════

const config = {
  _lisez_moi: "Jeu de démonstration — données fictives. Voir scripts/generate-demo-data.mjs.",
  demo: true,
  init: {
    [COMPTE_PRINCIPAL]: 4200,
    [COMPTE_JOINT_B]: 1350,
    [COMPTE_JOINT_C]: 980,
    [COMPTE_TR]: 145,
    [COMPTE_B_COURANT]: 2600,
  },
  // ── Lot C.4 : la configuration, déclarée comme le ferait un fichier ──
  //
  // Les quatre champs d'avant — `transfers`, `comptes`, `comptesLiesPrincipal`
  // et `colors` — ont disparu : aucun n'était lu (D4). Ce qu'ils promettaient
  // vit désormais ici, dans `parametrage`, qui EST lu.
  //
  // ⚠️ Ces valeurs reproduisent EXACTEMENT les règles que le code portait en
  // dur jusqu'au lot C.3. C'est ce qui permet au rapprochement de rester à
  // zéro écart. Et c'est aussi le piège annoncé au §C.4 du plan : un
  // rapprochement vert obtenu en recopiant les anciennes règles ne prouve
  // rien à lui seul. La preuve est ailleurs — dans le second jeu de test,
  // `src/__tests__/calculs/secondJeu.test.ts`, dont ni les comptes ni les
  // taux n'existent ici.
  parametrage: parametrageDemo(),
  // O6 : la forme « taux ». `mensualite` et `echeances` restent écrits, car
  // `Config.pret` les exige : ce sont les valeurs CALCULÉES, que le lecteur
  // produirait lui-même depuis un fichier en forme « taux ».
  pret: {
    montant: PRET.montant,
    mensualite: PRET.mensualite,
    echeances: PRET.echeances,
    taux_annuel: PRET.tauxAnnuel,
    date_debut: PRET.premiereEcheance,
  },
  // Bornes DÉCLARÉES de la période couverte par la source.
  // ⚠️ Champ inerte aujourd'hui : l'application infère encore ses bornes
  // (régime 2 de docs/CONTRAT_COUVERTURE.md). Le régime 1, qui lira ceci,
  // est branché au lot B.
  couverture: {
    debut: `${TX_PREMIER_MOIS}-01`,
    fin: `${TX_DERNIER_MOIS}-${String(TX_DERNIER_JOUR).padStart(2, "0")}`,
  },
};

/** Objectifs de budget par sous-catégorie. Volontairement inégaux. */
const budgets = [
  { cat2: "Alimentation", target: 620, active: true },
  { cat2: "Transport", target: 180, active: true },
  { cat2: "Loisir", target: 140, active: true },
  { cat2: "Santé", target: 60, active: true },
  { cat2: "Habillement", target: 70, active: true },
  { cat2: "Immobilier", target: 1150, active: true },
  { cat2: "Assurances", target: 110, active: true },
  { cat2: "Autre", target: 200, active: true },
  { cat2: "Impots", target: 212, active: true },
  { cat2: "Travail", target: 40, active: true },
  { cat2: "Banque", target: null, active: false },
  { cat2: "Comptes Bancaires", target: null, active: false },
].map((b) => ({ ...b, updated_at: `${CONSULTE_LE}T09:00:00.000Z` }));

// ═══════════════════════════════════════════════════════════════════════
// 8 bis. ÉVÉNEMENTS (colonne « Événement », cat4) — 20/10/2026
// ═══════════════════════════════════════════════════════════════════════
//
// Une passe ajoutée À LA FIN, qui ne tire AUCUN nombre au hasard : elle ne
// fait que lire la date et le type de chaque dépense déjà créée. La suite
// aléatoire ne bouge donc pas, et tous les montants restent identiques.
//
// Six événements inventés (scénario A, décision D5). Une ligne prend le
// premier événement dont la période ET la règle lui correspondent.
// Exemple : un « Restaurant » le 20/12/2025 → « Fêtes de fin d'année ».

const EVENEMENTS = [
  {
    nom: "Vacances d'été",
    periodes: [["2025-08-01", "2025-08-31"], ["2026-07-01", "2026-07-31"]],
    regle: (t) => ["Restaurant", "Loisirs", "Essence", "courses"].includes(t.type),
  },
  {
    nom: "Week-end montagne",
    periodes: [["2025-01-10", "2025-01-19"], ["2026-02-06", "2026-02-15"]],
    regle: (t) => ["Restaurant", "Loisirs", "Essence", "courses"].includes(t.type),
  },
  {
    nom: "Travaux cuisine",
    periodes: [["2025-03-01", "2025-06-30"]],
    regle: (t) => ["Équipement", "CB"].includes(t.type) || MARCHANDS_MAISON.includes(t.cat3),
  },
  {
    nom: "Anniversaire",
    periodes: [["2024-10-01", "2024-10-31"], ["2025-10-01", "2025-10-31"], ["2026-04-01", "2026-04-30"]],
    regle: (t) => ["Cadeaux", "Restaurant", "Loisirs"].includes(t.type),
  },
  {
    nom: "Rentrée",
    periodes: [["2024-09-01", "2024-09-20"], ["2025-09-01", "2025-09-20"], ["2026-09-01", "2026-09-15"]],
    regle: (t) => ["Vêtement courant", "Équipement", "Loisirs", "CB"].includes(t.type),
  },
  {
    nom: "Fêtes de fin d'année",
    periodes: [["2024-12-10", "2024-12-31"], ["2025-12-10", "2025-12-31"]],
    regle: (t) => ["Cadeaux", "Restaurant", "Loisirs", "courses", "CB"].includes(t.type),
  },
];

for (const t of transactions) {
  if (t.dc !== "Débit" || !t.cat1) continue; // seulement les dépenses
  const ev = EVENEMENTS.find(
    (e) => e.regle(t) && e.periodes.some(([du, au]) => t.date >= du && t.date <= au)
  );
  if (ev) t.cat4 = ev.nom;
}

// ═══════════════════════════════════════════════════════════════════════
// 8 ter. PATRIMOINE — soldes de fin de mois (D-3, 28/10/2026)
// ═══════════════════════════════════════════════════════════════════════
//
// Une passe qui ne tire AUCUN nombre au hasard : chaque solde est une
// formule écrite ici. La suite aléatoire ne bouge pas, et les cinq autres
// fichiers restent identiques à l'octet.
//
// Forme : exactement celle que rend le lecteur de la feuille « Patrimoine »
// (`lirePatrimoine`, src/services/lectureClasseur.ts) — releves, nbComptes,
// dernierMois, compteurs. Le profil Démo et un classeur importé pourront
// donc être traités pareil.
//
// Méthode : on écrit d'abord une FEUILLE (une ligne par compte et par mois,
// montants vides compris, échéancier du prêt prérempli), puis on lui
// applique les règles du lecteur avec une date du jour FIGÉE : la fin de
// relevé de la démo (15/09/2026). Jamais l'horloge : sinon le relevé du
// 30/09/2026 compterait dès octobre, et les chiffres de la démo bougeraient
// avec le temps (décision D-3, option a). Les lignes futures ne sont donc
// pas dans le fichier : elles sont seulement comptées.
//
// Cas voulus, chacun vérifié par src/__tests__/data/patrimoineDemo.test.ts :
//   ① un bien en nature Immobilier : le capital remboursé du prêt de la démo ;
//   ② un compte qui démarre tard : l'assurance-vie, en avril 2025 ;
//   ③ un oubli de saisie : le livret de la banque A, vide en novembre 2025 ;
//   ④ l'échéancier du prêt prérempli jusqu'en décembre 2027 : 16 lignes futures ;
//   ⑤ un ordre décimal (4.1), comme dans un vrai classeur ;
//   ⑥ septembre 2026 pas encore saisi pour les comptes ordinaires ;
//   ⑦ (format 2.4) une catégorie sur chaque compte d'épargne : PER, Assurance
//     vie, Bourse (CTO, PEA), et deux livrets en Livret d'épargne. Comme le
//     lecteur d'un fichier qui a la colonne « Catégorie » : sur les relevés
//     d'épargne seulement, la même chaque mois.
// Exemple : août 2026 = 66 440,85 € (liquidités 4 485,40 ; épargne 31 610 ;
// immobilier 30 345,45).

/** La date du jour du lecteur, FIGÉE à la fin de relevé de la démo. */
const PAT_AUJOURDHUI = config.couverture.fin; // "2026-09-15"
const PAT_PREMIER_MOIS = TX_PREMIER_MOIS; // septembre 2024 : k = 0
const PAT_MOIS_EN_COURS = TX_DERNIER_MOIS; // septembre 2026 : pas encore saisi
const PAT_PRET_JUSQUA = "2027-12"; // échéancier prérempli
const PAT_MOIS_OUBLIE = "2025-11";

/** Fin du mois « AAAA-MM », en ISO. */
const finDeMoisMk = (mk) => `${mk}-${String(joursDansMois(mk)).padStart(2, "0")}`;

/** Capital remboursé cumulé du prêt de la démo, à la fin de chaque mois. */
const capitalRembourse = new Map();
{
  let cumul = 0;
  for (const l of amortissement) {
    cumul = euros(cumul + l.capital);
    capitalRembourse.set(l.mk, cumul);
  }
}

/** k = nombre de mois depuis septembre 2024. */
const PAT_MOIS = listerMois(PAT_PREMIER_MOIS, PAT_PRET_JUSQUA);
const rangDuMois = (mk) => PAT_MOIS.indexOf(mk);

const PAT_COMPTES = [
  { ordre: 1, compte: COMPTE_PRINCIPAL, nature: "Liquidité", banque: "Banque A",
    depuis: PAT_PREMIER_MOIS, solde: (k) => 2350.4 + 45 * (k % 6) },
  { ordre: 2, compte: COMPTE_B_COURANT, nature: "Liquidité", banque: "Banque B",
    depuis: PAT_PREMIER_MOIS, solde: (k) => 1820 + 30 * (k % 4) },
  { ordre: 3, compte: "Banque A - Livret", nature: "Epargne", banque: "Banque A", categorie: "Livret d'épargne",
    depuis: PAT_PREMIER_MOIS, oubli: PAT_MOIS_OUBLIE, solde: (k) => 6000 + 150 * k },
  { ordre: 4, compte: "Banque C - Livret", nature: "Epargne", banque: "Banque C", categorie: "Livret d'épargne",
    depuis: PAT_PREMIER_MOIS, solde: (k) => 3500 + 200 * k },
  { ordre: 4.1, compte: "Banque B - Compte titres", nature: "Epargne", banque: "Banque B", categorie: "Bourse (CTO, PEA)",
    depuis: PAT_PREMIER_MOIS, solde: (k) => 1000 + 80 * k },
  { ordre: 5, compte: "Assurance-vie Banque B", nature: "Epargne", banque: "Banque B", categorie: "Assurance vie",
    depuis: "2025-04", solde: (k) => 5000 + 120 * (k - 7) },
  { ordre: 6, compte: "Retraite Banque C", nature: "Epargne", banque: "Banque C", categorie: "PER",
    depuis: PAT_PREMIER_MOIS, solde: (k) => 2000 + 100 * k },
  { ordre: 7, compte: "Appartement - capital remboursé", nature: "Immobilier", banque: "Immobilier",
    depuis: PAT_PREMIER_MOIS, jusqua: PAT_PRET_JUSQUA, prerempli: true,
    solde: (_k, mk) => capitalRembourse.get(mk) },
];

// La feuille : mois par mois, puis compte par compte, comme un vrai classeur.
const feuillePatrimoine = [];
for (const mk of PAT_MOIS) {
  for (const c of PAT_COMPTES) {
    if (mk < c.depuis || mk > (c.jusqua ?? PAT_MOIS_EN_COURS)) continue;
    const vide = mk === c.oubli || (!c.prerempli && mk === PAT_MOIS_EN_COURS);
    const montant = vide ? null : euros(c.solde(rangDuMois(mk), mk));
    if (montant !== null && !Number.isFinite(montant)) {
      throw new Error(`Patrimoine : pas de solde pour « ${c.compte} » en ${mk}.`);
    }
    feuillePatrimoine.push({ ...c, date: finDeMoisMk(mk), montant });
  }
}

// Les règles du lecteur, dans son ordre : montant vide, puis date à venir.
const patCompteurs = { lignesLues: 0, gardees: 0, futures: 0, nonSaisies: 0, ignorees: 0 };
const relevesPatrimoine = [];
const vusPatrimoine = new Set();
for (const l of feuillePatrimoine) {
  patCompteurs.lignesLues++;
  if (l.montant === null) { patCompteurs.nonSaisies++; continue; }
  if (l.date >= PAT_AUJOURDHUI) { patCompteurs.futures++; continue; }
  if (!["Epargne", "Liquidité", "Immobilier"].includes(l.nature)) {
    throw new Error(`Patrimoine : nature « ${l.nature} » hors des trois natures du lecteur.`);
  }
  // Format 2.4 : chaque compte d'épargne a sa catégorie, aucun autre n'en a.
  if ((l.nature === "Epargne") !== Boolean(l.categorie)) {
    throw new Error(`Patrimoine : catégorie de « ${l.compte} » (${l.nature}) : « ${l.categorie ?? ""} ».`);
  }
  const mk = l.date.slice(0, 7);
  if (vusPatrimoine.has(`${l.compte}|${mk}`)) {
    throw new Error(`Patrimoine : deux soldes pour « ${l.compte} » en ${mk}.`);
  }
  vusPatrimoine.add(`${l.compte}|${mk}`);
  relevesPatrimoine.push({
    ordre: l.ordre, compte: l.compte, nature: l.nature, banque: l.banque,
    mk, date: l.date, montant: l.montant,
    ...(l.categorie ? { categorie: l.categorie } : {}),
  });
}
// Même tri que le lecteur : mois, puis ordre, puis nom (comparaison simple,
// sans dépendre de la langue de la machine).
relevesPatrimoine.sort((a, b) =>
  (a.mk < b.mk ? -1 : a.mk > b.mk ? 1 : 0) ||
  a.ordre - b.ordre ||
  (a.compte < b.compte ? -1 : a.compte > b.compte ? 1 : 0)
);
patCompteurs.gardees = relevesPatrimoine.length;

const patrimoine = {
  _lisez_moi:
    "Jeu de démonstration — soldes fictifs, comptes génériques. Voir scripts/generate-demo-data.mjs, " +
    `section 8 ter. Relevés arrêtés à la fin de relevé de la démo (${PAT_AUJOURDHUI}) : ` +
    "les lignes à venir de l'échéancier sont seulement comptées.",
  releves: relevesPatrimoine,
  nbComptes: new Set(relevesPatrimoine.map((r) => r.compte)).size,
  dernierMois: relevesPatrimoine.length ? relevesPatrimoine[relevesPatrimoine.length - 1].mk : "",
  compteurs: patCompteurs,
};

// ═══════════════════════════════════════════════════════════════════════
// 9. ENCODAGE DICTIONNAIRE (format attendu par src/utils/decode.ts)
// ═══════════════════════════════════════════════════════════════════════

const table = [];
const index = new Map();
function idx(v) {
  if (v === "") return -1;
  if (!index.has(v)) {
    index.set(v, table.length);
    table.push(v);
  }
  return index.get(v);
}
/** cat1 est lu sans test de -1 : il lui faut toujours un index valide. */
function idxObligatoire(v) {
  if (!index.has(v)) {
    index.set(v, table.length);
    table.push(v);
  }
  return index.get(v);
}

const lignes = transactions.map((t) => [
  idxObligatoire(t.compte),
  idxObligatoire(t.type),
  t.date,
  t.montant,
  idxObligatoire(t.cat1),
  idx(t.cat2),
  idx(t.cat3),
  idx(t.cat4),
  idx(t.ville),
  idxObligatoire(t.dc),
  idx(t.label),
]);

const transactionsJSON = {
  s: table,
  t: lignes,
  fields: ["compte", "type", "date", "montant", "cat1", "cat2", "cat3", "cat4", "ville", "dc", "label"],
};

const salaryJSON = {
  months: paie,
  cotLast,
  patronLast,
  lastMonth: dernierePaie.mk,
};

// ═══════════════════════════════════════════════════════════════════════
// 10. ÉCRITURE
// ═══════════════════════════════════════════════════════════════════════

mkdirSync(SORTIE, { recursive: true });

function ecrire(nom, donnees, compact = false) {
  const texte = compact ? JSON.stringify(donnees) : JSON.stringify(donnees, null, 2);
  writeFileSync(join(SORTIE, nom), texte + "\n", "utf8");
  return texte.length + 1;
}

const tailles = {
  "transactions.json": ecrire("transactions.json", transactionsJSON, true),
  "salary.json": ecrire("salary.json", salaryJSON),
  "config.json": ecrire("config.json", config),
  "budgets.json": ecrire("budgets.json", budgets),
  "references.json": ecrire("references.json", references),
  "patrimoine.json": ecrire("patrimoine.json", patrimoine),
};

// ═══════════════════════════════════════════════════════════════════════
// 11. COMPTE RENDU
// ═══════════════════════════════════════════════════════════════════════

const moisAvecDepense = new Set(
  transactions.filter((t) => t.dc === "Débit").map((t) => t.date.slice(0, 7))
);

console.log(`Graine ${GRAINE} — mêmes fichiers à chaque exécution.\n`);
console.log(`Transactions   ${transactions.length} lignes, ${MOIS_TX.length} mois (${TX_PREMIER_MOIS} → ${TX_DERNIER_MOIS})`);
console.log(`Table de chaînes ${table.length} entrées`);
console.log(`Événements     ${transactions.filter((t) => t.cat4).length} lignes, ${new Set(transactions.map((t) => t.cat4).filter(Boolean)).size} événements`);
console.log(`Paie           ${paie.length} mois (${PAIE_PREMIER_MOIS} → ${PAIE_DERNIER_MOIS}), ${EMPLOYEURS.length} employeurs`);
console.log(`Prêt           ${PRET.montant} € à ${(PRET.tauxAnnuel * 100).toFixed(2)} % sur ${PRET.echeances} mois, 1re en ${PRET.premiereEcheance} → ${PRET.mensualite} €/mois`);
console.log(`Mois sans aucune dépense : ${MOIS_TX.filter((m) => !moisAvecDepense.has(m)).join(", ") || "aucun"}`);
console.log(`Mois volontairement incomplets : ${[...MOIS_INCOMPLETS].join(", ")}`);
console.log(`Patrimoine     ${patrimoine.compteurs.gardees} relevés, ${patrimoine.nbComptes} comptes, jusqu'en ${patrimoine.dernierMois} (${patrimoine.compteurs.futures} futurs, ${patrimoine.compteurs.nonSaisies} non saisis)`);
console.log(`Mois comparables attendus : ${MOIS_TX.length - 2} (bornes exclues)\n`);
for (const [nom, octets] of Object.entries(tailles)) {
  console.log(`  ${nom.padEnd(20)} ${String(octets).padStart(8)} o`);
}
