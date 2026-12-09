// Première semaine et défis : mises en avant du choix d'étape (objectifs proches, grandes directions, cap)
// et carte des 3 défis du jour. Tout vient du serveur (GET /villes, GET /etat).
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { Ville, VueDefis, VueMisesEnAvant } from "./api";
import { formatKmEntiers } from "./trace";

type Destination = { ville: string } | { objectif: string };

export function MisesEnAvant({
  m,
  villes,
  onDestination,
  onDirection,
  occupe,
}: {
  m: VueMisesEnAvant;
  villes: Ville[];
  onDestination: (d: Destination) => void;
  onDirection: (id: string) => void;
  occupe: boolean;
}) {
  const cap = m.direction ? m.direction.cap.map((c) => villes.find((v) => v.code === c)).filter((v) => v !== undefined) : [];
  if (m.objectifs.length === 0 && m.directions.length === 0 && !m.direction) return null;
  return (
    <View style={styles.bloc}>
      {m.objectifs.length > 0 && (
        <>
          <Text style={styles.section}>Pour ta première semaine</Text>
          {m.objectifs.map((o) => (
            <Pressable key={o.id} accessibilityRole="button" style={styles.carte} onPress={() => onDestination(o.destination)} disabled={occupe}>
              <View style={{ flex: 1 }}>
                <Text style={styles.nom}>{o.nom}</Text>
                <Text style={styles.petit}>{o.texte}</Text>
              </View>
              <Text style={styles.km}>{formatKmEntiers(o.distanceKm)}</Text>
            </Pressable>
          ))}
        </>
      )}
      {m.directions.length > 0 && (
        <>
          <Text style={styles.section}>Choisis ta grande direction</Text>
          <Text style={styles.petit}>Elle guidera tes prochaines étapes. Tu restes libre d'aller ailleurs.</Text>
          <View style={styles.rangee}>
            {m.directions.map((d) => (
              <Pressable key={d.id} accessibilityRole="button" style={styles.direction} onPress={() => onDirection(d.id)} disabled={occupe}>
                <Text style={styles.nom}>{d.nom}</Text>
                <Text style={styles.petit}>{d.texte}</Text>
                <Text style={styles.km}>{formatKmEntiers(d.distanceKm)}</Text>
              </Pressable>
            ))}
          </View>
        </>
      )}
      {m.direction && (
        <>
          <Text style={styles.section}>
            {m.direction.atteinte ? `${m.direction.nom} : objectif atteint !` : `Cap sur ${m.direction.nom} · ${formatKmEntiers(m.direction.distanceKm)}`}
          </Text>
          {cap.map((v) => (
            <Pressable key={v.code} accessibilityRole="button" style={styles.carte} onPress={() => onDestination({ ville: v.code })} disabled={occupe}>
              <Text style={[styles.nom, { flex: 1 }]}>{v.nom}</Text>
              <Text style={styles.km}>{formatKmEntiers(v.distanceKm)}</Text>
            </Pressable>
          ))}
        </>
      )}
      <Text style={styles.section}>Toutes les villes</Text>
    </View>
  );
}

function heure(isoT: string) {
  const d = new Date(isoT);
  return `${d.getHours()} h ${String(d.getMinutes()).padStart(2, "0")}`;
}

export function Defis({ d }: { d: VueDefis }) {
  return (
    <View style={styles.bloc}>
      <View style={[styles.rangee, { justifyContent: "space-between" }]}>
        <Text style={styles.section}>Défis du jour</Text>
        <Text style={styles.petit}>nouveaux à {heure(d.renouvellement)}</Text>
      </View>
      {d.liste.map((x) => (
        <View key={x.intitule} style={styles.defi} accessibilityLabel={`${x.intitule}, ${x.reussi ? "réussi" : `${x.progres} sur ${x.cible}`}`}>
          <Text style={[styles.coche, x.reussi && styles.cocheOk]}>{x.reussi ? "✓" : "○"}</Text>
          <View style={{ flex: 1, gap: 3 }}>
            <Text style={[styles.ligne, x.reussi && styles.barre]}>{x.intitule}</Text>
            {!x.reussi && (
              <View style={styles.jauge}>
                <View style={[styles.remplie, { width: `${Math.min(100, (x.progres / x.cible) * 100)}%` }]} />
              </View>
            )}
          </View>
          <Text style={[styles.pignons, x.reussi && styles.cocheOk]}>+{x.pignons}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  bloc: { gap: 6 },
  section: { fontSize: 14, fontWeight: "700", color: "#1f2328", marginTop: 4 },
  rangee: { flexDirection: "row", gap: 8, alignItems: "center" },
  carte: { flexDirection: "row", alignItems: "center", gap: 8, padding: 10, borderRadius: 10, backgroundColor: "#fff8e1", borderWidth: 1, borderColor: "#f0c36d" },
  direction: { flex: 1, padding: 10, borderRadius: 10, backgroundColor: "#eef4ff", borderWidth: 1, borderColor: "#9dbdf5", gap: 2 },
  nom: { fontSize: 15, fontWeight: "700", color: "#1f2328" },
  km: { fontSize: 13, fontWeight: "600", color: "#59636e" },
  petit: { fontSize: 12, color: "#59636e" },
  ligne: { fontSize: 14, color: "#1f2328" },
  barre: { color: "#59636e", textDecorationLine: "line-through" },
  defi: { flexDirection: "row", alignItems: "center", gap: 8 },
  coche: { fontSize: 16, width: 18, textAlign: "center", color: "#8c959f" },
  cocheOk: { color: "#1a7f37", fontWeight: "700" },
  pignons: { fontSize: 13, fontWeight: "700", color: "#9a6700" },
  jauge: { height: 5, borderRadius: 3, backgroundColor: "#eaeef2", overflow: "hidden" },
  remplie: { height: 5, backgroundColor: "#1f6feb" },
});
