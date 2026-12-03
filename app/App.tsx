// Kilomania — écran Carte : pseudo, choix d'étape, aperçu, coureur en direct, jauges et ravito rapide.
// Onglet Ravito (phase 3) : achat de gels et de barres en pignons.
import { Camera, GeoJSONSource, Layer, Map, type CameraRef } from "@maplibre/maplibre-react-native";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { api, ErreurServeur, type Aliment, type Apercu, type Ville, type VueEtat } from "./src/api";
import { EcranNuit } from "./src/Nuit";
import { EcranRavito, Jauges } from "./src/Ravito";
import { Profil } from "./src/Profil";
import { finChronologie, formatDuree, formatHeure, formatKm, instant, positionSurTrace, traceParcourue } from "./src/trace";

const STYLE_CARTE = "https://tiles.openfreemap.org/styles/liberty";
const STATUTS: Record<string, string> = {
  roule: "roule",
  fringale: "fringale",
  pause: "en pause",
  repos: "au repos",
  nuit: "dort",
  arrive: "arrivé",
};

type Panneau = "etat" | "villes" | "apercu";
type Onglet = "carte" | "ravito" | "nuit";

export default function App() {
  return (
    <SafeAreaProvider>
      <Jeu />
    </SafeAreaProvider>
  );
}

function message(e: unknown): string {
  return e instanceof ErreurServeur || e instanceof Error ? e.message : String(e);
}

function Jeu() {
  const [vue, setVue] = useState<VueEtat | null>(null);
  const [sansJoueur, setSansJoueur] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [chargement, setChargement] = useState(true);
  const [panneau, setPanneau] = useState<Panneau>("etat");
  const [villes, setVilles] = useState<Ville[] | null>(null);
  const [filtre, setFiltre] = useState("");
  const [apercu, setApercu] = useState<Apercu | null>(null);
  const [occupe, setOccupe] = useState(false);
  const [onglet, setOnglet] = useState<Onglet>("carte");
  const [maintenant, setMaintenant] = useState(Date.now());
  const camera = useRef<CameraRef>(null);

  const rafraichir = useCallback(async () => {
    try {
      let v = await api.etat();
      // Le téléphone a changé de fuseau : le coucher suit l'heure locale (au plus une fois par jour).
      if (v.nuit.decalageHoraireMin !== -new Date().getTimezoneOffset()) v = await api.reglerFuseau().catch(() => v);
      setVue(v);
      setSansJoueur(false);
      setErreur(null);
    } catch (e) {
      if (e instanceof ErreurServeur && e.code === "sans_joueur") setSansJoueur(true);
      else setErreur(message(e));
    } finally {
      setChargement(false);
    }
  }, []);

  useEffect(() => {
    void rafraichir();
  }, [rafraichir]);

  // Horloge d'animation (1 s) ; nouvel état demandé chaque minute ou en fin de chronologie.
  useEffect(() => {
    const id = setInterval(() => setMaintenant(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    if (!vue) return;
    const delai = Math.max(5_000, Math.min(60_000, finChronologie(vue) - Date.now()));
    const id = setTimeout(() => void rafraichir(), delai);
    return () => clearTimeout(id);
  }, [vue, rafraichir]);

  const ici = useMemo(() => {
    if (!vue) return null;
    const etape = vue.etape;
    if (!etape) return { pos: [vue.coureur.position.lon, vue.coureur.position.lat] as [number, number], inst: null };
    const inst = instant(vue, maintenant);
    return { pos: positionSurTrace(etape.points, inst.parcouruM), inst };
  }, [vue, maintenant]);

  // Jauges animées entre deux réponses du serveur (énergie et estomac de la chronologie).
  const jauges = useMemo(() => (vue ? instant(vue, maintenant) : null), [vue, maintenant]);

  async function manger(aliment: Aliment) {
    setErreur(null);
    try {
      setOccupe(true);
      setVue(await api.manger(aliment));
    } catch (e) {
      setErreur(message(e));
    } finally {
      setOccupe(false);
    }
  }

  const arrive = !!vue?.etape && !!ici?.inst && ici.inst.parcouruM >= vue.etape.distanceM;

  async function ouvrirVilles() {
    setPanneau("villes");
    setApercu(null);
    setErreur(null);
    if (villes) return;
    try {
      setOccupe(true);
      setVilles((await api.villes()).villes);
    } catch (e) {
      setErreur(message(e));
    } finally {
      setOccupe(false);
    }
  }

  async function demanderApercu(destination: { ville: string } | { lon: number; lat: number }) {
    setErreur(null);
    setApercu(null);
    setPanneau("apercu");
    try {
      setOccupe(true);
      const a = await api.apercu(destination);
      setApercu(a);
      const lons = a.points.map((q) => q[0]);
      const lats = a.points.map((q) => q[1]);
      camera.current?.fitBounds([Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)], {
        padding: { top: 60, left: 40, right: 40, bottom: 360 },
        duration: 600,
      });
    } catch (e) {
      setErreur(message(e));
    } finally {
      setOccupe(false);
    }
  }

  async function validerApercu() {
    if (!apercu) return;
    try {
      setOccupe(true);
      setVue(await api.valider(apercu.id));
      setApercu(null);
      setVilles(null);
      setPanneau("etat");
    } catch (e) {
      setErreur(message(e));
    } finally {
      setOccupe(false);
    }
  }

  if (chargement)
    return (
      <View style={[styles.plein, styles.centre]}>
        <ActivityIndicator />
      </View>
    );
  if (sansJoueur) return <EcranPseudo onCree={(v) => (setVue(v), setSansJoueur(false))} />;
  if (!vue || !ici || !jauges)
    return (
      <SafeAreaView style={[styles.plein, styles.centre]}>
        <Text style={styles.erreur}>{erreur ?? "Chargement impossible."}</Text>
        <Bouton titre="Réessayer" onPress={() => void rafraichir()} />
      </SafeAreaView>
    );

  if (onglet === "nuit")
    return (
      <View style={styles.plein}>
        <StatusBar style="dark" />
        <EcranNuit vue={vue} onVue={setVue} />
        <Onglets actif={onglet} onChange={setOnglet} />
      </View>
    );

  if (onglet === "ravito")
    return (
      <View style={styles.plein}>
        <StatusBar style="dark" />
        <EcranRavito vue={vue} jauges={jauges} onVue={setVue} />
        <Onglets actif={onglet} onChange={setOnglet} />
      </View>
    );

  const etape = vue.etape;
  const traceEtape = etape ? etape.points.map((q) => [q[0], q[1]]) : null;
  const parcourue = etape && ici.inst ? traceParcourue(etape.points, ici.inst.parcouruM) : null;
  const villesFiltrees = (villes ?? []).filter((v) => v.nom.toLowerCase().includes(filtre.trim().toLowerCase()));

  return (
    <View style={styles.plein}>
      <StatusBar style="dark" />
      <Map
        style={styles.plein}
        mapStyle={STYLE_CARTE}
        attribution
        logo={false}
        onLongPress={(e) => {
          if (panneau === "villes" || panneau === "apercu") void demanderApercu({ lon: e.nativeEvent.lngLat[0], lat: e.nativeEvent.lngLat[1] });
        }}
      >
        <Camera ref={camera} initialViewState={{ center: ici.pos, zoom: 11 }} />
        {panneau === "villes" && villes && (
          <GeoJSONSource
            id="villes"
            data={{
              type: "FeatureCollection",
              features: villesFiltrees.map((v) => ({
                type: "Feature",
                properties: { nom: v.nom },
                geometry: { type: "Point", coordinates: [v.lon, v.lat] },
              })),
            }}
          >
            <Layer id="villes-points" type="circle" paint={{ "circle-radius": 4, "circle-color": "#1f6feb", "circle-stroke-color": "#fff", "circle-stroke-width": 1 }} />
            <Layer
              id="villes-noms"
              type="symbol"
              layout={{ "text-field": ["get", "nom"], "text-font": ["Noto Sans Regular"], "text-size": 11, "text-offset": [0, 1.1], "text-anchor": "top" }}
              paint={{ "text-color": "#1f2328", "text-halo-color": "#fff", "text-halo-width": 1.2 }}
            />
          </GeoJSONSource>
        )}
        {apercu && (
          <GeoJSONSource id="apercu" data={{ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: apercu.points.map((q) => [q[0], q[1]]) } }}>
            <Layer id="apercu-ligne" type="line" paint={{ "line-color": "#f08c00", "line-width": 4, "line-opacity": 0.9 }} layout={{ "line-cap": "round", "line-join": "round" }} />
          </GeoJSONSource>
        )}
        {traceEtape && !apercu && (
          <GeoJSONSource id="etape" data={{ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: traceEtape } }}>
            <Layer id="etape-ligne" type="line" paint={{ "line-color": "#8c959f", "line-width": 4, "line-dasharray": [1, 1.5] }} />
          </GeoJSONSource>
        )}
        {parcourue && !apercu && (
          <GeoJSONSource id="parcourue" data={{ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: parcourue } }}>
            <Layer id="parcourue-ligne" type="line" paint={{ "line-color": "#d1242f", "line-width": 5 }} layout={{ "line-cap": "round", "line-join": "round" }} />
          </GeoJSONSource>
        )}
        <GeoJSONSource id="coureur" data={{ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: ici.pos } }}>
          <Layer id="coureur-halo" type="circle" paint={{ "circle-radius": 14, "circle-color": "#d1242f", "circle-opacity": 0.2 }} />
          <Layer id="coureur-point" type="circle" paint={{ "circle-radius": 7, "circle-color": "#d1242f", "circle-stroke-color": "#fff", "circle-stroke-width": 2 }} />
        </GeoJSONSource>
      </Map>

      <SafeAreaView edges={["top"]} style={styles.bandeau} pointerEvents="box-none">
        <View style={styles.carteInfo}>
          <Text style={styles.pseudo}>{vue.joueur.pseudo}</Text>
          <Text style={styles.petit}>
            Niveau {vue.coureur.niveau} · {vue.coureur.pignons} pignons · {formatKm(vue.coureur.distanceTotaleM + (etape && ici.inst ? ici.inst.parcouruM - etape.parcouruM : 0))} au compteur
          </Text>
          <Jauges energie={jauges.energie} estomac={jauges.estomac} capacite={vue.ravito.estomacCapacite} />
        </View>
      </SafeAreaView>

      <SafeAreaView edges={["bottom"]} style={styles.panneau}>
        {erreur && <Text style={styles.erreur}>{erreur}</Text>}

        {panneau === "etat" && (
          <View style={styles.bloc}>
            {etape && ici.inst ? (
              <>
                <Text style={styles.titre}>
                  {arrive ? `Arrivé à ${etape.arrivee.nom}` : `Vers ${etape.arrivee.nom}`}
                </Text>
                {!arrive && (
                  <Text style={styles.ligne}>
                    {Math.round(ici.inst.vitesseKmh)} km/h · {STATUTS[ici.inst.statut] ?? ici.inst.statut} · reste {formatKm(etape.distanceM - ici.inst.parcouruM)}
                  </Text>
                )}
                <Text style={styles.petit}>
                  {formatKm(ici.inst.parcouruM)} / {formatKm(etape.distanceM)} · D+ {Math.round(etape.dplusM)} m
                  {etape.arriveePrevue && !arrive ? ` · arrivée prévue ${formatHeure(etape.arriveePrevue)}` : ""}
                </Text>
              </>
            ) : (
              <Text style={styles.titre}>Ton coureur attend sa prochaine étape.</Text>
            )}
            <View style={styles.rangeeBoutons}>
              {(["gel", "barre"] as const).map((a) => (
                <Pressable
                  key={a}
                  accessibilityRole="button"
                  disabled={occupe || vue.coureur.musette[a] === 0}
                  onPress={() => void manger(a)}
                  style={[styles.boutonAliment, (occupe || vue.coureur.musette[a] === 0) && { opacity: 0.45 }]}
                >
                  <Text style={styles.boutonAlimentTexte}>
                    {a === "gel" ? "Gel" : "Barre"} ×{vue.coureur.musette[a]}
                  </Text>
                </Pressable>
              ))}
            </View>
            <Bouton titre={etape && !arrive ? "Changer d'étape" : "Choisir une étape"} onPress={() => void ouvrirVilles()} />
          </View>
        )}

        {panneau === "villes" && (
          <View style={[styles.bloc, { maxHeight: 340 }]}>
            <View style={styles.rangee}>
              <Text style={styles.titre}>Villes à 5–150 km</Text>
              <Lien titre="Fermer" onPress={() => setPanneau("etat")} />
            </View>
            <TextInput style={styles.champ} placeholder="Chercher une ville" value={filtre} onChangeText={setFiltre} autoCorrect={false} />
            <Text style={styles.petit}>Ou appuie longuement sur la carte pour viser un point.</Text>
            {occupe && !villes ? (
              <ActivityIndicator style={{ marginVertical: 16 }} />
            ) : (
              <FlatList
                data={villesFiltrees}
                keyExtractor={(v) => v.code}
                keyboardShouldPersistTaps="handled"
                renderItem={({ item }) => (
                  <Pressable style={styles.ville} onPress={() => void demanderApercu({ ville: item.code })}>
                    <Text style={styles.ligne}>{item.nom}</Text>
                    <Text style={styles.petit}>{item.distanceKm.toFixed(0)} km</Text>
                  </Pressable>
                )}
              />
            )}
          </View>
        )}

        {panneau === "apercu" && (
          <ScrollView style={{ maxHeight: 360 }} contentContainerStyle={styles.bloc}>
            <View style={styles.rangee}>
              <Text style={styles.titre}>{apercu ? `Étape vers ${apercu.arrivee.nom}` : "Calcul de l'étape…"}</Text>
              <Lien titre="Retour" onPress={() => (setApercu(null), setErreur(null), setPanneau("villes"))} />
            </View>
            {occupe && !apercu && <ActivityIndicator style={{ marginVertical: 16 }} />}
            {apercu && (
              <>
                <Text style={styles.ligne}>
                  {formatKm(apercu.distanceM)} · D+ {Math.round(apercu.dplusM)} m
                  {apercu.dureeEstimeeMin !== null ? ` · environ ${formatDuree(apercu.dureeEstimeeMin)}` : ""}
                </Text>
                {apercu.arriveePrevue && <Text style={styles.petit}>Arrivée prévue {formatHeure(apercu.arriveePrevue)}</Text>}
                <Profil points={apercu.points} cols={apercu.cols} />
                <Text style={styles.sousTitre}>{apercu.cols.length ? "Cols et côtes" : "Aucun col classé"}</Text>
                {apercu.cols.map((c) => (
                  <Text key={c.id} style={styles.petit}>
                    {c.nom} · cat. {c.categorie} · {formatKm(c.longueurM)} à {c.pentePct.toFixed(1).replace(".", ",")} % · sommet {Math.round(c.altitude)} m (km {(c.sommetM / 1000).toFixed(1).replace(".", ",")})
                  </Text>
                ))}
                <Bouton titre={occupe ? "Validation…" : "Valider l'étape"} onPress={() => void validerApercu()} desactive={occupe} />
              </>
            )}
          </ScrollView>
        )}
        <Onglets actif={onglet} onChange={(o) => (setErreur(null), setOnglet(o))} />
      </SafeAreaView>
    </View>
  );
}

function EcranPseudo({ onCree }: { onCree: (v: VueEtat) => void }) {
  const [pseudo, setPseudo] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  async function creer() {
    setErreur(null);
    setOccupe(true);
    try {
      onCree(await api.creerJoueur(pseudo.trim()));
    } catch (e) {
      setErreur(message(e));
    } finally {
      setOccupe(false);
    }
  }
  return (
    <SafeAreaView style={[styles.plein, styles.centre, { padding: 24 }]}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ width: "100%", gap: 12 }}>
        <Text style={styles.logo}>Kilomania</Text>
        <Text style={styles.ligne}>Choisis ton pseudo. Ton coureur partira du point zéro, devant Notre-Dame de Paris.</Text>
        <TextInput
          style={styles.champ}
          placeholder="Pseudo"
          value={pseudo}
          onChangeText={setPseudo}
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={20}
          onSubmitEditing={() => void creer()}
        />
        {erreur && <Text style={styles.erreur}>{erreur}</Text>}
        <Bouton titre={occupe ? "Création…" : "C'est parti"} onPress={() => void creer()} desactive={occupe || pseudo.trim().length === 0} />
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Bouton({ titre, onPress, desactive }: { titre: string; onPress: () => void; desactive?: boolean }) {
  return (
    <Pressable accessibilityRole="button" disabled={desactive} onPress={onPress} style={[styles.bouton, desactive && { opacity: 0.5 }]}>
      <Text style={styles.boutonTexte}>{titre}</Text>
    </Pressable>
  );
}

function Onglets({ actif, onChange }: { actif: Onglet; onChange: (o: Onglet) => void }) {
  return (
    <SafeAreaView edges={actif === "carte" ? [] : ["bottom"]} style={styles.onglets}>
      {(["carte", "ravito", "nuit"] as const).map((o) => (
        <Pressable key={o} accessibilityRole="tab" accessibilityState={{ selected: actif === o }} onPress={() => onChange(o)} style={styles.onglet}>
          <Text style={[styles.ongletTexte, actif === o && styles.ongletActif]}>{{ carte: "Carte", ravito: "Ravito", nuit: "Nuit" }[o]}</Text>
        </Pressable>
      ))}
    </SafeAreaView>
  );
}

function Lien({ titre, onPress }: { titre: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} hitSlop={10}>
      <Text style={styles.lien}>{titre}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  plein: { flex: 1, backgroundColor: "#f6f8fa" },
  centre: { alignItems: "center", justifyContent: "center" },
  bandeau: { position: "absolute", top: 0, left: 0, right: 0, paddingHorizontal: 12 },
  carteInfo: { backgroundColor: "rgba(255,255,255,0.94)", borderRadius: 12, padding: 10, marginTop: 6 },
  panneau: { position: "absolute", left: 0, right: 0, bottom: 0, backgroundColor: "#fff", borderTopLeftRadius: 16, borderTopRightRadius: 16, paddingTop: 8, shadowColor: "#000", shadowOpacity: 0.12, shadowRadius: 12, elevation: 8 },
  bloc: { paddingHorizontal: 16, paddingBottom: 12, gap: 6 },
  rangee: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  logo: { fontSize: 32, fontWeight: "800", color: "#d1242f" },
  pseudo: { fontSize: 16, fontWeight: "700", color: "#1f2328" },
  titre: { fontSize: 17, fontWeight: "700", color: "#1f2328", flexShrink: 1 },
  sousTitre: { fontSize: 14, fontWeight: "700", color: "#1f2328", marginTop: 4 },
  ligne: { fontSize: 15, color: "#1f2328" },
  petit: { fontSize: 13, color: "#59636e" },
  erreur: { fontSize: 14, color: "#d1242f", paddingHorizontal: 16, paddingBottom: 4 },
  champ: { borderWidth: 1, borderColor: "#d1d9e0", borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16, backgroundColor: "#fff" },
  bouton: { backgroundColor: "#d1242f", borderRadius: 12, paddingVertical: 14, paddingHorizontal: 20, alignItems: "center", marginTop: 6 },
  boutonTexte: { color: "#fff", fontSize: 16, fontWeight: "700" },
  lien: { color: "#1f6feb", fontSize: 15, fontWeight: "600" },
  rangeeBoutons: { flexDirection: "row", gap: 8, marginTop: 4 },
  boutonAliment: { flex: 1, borderWidth: 1, borderColor: "#d1242f", borderRadius: 12, paddingVertical: 10, alignItems: "center" },
  boutonAlimentTexte: { color: "#d1242f", fontSize: 15, fontWeight: "700" },
  onglets: { flexDirection: "row", borderTopWidth: StyleSheet.hairlineWidth, borderColor: "#d1d9e0", backgroundColor: "#fff" },
  onglet: { flex: 1, alignItems: "center", paddingVertical: 10 },
  ongletTexte: { fontSize: 14, fontWeight: "600", color: "#59636e" },
  ongletActif: { color: "#d1242f" },
  ville: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: "#d1d9e0" },
});
