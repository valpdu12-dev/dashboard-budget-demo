// @vitest-environment node
// ── La sortie d'épargne dans le modèle — format 2.3 ──────────────────────
//
// Une sortie d'épargne peut être posée sur le compte qui reçoit l'argent.
// Ce compte porte un solde : la ligne le crédite par sa colonne R, comme
// toute ligne. La colonne U ne garde donc que les sorties posées sur un
// compte sans solde (ou non déclaré) : celles-là vont au compte crédité par
// les sorties d'épargne. Sinon, la même sortie serait comptée deux fois.
//
// Ce test lit le modèle PUBLIÉ et vérifie :
//   - la version du format écrite dans Paramètres (2.3, puis 2.4 avec la catégorie du Patrimoine) ;
//   - la formule U de chaque ligne préparée, et sa valeur en cache, ligne
//     par ligne, contre la règle de l'application ;
//   - que « Sorties d'épargne du mois » compte TOUTES les sorties, par la
//     nature de leur type, et non par la colonne U.

import { describe, it, expect } from "vitest";
import * as XLSX from "xlsx";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { octetsModele } from "../helpers/modelePublie";
import type { Config } from "@/types";

const config: Config = JSON.parse(
  readFileSync(resolve(__dirname, "../../../public/data/config.json"), "utf8")
);
const P = config.parametrage!;

const wb = XLSX.read(octetsModele(), { type: "array", cellFormula: true, cellDates: false });
const tx = wb.Sheets["Transactions"];
const param = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets["Paramètres"], { header: 1, raw: true, defval: null });
const viz = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets["Visualisation"], { header: 1, raw: true, defval: null });

/** La valeur d'un réglage du tableau Paramètre / Valeur. */
const reglage = (nom: string) => param.find((r) => r[0] === nom)?.[1];

/** Les lignes de Transactions préparées (formule en K). */
const lignes: number[] = [];
for (let r = 2; tx[`K${r}`]?.f; r++) lignes.push(r);

const estSortie = (type: string) =>
  P.types.find((t) => t.libelle === type)?.natures.includes("sortie-epargne") ?? false;
const compteDe = (libelle: string) => P.comptes.find((c) => c.libelle === libelle);

describe("la sortie d'épargne dans le modèle (format 2.3)", () => {
  it("le modèle déclare la version 2.4 (2.3 au moins pour la sortie d'épargne)", () => {
    expect(reglage("Version du format")).toBe(2.4);
  });

  it("chaque formule U ne garde le montant que hors d'un compte qui porte un solde", () => {
    expect(lignes.length).toBeGreaterThan(100);
    for (const r of lignes) {
      const f = tx[`U${r}`]?.f ?? "";
      expect(f).toContain(`SEARCH("sortie-epargne"`);
      // Le compte de la ligne, cherché dans les comptes déclarés (colonne D),
      // et sa colonne « Porte un solde » (G) comparée à « non ».
      expect(f).toContain(`ISNUMBER(MATCH($C${r},'Paramètres'!$D:$D,0))`);
      expect(f).toContain(`INDEX('Paramètres'!$G:$G,MATCH($C${r},'Paramètres'!$D:$D,0))`);
      expect(f).toContain(`<>"non"),0,$K${r})`);
    }
  });

  it("la valeur en cache de U suit la règle, ligne par ligne", () => {
    let sorties = 0;
    for (const r of lignes) {
      const type = tx[`D${r}`]?.v as string | undefined;
      if (!type) continue;
      const compte = compteDe(tx[`C${r}`]?.v as string);
      const k = tx[`K${r}`]?.v as number;
      const attendu = estSortie(type) && !compte?.porteUnSolde ? k : 0;
      if (estSortie(type)) sorties++;
      expect(tx[`U${r}`]?.v).toBe(attendu);
    }
    // La démonstration porte au moins une sortie : la règle a servi.
    expect(sorties).toBeGreaterThan(0);
  });

  it("« Sorties d'épargne du mois » compte toutes les sorties, par la nature du type", () => {
    let trouve = false;
    for (const [adr, c] of Object.entries(wb.Sheets["Visualisation"])) {
      if (adr.startsWith("!")) continue;
      const r = XLSX.utils.decode_cell(adr).r;
      if (viz[r]?.[0] !== "Sorties d'épargne du mois" || adr[0] !== "B") continue;
      trouve = true;
      const f = (c as XLSX.CellObject).f ?? "";
      expect(f).toContain(`"*sortie-epargne*"`);
      expect(f).not.toContain("Transactions!$U$");
    }
    expect(trouve).toBe(true);
  });
});
