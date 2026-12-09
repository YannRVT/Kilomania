// Garage (phase 21) : emplacements d'équipement, niveau de déblocage, achat en pignons et bonus
// restant avant le plafond. Le serveur calcule tout ; l'app affiche et envoie l'intention d'achat.
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { EcranBoutique, PignonsManquants } from "./Boutique";
import { SectionCosmetiques } from "./Cosmetiques";
import { api, ErreurServeur, type VueGarage, type VueObjet } from "./api";

type Bonus = VueGarage["bonus"]["conso"];
const fr = (x: number) => x.toLocaleString("fr-FR");

/** Les plafonds que l'emplacement fait monter (l'éclairage n'en touche aucun). */
function plafondsConcernes(o: VueObjet, b: VueGarage["bonus"]): [string, Bonus][] {
  switch (o.emplacement) {
    case "velo":
      return [["Vitesse sur le plat", b.vitessePlat], ["Vitesse en montée", b.vitesseMontee]];
    case "roues":
      return [["Vitesse sur le plat", b.vitessePlat]];
    case "chaussures":
      return [["Vitesse en montée", b.vitesseMontee]];
    case "casque":
    case "bidon":
      return [["Consommation", b.conso]];
    case "eclairage":
      return [];
  }
}

function LigneBonus({ titre, b, signe }: { titre: string; b: Bonus; signe: "+" | "−" }) {
  return (
    <Text style={styles.aide}>
      {titre} : {signe}
      {fr(b.pct)} % sur {signe}
      {fr(b.plafondPct)} % · {b.restantPct > 0 ? `reste ${fr(b.restantPct)} %` : "plafond atteint"}
    </Text>
  );
}

export function EcranGarage() {
  const [g, setG] = useState<VueGarage | null>(null);
  const [ouvert, setOuvert] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [manque, setManque] = useState<number | null>(null);
  const [boutique, setBoutique] = useState(false);
  const [occupe, setOccupe] = useState(false);

  const charger = useCallback(() => api.garage().then(setG, (e) => setErreur(e instanceof Error ? e.message : String(e))), []);
  useEffect(() => void charger(), [charger]);

  async function acheter(o: VueObjet) {
    setErreur(null);
    setManque(null);
    setOccupe(true);
    try {
      await api.acheterEquipement(o.emplacement);
      await charger();
    } catch (e) {
      if (e instanceof ErreurServeur && e.manque) setManque(e.manque);
      else setErreur(e instanceof Error ? e.message : String(e));
    } finally {
      setOccupe(false);
    }
  }

  if (boutique) return <EcranBoutique onFermer={() => (setBoutique(false), setManque(null))} onCredit={() => void charger()} />;
  if (!g) return erreur ? <Text style={[styles.erreur, styles.page]}>{erreur}</Text> : <ActivityIndicator style={{ marginTop: 32 }} />;

  return (
    <ScrollView contentContainerStyle={styles.page}>
      <View style={styles.entete}>
        <Text style={styles.titre}>Garage</Text>
        <Text style={styles.solde}>{fr(g.pignons)} pignons</Text>
      </View>
      <View style={styles.carte}>
        <Text style={styles.sousTitre}>Bonus d'équipement</Text>
        <LigneBonus titre="Vitesse sur le plat" b={g.bonus.vitessePlat} signe="+" />
        <LigneBonus titre="Vitesse en montée" b={g.bonus.vitesseMontee} signe="+" />
        <LigneBonus titre="Consommation" b={g.bonus.conso} signe="−" />
      </View>
      {erreur && <Text style={styles.erreur}>{erreur}</Text>}
      {manque !== null && <PignonsManquants manque={manque} onPacks={() => setBoutique(true)} />}
      {g.objets.map((o) => {
        const deplie = ouvert === o.emplacement;
        return (
          <View key={o.emplacement} style={[styles.carte, o.verrouille && styles.verrouille]}>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: deplie, disabled: o.verrouille }}
              onPress={() => setOuvert(deplie ? null : o.emplacement)}
              style={styles.ligne}
            >
              <Text style={styles.nom}>{o.nom}</Text>
              <Text style={styles.etat}>
                {o.verrouille ? `🔒 Niveau ${o.niveauRequis}` : o.niveau === 0 ? "Vide" : `Niveau ${o.niveau}/${o.niveauMax}`}
              </Text>
            </Pressable>
            {deplie && (
              <View style={styles.detail}>
                {o.verrouille && <Text style={styles.aide}>Se débloque quand ton coureur atteint le niveau {o.niveauRequis}.</Text>}
                <Text style={styles.aide}>Apporte : {o.effet ?? "rien pour l'instant"}</Text>
                {o.effetSuivant && (
                  <Text style={styles.aide}>
                    Niveau {o.niveau + 1} : {o.effetSuivant}
                  </Text>
                )}
                {plafondsConcernes(o, g.bonus).map(([titre, b]) => (
                  <LigneBonus key={titre} titre={titre} b={b} signe={titre === "Consommation" ? "−" : "+"} />
                ))}
                {o.prixSuivant === null ? (
                  <Text style={styles.ok}>Niveau maximum atteint.</Text>
                ) : (
                  !o.verrouille && (
                    <Pressable accessibilityRole="button" disabled={occupe} onPress={() => void acheter(o)} style={[styles.acheter, occupe && { opacity: 0.5 }]}>
                      <Text style={styles.acheterTexte}>
                        {o.niveau === 0 ? "Équiper" : `Passer au niveau ${o.niveau + 1}`} · {fr(o.prixSuivant)} pignons
                      </Text>
                    </Pressable>
                  )
                )}
              </View>
            )}
          </View>
        );
      })}
      <SectionCosmetiques onSolde={() => void charger()} onManque={setManque} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { padding: 16, gap: 12 },
  entete: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between" },
  titre: { fontSize: 26, fontWeight: "800", color: "#1f2328" },
  sousTitre: { fontSize: 15, fontWeight: "700", color: "#1f2328" },
  solde: { fontSize: 16, fontWeight: "700", color: "#9a6700" },
  carte: { backgroundColor: "#fff", borderRadius: 12, padding: 12, gap: 6 },
  verrouille: { opacity: 0.6 },
  ligne: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  nom: { fontSize: 16, fontWeight: "700", color: "#1f2328" },
  etat: { fontSize: 14, color: "#59636e" },
  detail: { gap: 6, paddingTop: 4 },
  aide: { fontSize: 13, color: "#59636e" },
  erreur: { fontSize: 14, color: "#d1242f" },
  ok: { fontSize: 14, color: "#1a7f37" },
  acheter: { backgroundColor: "#d1242f", borderRadius: 10, paddingVertical: 10, paddingHorizontal: 14, alignItems: "center" },
  acheterTexte: { color: "#fff", fontWeight: "700", fontSize: 14 },
});
