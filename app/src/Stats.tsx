// Stats avancées (phase 23) : achetées une fois en pignons. Graphiques des km et du D+ par jour,
// historique détaillé des étapes, export de la trace en GPX.
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import Svg, { Rect } from "react-native-svg";
import { EcranBoutique, PignonsManquants } from "./Boutique";
import { exporterGpx, PartagerEtape } from "./Partage";
import { api, ErreurServeur, type JourStats, type VueStats } from "./api";
import { formatDuree, formatKm } from "./trace";

const fr = (n: number) => n.toLocaleString("fr-FR");
const LARGEUR = 320;
const HAUTEUR = 90;

/** Barres d'une valeur par jour (les 30 derniers jours, jours sans étape à zéro). */
function Barres({ jours, valeur, couleur, legende }: { jours: JourStats[]; valeur: (j: JourStats) => number; couleur: string; legende: string }) {
  const max = Math.max(1, ...jours.map(valeur));
  const l = LARGEUR / Math.max(1, jours.length);
  const total = jours.reduce((s, j) => s + valeur(j), 0);
  return (
    <View style={{ gap: 4 }} accessible accessibilityLabel={`${legende} : ${fr(Math.round(total))} sur ${jours.length} jours`}>
      <Text style={styles.aide}>
        {legende} · total {fr(Math.round(total))}
      </Text>
      <Svg width={LARGEUR} height={HAUTEUR}>
        {jours.map((j, i) => {
          const h = (valeur(j) / max) * HAUTEUR;
          return <Rect key={j.jour} x={i * l + 1} y={HAUTEUR - h} width={Math.max(1, l - 2)} height={h} rx={2} fill={couleur} />;
        })}
      </Svg>
      {jours.length > 0 && (
        <View style={styles.axe}>
          <Text style={styles.aide}>{jours[0].jour.slice(5).split("-").reverse().join("/")}</Text>
          <Text style={styles.aide}>{jours[jours.length - 1].jour.slice(5).split("-").reverse().join("/")}</Text>
        </View>
      )}
    </View>
  );
}

export function EcranStats({ onFermer }: { onFermer: () => void }) {
  const [s, setS] = useState<VueStats | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [manque, setManque] = useState<number | null>(null);
  const [boutique, setBoutique] = useState(false);
  const [occupe, setOccupe] = useState(false);

  const charger = useCallback(() => api.stats().then(setS, (e) => setErreur(e instanceof Error ? e.message : String(e))), []);
  useEffect(() => void charger(), [charger]);

  async function acheter() {
    setErreur(null);
    setManque(null);
    setOccupe(true);
    try {
      await api.acheterStats();
      await charger();
    } catch (e) {
      if (e instanceof ErreurServeur && e.manque) setManque(e.manque);
      else setErreur(e instanceof Error ? e.message : String(e));
    } finally {
      setOccupe(false);
    }
  }

  async function exporter(id: string, arrivee: string) {
    setErreur(null);
    try {
      await exporterGpx(id, arrivee);
    } catch (e) {
      setErreur(e instanceof Error ? e.message : String(e));
    }
  }

  if (boutique) return <EcranBoutique onFermer={() => (setBoutique(false), setManque(null))} onCredit={() => void charger()} />;

  return (
    <ScrollView contentContainerStyle={styles.page}>
      <View style={styles.entete}>
        <Text style={styles.titre}>Stats avancées</Text>
        <Pressable accessibilityRole="button" onPress={onFermer} hitSlop={10}>
          <Text style={styles.lien}>Fermer</Text>
        </Pressable>
      </View>
      {!s && !erreur && <ActivityIndicator />}
      {erreur && <Text style={styles.erreur}>{erreur}</Text>}
      {manque !== null && <PignonsManquants manque={manque} onPacks={() => setBoutique(true)} />}
      {s && !s.achete && (
        <View style={styles.carte}>
          <Text style={styles.texte}>Graphiques de tes km et de ton D+ jour par jour, historique détaillé de chaque étape et export de la trace en GPX.</Text>
          <Text style={styles.aide}>Achat définitif · aucun effet sur la course · tu as {fr(s.pignons)} pignons</Text>
          <Pressable accessibilityRole="button" onPress={() => void acheter()} disabled={occupe} style={styles.bouton}>
            <Text style={styles.boutonTexte}>{occupe ? "…" : `Débloquer pour ${fr(s.prix)} pignons`}</Text>
          </Pressable>
        </View>
      )}
      {s?.achete && s.jours && s.etapes && (
        <>
          <View style={styles.carte}>
            <Barres jours={s.jours} valeur={(j) => j.km} couleur="#d1242f" legende="Kilomètres par jour" />
            <Barres jours={s.jours} valeur={(j) => j.dplusM} couleur="#8250df" legende="Mètres de D+ par jour" />
          </View>
          <Text style={styles.section}>Historique des étapes</Text>
          {s.etapes.length === 0 && <Text style={styles.aide}>Aucune étape terminée pour l'instant.</Text>}
          {s.etapes.map((e) => (
            <View key={e.id} style={styles.carte}>
              <Text style={styles.ligneTitre}>{e.arrivee}</Text>
              <Text style={styles.aide}>
                {formatKm(e.distanceM)} · D+ {fr(e.dplusM)} m{e.dureeMin !== null ? ` · ${formatDuree(e.dureeMin)}` : ""}
                {e.termineeLe ? ` · ${new Date(e.termineeLe).toLocaleDateString("fr-FR")}` : ""}
              </Text>
              {e.cols.length > 0 && <Text style={styles.aide}>{e.cols.map((c) => `${c.nom} (${c.categorie})`).join(" · ")}</Text>}
              <View style={styles.liens}>
                <Pressable accessibilityRole="button" onPress={() => void exporter(e.id, e.arrivee)} hitSlop={8}>
                  <Text style={styles.lien}>Exporter en GPX</Text>
                </Pressable>
                <PartagerEtape etapeId={e.id} />
              </View>
            </View>
          ))}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { padding: 16, gap: 12, paddingBottom: 40 },
  entete: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  titre: { fontSize: 22, fontWeight: "700", color: "#1f2328" },
  section: { fontSize: 17, fontWeight: "700", color: "#1f2328", marginTop: 4 },
  carte: { backgroundColor: "#fff", borderRadius: 12, padding: 12, gap: 8 },
  texte: { fontSize: 15, color: "#1f2328" },
  aide: { fontSize: 13, color: "#59636e" },
  erreur: { fontSize: 14, color: "#d1242f" },
  lien: { fontSize: 14, fontWeight: "600", color: "#0969da" },
  liens: { flexDirection: "row", gap: 20 },
  ligneTitre: { fontSize: 16, fontWeight: "600", color: "#1f2328" },
  axe: { flexDirection: "row", justifyContent: "space-between", width: LARGEUR },
  bouton: { backgroundColor: "#d1242f", borderRadius: 10, paddingVertical: 10, alignItems: "center" },
  boutonTexte: { color: "#fff", fontWeight: "700", fontSize: 15 },
});
