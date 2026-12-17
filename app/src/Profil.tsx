// Profil d'altitude de l'étape, dessiné depuis les points du serveur (altitude, distance cumulée).
// Avec `parcouruM`, la partie faite est en turquoise et un point marque le coureur.
import { Text, View } from "react-native";
import Svg, { Circle, Defs, Line, Path, Text as SvgText, ClipPath, Rect } from "react-native-svg";
import type { ColEtape, PointTrace } from "./api";
import { C, F } from "./theme";

const H = 96;
const W = 320;

export function Profil({ points, cols, parcouruM }: { points: PointTrace[]; cols: ColEtape[]; parcouruM?: number }) {
  if (points.length < 2) return null;
  const dMax = points[points.length - 1][3] || 1;
  const alts = points.map((q) => q[2]);
  const aMin = Math.min(...alts);
  const aMax = Math.max(...alts, aMin + 50);
  const x = (d: number) => (d / dMax) * W;
  const y = (a: number) => H - 12 - ((a - aMin) / (aMax - aMin)) * (H - 26);
  const ligne = points.map((q, i) => `${i ? "L" : "M"}${x(q[3]).toFixed(1)},${y(q[2]).toFixed(1)}`).join(" ");
  const aire = `${ligne} L${W},${H} L0,${H} Z`;
  const fait = parcouruM === undefined ? null : Math.max(0, Math.min(dMax, parcouruM));
  const ici = fait === null ? null : altitudeA(points, fait);
  return (
    <View accessibilityLabel={`Profil d'altitude de ${Math.round(aMin)} à ${Math.round(aMax)} m`}>
      <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
        <Defs>
          <ClipPath id="fait">
            <Rect x={0} y={0} width={fait === null ? 0 : x(fait)} height={H} />
          </ClipPath>
        </Defs>
        <Path d={aire} fill={C.texte3} fillOpacity={0.18} />
        <Path d={ligne} stroke={C.texte3} strokeWidth={1.5} fill="none" />
        {fait !== null && (
          <>
            <Path d={aire} fill={C.turquoise} fillOpacity={0.22} clipPath="url(#fait)" />
            <Path d={ligne} stroke={C.turquoise} strokeWidth={2} fill="none" clipPath="url(#fait)" />
          </>
        )}
        {cols.map((c) => (
          <Line key={c.id} x1={x(c.sommetM)} x2={x(c.sommetM)} y1={y(c.altitude)} y2={H} stroke={C.texte2} strokeWidth={0.8} strokeDasharray="2,2" />
        ))}
        {cols.map((c) => (
          <SvgText key={`t${c.id}`} x={x(c.sommetM)} y={Math.max(10, y(c.altitude) - 3)} fontSize={9} textAnchor="middle" fill={C.texte2}>
            {c.categorie}
          </SvgText>
        ))}
        {fait !== null && ici !== null && <Circle cx={x(fait)} cy={y(ici)} r={4} fill={C.turquoise} stroke={C.nuit} strokeWidth={1.5} />}
      </Svg>
      <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
        <Text style={{ fontSize: 11, fontFamily: F.texte, color: C.texte3 }}>{Math.round(aMin)} m</Text>
        <Text style={{ fontSize: 11, fontFamily: F.texte, color: C.texte3 }}>max {Math.round(aMax)} m</Text>
      </View>
    </View>
  );
}

/** Altitude interpolée à `d` mètres du départ. */
function altitudeA(points: PointTrace[], d: number): number {
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]];
    if (d <= b[3]) return a[2] + ((b[2] - a[2]) * (d - a[3])) / Math.max(1e-9, b[3] - a[3]);
  }
  return points[points.length - 1][2];
}
