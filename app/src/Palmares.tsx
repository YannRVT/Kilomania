// Onglet Palmarès : carte de France des régions traversées, prochains badges, collections, badges obtenus.
// Tout vient du serveur (GET /palmares) ; l'app ne calcule aucun badge.
import { useEffect, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Svg, { Path } from "react-native-svg";
import { api, type VuePalmares } from "./api";
import REGIONS from "../../config/regions.json";

// Projection simple de la métropole : longitude resserrée par le cosinus de la latitude moyenne.
const [OUEST, SUD, EST, NORD] = [-5.2, 41.3, 9.6, 51.15];
const K = Math.cos((46.5 * Math.PI) / 180);
const W = (EST - OUEST) * K * 100;
const H = (NORD - SUD) * 100;
const CHEMINS = Object.entries(REGIONS as Record<string, number[][][]>).map(([code, anneaux]) => ({
  code,
  d: anneaux
    .map((a) => a.map(([lon, lat], i) => `${i ? "L" : "M"}${((lon - OUEST) * K * 100).toFixed(1)},${((NORD - lat) * 100).toFixed(1)}`).join("") + "Z")
    .join(""),
}));

const COULEURS = { visitee: "#d1242f", or: "#d4a017" } as const;
const nombre = (n: number) => n.toLocaleString("fr-FR");
const date = (iso: string) => new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short" });

export function CarteFrance({ regions }: { regions: VuePalmares["regions"] }) {
  const n = Object.keys(regions).length;
  return (
    <View accessibilityLabel={n === 0 ? "Carte de France : aucune région traversée" : `Carte de France : ${n} région${n > 1 ? "s" : ""} traversée${n > 1 ? "s" : ""}`}>
      <Svg width="100%" height={260} viewBox={`0 0 ${W.toFixed(0)} ${H.toFixed(0)}`}>
        {CHEMINS.map(({ code, d }) => (
          <Path key={code} d={d} fill={regions[code] ? COULEURS[regions[code]] : "#e6e9ed"} fillOpacity={regions[code] ? 0.85 : 1} stroke="#fff" strokeWidth={3} />
        ))}
      </Svg>
    </View>
  );
}

export function EcranPalmares() {
  const [v, setV] = useState<VuePalmares | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  useEffect(() => {
    api.palmares().then(setV, (e: unknown) => setErreur(e instanceof Error ? e.message : String(e)));
  }, []);

  const nRegions = v ? Object.keys(v.regions).length : 0;
  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={styles.page}>
        <Text style={styles.titre}>Palmarès</Text>
        {erreur && <Text style={styles.erreur}>{erreur}</Text>}
        {!v && !erreur && <Text style={styles.aide}>Chargement…</Text>}
        {v && (
          <>
            <Text style={styles.aide}>
              {v.badges.length} badge{v.badges.length > 1 ? "s" : ""} · {nRegions} région{nRegions > 1 ? "s" : ""} sur {CHEMINS.length}
            </Text>
            <CarteFrance regions={v.regions} />
            {v.badges.length === 0 && (
              <Text style={styles.texte}>Ta carte est encore vierge : chaque région traversée se colore. Voici tes premiers badges à viser.</Text>
            )}

            <Text style={styles.section}>{v.badges.length === 0 ? "Premiers badges à viser" : "Prochains badges"}</Text>
            {v.prochains.map((x) => (
              <View key={x.id} style={styles.prochain} accessibilityLabel={`${x.nom} : ${nombre(x.actuel)} sur ${nombre(x.cible)} ${x.unite}`}>
                <View style={styles.rangee}>
                  <Text style={styles.libelle}>{x.nom}</Text>
                  <Text style={styles.aide}>
                    {nombre(x.actuel)} / {nombre(x.cible)} {x.unite}
                  </Text>
                </View>
                <View style={styles.jauge}>
                  <View style={[styles.rempli, { width: `${Math.min(100, (x.actuel / x.cible) * 100)}%` }]} />
                </View>
              </View>
            ))}

            <Text style={styles.section}>Collections</Text>
            <View style={styles.collections}>
              {v.collections.map((c) => (
                <View key={c.famille} style={styles.collection}>
                  <Text style={styles.compte}>{c.total === null ? c.obtenus : `${c.obtenus} / ${c.total}`}</Text>
                  <Text style={styles.aide}>{c.nom}</Text>
                </View>
              ))}
            </View>

            {v.badges.length > 0 && <Text style={styles.section}>Badges obtenus</Text>}
            {v.badges.map((b) => (
              <View key={b.id} style={styles.rangee}>
                <Text style={styles.libelle}>{b.nom}</Text>
                <Text style={styles.aide}>
                  +{b.pignons} pignons · {date(b.le)}
                </Text>
              </View>
            ))}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { padding: 16, gap: 10, paddingBottom: 32 },
  titre: { fontSize: 24, fontWeight: "800", color: "#1f2328" },
  section: { fontSize: 17, fontWeight: "700", color: "#1f2328", marginTop: 10 },
  texte: { fontSize: 15, color: "#1f2328", lineHeight: 21 },
  libelle: { fontSize: 15, fontWeight: "600", color: "#1f2328", flexShrink: 1 },
  aide: { fontSize: 13, color: "#59636e" },
  erreur: { fontSize: 14, color: "#d1242f" },
  rangee: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  prochain: { gap: 4 },
  jauge: { height: 8, borderRadius: 4, backgroundColor: "#e6e9ed", overflow: "hidden" },
  rempli: { height: 8, backgroundColor: "#d1242f" },
  collections: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  collection: { width: "31%", backgroundColor: "#fff", borderRadius: 10, padding: 10, borderWidth: 1, borderColor: "#d1d9e0" },
  compte: { fontSize: 18, fontWeight: "800", color: "#1f2328" },
});
