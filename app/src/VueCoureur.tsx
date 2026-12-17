// Vue coureur : scène en aplats construite depuis l'état du coureur (docs/DESIGN.md, « Vue coureur »).
// La description vient de scene.ts (testée) ; ici, seulement le dessin. Le turquoise n'est que sur le coureur.
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Circle, Defs, Ellipse, G, Line, LinearGradient, Path, Polygon, Rect, Stop, Text as SvgText } from "react-native-svg";
import { cadrageScene, type Moment, type Scene } from "./scene";
import { C, F } from "./theme";

const W = 400;
const H = 700;
const HORIZON = 300;

/** Couleurs par moment : ciel (haut, bas), puis plans du plus loin au plus proche. */
const TEINTES: Record<Moment, { ciel: [string, string]; plans: [string, string, string, string]; route: string; astre: string }> = {
  aube: { ciel: ["#2B4A6B", "#E9A77C"], plans: ["#8C8FB0", "#6E7F8F", "#55705F", "#3F5A47"], route: "#4A4E57", astre: "#FFD9A0" },
  jour: { ciel: ["#5E9DC0", "#CFE7E9"], plans: ["#A9C4D2", "#7FA89A", "#5E9068", "#4A7A50"], route: "#565B63", astre: "#FFF4C8" },
  crepuscule: { ciel: ["#27365A", "#E07B5E"], plans: ["#7E6E8E", "#5C5670", "#4A5248", "#37402F"], route: "#3E414A", astre: "#FFB27A" },
  nuit: { ciel: ["#06141A", "#16343E"], plans: ["#1E3A44", "#183139", "#132A2F", "#0E2126"], route: "#1C2A2F", astre: "#E8EEF0" },
};

/** Fait défiler la route à la vitesse du coureur ; immobile si rien ne défile ou animations réduites. */
function useDefilement(kmh: number, reduire: boolean): number {
  const [decalage, setDecalage] = useState(0);
  useEffect(() => {
    if (kmh <= 0 || reduire) return;
    const id = setInterval(() => setDecalage((x) => (x + kmh * 0.35) % 1000), 100);
    return () => clearInterval(id);
  }, [kmh, reduire]);
  return decalage;
}

function Ciel({ s, t }: { s: Scene; t: (typeof TEINTES)[Moment] }) {
  const etoiles = [
    [40, 60], [120, 30], [190, 90], [260, 40], [340, 80], [370, 20], [80, 150], [300, 150], [220, 200], [30, 230],
  ];
  return (
    <G>
      <Rect x={-W} y={-H} width={3 * W} height={H + HORIZON + 40} fill="url(#ciel)" />
      {s.moment === "nuit" && etoiles.map(([x, y], i) => <Circle key={i} cx={x} cy={y} r={i % 3 ? 1.2 : 1.8} fill="#EAF6F4" opacity={s.pluie ? 0.2 : 0.8} />)}
      {!s.pluie && !s.neige && (
        <Circle
          cx={{ aube: 80, jour: 300, crepuscule: 320, nuit: 310 }[s.moment]}
          cy={{ aube: HORIZON - 30, jour: 90, crepuscule: HORIZON - 40, nuit: 80 }[s.moment]}
          r={s.moment === "nuit" ? 16 : 26}
          fill={t.astre}
          opacity={0.95}
        />
      )}
      {(s.pluie || s.neige) && <Rect x={-W} y={-H} width={3 * W} height={H + HORIZON + 40} fill="#3A4A52" opacity={0.45} />}
    </G>
  );
}

function Plans({ s, t }: { s: Scene; t: (typeof TEINTES)[Moment] }) {
  const montagne = s.terrain === "montee" || s.col !== null;
  return (
    <G>
      {/* Plan 1 : lointain, le plus clair. Montagnes en montée, collines sinon. */}
      {montagne ? (
        <Polygon points={`0,${HORIZON} 40,190 90,240 150,130 210,210 270,110 330,200 370,160 400,210 400,${HORIZON}`} fill={t.plans[0]} />
      ) : (
        <Path d={`M0 ${HORIZON} Q 70 ${HORIZON - 40} 140 ${HORIZON - 15} T 280 ${HORIZON - 25} T 400 ${HORIZON - 10} V ${HORIZON} Z`} fill={t.plans[0]} />
      )}
      {/* Plan 2 */}
      <Path d={`M0 ${HORIZON + 10} Q 100 ${HORIZON - (montagne ? 60 : 20)} 200 ${HORIZON} T 400 ${HORIZON - 5} V ${HORIZON + 40} H 0 Z`} fill={t.plans[1]} />
      {/* Plan 3 : sol, champs en bandes sur le plat. */}
      <Rect x={-W} y={HORIZON + 20} width={3 * W} height={H - HORIZON} fill={t.plans[2]} />
      {!montagne &&
        [0, 1, 2, 3].map((i) => (
          <Path key={i} d={`M-400 ${HORIZON + 40 + i * 45} L 800 ${HORIZON + 30 + i * 52}`} stroke={t.plans[3]} strokeWidth={14 + i * 6} opacity={0.5} />
        ))}
      {montagne &&
        [60, 340, 30, 370].map((x, i) => (
          <Polygon key={i} points={`${x},${HORIZON + 70 + i * 40} ${x - 14},${HORIZON + 110 + i * 40} ${x + 14},${HORIZON + 110 + i * 40}`} fill={t.plans[3]} />
        ))}
    </G>
  );
}

function Route({ s, t, decalage }: { s: Scene; t: (typeof TEINTES)[Moment]; decalage: number }) {
  // Lacets vers le col au loin, en montée.
  const lacets =
    s.terrain === "montee"
      ? `M200 ${HORIZON + 20} C 260 ${HORIZON + 10} 250 ${HORIZON - 12} 205 ${HORIZON - 16} S 150 ${HORIZON - 38} 200 ${HORIZON - 46} S 235 ${HORIZON - 66} 205 ${HORIZON - 74} S 185 ${HORIZON - 92} 200 ${HORIZON - 100}`
      : null;
  // Tirets de la ligne centrale : leur position avance avec le décalage, plus espacés près de nous (perspective).
  const tirets = [0, 1, 2, 3, 4, 5].map((i) => {
    const f = ((i * 170 + decalage) % 1000) / 1000;
    const y = HORIZON + 20 + f * f * (H - HORIZON - 20);
    return { y, l: 4 + f * 26, w: 1 + f * 4 };
  });
  return (
    <G>
      {lacets && <Path d={lacets} stroke={t.route} strokeWidth={5} fill="none" strokeLinejoin="round" opacity={0.9} />}
      <Polygon points={`192,${HORIZON + 20} 208,${HORIZON + 20} 300,${H} 100,${H}`} fill={t.route} />
      {tirets.map((d, i) => (
        <Line key={i} x1={200} y1={d.y} x2={200} y2={d.y + d.l} stroke="#D8DEE0" strokeWidth={d.w} opacity={0.8} />
      ))}
    </G>
  );
}

function PanneauCol({ col }: { col: NonNullable<Scene["col"]> }) {
  // Largeur selon le nom (Barlow Condensed : environ 0,5 em par capitale), bornée au bord droit de la scène.
  const largeur = Math.min(150, Math.max(96, col.nom.length * 7.4 + 20));
  return (
    <G x={W - largeur - 12} y={HORIZON + 40}>
      <Line x1={largeur / 2} y1={40} x2={largeur / 2} y2={120} stroke="#5A4A3A" strokeWidth={4} />
      <Rect x={0} y={0} width={largeur} height={46} rx={4} fill="#F2EFE6" />
      <SvgText x={largeur / 2} y={20} fill="#1C2A2F" fontFamily={F.titre} fontSize={col.nom.length > 18 ? 11 : 14} textAnchor="middle">
        {col.nom.toUpperCase()}
      </SvgText>
      <SvgText x={largeur / 2} y={38} fill="#1C2A2F" fontFamily={F.titre} fontSize={12} textAnchor="middle">
        ALT. {col.altitude} m
      </SvgText>
    </G>
  );
}

function Meteo({ s, decalage }: { s: Scene; decalage: number }) {
  const gouttes = Array.from({ length: 36 }, (_, i) => [(i * 53) % W, ((i * 97 + decalage * 2) % H) as number]);
  return (
    <G>
      {s.pluie && gouttes.map(([x, y], i) => <Line key={i} x1={x} y1={y} x2={x - 6} y2={y + 18} stroke="#C9DCE2" strokeWidth={1.5} opacity={0.6} />)}
      {s.neige && gouttes.map(([x, y], i) => <Circle key={i} cx={x} cy={y} r={2.2} fill="#F4F8F9" opacity={0.85} />)}
      {/* Vent : herbes couchées au bord de la route (vers le coureur s'il est de face) et traînées dans l'air. */}
      {s.vent &&
        [70, 110, 290, 330].map((x, i) => {
          const sens = s.vent === "face" ? 1 : s.vent === "dos" ? -1 : i % 2 ? 1 : -1;
          return <Path key={i} d={`M${x} ${H - 120} q ${8 * sens} -18 ${18 * sens} -26`} stroke="#9DC08B" strokeWidth={3} fill="none" strokeLinecap="round" />;
        })}
      {s.vent &&
        [0, 1, 2].map((i) => (
          <Line key={i} x1={40 + i * 120} y1={HORIZON + 40 + i * 30} x2={110 + i * 120} y2={HORIZON + 36 + i * 30} stroke="#EAF6F4" strokeWidth={2} opacity={0.35} strokeLinecap="round" />
        ))}
    </G>
  );
}

/** Coureur vu de dos, au bas de la scène. Contour turquoise : c'est lui, et lui seul. */
function CoureurDeDos({ maillot, casque, image }: { maillot: string; casque: string; image: 0 | 1 }) {
  const g = image ? 6 : -6;
  return (
    <G x={200} y={520}>
      {/* Roue arrière, vue de dos : une ellipse fine. */}
      <Ellipse cx={0} cy={80} rx={7} ry={46} fill="#0A2126" />
      <Ellipse cx={0} cy={80} rx={3} ry={40} fill="#2E3A3F" />
      {/* Jambes : un genou monte pendant que l'autre descend. */}
      <Path d={`M-10 20 L -16 ${50 + g} L -8 ${86 + g}`} stroke={C.turquoise} strokeWidth={13} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <Path d={`M10 20 L 16 ${50 - g} L 8 ${86 - g}`} stroke={C.turquoise} strokeWidth={13} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <Path d={`M-10 20 L -16 ${50 + g} L -8 ${86 + g}`} stroke="#0A2126" strokeWidth={9} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <Path d={`M10 20 L 16 ${50 - g} L 8 ${86 - g}`} stroke="#0A2126" strokeWidth={9} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      {/* Bras vers le guidon. */}
      <Path d="M-26 -36 L -36 0" stroke={C.turquoise} strokeWidth={11} strokeLinecap="round" />
      <Path d="M26 -36 L 36 0" stroke={C.turquoise} strokeWidth={11} strokeLinecap="round" />
      <Path d="M-26 -36 L -36 0" stroke={maillot} strokeWidth={7} strokeLinecap="round" />
      <Path d="M26 -36 L 36 0" stroke={maillot} strokeWidth={7} strokeLinecap="round" />
      {/* Dos au maillot, penché sur le vélo. */}
      <Path d="M-30 -40 Q 0 -54 30 -40 L 22 24 Q 0 30 -22 24 Z" fill={maillot} stroke={C.turquoise} strokeWidth={3} strokeLinejoin="round" />
      {/* Casque. */}
      <Ellipse cx={0} cy={-58} rx={17} ry={14} fill={casque} stroke={C.turquoise} strokeWidth={3} />
    </G>
  );
}

function TenteDeNuit({ maillot }: { maillot: string }) {
  return (
    <G x={200} y={HORIZON + 210}>
      <Polygon points="-90,90 0,-50 90,90" fill="#2C4A52" stroke={C.turquoise} strokeWidth={3} strokeLinejoin="round" />
      <Polygon points="-22,90 0,20 22,90" fill="#0A1A1E" />
      {/* Le vélo couché à côté, la couleur du maillot posée dessus. */}
      <Line x1={110} y1={88} x2={170} y2={88} stroke="#0A2126" strokeWidth={4} />
      <Circle cx={112} cy={80} r={14} stroke="#0A2126" strokeWidth={4} fill="none" />
      <Circle cx={168} cy={80} r={14} stroke="#0A2126" strokeWidth={4} fill="none" />
      <Rect x={126} y={70} width={28} height={8} rx={3} fill={maillot} />
    </G>
  );
}

/**
 * `hautMasque` / `basMasque` : hauteurs (pt) couvertes par la bande du haut et le panneau du bas. La scène tient
 * entre les deux, calée par le bas (route et coureur juste au-dessus du panneau) ; au-delà, ciel et sol continuent.
 */
export function VueCoureur({
  s,
  maillot,
  casque,
  reduireAnimations,
  hautMasque,
  basMasque,
}: {
  s: Scene;
  maillot: string;
  casque: string;
  reduireAnimations: boolean;
  hautMasque: number;
  basMasque: number;
}) {
  const decalage = useDefilement(s.defilementKmh, reduireAnimations);
  const [zone, setZone] = useState({ w: 0, h: 0 });
  const vb = cadrageScene(zone.w, zone.h);
  const image: 0 | 1 = s.defilementKmh > 0 && !reduireAnimations && Math.floor(decalage / 40) % 2 ? 1 : 0;
  const t = TEINTES[s.moment];
  const description = [
    s.tente ? "Ton coureur dort sous sa tente" : "Ton coureur, de dos",
    { plat: "sur le plat", vallonne: "sur une route vallonnée", montee: "dans une montée", descente: "dans une descente" }[s.terrain],
    s.col ? `vers le ${s.col.nom}, ${s.col.altitude} m` : null,
    { aube: "à l'aube", jour: "en plein jour", crepuscule: "au crépuscule", nuit: "la nuit" }[s.moment],
    s.pluie ? "sous la pluie" : s.neige ? "sous la neige" : null,
    s.vent === "face" ? "vent de face" : s.vent === "dos" ? "vent dans le dos" : null,
  ]
    .filter(Boolean)
    .join(", ");
  return (
    <View style={[styles.plein, { backgroundColor: t.plans[2] }]} accessible accessibilityRole="image" accessibilityLabel={description}>
      <View style={[styles.ciel, { height: hautMasque, backgroundColor: t.ciel[0] }]} />
      <View
        style={[styles.cadre, { top: hautMasque, bottom: basMasque }]}
        onLayout={(e) => setZone({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
      >
      <Svg width="100%" height="100%" viewBox={`${vb.x} ${vb.y} ${vb.largeur} ${vb.hauteur}`} preserveAspectRatio="xMidYMax meet">
        <Defs>
          <LinearGradient id="ciel" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={t.ciel[0]} />
            <Stop offset="1" stopColor={t.ciel[1]} />
          </LinearGradient>
        </Defs>
        <Ciel s={s} t={t} />
        <Plans s={s} t={t} />
        {!s.tente && <Route s={s} t={t} decalage={decalage} />}
        {s.col && !s.tente && <PanneauCol col={s.col} />}
        {s.tente ? <TenteDeNuit maillot={maillot} /> : <CoureurDeDos maillot={maillot} casque={casque} image={image} />}
        <Meteo s={s} decalage={decalage} />
      </Svg>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  plein: { flex: 1, backgroundColor: C.nuit },
  cadre: { position: "absolute", left: 0, right: 0 },
  ciel: { position: "absolute", top: 0, left: 0, right: 0 },
});
