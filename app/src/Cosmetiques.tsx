// Cosmétiques (phase 22), dans le Garage : maillots, casques, vélos et couleurs de trace en pignons.
// Toucher un objet montre l'aperçu du cycliste qui le porte (calculé par le serveur comme sur la carte),
// avant tout achat. Purement visuel : aucun effet sur la course.
import { useCallback, useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { api, ErreurServeur, type Apparence, type VueCosmetique, type VueCosmetiques } from "./api";

const fr = (n: number) => n.toLocaleString("fr-FR");
const TYPES: { type: VueCosmetique["type"]; titre: string }[] = [
  { type: "maillot", titre: "Maillots" },
  { type: "casque", titre: "Casques" },
  { type: "velo", titre: "Vélos" },
  { type: "trace", titre: "Couleurs de trace" },
];

/** Le cycliste tel qu'il apparaît sur la carte : point au maillot, contour au casque, trace derrière lui. */
export function ApercuCycliste({ apparence }: { apparence: Apparence }) {
  return (
    <View style={styles.apercu} accessibilityLabel="Aperçu du cycliste">
      <View style={[styles.trace, { backgroundColor: apparence.trace ?? "#d1242f" }]} />
      <View style={[styles.point, { backgroundColor: apparence.couleur, borderColor: apparence.casque ?? "#1f2328" }]} />
      {apparence.velo && <Text style={styles.aide}>{apparence.velo}</Text>}
    </View>
  );
}

export function SectionCosmetiques({ onSolde, onManque }: { onSolde: () => void; onManque: (manque: number) => void }) {
  const [v, setV] = useState<VueCosmetiques | null>(null);
  const [ouvert, setOuvert] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);

  const charger = useCallback(() => api.cosmetiques().then(setV, (e) => setErreur(e instanceof Error ? e.message : String(e))), []);
  useEffect(() => void charger(), [charger]);

  async function agir(f: () => Promise<unknown>) {
    setErreur(null);
    setOccupe(true);
    try {
      await f();
      await charger();
      onSolde();
    } catch (e) {
      if (e instanceof ErreurServeur && e.manque) onManque(e.manque);
      else setErreur(e instanceof Error ? e.message : String(e));
    } finally {
      setOccupe(false);
    }
  }

  if (!v) return erreur ? <Text style={styles.erreur}>{erreur}</Text> : null;
  const choisi = v.cosmetiques.find((x) => x.id === ouvert);

  return (
    <View style={styles.section}>
      <Text style={styles.titre}>Cosmétiques</Text>
      <Text style={styles.aide}>Pour le style seulement : aucun effet sur la vitesse ni la consommation.</Text>
      <View style={styles.carte}>
        <ApercuCycliste apparence={choisi?.apercu ?? v.apparence} />
        {choisi ? (
          <>
            <Text style={styles.nom}>{choisi.nom}</Text>
            {choisi.porte ? (
              <Text style={styles.ok}>Porté</Text>
            ) : choisi.possede ? (
              <Bouton titre="Porter" occupe={occupe} onPress={() => agir(() => api.porterCosmetique(choisi.id))} />
            ) : (
              <Bouton
                titre={`Acheter pour ${fr(choisi.prix)} pignons`}
                occupe={occupe}
                onPress={() => agir(async () => (await api.acheterCosmetique(choisi.id), await api.porterCosmetique(choisi.id)))}
              />
            )}
          </>
        ) : (
          <Text style={styles.aide}>Touche un objet pour voir ton cycliste avec.</Text>
        )}
        {erreur && <Text style={styles.erreur}>{erreur}</Text>}
      </View>
      {TYPES.map(({ type, titre }) => (
        <View key={type} style={styles.groupe}>
          <Text style={styles.sousTitre}>{titre}</Text>
          {v.cosmetiques
            .filter((x) => x.type === type)
            .map((x) => (
              <Pressable
                key={x.id}
                accessibilityRole="button"
                accessibilityState={{ selected: ouvert === x.id }}
                onPress={() => setOuvert(ouvert === x.id ? null : x.id)}
                style={[styles.ligne, ouvert === x.id && styles.ligneActive]}
              >
                {x.couleur && <View style={[styles.pastille, { backgroundColor: x.couleur }]} />}
                <Text style={[styles.nom, { flex: 1 }]}>{x.nom}</Text>
                <Text style={styles.etat}>{x.porte ? "Porté" : x.possede ? "Acheté" : `${fr(x.prix)} pignons`}</Text>
              </Pressable>
            ))}
        </View>
      ))}
    </View>
  );
}

function Bouton({ titre, occupe, onPress }: { titre: string; occupe: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" disabled={occupe} onPress={onPress} style={[styles.bouton, occupe && { opacity: 0.5 }]}>
      <Text style={styles.boutonTexte}>{titre}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  section: { gap: 10, marginTop: 8 },
  titre: { fontSize: 20, fontWeight: "800", color: "#1f2328" },
  sousTitre: { fontSize: 15, fontWeight: "700", color: "#1f2328" },
  carte: { backgroundColor: "#fff", borderRadius: 12, padding: 12, gap: 8, alignItems: "center" },
  apercu: { alignItems: "center", gap: 6, paddingVertical: 8 },
  trace: { width: 120, height: 5, borderRadius: 3, position: "absolute", top: 21 },
  point: { width: 30, height: 30, borderRadius: 15, borderWidth: 4 },
  groupe: { gap: 6 },
  ligne: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: "#fff", borderRadius: 10, padding: 10 },
  ligneActive: { borderWidth: 2, borderColor: "#0969da", padding: 8 },
  pastille: { width: 20, height: 20, borderRadius: 10, borderWidth: 1, borderColor: "#d0d7de" },
  nom: { fontSize: 15, fontWeight: "700", color: "#1f2328" },
  etat: { fontSize: 14, color: "#59636e" },
  aide: { fontSize: 13, color: "#59636e" },
  erreur: { fontSize: 14, color: "#d1242f" },
  ok: { fontSize: 14, color: "#1a7f37", fontWeight: "700" },
  bouton: { backgroundColor: "#d1242f", borderRadius: 10, paddingVertical: 10, paddingHorizontal: 14, alignItems: "center", alignSelf: "stretch" },
  boutonTexte: { color: "#fff", fontWeight: "700", fontSize: 14 },
});
