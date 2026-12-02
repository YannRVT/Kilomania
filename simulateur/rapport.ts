// Mise en forme du rapport d'équilibrage : tableau jour par jour et synthèse des critères.
import { creerMeteo } from "../moteur/meteo.ts";
import type { Parametres } from "../moteur/parametres.ts";
import type { Evenement } from "../moteur/types.ts";
import type { Rapport } from "./rapport-complet.ts";
import { LIBELLES, type LigneJour, type NomProfil, type ResumeProfil } from "./simulation.ts";

const nombre = (n: number, decimales = 0) =>
  n
    .toFixed(decimales)
    .replace(".", ",")
    .replace(/\B(?=(\d{3})+(?!\d))/g, " ");

const signe = (pct: number) => `${pct >= 0 ? "+" : ""}${nombre(pct, 1)} %`;

function tableau(entetes: string[], lignes: string[][], alignGauche = new Set<number>()): string {
  const largeurs = entetes.map((h, i) => Math.max(h.length, ...lignes.map((l) => l[i].length)));
  const fmt = (cells: string[]) =>
    cells.map((c, i) => (alignGauche.has(i) ? c.padEnd(largeurs[i]) : c.padStart(largeurs[i]))).join("  ");
  return [fmt(entetes), largeurs.map((l) => "─".repeat(l)).join("  "), ...lignes.map(fmt)].join("\n");
}

export function totaux(jours: LigneJour[]) {
  const s = (f: (l: LigneJour) => number) => jours.reduce((a, l) => a + f(l), 0);
  return {
    km: s((l) => l.km),
    dplus: s((l) => l.dplus),
    gagnes: s((l) => l.gagnes),
    depenses: s((l) => l.depenses),
    achetes: s((l) => l.achetes),
    heuresRoulees: s((l) => l.heuresRoulees),
    heuresFringale: s((l) => l.heuresFringale),
    ravito: s((l) => l.ravito),
  };
}

export function tableauProfil(r: ResumeProfil, jours: number): string {
  const lignes = r.jours.slice(0, jours);
  const t = totaux(lignes);
  const corps = lignes.map((l) => [
    `${l.jour}`,
    nombre(l.km),
    nombre(l.dplus),
    nombre(l.gagnes),
    nombre(l.depenses),
    nombre(l.achetes),
    nombre(l.solde),
    `${l.niveau}`,
    nombre(l.heuresRoulees, 1),
    nombre(l.heuresFringale, 1),
    `${nombre(l.ravito)} %`,
    l.equipement || "—",
  ]);
  corps.push([
    "Total",
    nombre(t.km),
    nombre(t.dplus),
    nombre(t.gagnes),
    nombre(t.depenses),
    nombre(t.achetes),
    "",
    "",
    nombre(t.heuresRoulees, 0),
    nombre(t.heuresFringale, 0),
    "",
    "",
  ]);
  return (
    `\n■ ${LIBELLES[r.profil]} — ${jours} jours\n\n` +
    tableau(
      ["Jour", "Km", "D+ (m)", "Pignons gagnés", "Pignons dépensés", "Achetés", "Solde", "Niveau", "h route", "h fringale", "Ravito", "Équipement"],
      corps,
      new Set([11]),
    )
  );
}

export interface Critere {
  nom: string;
  valeur: string;
  cible: string;
  ok: boolean;
}

/** Écart de km d'un profil sur le gratuit actif, en %, sur les `jours` premiers jours. */
function ecart(resultats: Record<NomProfil, ResumeProfil>, n: NomProfil, jours: number): number {
  const km = (x: NomProfil) => totaux(resultats[x].jours.slice(0, jours)).km;
  return (km(n) / km("actif") - 1) * 100;
}

/** Écart moyen sur toutes les graines du rapport, avec le minimum et le maximum. */
export function ecartMoyen(r: Rapport, n: NomProfil): { moyenne: number; min: number; max: number } {
  const valeurs = r.parGraine.map((g) => ecart(g.resultats, n, r.jours));
  return {
    moyenne: valeurs.reduce((a, v) => a + v, 0) / valeurs.length,
    min: Math.min(...valeurs),
    max: Math.max(...valeurs),
  };
}

export function criteres(r: Rapport, p: Parametres): Critere[] {
  const c = p.cibles;
  const actif = r.principal.actif;
  const premier = actif.premierEquipementJour;
  const plafondSem = actif.plafondJour === null ? null : actif.plafondJour / 7;
  const nbGraines = r.parGraine.length;
  const libelleEcart = (e: { moyenne: number; min: number; max: number }) =>
    nbGraines > 1
      ? `${signe(e.moyenne)} de km (${nbGraines} graines : ${signe(e.min)} à ${signe(e.max)})`
      : `${signe(e.moyenne)} de km`;
  const eAch = ecartMoyen(r, "acheteur");
  const eMet = ecartMoyen(r, "meteo");
  return [
    {
      nom: "Premier équipement (gratuit actif)",
      valeur: premier === null ? `aucun en ${actif.jours.length} jours` : `jour ${premier}`,
      cible: `≤ ${c.premierEquipementJoursMax} jours`,
      ok: premier !== null && premier <= c.premierEquipementJoursMax,
    },
    {
      nom: "Plafond d'équipement (gratuit actif)",
      valeur: plafondSem === null ? `non atteint en ${actif.jours.length} jours` : `${nombre(plafondSem, 1)} semaines`,
      cible: `${c.plafondSemaines[0]} à ${c.plafondSemaines[1]} semaines`,
      ok: plafondSem !== null && plafondSem >= c.plafondSemaines[0] && plafondSem <= c.plafondSemaines[1],
    },
    {
      nom: "Écart acheteur / gratuit actif",
      valeur: libelleEcart(eAch),
      cible: `≤ +${c.ecartAcheteurMaxPct} %`,
      ok: eAch.moyenne <= c.ecartAcheteurMaxPct,
    },
    {
      nom: "Écart joueur météo / gratuit actif",
      valeur: libelleEcart(eMet),
      cible: `+${c.ecartMeteoPct[0]} à +${c.ecartMeteoPct[1]} %`,
      ok: eMet.moyenne >= c.ecartMeteoPct[0] && eMet.moyenne <= c.ecartMeteoPct[1],
    },
  ];
}

export function synthese(r: Rapport, p: Parametres): string {
  const { principal: resultats, jours } = r;
  const lignes = criteres(r, p).map((c) => [c.nom, c.valeur, c.cible, c.ok ? "OK" : "HORS CIBLE"]);
  const t = (n: NomProfil) => totaux(resultats[n].jours.slice(0, jours));
  const actif = t("actif");
  const coutRavitoMax = ((p.estomac.digestionParH * 24) / p.ravito.gel.estomac) * p.ravito.gel.prix;
  const indicateurs = (["passif", "actif", "acheteur", "meteo"] as NomProfil[]).map((n) => {
    const x = t(n);
    return [
      LIBELLES[n],
      nombre(x.km / jours),
      nombre(x.dplus / jours),
      nombre(x.gagnes / jours),
      nombre(x.depenses / jours),
      nombre(x.heuresRoulees / jours, 1),
      nombre(x.heuresFringale / jours, 1),
      `${nombre(x.ravito / jours)} %`,
      `${resultats[n].jours[jours - 1].niveau}`,
      n === "actif" ? "réf." : signe((x.km / actif.km - 1) * 100),
    ];
  });
  return (
    `\n■ Synthèse des critères d'équilibre (PRD)\n\n` +
    tableau(["Critère", "Valeur obtenue", "Cible", "Verdict"], lignes, new Set([0, 1, 2, 3])) +
    (r.parGraine.length > 1
      ? `\n\nLes écarts sont la moyenne de ${r.parGraine.length} graines (${r.parGraine[0].graine} à ${r.parGraine.at(-1)!.graine}) : ` +
        `sur 30 jours, la chance du vent fait varier l'écart d'une graine à l'autre.`
      : "") +
    `\n\n■ Moyennes par jour sur ${jours} jours (graine ${r.graine})\n\n` +
    tableau(
      ["Profil", "Km", "D+ (m)", "Gagnés", "Dépensés", "h route", "h fringale", "Ravito", "Niveau final", "Km vs actif"],
      indicateurs,
      new Set([0]),
    ) +
    `\n\nRatio de l'économie (gagnés par jour du gratuit actif ÷ coût du ravito max par jour de ${nombre(coutRavitoMax)}) : ` +
    `${nombre(actif.gagnes / jours / coutRavitoMax, 2)} (repère du GDD : 1,3 à 1,6)\n`
  );
}

/** Résumé de la météo générée : 5 × 5 zones espacées de 100 km, heure par heure. */
export function resumeMeteo(graine: number, p: Parametres, t0: number, jours: number): string {
  const meteo = creerMeteo(graine, p);
  let n = 0;
  let vent = 0;
  let ventMax = 0;
  let pluie = 0;
  let chaleur = 0;
  let tempMax = -Infinity;
  for (let h = 0; h < jours * 24; h++)
    for (let i = -2; i <= 2; i++)
      for (let k = -2; k <= 2; k++) {
        const m = meteo(i * 100, k * 100, t0 + h * 60);
        n++;
        vent += m.ventKmh;
        ventMax = Math.max(ventMax, m.ventKmh);
        if (m.pluie) pluie++;
        if (m.temperatureC > p.energie.chaleurSeuilC) chaleur++;
        tempMax = Math.max(tempMax, m.temperatureC);
      }
  return (
    `Météo générée (graine ${graine}) : vent moyen ${nombre(vent / n, 1)} km/h, rafales de front jusqu'à ${nombre(ventMax)} km/h, ` +
    `pluie ${nombre((pluie / n) * 100, 1)} % du temps, chaleur > ${p.energie.chaleurSeuilC} °C ${nombre((chaleur / n) * 100, 1)} % du temps, ` +
    `max ${nombre(tempMax, 1)} °C`
  );
}

export function journal(evenements: Evenement[], decalageMin: number, t0: number, debut: number, fin: number): string {
  const heure = (t: number) => {
    const d = new Date((t + decalageMin) * 60_000);
    return `J${Math.floor((t - t0) / 1440) + 1} ${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
  };
  return evenements
    .filter((e) => e.t >= debut && e.t < fin)
    .map((e) => {
      switch (e.type) {
        case "statut":
          return `${heure(e.t)}  ${e.de} → ${e.vers} (énergie ${nombre(e.energie, 1)} %)`;
        case "ville":
          return `${heure(e.t)}  ville ${e.id}${e.nouvelle ? " (nouvelle)" : ""}`;
        case "col":
          return `${heure(e.t)}  col ${e.id} cat. ${e.categorie}${e.premier ? " (premier passage)" : ""}`;
        case "arrivee":
          return `${heure(e.t)}  arrivée de l'étape ${e.itineraire}`;
        case "niveau":
          return `${heure(e.t)}  niveau ${e.niveau}`;
        case "manger":
          return `${heure(e.t)}  ${e.aliment}${e.auto ? " (auto)" : ""}`;
        case "forme":
          return `${heure(e.t)}  bonus de forme`;
      }
    })
    .join("\n");
}
