// Célébration à l'écran (phase 30) : une carte qui entre avec un léger rebond, reste un instant, puis s'efface.
// « Réduire les animations » : simple fondu. Les moments déjà célébrés sont gardés sur le téléphone.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Award, Flag, MapPin, Trophy } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { Animated, Easing, Pressable, StyleSheet, Text, View } from "react-native";
import type { Gain } from "./api";
import type { VueLigue } from "../../serveur/ligues";
import { aCelebrer, textes, type Celebration } from "./celebrations";
import { C, F, R, T } from "./theme";

const CLE = "kilomania.celebres";
const DUREE_AFFICHEE_MS = 3200;

/** Moment à célébrer, une fois les gains et la ligue connus ; `fini` le retire. */
export function useCelebration(gains: Gain[] | null, ligue: VueLigue | null | undefined) {
  const [celebration, setCelebration] = useState<Celebration | null>(null);
  const deja = useRef<string[] | null | undefined>(undefined); // undefined : mémoire pas encore lue
  useEffect(() => {
    // La ligue arrive à part : on attend sa réponse (ou son échec, null) pour ne pas faire deux célébrations.
    if (!gains || ligue === undefined) return;
    let annule = false;
    void (async () => {
      if (deja.current === undefined) {
        const lu = await AsyncStorage.getItem(CLE).catch(() => null);
        deja.current = lu ? (JSON.parse(lu) as string[]) : null;
      }
      if (annule) return;
      const r = aCelebrer(gains, ligue, deja.current);
      deja.current = r.deja;
      await AsyncStorage.setItem(CLE, JSON.stringify(r.deja)).catch(() => {});
      if (!annule && r.celebration) setCelebration(r.celebration);
    })();
    return () => {
      annule = true;
    };
  }, [gains, ligue]);
  return { celebration, fini: () => setCelebration(null) };
}

const ICONES = { col: Flag, ville: MapPin, badge: Award, ligue: Trophy } as const;

export function CarteCelebration({ c, reduireAnimations, onFini }: { c: Celebration; reduireAnimations: boolean; onFini: () => void }) {
  const opacite = useRef(new Animated.Value(0)).current;
  const echelle = useRef(new Animated.Value(reduireAnimations ? 1 : 0.85)).current;
  useEffect(() => {
    const entree = reduireAnimations
      ? Animated.timing(opacite, { toValue: 1, duration: 250, useNativeDriver: true })
      : Animated.parallel([
          Animated.timing(opacite, { toValue: 1, duration: 200, useNativeDriver: true }),
          Animated.spring(echelle, { toValue: 1, friction: 5, tension: 120, useNativeDriver: true }),
        ]);
    const anim = Animated.sequence([entree, Animated.delay(DUREE_AFFICHEE_MS), Animated.timing(opacite, { toValue: 0, duration: 300, easing: Easing.in(Easing.ease), useNativeDriver: true })]);
    anim.start(({ finished }) => finished && onFini());
    return () => anim.stop();
  }, [c, reduireAnimations, opacite, echelle, onFini]);
  const { titre, ligne } = textes(c);
  const Icone = c.type === "seul" ? ICONES[c.moment.type] : Trophy;
  const or = c.type === "recap" || c.moment.type === "ligue" || c.moment.type === "badge";
  return (
    <Animated.View pointerEvents="box-none" style={[styles.place, { opacity: opacite, transform: [{ scale: echelle }] }]}>
      <Pressable accessibilityRole="alert" accessibilityLabel={`${titre}. ${ligne}`} onPress={onFini} style={styles.carte}>
        <View style={[styles.pastille, { borderColor: or ? C.or : C.turquoise }]}>
          <Icone size={22} color={or ? C.or : C.turquoise} />
        </View>
        <View style={{ flexShrink: 1 }}>
          <Text style={styles.titre}>{titre}</Text>
          <Text style={styles.ligne}>{ligne}</Text>
        </View>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  place: { position: "absolute", top: "26%", left: 24, right: 24, alignItems: "center" },
  carte: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: C.panneauPlein,
    borderRadius: R.lg,
    borderWidth: 1,
    borderColor: C.lisere,
    paddingVertical: 14,
    paddingHorizontal: 16,
    shadowColor: "#000",
    shadowOpacity: 0.35,
    shadowRadius: 18,
    elevation: 12,
  },
  pastille: { width: 44, height: 44, borderRadius: 22, borderWidth: 2, alignItems: "center", justifyContent: "center", backgroundColor: C.nuit },
  titre: { fontFamily: F.titre, fontSize: T.bloc, color: C.texte, textTransform: "uppercase", letterSpacing: 0.5 },
  ligne: { fontFamily: F.texte, fontSize: T.aide, color: C.texte2, fontVariant: ["tabular-nums"] },
});
