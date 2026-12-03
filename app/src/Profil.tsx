// Profil d'altitude de l'étape, dessiné depuis les points du serveur (altitude, distance cumulée).
import { Text, View } from "react-native";
import Svg, { Line, Path, Text as SvgText } from "react-native-svg";
import type { ColEtape, PointTrace } from "./api";

const H = 110;
const W = 320;

export function Profil({ points, cols }: { points: PointTrace[]; cols: ColEtape[] }) {
  if (points.length < 2) return null;
  const dMax = points[points.length - 1][3] || 1;
  const alts = points.map((q) => q[2]);
  const aMin = Math.min(...alts);
  const aMax = Math.max(...alts, aMin + 50);
  const x = (d: number) => (d / dMax) * W;
  const y = (a: number) => H - 14 - ((a - aMin) / (aMax - aMin)) * (H - 28);
  const ligne = points.map((q, i) => `${i ? "L" : "M"}${x(q[3]).toFixed(1)},${y(q[2]).toFixed(1)}`).join(" ");
  const aire = `${ligne} L${W},${H} L0,${H} Z`;
  return (
    <View accessibilityLabel={`Profil d'altitude de ${Math.round(aMin)} à ${Math.round(aMax)} m`}>
      <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
        <Path d={aire} fill="#f08c00" fillOpacity={0.18} />
        <Path d={ligne} stroke="#f08c00" strokeWidth={1.5} fill="none" />
        {cols.map((c) => (
          <Line key={c.id} x1={x(c.sommetM)} x2={x(c.sommetM)} y1={y(c.altitude)} y2={H} stroke="#1f2328" strokeWidth={0.8} strokeDasharray="2,2" />
        ))}
        {cols.map((c) => (
          <SvgText key={`t${c.id}`} x={x(c.sommetM)} y={Math.max(10, y(c.altitude) - 3)} fontSize={9} textAnchor="middle" fill="#1f2328">
            {c.categorie}
          </SvgText>
        ))}
      </Svg>
      <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
        <Text style={{ fontSize: 11, color: "#59636e" }}>{Math.round(aMin)} m</Text>
        <Text style={{ fontSize: 11, color: "#59636e" }}>max {Math.round(aMax)} m</Text>
      </View>
    </View>
  );
}
