// Kilomania — onglets Carte, Classements, Garage, Profil (docs/DESIGN.md).
// Carte : coureur en direct, panneau du bas tirable (statut, jauges, étape, Manger / Ravito / Nuit).
// Imports par graisse : seuls les trois fichiers utilisés entrent dans l'app.
import { BarlowCondensed_600SemiBold } from "@expo-google-fonts/barlow-condensed/600SemiBold";
import { DMSans_400Regular } from "@expo-google-fonts/dm-sans/400Regular";
import { DMSans_600SemiBold } from "@expo-google-fonts/dm-sans/600SemiBold";
import { useFonts } from "expo-font";
import * as SplashScreen from "expo-splash-screen";
import { ChevronDown, ChevronUp, Moon, Settings, ShoppingBag, Utensils } from "lucide-react-native";
import { Camera, GeoJSONSource, Layer, Map, Marker, type CameraRef } from "@maplibre/maplibre-react-native";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Linking,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { api, ErreurServeur, type Aliment, type Apercu, type CyclisteAnonyme, type CyclisteConnu, type DestinationFerry, type ModeEtape, type Ville, type VueEtat, type VueMisesEnAvant } from "./src/api";
import { AvertissementCols, AvertissementMeteo, IconeMeteo, Prevision } from "./src/Meteo";
import { CommandesMeteo, CouchesMeteo, useCalqueMeteo } from "./src/CalqueMeteo";
import { EcranNuit } from "./src/Nuit";
import { EcranGarage } from "./src/Garage";
import { EcranRavito } from "./src/Ravito";
import { Profil } from "./src/Profil";
import { EcranProfil } from "./src/ProfilCoureur";
import { activerPush } from "./src/push";
import { EcranAttente, EcranInscription, Tutoriel } from "./src/Inscription";
import { Defis, MisesEnAvant } from "./src/PremiereSemaine";
import { EcranAmis } from "./src/Amis";
import { EcranClassements } from "./src/Classements";
import { EcranPalmares } from "./src/Palmares";
import { EcranReglages } from "./src/Reglages";
import { EcranConnexion, EcranSuppression } from "./src/Compte";
import { BarreOnglets, Bouton, Feuille, Jauges, Lien, type Onglet } from "./src/ui";
import { C, F, R, T } from "./src/theme";
import { styleCarte } from "./src/styleCarte";
import { CoureurCarte, useReduireAnimations } from "./src/CoureurCarte";
import { VueCoureur } from "./src/VueCoureur";
import { CarteCelebration, useCelebration } from "./src/Celebration";
import type { VueLigue } from "../serveur/ligues";
import { heureLocale, scene } from "./src/scene";
import { aspectCoureur, capSurTrace, enPictogramme, pedale, rotationEcran, ZOOM_PICTO } from "./src/reglesCoureur";
import { finChronologie, formatDuree, formatHeure, formatKm, formatKmEntiers, formatVitesse, instant, messageHorsLigne, positionAnonyme, positionSurTrace, reglerUnites, traceAVenir, traceParcourue } from "./src/trace";

const STYLE_CARTE = styleCarte();
const STATUTS: Record<string, string> = {
  roule: "roule",
  fringale: "fringale",
  pause: "en pause",
  repos: "au repos",
  nuit: "dort",
  neige: "bloqué par la neige",
  arrive: "arrivé",
};

const GAIN_AFFICHE_MS = 60 * 60_000;

type Panneau = "etat" | "villes" | "apercu";
type VoletProfil = "coureur" | "palmares" | "amis" | "reglages";

void SplashScreen.preventAutoHideAsync().catch(() => {});

export default function App() {
  // Sans les polices (erreur de chargement), l'app démarre quand même avec celles du système.
  const [polices, erreurPolices] = useFonts({ BarlowCondensed_600SemiBold, DMSans_400Regular, DMSans_600SemiBold });
  const pret = polices || !!erreurPolices;
  useEffect(() => {
    if (pret) void SplashScreen.hideAsync().catch(() => {});
  }, [pret]);
  if (!pret) return null;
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
  const [vue, setVueBrute] = useState<VueEtat | null>(null);
  // Les unités du joueur s'appliquent à tout l'affichage dès qu'une vue arrive.
  const setVue = useCallback((v: VueEtat | null | ((x: VueEtat | null) => VueEtat | null)) => {
    setVueBrute((avant) => {
      const apres = typeof v === "function" ? v(avant) : v;
      if (apres) reglerUnites(apres.joueur.unites);
      return apres;
    });
  }, []);
  const [sansJoueur, setSansJoueur] = useState(false);
  /** Moins de 15 ans sans accord parental : adresse masquée du parent (ou "" si inconnue). */
  const [attente, setAttente] = useState<string | null>(null);
  /** Suppression du compte demandée : date d'effacement (ou "" si inconnue). */
  const [suppression, setSuppression] = useState<string | null>(null);
  /** Écran d'inscription : « J'ai déjà un compte » ouvre la connexion par e-mail. */
  const [connexion, setConnexion] = useState(false);
  /** Juste après l'inscription : tutoriel, puis choix de la première étape. */
  const [tutoriel, setTutoriel] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [chargement, setChargement] = useState(true);
  const [panneau, setPanneau] = useState<Panneau>("etat");
  const [villes, setVilles] = useState<Ville[] | null>(null);
  const [filtre, setFiltre] = useState("");
  const [mises, setMises] = useState<VueMisesEnAvant | null>(null);
  /** Dans un port relié : les ports de l'autre rive (Corse ou continent). */
  const [ferry, setFerry] = useState<DestinationFerry[]>([]);
  const [defisOuverts, setDefisOuverts] = useState(false);
  const [apercu, setApercu] = useState<Apercu | null>(null);
  /** Variante choisie dans l'aperçu (index dans apercu.variantes). */
  const [choix, setChoix] = useState(0);
  /** Remplacer l'étape en cours, ou ajouter à la file. */
  const [mode, setMode] = useState<ModeEtape>("remplacer");
  const [occupe, setOccupe] = useState(false);
  const [onglet, setOnglet] = useState<Onglet>("carte");
  /** Feuille ouverte par-dessus la carte depuis le panneau. */
  const [feuille, setFeuille] = useState<"ravito" | "nuit" | null>(null);
  /** Panneau du bas déplié (étape, profil, file) ou replié (statut, jauges, actions). */
  const [deplie, setDeplie] = useState(false);
  /** Hauteur réelle du panneau du bas : la vue coureur s'arrête au-dessus pour qu'il ne cache pas le cycliste. */
  const [hauteurPanneau, setHauteurPanneau] = useState(0);
  const [hauteurBandeau, setHauteurBandeau] = useState(0);
  /** Choix Gel / Barre ouvert sous « Manger ». */
  const [choixManger, setChoixManger] = useState(false);
  const tirette = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 8,
        onPanResponderRelease: (_, g) => {
          if (g.dy < -20) setDeplie(true);
          else if (g.dy > 20) setDeplie(false);
        },
      }),
    [],
  );
  const [volet, setVolet] = useState<VoletProfil>("coureur");
  // Code reçu par un lien de partage (kilomania://ami/CODE) : l'onglet Amis présente l'invitation.
  const [codeInvitation, setCodeInvitation] = useState<string | null>(null);
  const oublierInvitation = useCallback(() => setCodeInvitation(null), []);
  useEffect(() => {
    const ouvrir = (url: string | null | undefined) => {
      const code = url && /^kilomania:\/\/ami\/([A-Za-z0-9]+)/.exec(url)?.[1];
      if (code) (setCodeInvitation(code), setOnglet("profil"), setVolet("amis"));
    };
    void Linking.getInitialURL().then(ouvrir);
    const abonnement = Linking.addEventListener("url", (e) => ouvrir(e.url));
    return () => abonnement.remove();
  }, []);
  const [maintenant, setMaintenant] = useState(Date.now());
  /** Dernière demande au serveur échouée faute de réseau : on anime la dernière chronologie reçue. */
  const [horsLigne, setHorsLigne] = useState(false);
  /** Zone visible de la carte (ouest, sud, est, nord) et cyclistes anonymes qui y roulent. */
  const [zone, setZone] = useState<[number, number, number, number] | null>(null);
  /** Zoom et orientation de la carte : pictogramme ou point, et rotation du cycliste à l'écran. */
  const [camera2, setCamera2] = useState({ zoom: 11, orientation: 0 });
  const reduireAnimations = useReduireAnimations();
  /** Bascule de l'onglet Carte : la carte, ou la scène où l'on voit son coureur de dos. */
  const [vueCoureur, setVueCoureur] = useState(false);
  /** Ligue, lue une fois par ouverture de l'app pour célébrer une montée (null : indisponible). */
  const [ligue, setLigue] = useState<VueLigue | null | undefined>(undefined);
  const vueChargee = vue !== null;
  useEffect(() => {
    if (vueChargee && ligue === undefined) api.ligue().then(setLigue, () => setLigue(null));
  }, [vueChargee, ligue]);
  const { celebration, fini: celebrationFinie } = useCelebration(vue?.gains ?? null, ligue);
  /** Calque météo à 48 h, ouvert en touchant l'icône météo. */
  const [calqueActif, setCalqueActif] = useState(false);
  const calqueMeteo = useCalqueMeteo(calqueActif, zone);
  const [peloton, setPeloton] = useState<CyclisteAnonyme[]>([]);
  /** Amis (où qu'ils soient) et membres du groupe de ligue, avec pseudo et maillot. */
  const [connus, setConnus] = useState<CyclisteConnu[]>([]);
  const [cycliste, setCycliste] = useState<CyclisteAnonyme | CyclisteConnu | null>(null);
  /** Pseudo de l'ami sur lequel centrer la carte à son prochain affichage (volet Amis). */
  const [centrage, setCentrage] = useState<string | null>(null);
  const camera = useRef<CameraRef>(null);

  const rafraichir = useCallback(async () => {
    try {
      let v = await api.etat();
      // Le téléphone a changé de fuseau : le coucher suit l'heure locale (au plus une fois par jour).
      if (v.nuit.decalageHoraireMin !== -new Date().getTimezoneOffset()) v = await api.reglerFuseau().catch(() => v);
      setVue(v);
      setSansJoueur(false);
      setAttente(null);
      setSuppression(null);
      setConnexion(false);
      setErreur(null);
      setHorsLigne(false);
    } catch (e) {
      if (e instanceof ErreurServeur && e.code === "reseau") setHorsLigne(true);
      else if (e instanceof ErreurServeur && e.code === "sans_joueur") setSansJoueur(true);
      else if (e instanceof ErreurServeur && e.code === "attente_consentement") (setAttente(e.emailParent ?? ""), setSansJoueur(false));
      else if (e instanceof ErreurServeur && e.code === "suppression_demandee") (setSuppression(e.effacementLe ?? ""), setVue(null));
      else setErreur(message(e));
    } finally {
      setChargement(false);
    }
  }, []);

  useEffect(() => {
    void rafraichir();
  }, [rafraichir]);

  // Peloton de la zone visible : à chaque déplacement de la carte et à chaque nouvel état (≈ 1 min).
  // Une erreur (réseau compris) garde simplement les derniers cyclistes connus.
  useEffect(() => {
    if (!zone || !vue) return;
    let annule = false;
    api
      .peloton(zone)
      .then((r) => !annule && setPeloton(r.cyclistes))
      .catch(() => {});
    return () => {
      annule = true;
    };
  }, [zone, vue]);

  // Amis et rivaux : à chaque nouvel état (≈ 1 min), où qu'ils soient. Une erreur garde les derniers connus.
  useEffect(() => {
    if (!vue) return;
    let annule = false;
    api
      .connus()
      .then((r) => !annule && setConnus(r.connus))
      .catch(() => {});
    return () => {
      annule = true;
    };
  }, [vue]);

  // Retour sur la carte après « Sur la carte » (volet Amis) : centrée sur l'ami, même loin, sa fiche ouverte.
  useEffect(() => {
    if (onglet !== "carte" || !centrage) return;
    const ami = connus.find((c) => c.pseudo === centrage);
    setCentrage(null);
    if (!ami) return;
    const [lon, lat] = positionAnonyme(ami.trace, Date.now());
    camera.current?.fitBounds([lon - 0.04, lat - 0.03, lon + 0.04, lat + 0.03], { duration: 0 });
    setCycliste(ami);
  }, [onglet, centrage, connus]);

  // Une fois le joueur connu, on enregistre l'appareil pour le push (une fois par lancement).
  const joueurConnu = vue !== null;
  useEffect(() => {
    if (joueurConnu) void activerPush();
  }, [joueurConnu]);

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
      setChoixManger(false);
    } catch (e) {
      setErreur(message(e));
    } finally {
      setOccupe(false);
    }
  }

  const arrive = !!vue?.etape && !!ici?.inst && ici.inst.parcouruM >= vue.etape.distanceM;
  const variante = apercu ? (apercu.variantes[choix] ?? apercu.variantes[0]) : null;
  const fileMax = vue?.itineraire.fileMax ?? 3;

  async function ouvrirVilles(m: ModeEtape) {
    setPanneau("villes");
    setApercu(null);
    setErreur(null);
    if (villes && m === mode) return;
    setMode(m);
    setVilles(null);
    try {
      setOccupe(true);
      const r = await api.villes(m);
      setVilles(r.villes);
      setMises(r.misesEnAvant);
      setFerry(r.ferry);
    } catch (e) {
      setErreur(message(e));
    } finally {
      setOccupe(false);
    }
  }

  async function choisirDirection(id: string) {
    setErreur(null);
    try {
      setOccupe(true);
      await api.choisirDirection(id);
      const r = await api.villes(mode);
      setVilles(r.villes);
      setMises(r.misesEnAvant);
      setFerry(r.ferry);
    } catch (e) {
      setErreur(message(e));
    } finally {
      setOccupe(false);
    }
  }

  async function demanderApercu(destination: { ville: string } | { lon: number; lat: number } | { objectif: string }) {
    setErreur(null);
    setApercu(null);
    setPanneau("apercu");
    try {
      setOccupe(true);
      const a = await api.apercu(destination, mode);
      setApercu(a);
      setChoix(0);
      const tous = a.variantes.flatMap((v) => v.points);
      const lons = tous.map((q) => q[0]);
      const lats = tous.map((q) => q[1]);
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

  async function retirer(id: string) {
    setErreur(null);
    try {
      setOccupe(true);
      setVue(await api.retirer(id));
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
      setVue(await api.valider(apercu.variantes[choix]?.id ?? apercu.id));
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
  if (suppression !== null)
    return (
      <SafeAreaView style={styles.page}>
        <EcranSuppression effacementLe={suppression || null} onAnnule={() => (setSuppression(null), void rafraichir())} />
      </SafeAreaView>
    );
  if (sansJoueur && connexion)
    return (
      <SafeAreaView style={styles.page}>
        <EcranConnexion onConnecte={() => void rafraichir()} onRetour={() => setConnexion(false)} />
      </SafeAreaView>
    );
  if (sansJoueur)
    return (
      <EcranInscription
        onDejaUnCompte={() => setConnexion(true)}
        onFini={(r) => {
          setSansJoueur(false);
          if ("joueur" in r) (setVue(r), setTutoriel(true));
          else setAttente(r.emailParent);
        }}
      />
    );
  if (attente !== null) return <EcranAttente emailParent={attente || null} onActif={() => (setAttente(null), setTutoriel(true), void rafraichir())} />;
  if (tutoriel && vue)
    return <Tutoriel onFini={() => (setTutoriel(false), setOnglet("carte"), void ouvrirVilles("remplacer"))} />;
  if (!vue || !ici || !jauges)
    return (
      <SafeAreaView style={[styles.plein, styles.centre]}>
        <Text style={styles.erreur}>{erreur ?? "Chargement impossible."}</Text>
        <Bouton titre="Réessayer" onPress={() => void rafraichir()} />
      </SafeAreaView>
    );

  const changerOnglet = (o: Onglet) => (setErreur(null), setFeuille(null), setOnglet(o));

  if (onglet === "classements" || onglet === "garage")
    return (
      <View style={styles.plein}>
        <StatusBar style="dark" />
        <SafeAreaView edges={["top"]} style={styles.page}>
          {onglet === "classements" ? <EcranClassements /> : <EcranGarage />}
        </SafeAreaView>
        <BarreOnglets actif={onglet} onChange={changerOnglet} />
      </View>
    );

  if (onglet === "profil")
    return (
      <View style={styles.plein}>
        <StatusBar style="light" />
        <SafeAreaView edges={["top"]} style={styles.plein}>
          <View style={styles.enTete}>
            <View accessibilityRole="tablist" style={styles.volets}>
              {(["coureur", "palmares", "amis"] as const).map((v) => (
                <Pressable
                  key={v}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: volet === v }}
                  onPress={() => setVolet(v)}
                  style={[styles.volet, volet === v && styles.voletActif]}
                >
                  <Text numberOfLines={1} style={[styles.voletTexte, volet === v && styles.voletTexteActif]}>{{ coureur: "Coureur", palmares: "Palmarès", amis: "Amis" }[v]}</Text>
                </Pressable>
              ))}
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Réglages"
              accessibilityState={{ selected: volet === "reglages" }}
              onPress={() => setVolet("reglages")}
              hitSlop={10}
            >
              <Settings size={24} color={volet === "reglages" ? C.turquoise : C.texte2} />
            </Pressable>
          </View>
          <View style={styles.page}>
            {volet === "coureur" && <EcranProfil onChoisirEtape={() => (setOnglet("carte"), void ouvrirVilles("remplacer"))} />}
            {volet === "palmares" && <EcranPalmares />}
            {volet === "amis" && (
              <EcranAmis
                codeInvitation={codeInvitation}
                onFermerInvitation={oublierInvitation}
                surLaCarte={new Set(connus.filter((c) => c.lien === "ami").map((c) => c.pseudo))}
                onVoirSurCarte={(pseudo) => (setCentrage(pseudo), setOnglet("carte"))}
              />
            )}
            {volet === "reglages" && <EcranReglages onCompte={() => void rafraichir()} />}
          </View>
        </SafeAreaView>
        <BarreOnglets actif={onglet} onChange={changerOnglet} />
      </View>
    );

  const etape = vue.etape;
  // Dernier gain de col ou de ville de l'heure écoulée, affiché sous les jauges.
  const gainRecent = vue.gains.find((g) => Date.parse(vue.maintenant) - Date.parse(g.t) <= GAIN_AFFICHE_MS) ?? null;
  const traceEtape = etape ? etape.points.map((q) => [q[0], q[1]]) : null;
  const parcourue = etape && ici.inst ? traceParcourue(etape.points, ici.inst.parcouruM) : null;
  // Arrivé : pied à terre, même avant la réponse du serveur ; en route, le statut de l'instant affiché.
  const aspect = aspectCoureur(arrive ? "arrive" : etape ? jauges.statut : vue.coureur.statut);
  // Scène de la vue coureur. Animations réduites : figée sur la minute en cours, redessinée chaque minute.
  const tScene = reduireAnimations ? Math.floor(maintenant / 60_000) * 60_000 : maintenant;
  const laScene = vueCoureur
    ? scene({
        points: etape?.points ?? null,
        cols: etape?.cols ?? [],
        parcouruM: ici.inst?.parcouruM ?? 0,
        heureLocaleMin: heureLocale(tScene, vue.nuit.decalageHoraireMin),
        meteo: vue.coureur.meteo,
        cap: etape && ici.inst ? capSurTrace(etape.points, ici.inst.parcouruM) : 0,
        aspect,
        vitesseKmh: jauges.vitesseKmh,
      })
    : null;
  const aVenir = etape && ici.inst ? traceAVenir(etape.points, ici.inst.parcouruM) : traceEtape;
  const villesFiltrees = (villes ?? []).filter((v) => v.nom.toLowerCase().includes(filtre.trim().toLowerCase()));

  // Centrage demandé depuis le volet Amis : la carte s'ouvre sur l'ami, sa fiche ouverte.
  const amiCentre = centrage ? connus.find((c) => c.pseudo === centrage) : undefined;

  return (
    <View style={styles.plein}>
      <StatusBar style="light" />
      <View style={{ flex: 1 }}>
      <Map
        style={styles.plein}
        mapStyle={STYLE_CARTE}
        attribution
        logo={false}
        onRegionDidChange={(e) => {
          setZone(e.nativeEvent.bounds);
          setCamera2({ zoom: e.nativeEvent.zoom, orientation: e.nativeEvent.bearing });
        }}
        onPress={() => setCycliste(null)}
        onLongPress={(e) => {
          if (panneau === "villes" || panneau === "apercu") void demanderApercu({ lon: e.nativeEvent.lngLat[0], lat: e.nativeEvent.lngLat[1] });
        }}
      >
        {calqueActif && calqueMeteo.calque && <CouchesMeteo calque={calqueMeteo.calque} />}
        <Camera ref={camera} initialViewState={{ center: amiCentre ? positionAnonyme(amiCentre.trace, maintenant) : ici.pos, zoom: 11 }} />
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
            <Layer id="villes-points" type="circle" paint={{ "circle-radius": 4, "circle-color": C.info, "circle-stroke-color": C.nuit, "circle-stroke-width": 1.5 }} />
            <Layer
              id="villes-noms"
              type="symbol"
              layout={{ "text-field": ["get", "nom"], "text-font": ["Noto Sans Regular"], "text-size": 11, "text-offset": [0, 1.1], "text-anchor": "top" }}
              paint={{ "text-color": C.texte, "text-halo-color": C.nuit, "text-halo-width": 1.4 }}
            />
          </GeoJSONSource>
        )}
        {vue.file.length > 0 && !apercu && (
          <GeoJSONSource
            id="file"
            data={{
              type: "FeatureCollection",
              features: vue.file.map((f) => ({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: f.points.map((q) => [q[0], q[1]]) } })),
            }}
          >
            <Layer id="file-ligne" type="line" paint={{ "line-color": C.texte2, "line-width": 2, "line-dasharray": [1, 2.5], "line-opacity": 0.6 }} layout={{ "line-cap": "round" }} />
          </GeoJSONSource>
        )}
        {apercu && variante && (
          <GeoJSONSource id="apercu" data={{ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: variante.points.map((q) => [q[0], q[1]]) } }}>
            <Layer id="apercu-ligne" type="line" paint={{ "line-color": C.info, "line-width": 4, "line-opacity": 0.95 }} layout={{ "line-cap": "round", "line-join": "round" }} />
          </GeoJSONSource>
        )}
        {aVenir && !apercu && (
          <GeoJSONSource id="etape" data={{ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: aVenir } }}>
            <Layer id="etape-ligne" type="line" paint={{ "line-color": C.texte, "line-width": 2.5, "line-opacity": 0.85, "line-dasharray": [1.5, 1.5] }} layout={{ "line-cap": "round" }} />
          </GeoJSONSource>
        )}
        {parcourue && !apercu && (
          <GeoJSONSource id="parcourue" data={{ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: parcourue } }}>
            <Layer id="parcourue-ligne" type="line" paint={{ "line-color": vue.joueur.apparence.trace ?? C.turquoise, "line-width": 5 }} layout={{ "line-cap": "round", "line-join": "round" }} />
          </GeoJSONSource>
        )}
        {etape && !apercu && etape.cols.length > 0 && (
          // Cols de l'étape : nom et altitude au sommet, au-dessus de la photo comme du vectoriel.
          <GeoJSONSource
            id="cols"
            data={{
              type: "FeatureCollection",
              features: etape.cols.map((c) => ({
                type: "Feature" as const,
                properties: { nom: `${c.nom} · ${Math.round(c.altitude)} m` },
                geometry: { type: "Point" as const, coordinates: positionSurTrace(etape.points, c.sommetM) },
              })),
            }}
          >
            <Layer id="cols-point" type="circle" paint={{ "circle-radius": 4, "circle-color": C.texte, "circle-stroke-color": C.nuit, "circle-stroke-width": 1.5 }} />
            <Layer
              id="cols-nom"
              type="symbol"
              layout={{ "text-field": ["get", "nom"], "text-font": ["Noto Sans Regular"], "text-size": 12, "text-offset": [0, 1], "text-anchor": "top" }}
              paint={{ "text-color": C.texte, "text-halo-color": C.nuit, "text-halo-width": 1.6 }}
            />
          </GeoJSONSource>
        )}
        {etape && !apercu && vue.alertes.some((a) => a.parcouruM !== null) && (
          // Tempête ou canicule prévue sur l'étape : un repère sur le tracé, là où le coureur la rencontrera.
          <GeoJSONSource
            id="alertes"
            data={{
              type: "FeatureCollection",
              features: vue.alertes.flatMap((a) =>
                a.parcouruM === null
                  ? []
                  : [{ type: "Feature" as const, properties: { nom: a.type === "tempete" ? "Tempête" : "Canicule" }, geometry: { type: "Point" as const, coordinates: positionSurTrace(etape.points, a.parcouruM) } }],
              ),
            }}
          >
            <Layer id="alertes-point" type="circle" paint={{ "circle-radius": 9, "circle-color": C.corail, "circle-stroke-color": C.nuit, "circle-stroke-width": 2 }} />
            <Layer
              id="alertes-nom"
              type="symbol"
              layout={{ "text-field": ["get", "nom"], "text-font": ["Noto Sans Regular"], "text-size": 12, "text-offset": [0, 1.3], "text-anchor": "top", "text-allow-overlap": true }}
              paint={{ "text-color": C.corail, "text-halo-color": C.nuit, "text-halo-width": 1.5 }}
            />
          </GeoJSONSource>
        )}
        <GeoJSONSource
          id="peloton"
          data={{
            type: "FeatureCollection",
            features: peloton.filter((c) => !connus.some((x) => x.cle === c.cle)).map((c) => ({
              type: "Feature",
              properties: { cle: c.cle },
              geometry: { type: "Point", coordinates: positionAnonyme(c.trace, maintenant) },
            })),
          }}
          onPress={(e) => {
            // Sans cela, l'appui remonte jusqu'à la carte, dont l'appui referme la fiche aussitôt.
            e.stopPropagation();
            const cle = e.nativeEvent.features[0]?.properties?.cle;
            setCycliste(peloton.find((c) => c.cle === cle) ?? null);
          }}
        >
          {/* Peloton anonyme : pas de couleur transmise par le serveur, un point neutre. */}
          <Layer id="peloton-point" type="circle" paint={{ "circle-radius": 5, "circle-color": C.texte3, "circle-stroke-color": C.nuit, "circle-stroke-width": 1.5 }} />
        </GeoJSONSource>
        <GeoJSONSource
          id="connus"
          data={{
            type: "FeatureCollection",
            features: connus.map((c) => ({
              type: "Feature",
              properties: { cle: c.cle, pseudo: c.pseudo, couleur: c.couleur, ami: c.lien === "ami" },
              geometry: { type: "Point", coordinates: positionAnonyme(c.trace, maintenant) },
            })),
          }}
          onPress={(e) => {
            e.stopPropagation();
            const cle = e.nativeEvent.features[0]?.properties?.cle;
            setCycliste(connus.find((c) => c.cle === cle) ?? null);
          }}
        >
          <Layer
            id="connus-point"
            type="circle"
            paint={{
              "circle-radius": 7,
              "circle-color": ["get", "couleur"],
              // Amis : contour clair ; rivaux de ligue : contour sombre. Le turquoise reste à ton coureur.
              "circle-stroke-color": ["case", ["get", "ami"], C.texte, C.nuit],
              "circle-stroke-width": 2,
            }}
          />
          <Layer
            id="connus-pseudo"
            type="symbol"
            layout={{ "text-field": ["get", "pseudo"], "text-font": ["Noto Sans Regular"], "text-size": 12, "text-offset": [0, 1.1], "text-anchor": "top", "text-allow-overlap": true }}
            paint={{ "text-color": C.texte, "text-halo-color": C.nuit, "text-halo-width": 1.5 }}
          />
        </GeoJSONSource>
        {/* Vue large : un point au contour turquoise ; zoom serré : le pictogramme (Marker ci-dessous). */}
        <GeoJSONSource id="coureur" data={{ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: ici.pos } }}>
          <Layer
            id="coureur-point"
            type="circle"
            maxzoom={ZOOM_PICTO}
            paint={{ "circle-radius": 7, "circle-color": vue.joueur.apparence.couleur, "circle-stroke-color": jauges.statut === "fringale" ? C.corail : C.turquoise, "circle-stroke-width": 3 }}
          />
        </GeoJSONSource>
        {enPictogramme(camera2.zoom) && (
          <Marker id="coureur-picto" lngLat={ici.pos} anchor="center">
            <CoureurCarte
              aspect={aspect}
              maillot={vue.joueur.apparence.couleur}
              casque={vue.joueur.apparence.casque ?? "#EAF6F4"}
              rotation={rotationEcran(etape && ici.inst ? capSurTrace(etape.points, ici.inst.parcouruM) : 0, camera2.orientation)}
              pedale={pedale(aspect, reduireAnimations)}
            />
          </Marker>
        )}
      </Map>
      {/* La carte reste montée sous la scène : on y revient au même endroit et au même zoom. */}
      {laScene && (
        <View style={StyleSheet.absoluteFill}>
          <VueCoureur s={laScene} maillot={vue.joueur.apparence.couleur} casque={vue.joueur.apparence.casque ?? C.texte} reduireAnimations={reduireAnimations} hautMasque={hauteurBandeau} basMasque={hauteurPanneau} />
        </View>
      )}

      <SafeAreaView edges={["top"]} style={styles.bandeau} pointerEvents="box-none" onLayout={(e) => setHauteurBandeau(Math.round(e.nativeEvent.layout.height))}>
        <View style={styles.bandeauRangee} pointerEvents="box-none">
          <View style={styles.pastille}>
            <Text style={styles.pastilleTexte} numberOfLines={1}>
              {vue.joueur.pseudo} · niv. {vue.coureur.niveau}
            </Text>
            <Text style={[styles.pastilleTexte, { color: C.or }]}>{vue.coureur.pignons} pignons</Text>
          </View>
          <View accessibilityRole="tablist" style={styles.bascule}>
            {([false, true] as const).map((v) => (
              <Pressable
                key={String(v)}
                accessibilityRole="tab"
                accessibilityState={{ selected: vueCoureur === v }}
                onPress={() => setVueCoureur(v)}
                style={[styles.basculeOption, vueCoureur === v && styles.basculeActive]}
              >
                <Text style={[styles.basculeTexte, vueCoureur === v && styles.basculeTexteActif]}>{v ? "Coureur" : "Carte"}</Text>
              </Pressable>
            ))}
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={calqueActif ? "Masquer le calque météo" : "Afficher le calque météo à 48 heures"}
            onPress={() => setCalqueActif((x) => !x)}
            style={[styles.pastille, calqueActif && styles.meteoActive]}
          >
            <IconeMeteo meteo={vue.coureur.meteo} />
          </Pressable>
        </View>
        {gainRecent && (
          <View style={[styles.pastille, { alignSelf: "flex-start", marginTop: 6 }]}>
            <Text style={styles.gain}>
              +{gainRecent.montant} pignons · {gainRecent.motif === "badge" ? "badge " : ""}
              {gainRecent.motif === "defi" ? "défi réussi : " : ""}
              {gainRecent.libelle ?? { col: "col", ville: "ville", badge: "", defi: "" }[gainRecent.motif]}
              {gainRecent.motif === "ville" ? " (nouvelle ville)" : ""}
            </Text>
          </View>
        )}
      </SafeAreaView>

      <View style={styles.panneau} onLayout={(e) => setHauteurPanneau(Math.round(e.nativeEvent.layout.height) + 8)}>
        <View {...tirette.panHandlers}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={deplie ? "Replier le panneau" : "Déplier le panneau"}
            onPress={() => setDeplie((d) => !d)}
            style={styles.tirette}
            hitSlop={8}
          >
            <View style={styles.poignee} />
          </Pressable>
        </View>
        <ScrollView style={{ maxHeight: deplie ? 520 : 400 }} contentContainerStyle={{ paddingBottom: 12 }} keyboardShouldPersistTaps="handled">
        {calqueActif && <CommandesMeteo {...calqueMeteo} centre={zone && [(zone[0] + zone[2]) / 2, (zone[1] + zone[3]) / 2]} />}
        {!calqueActif && <AvertissementMeteo alertes={vue.alertes} />}
        {messageHorsLigne(vue, maintenant, horsLigne) && <Text style={styles.horsLigne}>{messageHorsLigne(vue, maintenant, horsLigne)}</Text>}
        {erreur && <Text style={styles.erreur}>{erreur}</Text>}
        {cycliste && (
          <View style={styles.anonyme}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <Text style={styles.titre}>
                {"pseudo" in cycliste ? `${cycliste.pseudo} · ${cycliste.lien === "ami" ? "ami" : "ta ligue"}` : "Cycliste"} · niveau {cycliste.niveau}
              </Text>
              <Lien titre="Fermer" onPress={() => setCycliste(null)} />
            </View>
            <Text style={styles.ligne}>
              {cycliste.etape
                ? `Vers ${cycliste.etape.arrivee} · ${formatKm(cycliste.etape.parcouruM)} / ${formatKm(cycliste.etape.distanceM)}`
                : "Entre deux étapes"}
            </Text>
            <Text style={styles.petit}>
              {cycliste.badges.length ? `Badges récents : ${cycliste.badges.map((b) => b.nom).join(", ")}` : "Pas encore de badge récent"}
            </Text>
          </View>
        )}

        {panneau === "etat" && (
          <View style={styles.bloc}>
            <View style={styles.rangee}>
              <View style={{ flexShrink: 1 }}>
                <Text style={[styles.statut, { color: jauges.statut === "fringale" ? C.corail : C.texte }]}>
                  {etape && !arrive ? (STATUTS[jauges.statut] ?? jauges.statut) : arrive ? "arrivé" : "à l'arrêt"}
                </Text>
                <Text style={styles.petit} numberOfLines={1}>
                  {etape ? (arrive ? `À ${etape.arrivee.nom}` : `Vers ${etape.arrivee.nom}`) : "Entre deux étapes"}
                </Text>
              </View>
              {etape && !arrive && <Text style={styles.vitesse}>{formatVitesse(jauges.vitesseKmh)}</Text>}
            </View>
            <Jauges energie={jauges.energie} estomac={jauges.estomac} capacite={vue.ravito.estomacCapacite} statut={jauges.statut} />
            {jauges.statut === "fringale" && (
              <Text style={styles.alerte} accessibilityRole="alert">
                Fringale : ton coureur ralentit. Fais-le manger.
              </Text>
            )}
            {vue.coureur.colFerme && etape && !arrive && (
              <Text style={styles.erreur}>Arrêté au pied du {vue.coureur.colFerme.nom}, fermé par la neige : il repartira à sa réouverture.</Text>
            )}

            {etape && ici.inst ? (
              <View style={{ gap: 4 }}>
                <Profil points={etape.points} cols={etape.cols} parcouruM={ici.inst.parcouruM} />
                <Text style={styles.petit}>
                  {formatKm(ici.inst.parcouruM)} / {formatKm(etape.distanceM)} · D+ {Math.round(etape.dplusM)} m
                  {etape.arriveePrevue && !arrive ? ` · arrivée prévue ${formatHeure(etape.arriveePrevue)}` : ""}
                </Text>
                {etape.ferry && (
                  <Text style={styles.petit}>
                    Ferry {etape.ferry.depart} → {etape.ferry.arrivee}, traversée faite
                  </Text>
                )}
              </View>
            ) : (
              <Pressable accessibilityRole="button" onPress={() => void ouvrirVilles("remplacer")} style={styles.appel}>
                <Text style={styles.appelTitre}>Choisis ta prochaine étape</Text>
                <Text style={styles.petit}>Ton coureur attend au départ. Une ville entre 5 et 150 km.</Text>
              </Pressable>
            )}

            <View style={styles.rangeeBoutons}>
              <View style={{ flex: 1.4 }}>
                <Bouton titre="Manger" icone={<Utensils size={18} color={C.surTurquoise} />} desactive={occupe} onPress={() => setChoixManger((x) => !x)} />
              </View>
              <View style={{ flex: 1 }}>
                <Bouton titre="Ravito" secondaire icone={<ShoppingBag size={18} color={C.texte} />} onPress={() => setFeuille("ravito")} />
              </View>
              <View style={{ flex: 1 }}>
                <Bouton titre="Nuit" secondaire icone={<Moon size={18} color={C.texte} />} onPress={() => setFeuille("nuit")} />
              </View>
            </View>
            {choixManger && (
              <View style={styles.rangeeBoutons}>
                {(["gel", "barre"] as const).map((a) => (
                  <View key={a} style={{ flex: 1 }}>
                    <Bouton
                      titre={`${a === "gel" ? "Gel" : "Barre"} ×${vue.coureur.musette[a]}`}
                      secondaire
                      desactive={occupe || vue.coureur.musette[a] === 0}
                      onPress={() => void manger(a)}
                    />
                  </View>
                ))}
              </View>
            )}

            <Pressable accessibilityRole="button" onPress={() => setDeplie((d) => !d)} style={styles.plus}>
              <Text style={styles.lien}>{deplie ? "Moins" : "Étape, file et défis"}</Text>
              {deplie ? <ChevronDown size={18} color={C.turquoise} /> : <ChevronUp size={18} color={C.turquoise} />}
            </Pressable>

            {deplie && (
              <View style={{ gap: 8 }}>
                {vue.defis &&
                  (defisOuverts ? (
                    <>
                      <Defis d={vue.defis} />
                      <Lien titre="Masquer les défis" onPress={() => setDefisOuverts(false)} />
                    </>
                  ) : (
                    <Pressable accessibilityRole="button" onPress={() => setDefisOuverts(true)} style={styles.rangee}>
                      <Text style={styles.ligne}>
                        Défis du jour · {vue.defis.liste.filter((x) => x.reussi).length}/{vue.defis.liste.length} réussis
                      </Text>
                      <Text style={styles.lien}>Voir</Text>
                    </Pressable>
                  ))}
                <Text style={styles.petit}>
                  {formatKm(vue.coureur.distanceTotaleM + (etape && ici.inst ? ici.inst.parcouruM - etape.parcouruM : 0))} au compteur
                  {vue.joueur.cycliste ? ` · ${vue.joueur.cycliste.prenom}${vue.joueur.apparence.velo ? `, ${vue.joueur.apparence.velo.toLowerCase()}` : ""}` : ""}
                </Text>
                {vue.file.length > 0 && (
                  <View style={{ gap: 4 }}>
                    <Text style={styles.sousTitre}>
                      Ensuite ({vue.file.length}/{fileMax})
                    </Text>
                    {vue.file.map((f, i) => (
                      <View key={f.id} style={styles.rangee}>
                        <Text style={styles.petit}>
                          {i + 1}. {f.arrivee.nom} · {formatKm(f.distanceM)}
                          {f.arriveePrevue ? ` · ${formatHeure(f.arriveePrevue)}` : ""}
                        </Text>
                        <Lien titre="Retirer" onPress={() => void retirer(f.id)} />
                      </View>
                    ))}
                  </View>
                )}
                {vue.itineraire.prochainChangementDansMin > 0 && (
                  <Text style={styles.petit}>Prochain changement d'étape possible dans {vue.itineraire.prochainChangementDansMin} min.</Text>
                )}
                <View style={styles.rangeeBoutons}>
                  <View style={{ flex: 1 }}>
                    <Bouton secondaire titre={etape && !arrive ? "Changer d'étape" : "Choisir une étape"} onPress={() => void ouvrirVilles("remplacer")} />
                  </View>
                  {etape && !arrive && vue.file.length < fileMax && (
                    <View style={{ flex: 1 }}>
                      <Bouton secondaire titre="Ajouter à la file" onPress={() => void ouvrirVilles("file")} />
                    </View>
                  )}
                </View>
              </View>
            )}
          </View>
        )}

        {panneau === "villes" && (
          <View style={[styles.bloc, { maxHeight: 420 }]}>
            <View style={styles.rangee}>
              <Text style={styles.titre}>{mode === "file" ? "Ajouter à la file" : "Villes à 5–150 km"}</Text>
              <Lien titre="Fermer" onPress={() => setPanneau("etat")} />
            </View>
            <TextInput style={styles.champ} placeholder="Chercher une ville" value={filtre} onChangeText={setFiltre} autoCorrect={false} />
            <Text style={styles.petit}>Ou appuie longuement sur la carte pour viser un point.</Text>
            {occupe && !villes ? (
              <ActivityIndicator style={{ marginVertical: 16 }} />
            ) : (
              <FlatList
                ListHeaderComponent={
                  !filtre && (mises || ferry.length) ? (
                    <View>
                      {ferry.length > 0 && (
                        <View style={styles.bloc}>
                          <Text style={styles.ligne}>⛴ En ferry depuis {ferry[0].depuis}</Text>
                          <Text style={styles.petit}>Traversée instantanée, sans km : ton coureur repart du port d'arrivée.</Text>
                          {ferry.map((v) => (
                            <Pressable key={v.code} accessibilityRole="button" style={styles.ville} onPress={() => void demanderApercu({ ville: v.code })} disabled={occupe}>
                              <Text style={styles.ligne}>{v.nom}</Text>
                              <Text style={styles.petit}>ferry</Text>
                            </Pressable>
                          ))}
                        </View>
                      )}
                      {mises && (
                        <MisesEnAvant
                          m={mises}
                          villes={villes ?? []}
                          occupe={occupe}
                          onDestination={(d) => void demanderApercu(d)}
                          onDirection={(id) => void choisirDirection(id)}
                        />
                      )}
                    </View>
                  ) : undefined
                }
                data={villesFiltrees}
                keyExtractor={(v) => v.code}
                keyboardShouldPersistTaps="handled"
                renderItem={({ item }) => (
                  <Pressable style={styles.ville} onPress={() => void demanderApercu({ ville: item.code })}>
                    <Text style={styles.ligne}>{item.nom}</Text>
                    <Text style={styles.petit}>{formatKmEntiers(item.distanceKm)}</Text>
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
            {apercu && variante && (
              <>
                {apercu.variantes.length > 1 && (
                  <View style={styles.rangeeBoutons}>
                    {apercu.variantes.map((v, i) => (
                      <Pressable
                        key={v.id}
                        accessibilityRole="button"
                        accessibilityState={{ selected: i === choix }}
                        onPress={() => setChoix(i)}
                        style={[styles.boutonAliment, i === choix && styles.boutonAlimentActif]}
                      >
                        <Text style={[styles.boutonAlimentTexte, i === choix && { color: C.surTurquoise }]}>{v.variante}</Text>
                        <Text style={[styles.petit, i === choix && { color: C.surTurquoise }]}>
                          {formatKm(v.distanceM)} · D+ {v.dplusM} m
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                )}
                <Text style={styles.ligne}>
                  {formatKm(variante.distanceM)} · D+ {Math.round(variante.dplusM)} m
                  {variante.dureeEstimeeMin !== null ? ` · environ ${formatDuree(variante.dureeEstimeeMin)}` : ""}
                </Text>
                {variante.arriveePrevue && <Text style={styles.petit}>Arrivée prévue {formatHeure(variante.arriveePrevue)}</Text>}
                {variante.ferry && (
                  <Text style={styles.ligne}>
                    ⛴ Ferry {variante.ferry.depart} → {variante.ferry.arrivee} · traversée instantanée, sans km
                  </Text>
                )}
                <AvertissementCols cols={variante.colsFermes} />
                <AvertissementMeteo alertes={variante.alertes} />
                {apercu.mode === "file" && <Text style={styles.petit}>Départ à l'arrivée de l'étape précédente.</Text>}
                <Profil points={variante.points} cols={variante.cols} />
                <Text style={styles.sousTitre}>{variante.cols.length ? "Cols et côtes" : "Aucun col classé"}</Text>
                {variante.cols.map((c) => (
                  <Text key={c.id} style={styles.petit}>
                    {c.nom} · cat. {c.categorie} · {formatKm(c.longueurM)} à {c.pentePct.toFixed(1).replace(".", ",")} % · sommet {Math.round(c.altitude)} m (sommet à {formatKm(c.sommetM)} du départ)
                  </Text>
                ))}
                <Prevision heures={variante.prevision} />
                <Bouton
                  titre={occupe ? "Validation…" : apercu.mode === "file" ? "Ajouter à la file" : etape && !arrive ? "Remplacer l'étape en cours" : "Valider l'étape"}
                  onPress={() => void validerApercu()}
                  desactive={occupe}
                />
              </>
            )}
          </ScrollView>
        )}
        </ScrollView>
      </View>
      </View>
      <BarreOnglets actif={onglet} onChange={changerOnglet} />
      {celebration && onglet === "carte" && !feuille && <CarteCelebration c={celebration} reduireAnimations={reduireAnimations} onFini={celebrationFinie} />}
      {feuille && (
        <Feuille titre={feuille === "ravito" ? "Ravito" : "Nuit"} onFermer={() => setFeuille(null)}>
          {feuille === "ravito" ? <EcranRavito vue={vue} jauges={jauges} onVue={setVue} /> : <EcranNuit vue={vue} onVue={setVue} />}
        </Feuille>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  plein: { flex: 1, backgroundColor: C.nuit },
  page: { flex: 1, backgroundColor: "#f6f8fa" },
  centre: { alignItems: "center", justifyContent: "center" },
  bandeau: { position: "absolute", top: 0, left: 0, right: 0, paddingHorizontal: 12 },
  bandeauRangee: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", marginTop: 6 },
  // Surfaces opaques : les noms de la carte ne transparaissent pas sous le texte.
  pastille: { backgroundColor: C.panneauPlein, borderRadius: R.md, borderWidth: 1, borderColor: C.lisere, paddingHorizontal: 12, paddingVertical: 8 },
  pastilleTexte: { fontSize: T.aide, fontFamily: F.texteFort, color: C.texte, fontVariant: ["tabular-nums"] },
  panneau: {
    position: "absolute",
    left: 8,
    right: 8,
    bottom: 8,
    backgroundColor: C.panneauPlein,
    borderRadius: R.lg,
    borderWidth: 1,
    borderColor: C.lisere,
    shadowColor: "#000",
    shadowOpacity: 0.3,
    shadowRadius: 16,
    elevation: 10,
  },
  tirette: { alignItems: "center", paddingVertical: 8 },
  poignee: { width: 40, height: 4, borderRadius: 2, backgroundColor: C.texte3 },
  bloc: { paddingHorizontal: 16, paddingBottom: 4, gap: 10 },
  rangee: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  enTete: { flexDirection: "row", alignItems: "center", gap: 12, paddingRight: 16 },
  statut: { fontSize: T.bloc, fontFamily: F.titre, textTransform: "uppercase", letterSpacing: 0.5 },
  vitesse: { fontSize: T.vitesse, fontFamily: F.titre, color: C.texte, fontVariant: ["tabular-nums"] },
  titre: { fontSize: T.fort, fontFamily: F.texteFort, color: C.texte, flexShrink: 1 },
  sousTitre: { fontSize: T.texte, fontFamily: F.texteFort, color: C.texte, marginTop: 4 },
  ligne: { fontSize: T.texte, fontFamily: F.texte, color: C.texte },
  petit: { fontSize: T.aide, fontFamily: F.texte, color: C.texte2 },
  erreur: { fontSize: T.aide, fontFamily: F.texte, color: C.corail, paddingHorizontal: 16, paddingBottom: 4 },
  alerte: { fontSize: T.aide, fontFamily: F.texteFort, color: C.corail },
  horsLigne: { fontSize: T.aide, fontFamily: F.texteFort, color: C.ambre, paddingHorizontal: 16, paddingBottom: 4 },
  anonyme: { marginHorizontal: 16, marginBottom: 8, padding: 12, borderRadius: R.md, backgroundColor: C.releve, gap: 4 },
  appel: { padding: 12, borderRadius: R.md, backgroundColor: C.releve, borderWidth: 1, borderColor: C.turquoise, gap: 2 },
  appelTitre: { fontSize: T.fort, fontFamily: F.texteFort, color: C.turquoise },
  champ: { borderWidth: 1, borderColor: C.lisere, borderRadius: R.sm, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16, fontFamily: F.texte, color: C.texte, backgroundColor: C.releve },
  lien: { color: C.turquoise, fontSize: T.texte, fontFamily: F.texteFort },
  plus: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4, paddingVertical: 2 },
  rangeeBoutons: { flexDirection: "row", gap: 8 },
  boutonAliment: { flex: 1, borderWidth: 1, borderColor: C.lisere, backgroundColor: C.releve, borderRadius: R.md, paddingVertical: 10, alignItems: "center" },
  boutonAlimentActif: { backgroundColor: C.turquoise, borderColor: C.turquoise },
  boutonAlimentTexte: { color: C.texte, fontSize: T.texte, fontFamily: F.texteFort },
  meteoActive: { borderColor: C.info, borderWidth: 2 },
  bascule: { flexDirection: "row", padding: 3, borderRadius: R.pilule, backgroundColor: C.panneauPlein, borderWidth: 1, borderColor: C.lisere },
  basculeOption: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: R.pilule },
  basculeActive: { backgroundColor: C.turquoise },
  basculeTexte: { fontSize: T.aide, fontFamily: F.texteFort, color: C.texte2 },
  basculeTexteActif: { color: C.surTurquoise },
  volets: { flex: 1, flexDirection: "row", marginLeft: 16, marginTop: 8, marginBottom: 8, padding: 3, borderRadius: R.md, backgroundColor: C.releve },
  volet: { flex: 1, alignItems: "center", paddingVertical: 7, borderRadius: R.sm },
  voletActif: { backgroundColor: C.panneauPlein },
  voletTexte: { fontSize: T.aide, fontFamily: F.texteFort, color: C.texte2 },
  voletTexteActif: { color: C.turquoise },
  gain: { fontSize: T.aide, fontFamily: F.texteFort, color: C.or },
  ville: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: C.lisere },
});
