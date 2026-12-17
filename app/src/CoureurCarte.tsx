// Pictogramme du coureur sur la carte, vu du dessus, tête vers le haut avant rotation (docs/DESIGN.md).
// Contour toujours turquoise : c'est « toi » sur la carte. Les règles (aspect, cap, pédalage) sont dans reglesCoureur.ts.
import { useEffect, useState } from "react";
import { AccessibilityInfo, View } from "react-native";
import Svg, { Circle, Ellipse, G, Line, Path } from "react-native-svg";
import type { Aspect } from "./reglesCoureur";
import { C } from "./theme";

const TAILLE = 52;
const CADRE = "#0A2126";
const CUISSARD = "#0A2126";

/** Réglage système « Réduire les animations » (iOS et Android), suivi en direct. */
export function useReduireAnimations(): boolean {
  const [reduire, setReduire] = useState(false);
  useEffect(() => {
    let actif = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((v) => actif && setReduire(v));
    const abo = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduire);
    return () => {
      actif = false;
      abo.remove();
    };
  }, []);
  return reduire;
}

/** Image de pédalage : deux positions de genoux, alternées pendant que le coureur roule. */
function usePedalage(actif: boolean): 0 | 1 {
  const [image, setImage] = useState<0 | 1>(0);
  useEffect(() => {
    if (!actif) return setImage(0);
    const id = setInterval(() => setImage((i) => (i ? 0 : 1)), 220);
    return () => clearInterval(id);
  }, [actif]);
  return image;
}

function Velo() {
  return (
    <G>
      <Line x1={0} y1={-18} x2={0} y2={18} stroke={C.turquoise} strokeWidth={6} strokeLinecap="round" />
      <Line x1={-7} y1={-10} x2={7} y2={-10} stroke={C.turquoise} strokeWidth={5.5} strokeLinecap="round" />
      <Line x1={0} y1={-18} x2={0} y2={-10} stroke={CADRE} strokeWidth={3} strokeLinecap="round" />
      <Line x1={0} y1={10} x2={0} y2={18} stroke={CADRE} strokeWidth={3} strokeLinecap="round" />
      <Line x1={0} y1={-10} x2={0} y2={10} stroke={CADRE} strokeWidth={2} />
      <Line x1={-7} y1={-10} x2={7} y2={-10} stroke={CADRE} strokeWidth={2.5} strokeLinecap="round" />
    </G>
  );
}

function Cycliste({ maillot, casque, image }: { maillot: string; casque: string; image: 0 | 1 }) {
  const genou = image ? 3 : -3;
  return (
    <G>
      {/* Contour turquoise sous la silhouette. */}
      <Ellipse cx={0} cy={1} rx={8.5} ry={10} fill={C.turquoise} />
      <Circle cx={0} cy={-8} r={5.5} fill={C.turquoise} />
      {/* Jambes : les genoux montent et descendent de part et d'autre du cadre. */}
      <Line x1={-3} y1={6} x2={-4} y2={6 + genou} stroke={CUISSARD} strokeWidth={3.5} strokeLinecap="round" />
      <Line x1={3} y1={6} x2={4} y2={6 - genou} stroke={CUISSARD} strokeWidth={3.5} strokeLinecap="round" />
      {/* Bras vers le guidon, torse au maillot, casque. */}
      <Line x1={-5} y1={-3} x2={-6.5} y2={-10} stroke={maillot} strokeWidth={3} strokeLinecap="round" />
      <Line x1={5} y1={-3} x2={6.5} y2={-10} stroke={maillot} strokeWidth={3} strokeLinecap="round" />
      <Ellipse cx={0} cy={1} rx={6.5} ry={8} fill={maillot} />
      <Circle cx={0} cy={-8} r={3.6} fill={casque} />
    </G>
  );
}

function PiedATerre({ maillot, casque }: { maillot: string; casque: string }) {
  return (
    <G>
      <Velo />
      {/* Debout à côté du vélo : épaules et casque vus du dessus. */}
      <Ellipse cx={12} cy={0} rx={7.5} ry={5.5} fill={C.turquoise} />
      <Ellipse cx={12} cy={0} rx={5.5} ry={3.8} fill={maillot} />
      <Circle cx={12} cy={0} r={3.4} fill={casque} stroke={C.turquoise} strokeWidth={1} />
    </G>
  );
}

/** Tente vue de face (plus lisible que de dessus), toujours droite : la nuit, le cap ne compte pas. */
function Tente() {
  return (
    <G>
      <Path d="M0 -16 L17 13 L-17 13 Z" fill={C.releve} stroke={C.turquoise} strokeWidth={2.5} strokeLinejoin="round" />
      <Path d="M0 -2 L6 13 L-6 13 Z" fill={C.nuit} />
      <Line x1={0} y1={-16} x2={0} y2={-20} stroke={C.turquoise} strokeWidth={2} strokeLinecap="round" />
    </G>
  );
}

export function CoureurCarte({
  aspect,
  maillot,
  casque,
  rotation,
  pedale,
}: {
  aspect: Aspect;
  maillot: string;
  casque: string;
  /** Degrés à l'écran, sens horaire (cap de la route moins orientation de la carte). */
  rotation: number;
  pedale: boolean;
}) {
  const image = usePedalage(pedale);
  const libelle = { roule: "Ton coureur roule", fringale: "Ton coureur est en fringale", pied: "Ton coureur est à l'arrêt", tente: "Ton coureur dort sous sa tente" }[aspect];
  return (
    <View accessible accessibilityLabel={libelle} style={{ width: TAILLE, height: TAILLE }}>
      <Svg width={TAILLE} height={TAILLE} viewBox="-26 -26 52 52">
        {aspect === "fringale" && <Circle cx={0} cy={0} r={24} fill={C.corail} fillOpacity={0.28} stroke={C.corail} strokeWidth={2} />}
        {aspect === "tente" && <Tente />}
        <G rotation={rotation} origin="0, 0">
          {aspect === "tente" ? null : aspect === "pied" ? (
            <PiedATerre maillot={maillot} casque={casque} />
          ) : (
            <>
              <Velo />
              <Cycliste maillot={maillot} casque={casque} image={image} />
            </>
          )}
        </G>
      </Svg>
    </View>
  );
}
