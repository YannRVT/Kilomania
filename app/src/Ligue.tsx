// Volet Ligue du Profil : groupe de la semaine (30 au plus), score en direct, zones de montée et de descente,
// résultat de la semaine passée. L'app affiche ce que le serveur calcule.
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { api, type VueLigue } from "./api";

const PALIERS: Record<VueLigue["palier"], { nom: string; couleur: string }> = {
  bronze: { nom: "Bronze", couleur: "#a8662f" },
  argent: { nom: "Argent", couleur: "#8c959f" },
  or: { nom: "Or", couleur: "#c69026" },
  platine: { nom: "Platine", couleur: "#3e8e9e" },
  diamant: { nom: "Diamant", couleur: "#5b6ee1" },
};

const finDeSemaine = (iso: string) => {
  const ms = Date.parse(iso) - Date.now();
  if (ms <= 0) return "Semaine terminée";
  const h = Math.floor(ms / 3_600_000);
  return h >= 24 ? `Fin dans ${Math.floor(h / 24)} j ${h % 24} h` : `Fin dans ${h} h`;
};

export function EcranLigue() {
  const [v, setV] = useState<VueLigue | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [charge, setCharge] = useState(false);

  const charger = useCallback(async () => {
    setErreur(null);
    setCharge(true);
    try {
      setV(await api.ligue());
    } catch (e) {
      setErreur(e instanceof Error ? e.message : String(e));
    } finally {
      setCharge(false);
    }
  }, []);
  useEffect(() => void charger(), [charger]);

  if (!v)
    return (
      <View style={[styles.plein, styles.centre]}>
        {erreur ? <Text style={styles.erreur}>{erreur}</Text> : <ActivityIndicator />}
        {erreur && (
          <Pressable accessibilityRole="button" onPress={() => void charger()} hitSlop={10}>
            <Text style={styles.lien}>Réessayer</Text>
          </Pressable>
        )}
      </View>
    );

  const palier = PALIERS[v.palier];
  const n = v.membres.length;
  const r = v.dernierResultat;
  return (
    <ScrollView style={styles.plein} contentContainerStyle={styles.page} refreshControl={<RefreshControl refreshing={charge} onRefresh={() => void charger()} />}>
      {r && (
        <View style={[styles.carte, { borderLeftWidth: 4, borderLeftColor: PALIERS[r.palierSuivant].couleur }]}>
          <Text style={styles.titre}>
            {r.resultat === "monte" ? `Promu en ${PALIERS[r.palierSuivant].nom} !` : r.resultat === "descend" ? `Retour en ${PALIERS[r.palierSuivant].nom}` : `Maintenu en ${PALIERS[r.palierSuivant].nom}`}
          </Text>
          <Text style={styles.texte}>
            Semaine passée : {r.rang}e sur {r.taille} en {PALIERS[r.palier].nom}
            {r.recompense > 0 ? ` · +${r.recompense} pignons` : ""}
          </Text>
        </View>
      )}

      <View style={styles.carte}>
        <View style={styles.rangee}>
          <Text style={[styles.titre, { color: palier.couleur }]}>Ligue {palier.nom}</Text>
          <Text style={styles.petit}>{finDeSemaine(v.semaine.fin)}</Text>
        </View>
        <Text style={styles.petit}>Score : 1 point par km, 1 point par 50 m de D+. Les {v.zones.montee || "…"} premiers montent{v.zones.descente ? `, les ${v.zones.descente} derniers descendent` : ""}.</Text>
      </View>

      <View style={styles.carte}>
        {v.membres.map((m) => {
          const montee = m.rang <= v.zones.montee;
          const descente = m.rang > n - v.zones.descente;
          return (
            <View
              key={`${m.rang}-${m.pseudo}`}
              accessibilityLabel={`${m.rang}e, ${m.moi ? "toi" : m.pseudo}, ${m.score} points${montee ? ", zone de montée" : descente ? ", zone de descente" : ""}`}
              style={[styles.ligne, m.moi && styles.moi, montee && styles.montee, descente && styles.descente]}
            >
              <Text style={styles.rang}>{m.rang}</Text>
              <Text style={[styles.pseudo, m.moi && { fontWeight: "800" }]} numberOfLines={1}>
                {m.moi ? `${m.pseudo} (toi)` : m.pseudo}
              </Text>
              <Text style={styles.petit}>niv. {m.niveau}</Text>
              <Text style={styles.score}>{m.score}</Text>
            </View>
          );
        })}
        {n === 1 && <Text style={styles.petit}>Ton groupe se remplit au fil de la semaine avec des joueurs de ton niveau.</Text>}
        <View style={[styles.rangee, { marginTop: 6 }]}>
          {v.zones.montee > 0 && <Text style={[styles.petit, { color: "#1a7f37" }]}>▲ zone de montée</Text>}
          {v.zones.descente > 0 && <Text style={[styles.petit, { color: "#d1242f" }]}>▼ zone de descente</Text>}
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  plein: { flex: 1, backgroundColor: "#f6f8fa" },
  centre: { alignItems: "center", justifyContent: "center", gap: 12 },
  page: { padding: 16, gap: 12 },
  carte: { backgroundColor: "#fff", borderRadius: 14, padding: 16, gap: 6 },
  rangee: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  titre: { fontSize: 18, fontWeight: "700", color: "#1f2328" },
  texte: { fontSize: 15, color: "#1f2328" },
  petit: { fontSize: 13, color: "#59636e" },
  erreur: { fontSize: 14, color: "#d1242f", textAlign: "center", paddingHorizontal: 24 },
  lien: { color: "#1f6feb", fontSize: 15, fontWeight: "600" },
  ligne: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8, paddingHorizontal: 8, borderRadius: 8, borderLeftWidth: 3, borderLeftColor: "transparent" },
  moi: { backgroundColor: "#fff8c5" },
  montee: { borderLeftColor: "#1a7f37" },
  descente: { borderLeftColor: "#d1242f" },
  rang: { width: 24, fontSize: 15, fontWeight: "700", color: "#59636e", textAlign: "right" },
  pseudo: { flex: 1, fontSize: 15, color: "#1f2328" },
  score: { width: 56, fontSize: 15, fontWeight: "700", color: "#1f2328", textAlign: "right" },
});
