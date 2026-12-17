// Météo affichée telle que le serveur la renvoie : l'app ne calcule rien.
import { StyleSheet, Text, View } from "react-native";
import type { ColFermeApercu, PrevisionHeure, VueAlerte, VueMeteo } from "./api";
import { formatVitesse } from "./trace";
import { C, F } from "./theme";

const POINTS_CARDINAUX = ["N", "NE", "E", "SE", "S", "SO", "O", "NO"];

/** D'où vient le vent (le serveur donne la direction vers laquelle il souffle). */
function provenance(versDeg: number): string {
  return POINTS_CARDINAUX[Math.round((((versDeg + 180) % 360) + 360) % 360 / 45) % 8];
}

function ciel(m: VueMeteo): string {
  if (m.neige) return "🌨️";
  if (m.pluie) return "🌧️";
  return m.temperatureC >= 25 ? "☀️" : "⛅";
}

function decrire(m: VueMeteo): string {
  const temps = m.neige ? "neige" : m.pluie ? "pluie" : "sec";
  return `${m.temperatureC} °C, ${temps}, vent ${formatVitesse(m.ventKmh)} venant du ${provenance(m.ventVersDeg)}`;
}

/** Icône de la Carte : ciel, température et flèche du vent (orientée dans le sens où il souffle). */
export function IconeMeteo({ meteo }: { meteo: VueMeteo }) {
  return (
    <View accessible accessibilityLabel={`Météo : ${decrire(meteo)}`} style={styles.icone}>
      <Text style={styles.ciel}>{ciel(meteo)}</Text>
      <Text style={styles.temp}>{meteo.temperatureC}°</Text>
      <Text style={[styles.fleche, { transform: [{ rotate: `${meteo.ventVersDeg}deg` }] }]}>↑</Text>
      <Text style={styles.vent}>{meteo.ventKmh}</Text>
    </View>
  );
}

const heure = (iso: string) => new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });

/** Prévision heure par heure sur l'écran d'étape. */
export function Prevision({ heures }: { heures: PrevisionHeure[] }) {
  if (!heures.length) return null;
  return (
    <View>
      <Text style={styles.sousTitre}>Météo des {heures.length} prochaines heures</Text>
      {heures.map((h) => (
        <View key={h.t} style={styles.ligne} accessible accessibilityLabel={`${heure(h.t)} : ${decrire(h.meteo)}`}>
          <Text style={styles.heure}>{heure(h.t)}</Text>
          <Text style={styles.ciel}>{ciel(h.meteo)}</Text>
          <Text style={styles.texte}>{decrire(h.meteo)}</Text>
        </View>
      ))}
    </View>
  );
}

/** Avertissement avant validation : cols que le coureur trouvera fermés par la neige. */
export function AvertissementCols({ cols }: { cols: ColFermeApercu[] }) {
  if (!cols.length) return null;
  return (
    <View style={styles.alerte} accessibilityRole="alert">
      {cols.map((c) => (
        <Text key={c.id} style={styles.alerteTexte}>
          ❄️ {c.nom} fermé par la neige : ton coureur s'arrêtera au pied vers {heure(c.arretPrevu)} et attendra sa réouverture.
        </Text>
      ))}
    </View>
  );
}

/** Tempête ou canicule prévue sur l'étape (avant validation et pendant l'étape). */
export function AvertissementMeteo({ alertes }: { alertes: VueAlerte[] }) {
  if (!alertes.length) return null;
  return (
    <View style={styles.alerte} accessibilityRole="alert">
      {alertes.map((a) => (
        <Text key={`${a.type}-${a.t}`} style={styles.alerteTexte}>
          {a.type === "tempete" ? "🌪️" : "🥵"} {a.texte}. {a.type === "tempete" ? "Vent violent : pense à une pause ou à un autre itinéraire." : "Chaleur extrême : pense au ravito et aux pauses."}
        </Text>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  icone: { alignItems: "center", backgroundColor: C.releve, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 4 },
  ciel: { fontSize: 18 },
  temp: { fontSize: 13, fontFamily: F.texteFort, color: C.texte },
  fleche: { fontSize: 16, fontWeight: "700", color: C.info },
  vent: { fontSize: 11, fontFamily: F.texte, color: C.texte2 },
  sousTitre: { fontSize: 15, fontFamily: F.texteFort, marginTop: 10, marginBottom: 4, color: C.texte },
  ligne: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 2 },
  heure: { width: 44, fontSize: 13, fontFamily: F.texte, fontVariant: ["tabular-nums"], color: C.texte },
  texte: { flex: 1, fontSize: 13, fontFamily: F.texte, color: C.texte2 },
  alerte: { backgroundColor: "rgba(245,158,46,0.14)", borderColor: C.ambre, borderWidth: 1, borderRadius: 8, padding: 8, marginVertical: 6 },
  alerteTexte: { fontSize: 14, fontFamily: F.texte, color: C.texte },
});
