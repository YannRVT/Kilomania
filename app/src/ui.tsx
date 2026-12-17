// Briques du système de design (docs/DESIGN.md) : boutons, liens, barre d'onglets, feuille, jauges.
import { Bike, Map as IconeCarte, Trophy, User, X } from "lucide-react-native";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { C, couleurEnergie, couleurEstomac, F, R, T } from "./theme";

export type Onglet = "carte" | "classements" | "garage" | "profil";

/** Bouton d'action : principal (pilule turquoise) ou secondaire (pilule relevée). */
export function Bouton({ titre, onPress, desactive, secondaire, icone }: { titre: string; onPress: () => void; desactive?: boolean; secondaire?: boolean; icone?: ReactNode }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!desactive }}
      disabled={desactive}
      onPress={onPress}
      style={({ pressed }) => [
        styles.bouton,
        secondaire ? styles.secondaire : { backgroundColor: pressed ? C.turquoisePresse : C.turquoise },
        secondaire && pressed && { backgroundColor: C.panneauPlein },
        desactive && { opacity: 0.4 },
      ]}
    >
      {icone}
      <Text style={[styles.boutonTexte, { color: secondaire ? C.texte : C.surTurquoise }]}>{titre}</Text>
    </Pressable>
  );
}

export function Lien({ titre, onPress }: { titre: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} hitSlop={10}>
      <Text style={styles.lien}>{titre}</Text>
    </Pressable>
  );
}

const ONGLETS: { o: Onglet; titre: string; Icone: typeof Bike }[] = [
  { o: "carte", titre: "Carte", Icone: IconeCarte },
  { o: "classements", titre: "Classements", Icone: Trophy },
  { o: "garage", titre: "Garage", Icone: Bike },
  { o: "profil", titre: "Profil", Icone: User },
];

export function BarreOnglets({ actif, onChange }: { actif: Onglet; onChange: (o: Onglet) => void }) {
  return (
    <SafeAreaView edges={["bottom"]} accessibilityRole="tablist" style={styles.onglets}>
      {ONGLETS.map(({ o, titre, Icone }) => {
        const couleur = actif === o ? C.turquoise : C.texte3;
        return (
          <Pressable key={o} accessibilityRole="tab" accessibilityLabel={titre} accessibilityState={{ selected: actif === o }} onPress={() => onChange(o)} style={styles.onglet}>
            <Icone size={22} strokeWidth={2} color={couleur} />
            <Text numberOfLines={1} style={[styles.ongletTexte, { color: couleur }]}>
              {titre}
            </Text>
          </Pressable>
        );
      })}
    </SafeAreaView>
  );
}

/**
 * Feuille ouverte depuis le panneau de la carte (Ravito, Nuit) : la carte reste derrière.
 * Le contenu garde son fond clair jusqu'au rhabillage des écrans (phase 31).
 */
export function Feuille({ titre, onFermer, children }: { titre: string; onFermer: () => void; children: ReactNode }) {
  return (
    <View style={styles.voile}>
      <Pressable accessibilityLabel="Fermer" style={{ flex: 1 }} onPress={onFermer} />
      <SafeAreaView edges={["bottom"]} style={styles.feuille}>
        <View style={styles.feuilleTete}>
          <Text style={styles.feuilleTitre}>{titre}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel={`Fermer ${titre}`} onPress={onFermer} hitSlop={12}>
            <X size={24} color={C.texte} />
          </Pressable>
        </View>
        <View style={styles.feuilleCorps}>{children}</View>
      </SafeAreaView>
    </View>
  );
}

function Barre({ libelle, f, couleur, texte }: { libelle: string; f: number; couleur: string; texte: string }) {
  return (
    <View style={styles.jauge} accessibilityLabel={`${libelle} ${texte}`}>
      <View style={styles.jaugeTete}>
        <Text style={styles.jaugeLibelle}>{libelle}</Text>
        <Text style={[styles.jaugeValeur, { color: couleur }]}>{texte}</Text>
      </View>
      <View style={styles.jaugeFond}>
        <View style={[styles.jaugePlein, { width: `${Math.max(0, Math.min(1, f)) * 100}%`, backgroundColor: couleur }]} />
      </View>
    </View>
  );
}

/** Énergie et estomac côte à côte ; couleurs selon les règles de theme.ts. */
export function Jauges({ energie, estomac, capacite, statut }: { energie: number; estomac: number; capacite: number; statut: string }) {
  return (
    <View style={styles.jauges}>
      <Barre libelle={statut === "fringale" ? "Énergie · fringale" : "Énergie"} f={energie / 100} couleur={couleurEnergie(energie, statut)} texte={`${Math.floor(energie)} %`} />
      <Barre libelle="Estomac" f={estomac / capacite} couleur={couleurEstomac(estomac, capacite)} texte={`${Math.round(estomac)} / ${capacite}`} />
    </View>
  );
}

const styles = StyleSheet.create({
  bouton: { flexDirection: "row", gap: 6, alignItems: "center", justifyContent: "center", borderRadius: R.pilule, paddingVertical: 12, paddingHorizontal: 18, minHeight: 44 },
  secondaire: { backgroundColor: C.releve, borderWidth: 1, borderColor: C.lisere },
  boutonTexte: { fontSize: T.texte, fontFamily: F.texteFort },
  lien: { fontSize: T.texte, fontFamily: F.texteFort, color: C.turquoise },
  onglets: { flexDirection: "row", backgroundColor: C.abysse, borderTopWidth: StyleSheet.hairlineWidth, borderColor: C.lisere },
  onglet: { flex: 1, alignItems: "center", paddingTop: 8, paddingBottom: 4, gap: 2 },
  ongletTexte: { fontSize: T.onglet, fontFamily: F.texteFort },
  voile: { ...StyleSheet.absoluteFill, backgroundColor: "rgba(10,33,38,0.5)" },
  feuille: { height: "80%", backgroundColor: C.nuit, borderTopLeftRadius: R.lg, borderTopRightRadius: R.lg, overflow: "hidden" },
  feuilleTete: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 16, paddingVertical: 12 },
  feuilleTitre: { fontSize: T.ecran, fontFamily: F.titre, color: C.texte },
  feuilleCorps: { flex: 1, backgroundColor: "#fff" },
  jauges: { flexDirection: "row", gap: 16 },
  jauge: { flex: 1, gap: 4 },
  jaugeTete: { flexDirection: "row", justifyContent: "space-between" },
  jaugeLibelle: { fontSize: T.aide, fontFamily: F.texte, color: C.texte2 },
  jaugeValeur: { fontSize: T.aide, fontFamily: F.texteFort, fontVariant: ["tabular-nums"] },
  jaugeFond: { height: 6, borderRadius: 3, backgroundColor: C.lisere, overflow: "hidden" },
  jaugePlein: { height: 6, borderRadius: 3 },
});
