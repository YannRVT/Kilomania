// Calque météo sur la carte (phase 17) : une grille de cellules (pluie en bleu, flèche du vent) pour une
// échéance de 0 à 48 h, que le joueur fait défiler pas à pas ou en lecture pour voir passer les fronts.
// L'app affiche ce que le serveur prévoit (GET /meteo) : exact, puis en fourchette, puis en tendance.
import { GeoJSONSource, Layer } from "@maplibre/maplibre-react-native";
import { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { api, type VueCalqueMeteo } from "./api";
import { enUnites, formatVitesse } from "./trace";
import { C, F } from "./theme";

type Prevision = VueCalqueMeteo["cellules"][number]["prevision"];
type Zone = [number, number, number, number];

const PAS_H = 3;
const HORIZON_H = 48;

/** Intensité de pluie 0 à 1 : certaine (exacte) ou selon le risque annoncé. */
const pluie = (p: Prevision) => ("oui" in p.pluie ? (p.pluie.oui ? 1 : 0) : p.pluie.risquePct / 100);

/** Texte d'une cellule : « vent 22 km/h », « vent de 15 à 30 km/h » ou « vent fort ». */
export function texteVent(p: Prevision): string {
  if ("kmh" in p.vent) return `vent ${formatVitesse(p.vent.kmh)}`;
  if ("min" in p.vent) return `vent de ${Math.round(enUnites(p.vent.min))} à ${formatVitesse(p.vent.max)}`;
  return `vent ${p.vent.tendance}`;
}

function textePluie(p: Prevision): string {
  return "oui" in p.pluie ? (p.pluie.oui ? "pluie" : "sec") : `pluie ${p.pluie.risquePct} %`;
}

function texteTemperature(p: Prevision): string {
  return "c" in p.temperature ? `${p.temperature.c} °C` : `${p.temperature.min} à ${p.temperature.max} °C`;
}

/** Les cellules de la grille sur la carte : carrés de pluie, flèches de vent, symbole d'événement rare. */
export function CouchesMeteo({ calque }: { calque: VueCalqueMeteo }) {
  const { lon: dl, lat: dp } = calque.pasDeg;
  return (
    <>
      <GeoJSONSource
        id="meteo-cellules"
        data={{
          type: "FeatureCollection",
          features: calque.cellules.map((c) => ({
            type: "Feature",
            properties: { pluie: pluie(c.prevision), rare: c.prevision.evenement !== null },
            geometry: {
              type: "Polygon",
              coordinates: [
                [
                  [c.lon - dl / 2, c.lat - dp / 2],
                  [c.lon + dl / 2, c.lat - dp / 2],
                  [c.lon + dl / 2, c.lat + dp / 2],
                  [c.lon - dl / 2, c.lat + dp / 2],
                  [c.lon - dl / 2, c.lat - dp / 2],
                ],
              ],
            },
          })),
        }}
      >
        <Layer
          id="meteo-pluie"
          type="fill"
          paint={{ "fill-color": ["case", ["get", "rare"], "#d1242f", "#0969da"], "fill-opacity": ["case", ["get", "rare"], 0.35, ["*", 0.45, ["get", "pluie"]]] }}
        />
      </GeoJSONSource>
      <GeoJSONSource
        id="meteo-vent"
        data={{
          type: "FeatureCollection",
          features: calque.cellules.map((c) => ({
            type: "Feature",
            properties: { cap: c.prevision.ventVersDeg, texte: "kmh" in c.prevision.vent ? `${c.prevision.vent.kmh}` : "min" in c.prevision.vent ? `${c.prevision.vent.min}-${c.prevision.vent.max}` : "" },
            geometry: { type: "Point", coordinates: [c.lon, c.lat] },
          })),
        }}
      >
        <Layer
          id="meteo-fleche"
          type="symbol"
          layout={{ "text-field": "↑", "text-size": 20, "text-rotate": ["get", "cap"], "text-rotation-alignment": "map", "text-allow-overlap": true, "text-font": ["Noto Sans Regular"] }}
          paint={{ "text-color": "#1f2328", "text-halo-color": "#ffffff", "text-halo-width": 1.5 }}
        />
        <Layer
          id="meteo-force"
          type="symbol"
          layout={{ "text-field": ["get", "texte"], "text-size": 10, "text-offset": [0, 1.3], "text-allow-overlap": true, "text-font": ["Noto Sans Regular"] }}
          paint={{ "text-color": "#1f2328", "text-halo-color": "#ffffff", "text-halo-width": 1.2 }}
        />
      </GeoJSONSource>
    </>
  );
}

/** Calque chargé pour la zone visible et l'échéance choisie (les échéances déjà vues restent en cache). */
export function useCalqueMeteo(actif: boolean, zone: Zone | null) {
  const [h, setH] = useState(0);
  const [lecture, setLecture] = useState(false);
  const [calques, setCalques] = useState<Record<string, VueCalqueMeteo>>({});
  const [erreur, setErreur] = useState<string | null>(null);
  const cle = zone && `${zone.map((x) => x.toFixed(2)).join(",")}|${h}`;
  const dernierZone = useRef<string | null>(null);

  useEffect(() => {
    if (!actif || !zone || !cle || calques[cle]) return;
    const z = zone.map((x) => x.toFixed(2)).join(",");
    // Nouvelle zone : on oublie les calques des anciennes (prévisions d'une autre grille).
    if (dernierZone.current !== z) {
      dernierZone.current = z;
      setCalques({});
    }
    let annule = false;
    api
      .meteo(zone, h)
      .then((c) => !annule && setCalques((x) => ({ ...x, [cle]: c })))
      .catch((e) => !annule && setErreur(e instanceof Error ? e.message : String(e)));
    return () => {
      annule = true;
    };
  }, [actif, zone, h, cle, calques]);

  // Lecture : une échéance de plus toutes les 0,8 s, jusqu'à 48 h puis retour à maintenant.
  useEffect(() => {
    if (!actif || !lecture) return;
    const id = setInterval(() => setH((x) => (x + PAS_H > HORIZON_H ? 0 : x + PAS_H)), 800);
    return () => clearInterval(id);
  }, [actif, lecture]);

  useEffect(() => {
    if (!actif) {
      setLecture(false);
      setH(0);
    }
  }, [actif]);

  return { h, setH, lecture, setLecture, calque: cle ? (calques[cle] ?? null) : null, erreur };
}

/** Bandeau de commande : échéance, défilement et lecture, et la prévision au centre de la carte. */
export function CommandesMeteo({
  h,
  setH,
  lecture,
  setLecture,
  calque,
  erreur,
  centre,
}: ReturnType<typeof useCalqueMeteo> & { centre: [number, number] | null }) {
  const proche =
    calque && centre
      ? calque.cellules.reduce((a, b) => ((b.lon - centre[0]) ** 2 + (b.lat - centre[1]) ** 2 < (a.lon - centre[0]) ** 2 + (a.lat - centre[1]) ** 2 ? b : a))
      : null;
  const quand = h === 0 ? "Maintenant" : `Dans ${h} h · ${new Date(Date.now() + h * 3_600_000).toLocaleString("fr-FR", { weekday: "short", hour: "2-digit", minute: "2-digit" })}`;
  const precision = calque && { exacte: "prévision exacte", fourchette: "fourchette", tendance: "tendance" }[calque.precision];
  return (
    <View style={styles.bandeau}>
      <View style={styles.rangee}>
        <Bouton titre="−" onPress={() => setH(Math.max(0, h - PAS_H))} desactive={h === 0} label="Reculer de 3 heures" />
        <View style={{ flex: 1, alignItems: "center" }}>
          <Text style={styles.quand}>{quand}</Text>
          {precision && <Text style={styles.petit}>{precision}</Text>}
        </View>
        <Bouton titre="+" onPress={() => setH(Math.min(HORIZON_H, h + PAS_H))} desactive={h === HORIZON_H} label="Avancer de 3 heures" />
        <Bouton titre={lecture ? "❚❚" : "▶"} onPress={() => setLecture(!lecture)} label={lecture ? "Arrêter l'animation" : "Animer les fronts"} />
      </View>
      <View style={styles.jauge}>
        <View style={[styles.remplie, { width: `${(h / HORIZON_H) * 100}%` }]} />
      </View>
      {proche && (
        <Text style={styles.texte} accessibilityLiveRegion="polite">
          Au centre : {texteVent(proche.prevision)} · {textePluie(proche.prevision)} · {texteTemperature(proche.prevision)}
          {proche.prevision.evenement ? ` · ${proche.prevision.evenement === "tempete" ? "⚠️ tempête" : "⚠️ canicule"}` : ""}
        </Text>
      )}
      {erreur && <Text style={styles.erreur}>{erreur}</Text>}
    </View>
  );
}

function Bouton({ titre, onPress, desactive, label }: { titre: string; onPress: () => void; desactive?: boolean; label: string }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={desactive} onPress={onPress} hitSlop={8} style={[styles.bouton, desactive && { opacity: 0.4 }]}>
      <Text style={styles.boutonTexte}>{titre}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bandeau: { backgroundColor: C.releve, borderRadius: 12, padding: 10, gap: 6 },
  rangee: { flexDirection: "row", alignItems: "center", gap: 8 },
  quand: { fontSize: 15, fontFamily: F.texteFort, color: C.texte },
  petit: { fontSize: 13, fontFamily: F.texte, color: C.texte2 },
  texte: { fontSize: 13, fontFamily: F.texte, color: C.texte },
  erreur: { fontSize: 13, fontFamily: F.texte, color: C.corail },
  bouton: { width: 40, height: 36, borderRadius: 10, backgroundColor: C.panneauPlein, alignItems: "center", justifyContent: "center" },
  boutonTexte: { fontSize: 18, fontWeight: "700", color: C.texte },
  jauge: { height: 4, borderRadius: 2, backgroundColor: C.lisere, overflow: "hidden" },
  remplie: { height: 4, backgroundColor: C.info },
});
