// Partage d'une étape terminée (phase 23) : un visuel dessiné ici (profil, chiffres, cols), capturé en image
// puis donné à la feuille de partage du téléphone. Export GPX : fichier écrit en cache puis partagé.
import { useRef, useState } from "react";
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, View, type HostInstance } from "react-native";
import Svg, { Path } from "react-native-svg";
import { captureRef } from "react-native-view-shot";
import * as Sharing from "expo-sharing";
import { File, Paths } from "expo-file-system";
import { api, type VuePartage } from "./api";
import { formatKm } from "./trace";

const L = 320;
const H_PROFIL = 110;

function cheminProfil(profil: [number, number][]): string {
  if (profil.length < 2) return "";
  const dMax = profil[profil.length - 1][0] || 1;
  const alts = profil.map(([, a]) => a);
  const min = Math.min(...alts);
  const ecart = Math.max(50, Math.max(...alts) - min);
  const pts = profil.map(([d, a]) => `${((d / dMax) * L).toFixed(1)},${(H_PROFIL - ((a - min) / ecart) * (H_PROFIL - 8)).toFixed(1)}`);
  return `M0,${H_PROFIL} L${pts.join(" L")} L${L},${H_PROFIL} Z`;
}

/** Visuel de l'étape, tel qu'il part dans l'image partagée. */
function Visuel({ v }: { v: VuePartage }) {
  return (
    <View style={styles.visuel}>
      <Text style={styles.marque}>KILOMANIA</Text>
      <Text style={styles.arrivee}>{v.arrivee}</Text>
      <Text style={styles.pseudo}>
        {v.pseudo}
        {v.termineeLe ? ` · ${new Date(v.termineeLe).toLocaleDateString("fr-FR", { day: "numeric", month: "long" })}` : ""}
      </Text>
      <Svg width={L} height={H_PROFIL}>
        <Path d={cheminProfil(v.profil)} fill={v.couleur} fillOpacity={0.85} />
      </Svg>
      <View style={styles.chiffres}>
        <Text style={styles.chiffre}>{formatKm(v.distanceM)}</Text>
        <Text style={styles.chiffre}>D+ {v.dplusM} m</Text>
        {v.cols.length > 0 && <Text style={styles.chiffre}>{v.cols.length} col{v.cols.length > 1 ? "s" : ""}</Text>}
      </View>
      {v.cols.length > 0 && <Text style={styles.cols}>{v.cols.map((c) => c.nom).join(" · ")}</Text>}
    </View>
  );
}

/** Bouton « Partager » d'une étape : charge le visuel, l'affiche, puis ouvre la feuille de partage. */
export function PartagerEtape({ etapeId }: { etapeId: string }) {
  const [v, setV] = useState<VuePartage | null>(null);
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const ref = useRef<HostInstance>(null);

  async function ouvrir() {
    setErreur(null);
    setOccupe(true);
    try {
      setV(await api.partage(etapeId));
    } catch (e) {
      setErreur(e instanceof Error ? e.message : String(e));
    } finally {
      setOccupe(false);
    }
  }

  async function partager() {
    setErreur(null);
    try {
      const uri = await captureRef(ref, { format: "png", quality: 1 });
      await Sharing.shareAsync(uri, { mimeType: "image/png", dialogTitle: "Partager l'étape", UTI: "public.png" });
    } catch (e) {
      setErreur(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <>
      <Pressable accessibilityRole="button" onPress={() => void ouvrir()} disabled={occupe} hitSlop={8}>
        {occupe ? <ActivityIndicator /> : <Text style={styles.lien}>Partager</Text>}
      </Pressable>
      {erreur && !v && <Text style={styles.erreur}>{erreur}</Text>}
      <Modal visible={v !== null} transparent animationType="fade" onRequestClose={() => setV(null)}>
        <View style={styles.fond}>
          {v && (
            <View ref={ref} collapsable={false}>
              <Visuel v={v} />
            </View>
          )}
          {erreur && <Text style={styles.erreurClaire}>{erreur}</Text>}
          <View style={styles.actions}>
            <Pressable accessibilityRole="button" onPress={() => setV(null)} style={[styles.bouton, styles.secondaire]}>
              <Text style={styles.secondaireTexte}>Fermer</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={() => void partager()} style={styles.bouton}>
              <Text style={styles.boutonTexte}>Partager</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </>
  );
}

/** Export GPX d'une étape (stats avancées) : fichier en cache, puis feuille de partage (Fichiers, Strava…). */
export async function exporterGpx(etapeId: string, arrivee: string): Promise<void> {
  const contenu = await api.gpx(etapeId);
  const nom = `kilomania-${arrivee.normalize("NFD").replace(/[^\w]+/g, "-").toLowerCase()}.gpx`;
  const f = new File(Paths.cache, nom);
  if (f.exists) f.delete();
  f.create();
  f.write(contenu);
  await Sharing.shareAsync(f.uri, { mimeType: "application/gpx+xml", dialogTitle: "Exporter la trace", UTI: "com.topografix.gpx" });
}

const styles = StyleSheet.create({
  lien: { fontSize: 14, fontWeight: "600", color: "#0969da" },
  erreur: { fontSize: 13, color: "#d1242f" },
  erreurClaire: { fontSize: 13, color: "#ffebe9" },
  fond: { flex: 1, backgroundColor: "rgba(0,0,0,0.6)", alignItems: "center", justifyContent: "center", gap: 16, padding: 16 },
  visuel: { width: L + 32, backgroundColor: "#fff", borderRadius: 16, padding: 16, gap: 8 },
  marque: { fontSize: 12, fontWeight: "800", letterSpacing: 2, color: "#d1242f" },
  arrivee: { fontSize: 24, fontWeight: "800", color: "#1f2328" },
  pseudo: { fontSize: 14, color: "#59636e" },
  chiffres: { flexDirection: "row", gap: 16 },
  chiffre: { fontSize: 17, fontWeight: "700", color: "#1f2328" },
  cols: { fontSize: 13, color: "#59636e" },
  actions: { flexDirection: "row", gap: 12 },
  bouton: { backgroundColor: "#d1242f", borderRadius: 10, paddingVertical: 10, paddingHorizontal: 20 },
  boutonTexte: { color: "#fff", fontWeight: "700", fontSize: 15 },
  secondaire: { backgroundColor: "#fff" },
  secondaireTexte: { color: "#1f2328", fontWeight: "600", fontSize: 15 },
});
