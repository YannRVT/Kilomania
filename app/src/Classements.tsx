// Volet Classements du Profil : la ligue, puis amis, pays, monde en km ou en D+, semaine en cours ou précédente.
// L'app affiche ce que le serveur calcule.
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { api, type VueClassement } from "./api";
import { EcranLigue } from "./Ligue";

type Portee = VueClassement["portee"];
type Mesure = VueClassement["mesure"];

const valeur = (m: Mesure, v: number) => (m === "km" ? `${v.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} km` : `${v.toLocaleString("fr-FR")} m`);

export function EcranClassements() {
  const [onglet, setOnglet] = useState<"ligue" | Portee>("ligue");
  return (
    <View style={styles.plein}>
      <View style={styles.entete}>
        <Choix options={[["ligue", "Ligue"], ["amis", "Amis"], ["pays", "Pays"], ["monde", "Monde"]]} valeur={onglet} onChoix={setOnglet} />
      </View>
      {onglet === "ligue" ? <EcranLigue /> : <Classement portee={onglet} />}
    </View>
  );
}

function Classement({ portee }: { portee: Portee }) {
  const [mesure, setMesure] = useState<Mesure>("km");
  const [precedente, setPrecedente] = useState(false);
  const [v, setV] = useState<VueClassement | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [charge, setCharge] = useState(false);

  const charger = useCallback(async () => {
    setErreur(null);
    setCharge(true);
    try {
      setV(await api.classement(portee, mesure, precedente));
    } catch (e) {
      setErreur(e instanceof Error ? e.message : String(e));
    } finally {
      setCharge(false);
    }
  }, [portee, mesure, precedente]);
  useEffect(() => void charger(), [charger]);

  const aJour = v && v.portee === portee && v.mesure === mesure && v.semaine.courante === !precedente;
  return (
    <ScrollView style={styles.plein} contentContainerStyle={styles.page} refreshControl={<RefreshControl refreshing={charge && !!v} onRefresh={() => void charger()} />}>
      <View style={styles.rangee}>
        <Choix options={[["km", "Km"], ["dplus", "D+"]]} valeur={mesure} onChoix={setMesure} />
        <Choix options={[["courante", "Cette semaine"], ["precedente", "Semaine dernière"]]} valeur={precedente ? "precedente" : "courante"} onChoix={(x) => setPrecedente(x === "precedente")} />
      </View>

      {erreur && <Text style={styles.erreur}>{erreur}</Text>}
      {!aJour && !erreur && <ActivityIndicator style={{ marginTop: 24 }} />}
      {aJour && (
        <>
          {v.exclu ? (
            <View style={styles.carte}>
              <Text style={styles.texte}>Ton compte jeune n'apparaît pas dans les classements pays et monde. Tu restes classé avec tes amis.</Text>
            </View>
          ) : (
            v.portee !== "amis" && (
              <View style={styles.carte}>
                <Text style={styles.texte}>
                  {v.moi ? `Tu es ${v.moi.rang}e sur ${v.total} · ${valeur(v.mesure, v.moi.valeur)}` : "Roule cette semaine pour entrer au classement."}
                </Text>
                <Text style={styles.petit}>Le top 100 mondial en fin de semaine gagne le badge « Top 100 mondial ».</Text>
              </View>
            )
          )}
          {v.portee === "amis" && v.lignes.length <= 1 && (
            <Text style={styles.petit}>Ajoute des amis (volet Amis) pour te mesurer à eux chaque semaine.</Text>
          )}
          <View style={styles.carte}>
            {v.lignes.length === 0 && <Text style={styles.petit}>Personne n'a encore roulé cette semaine.</Text>}
            {v.lignes.map((l) => (
              <View key={`${l.rang}-${l.pseudo}`} style={[styles.ligne, l.moi && styles.moi]} accessibilityLabel={`${l.rang}e, ${l.moi ? "toi" : l.pseudo}, ${valeur(v.mesure, l.valeur)}`}>
                <Text style={styles.rang}>{l.rang}</Text>
                <Text style={[styles.pseudo, l.moi && { fontWeight: "800" }]} numberOfLines={1}>
                  {l.moi ? `${l.pseudo} (toi)` : l.pseudo}
                </Text>
                <Text style={styles.valeur}>{valeur(v.mesure, l.valeur)}</Text>
              </View>
            ))}
          </View>
        </>
      )}
    </ScrollView>
  );
}

function Choix<T extends string>({ options, valeur, onChoix }: { options: [T, string][]; valeur: T; onChoix: (v: T) => void }) {
  return (
    <View style={styles.choix}>
      {options.map(([v, nom]) => (
        <Pressable key={v} accessibilityRole="button" accessibilityState={{ selected: v === valeur }} onPress={() => onChoix(v)} style={[styles.option, v === valeur && styles.optionActive]}>
          <Text style={[styles.optionTexte, v === valeur && styles.optionTexteActif]}>{nom}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  plein: { flex: 1, backgroundColor: "#f6f8fa" },
  page: { padding: 16, paddingTop: 4, gap: 12 },
  entete: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 8 },
  rangee: { flexDirection: "row", gap: 8 },
  carte: { backgroundColor: "#fff", borderRadius: 14, padding: 14, gap: 4 },
  texte: { fontSize: 15, color: "#1f2328" },
  petit: { fontSize: 13, color: "#59636e" },
  erreur: { fontSize: 14, color: "#d1242f" },
  choix: { flexDirection: "row", backgroundColor: "#eaeef2", borderRadius: 10, padding: 3, flexGrow: 1 },
  option: { flex: 1, paddingVertical: 7, paddingHorizontal: 6, borderRadius: 8, alignItems: "center" },
  optionActive: { backgroundColor: "#fff" },
  optionTexte: { fontSize: 13, fontWeight: "600", color: "#59636e" },
  optionTexteActif: { color: "#1f2328" },
  ligne: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8, paddingHorizontal: 6, borderRadius: 8 },
  moi: { backgroundColor: "#fff8c5" },
  rang: { width: 30, fontSize: 15, fontWeight: "700", color: "#59636e", textAlign: "right" },
  pseudo: { flex: 1, fontSize: 15, color: "#1f2328" },
  valeur: { fontSize: 15, fontWeight: "700", color: "#1f2328" },
});
