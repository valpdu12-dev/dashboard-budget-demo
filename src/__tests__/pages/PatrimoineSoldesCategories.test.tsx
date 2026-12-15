// ── Page Patrimoine (soldes), v2.4 : les catégories de l'épargne ──────────
//
// Profil Démo (public/data/patrimoine.json), catégories ajoutées comme le
// lecteur les pose. Août 2026 (dernier mois complet) :
//   PER : Retraite Banque C 4 300 ; Assurance vie : Assurance-vie Banque B 6 920 ;
//   Bourse (CTO, PEA) : Banque B - Compte titres 2 840 ;
//   Livret d'épargne : Banque A - Livret 9 450 + Banque C - Livret 8 100 = 17 550 ;
//   Liquidité 4 485,40 ; Immobilier 30 345,45 ; total 66 440,85.
// Aucun montant réel.

import { describe, it, expect, beforeEach } from "vitest";
import { render, screen, within, fireEvent, cleanup } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import PatrimoineSoldes from "@/pages/PatrimoineSoldes";
import { useDataStore } from "@/stores/useDataStore";
import { decodeTransactions } from "@/utils/decode";
import { fmt as fmtBrut } from "@/utils/formatters";
import type { CategorieEpargne, PatrimoineLu } from "@/services/lectureClasseur";
import type { Config, RawTransactionsJSON, SalaryData } from "@/types";
import { resetAllStores } from "../helpers/storeReset";

const DATA = resolve(__dirname, "../../../public/data");
const lire = <T,>(nom: string): T => JSON.parse(readFileSync(resolve(DATA, nom), "utf8")) as T;
const PATRIMOINE = lire<PatrimoineLu>("patrimoine.json");
const TX = decodeTransactions(lire<RawTransactionsJSON>("transactions.json"));
const CONFIG = lire<Config>("config.json");
const SALAIRE = lire<SalaryData>("salary.json");

const CATEGORIES: Record<string, CategorieEpargne> = {
  "Retraite Banque C": "PER",
  "Assurance-vie Banque B": "Assurance vie",
  "Banque B - Compte titres": "Bourse (CTO, PEA)",
  "Banque A - Livret": "Livret d'épargne",
  "Banque C - Livret": "Livret d'épargne",
};

const AVEC_CATEGORIES: PatrimoineLu = {
  ...PATRIMOINE,
  releves: PATRIMOINE.releves.map((r) =>
    r.nature === "Epargne" ? { ...r, categorie: CATEGORIES[r.compte] ?? "Autre épargne" } : r),
};

function charger(patrimoine: PatrimoineLu) {
  useDataStore.getState().setData(TX, SALAIRE, CONFIG, "static");
  useDataStore.setState({ patrimoine });
}

beforeEach(() => resetAllStores());

const fmt = (v: number) => fmtBrut(v).replace(/\s/g, " ");
const kpis = () => within(screen.getByTestId("kpis-patrimoine"));
const legende = () => within(screen.getByRole("list", { name: "Légende — filtrer la page" }));
const parNature = () => fireEvent.click(screen.getByRole("button", { name: "Par nature" }));
const ligneDe = (compte: string) => screen.getAllByRole("row").find((r) => within(r).queryByText(compte))!;

describe("Par nature, avec catégories", () => {
  it("la légende montre les catégories dans l'ordre, puis Liquidité et Immobilier", () => {
    charger(AVEC_CATEGORIES);
    render(<PatrimoineSoldes />);
    parNature();
    expect(legende().getAllByRole("button").map((b) => b.textContent)).toEqual([
      "PER", "Assurance vie", "Bourse (CTO, PEA)", "Livret d'épargne", "Liquidité", "Immobilier",
    ]);
  });

  it("sans catégorie : Épargne, Liquidité, Immobilier, comme avant", () => {
    charger(PATRIMOINE);
    render(<PatrimoineSoldes />);
    parNature();
    expect(legende().getAllByRole("button").map((b) => b.textContent)).toEqual(["Épargne", "Liquidité", "Immobilier"]);
    expect(within(ligneDe("Retraite Banque C")).getByText("Épargne")).toBeInTheDocument();
  });

  it("les 6 KPI sont les mêmes avec ou sans catégories", () => {
    charger(PATRIMOINE);
    render(<PatrimoineSoldes />);
    const sans = screen.getByTestId("kpis-patrimoine").textContent;
    cleanup();
    resetAllStores();
    charger(AVEC_CATEGORIES);
    render(<PatrimoineSoldes />);
    expect(screen.getByTestId("kpis-patrimoine").textContent).toBe(sans);
  });

  it("deux séries n'ont jamais la même couleur", () => {
    charger(AVEC_CATEGORIES);
    render(<PatrimoineSoldes />);
    parNature();
    const couleurs = legende().getAllByRole("button").map((b) => (b.querySelector("span") as HTMLElement).style.backgroundColor);
    expect(couleurs.every((c) => c !== "")).toBe(true);
    expect(new Set(couleurs).size).toBe(couleurs.length);
  });

  it("clic sur « Livret d'épargne » : la page garde ses 2 livrets, total 17 550 €", () => {
    charger(AVEC_CATEGORIES);
    render(<PatrimoineSoldes />);
    parNature();
    fireEvent.click(legende().getByRole("button", { name: "Livret d'épargne" }));
    expect(legende().getByRole("button", { name: "Livret d'épargne" })).toHaveAttribute("aria-pressed", "true");
    expect(within(screen.getByRole("group", { name: "Filtre de la page" })).getByText("Livret d'épargne")).toBeInTheDocument();
    expect(kpis().getByText("Total de la sélection")).toBeInTheDocument();
    expect(kpis().getAllByText(fmt(17550)).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("(2 comptes)")).toBeInTheDocument();
    expect(screen.getByText("Détail par compte — Livret d'épargne")).toBeInTheDocument();
  });
});

describe("colonne « Nature » du tableau des comptes", () => {
  it("la catégorie pour l'épargne, la nature pour le reste", () => {
    charger(AVEC_CATEGORIES);
    render(<PatrimoineSoldes />);
    expect(screen.getByText("(8 comptes)")).toBeInTheDocument();
    expect(within(ligneDe("Retraite Banque C")).getByText("PER")).toBeInTheDocument();
    expect(within(ligneDe("Assurance-vie Banque B")).getByText("Assurance vie")).toBeInTheDocument();
    expect(within(ligneDe("Banque B - Compte titres")).getByText("Bourse (CTO, PEA)")).toBeInTheDocument();
    expect(within(ligneDe("Banque C - Livret")).getByText("Livret d'épargne")).toBeInTheDocument();
    expect(within(ligneDe("Banque A - Courant")).getByText("Liquidité")).toBeInTheDocument();
    // Banque « Immobilier » et nature « Immobilier » : deux fois le mot.
    expect(within(ligneDe("Appartement - capital remboursé")).getAllByText("Immobilier")).toHaveLength(2);
  });
});
