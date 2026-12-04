// Onglet Profil (phase 6) : niveau, XP, km et D+ totaux, historique des étapes.
// Tout vient du serveur (GET /profil) : l'app n'a aucune formule d'XP ni de niveau.
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { api, type VueProfil } from "./api";
import { formatKm } from "./trace";

const dateCourte = (iso: string) =>
  new Date(iso).toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export function EcranProfil({ onChoisirEtape }: { onChoisirEtape: () => void }) {
  const [profil, setProfil] = useState<VueProfil | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  const charger = useCallback(async () => {
    setErreur(null);
    try {
      setProfil(await api.profil());
    } catch (e) {
      setErreur(e instanceof Error ? e.message : String(e));
    }
  }, []);
  useEffect(() => void charger(), [charger]);

  if (!profil)
    return (
      <SafeAreaView edges={["top"]} style={[styles.plein, styles.centre]}>
        {erreur ? (
          <>
            <Text style={styles.erreur}>{erreur}</Text>
            <Pressable accessibilityRole="button" onPress={() => void charger()} style={styles.bouton}>
              <Text style={styles.boutonTexte}>Réessayer</Text>
            </Pressable>
          </>
        ) : (
          <ActivityIndicator />
        )}
      </SafeAreaView>
    );

  const p = profil.progression;
  const suivant = p.xpNiveauSuivant;
  const part = suivant === null ? 1 : Math.min(1, Math.max(0, (p.xp - p.xpNiveau) / (suivant - p.xpNiveau)));

  return (
    <SafeAreaView edges={["top"]} style={styles.plein}>
      <FlatList
        contentContainerStyle={styles.page}
        data={profil.etapes}
        keyExtractor={(e) => e.id}
        ListHeaderComponent={
          <View style={{ gap: 10 }}>
            <Text style={styles.titre}>{profil.pseudo}</Text>
            <Text style={styles.grand}>
              Niveau {p.niveau}
              {p.niveau === p.niveauMax ? " (maximum)" : ""}
            </Text>
            <View
              accessibilityRole="progressbar"
              accessibilityLabel="XP du niveau"
              accessibilityValue={{ min: 0, max: 100, now: Math.round(part * 100) }}
              style={styles.barre}
            >
              <View style={[styles.barreRemplie, { width: `${part * 100}%` }]} />
            </View>
            <Text style={styles.aide}>
              {p.xp} XP{suivant !== null ? ` · niveau ${p.niveau + 1} à ${suivant} XP` : ""} · {p.vitessePlatKmh.toString().replace(".", ",")} km/h sur le plat
            </Text>
            <View style={styles.stats}>
              <Stat valeur={formatKm(p.distanceTotaleM)} legende="au compteur" />
              <Stat valeur={`${p.dplusTotalM} m`} legende="de D+" />
              <Stat valeur={`${profil.pignons}`} legende="pignons" />
            </View>
            <Text style={styles.section}>Étapes passées</Text>
          </View>
        }
        ListEmptyComponent={
          <View style={{ gap: 10 }}>
            <Text style={styles.aide}>Aucune étape terminée pour l'instant. Choisis ta première étape sur la carte.</Text>
            <Pressable accessibilityRole="button" onPress={onChoisirEtape} style={styles.bouton}>
              <Text style={styles.boutonTexte}>Choisir une étape</Text>
            </Pressable>
          </View>
        }
        renderItem={({ item }) => (
          <View style={styles.ligne}>
            <Text style={styles.ligneTitre}>{item.arrivee}</Text>
            <Text style={styles.aide}>
              {formatKm(item.distanceM)} · D+ {item.dplusM} m{item.termineeLe ? ` · ${dateCourte(item.termineeLe)}` : ""}
            </Text>
          </View>
        )}
        onRefresh={() => void charger()}
        refreshing={false}
      />
    </SafeAreaView>
  );
}

function Stat({ valeur, legende }: { valeur: string; legende: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValeur}>{valeur}</Text>
      <Text style={styles.aide}>{legende}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  plein: { flex: 1, backgroundColor: "#fff" },
  centre: { alignItems: "center", justifyContent: "center", gap: 12, padding: 16 },
  page: { padding: 16, gap: 8 },
  titre: { fontSize: 26, fontWeight: "800", color: "#1f2328" },
  grand: { fontSize: 18, fontWeight: "700", color: "#1f2328" },
  section: { fontSize: 15, fontWeight: "700", color: "#1f2328", marginTop: 8 },
  aide: { fontSize: 13, color: "#59636e" },
  erreur: { fontSize: 14, color: "#d1242f" },
  barre: { height: 8, borderRadius: 4, backgroundColor: "#eaeef2", overflow: "hidden" },
  barreRemplie: { height: 8, backgroundColor: "#1a7f37" },
  stats: { flexDirection: "row", gap: 8 },
  stat: { flex: 1, borderWidth: 1, borderColor: "#d1d9e0", borderRadius: 10, padding: 10 },
  statValeur: { fontSize: 17, fontWeight: "700", color: "#1f2328" },
  ligne: { paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: "#d1d9e0" },
  ligneTitre: { fontSize: 15, fontWeight: "600", color: "#1f2328" },
  bouton: { backgroundColor: "#d1242f", borderRadius: 12, paddingVertical: 14, paddingHorizontal: 20, alignItems: "center" },
  boutonTexte: { color: "#fff", fontSize: 16, fontWeight: "700" },
});
