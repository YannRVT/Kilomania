// Onglet Profil (phase 6) : niveau, XP, km et D+ totaux, historique des étapes.
// Tout vient du serveur (GET /profil) : l'app n'a aucune formule d'XP ni de niveau.
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { api, type VueProfil } from "./api";
import { PartagerEtape } from "./Partage";
import { EcranStats } from "./Stats";
import { formatKm } from "./trace";

const dateCourte = (iso: string) =>
  new Date(iso).toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export function EcranProfil({ onChoisirEtape }: { onChoisirEtape: () => void }) {
  const [profil, setProfil] = useState<VueProfil | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [stats, setStats] = useState(false);

  const charger = useCallback(async () => {
    setErreur(null);
    try {
      setProfil(await api.profil());
    } catch (e) {
      setErreur(e instanceof Error ? e.message : String(e));
    }
  }, []);
  useEffect(() => void charger(), [charger]);

  if (stats) return <EcranStats onFermer={() => (setStats(false), void charger())} />;

  if (!profil)
    return (
      <View style={[styles.plein, styles.centre]}>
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
      </View>
    );

  const p = profil.progression;
  const suivant = p.xpNiveauSuivant;
  const part = suivant === null ? 1 : Math.min(1, Math.max(0, (p.xp - p.xpNiveau) / (suivant - p.xpNiveau)));

  return (
    <View style={styles.plein}>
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
            <Pressable accessibilityRole="button" onPress={() => setStats(true)} hitSlop={8}>
              <Text style={styles.lien}>Stats avancées et export de trace</Text>
            </Pressable>
            <Profils profil={profil} onChange={setProfil} />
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
            <PartagerEtape etapeId={item.id} />
          </View>
        )}
        onRefresh={() => void charger()}
        refreshing={false}
      />
    </View>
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

const METAUX = ["", "bronze", "argent", "or"];

/** Profils Grimpeur, Baroudeur, Aventurier : palier, effet, progression vers le suivant, et choix du maillot. */
function Profils({ profil, onChange }: { profil: VueProfil; onChange: (p: VueProfil) => void }) {
  const [erreur, setErreur] = useState<string | null>(null);
  const porter = async (maillot: string) => {
    setErreur(null);
    try {
      onChange(await api.choisirMaillot(maillot));
    } catch (e) {
      setErreur(e instanceof Error ? e.message : String(e));
    }
  };
  return (
    <View style={{ gap: 8 }}>
      <Text style={styles.section}>Profils</Text>
      <Text style={styles.aide}>Ils se gagnent en roulant, jamais en payant, et ne se perdent pas.</Text>
      {profil.profils.map((x) => {
        const part = x.suivant ? Math.min(1, Math.max(0, x.valeur / x.suivant.seuil)) : 1;
        return (
          <View key={x.id} style={styles.profil}>
            <View style={styles.rangee}>
              <View style={[styles.pastille, { backgroundColor: x.maillot.couleur, opacity: x.maillot.debloque ? 1 : 0.25 }]} />
              <Text style={styles.ligneTitre}>
                {x.nom}
                {x.palier > 0 ? ` ${METAUX[x.palier]}` : ""}
              </Text>
            </View>
            {x.effet && <Text style={styles.texte}>{x.effet}</Text>}
            <View
              accessibilityRole="progressbar"
              accessibilityLabel={`${x.nom} : ${x.valeur} ${x.unite}${x.suivant ? ` sur ${x.suivant.seuil}` : ""}`}
              accessibilityValue={{ min: 0, max: 100, now: Math.round(part * 100) }}
              style={styles.barre}
            >
              <View style={[styles.barreRemplie, { width: `${part * 100}%`, backgroundColor: x.maillot.couleur }]} />
            </View>
            <Text style={styles.aide}>
              {x.suivant
                ? `${x.valeur.toLocaleString("fr-FR")} / ${x.suivant.seuil.toLocaleString("fr-FR")} ${x.unite} · palier ${x.suivant.palier} : ${x.suivant.effet}`
                : `${x.valeur.toLocaleString("fr-FR")} ${x.unite} · palier maximum`}
            </Text>
          </View>
        );
      })}
      <Text style={styles.section}>Maillot</Text>
      <View style={[styles.rangee, { flexWrap: "wrap" }]}>
        {profil.maillots.map((m) => (
          <Pressable
            key={m.id}
            accessibilityRole="button"
            accessibilityLabel={`Maillot ${m.nom}`}
            accessibilityState={{ selected: profil.maillot === m.id }}
            onPress={() => void porter(m.id)}
            hitSlop={4}
            style={[styles.pastilleGrande, { backgroundColor: m.couleur }, profil.maillot === m.id && styles.pastilleActive]}
          />
        ))}
      </View>
      <Text style={styles.aide}>Les maillots de profil s'ajoutent ici au palier 1.</Text>
      {erreur && <Text style={styles.erreur}>{erreur}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  lien: { fontSize: 14, fontWeight: "600", color: "#0969da" },
  profil: { borderWidth: 1, borderColor: "#d1d9e0", borderRadius: 10, padding: 10, gap: 5 },
  rangee: { flexDirection: "row", alignItems: "center", gap: 8 },
  texte: { fontSize: 14, color: "#1f2328" },
  pastille: { width: 16, height: 16, borderRadius: 8, borderWidth: 1, borderColor: "#d1d9e0" },
  pastilleGrande: { width: 34, height: 34, borderRadius: 17, borderWidth: 1, borderColor: "#d1d9e0" },
  pastilleActive: { borderWidth: 3, borderColor: "#1f2328" },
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
