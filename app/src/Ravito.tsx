// Feuille Ravito (achat en pignons), ouverte depuis le panneau de la carte.
// Prix et effets viennent du serveur (vue.ravito) : l'app n'en garde aucune copie.
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Jauges } from "./ui";
import { EcranBoutique, PignonsManquants } from "./Boutique";
import { api, ErreurServeur, type Aliment, type VueEtat } from "./api";
import type { Instant } from "./trace";

export function EcranRavito({ vue, jauges, onVue }: { vue: VueEtat; jauges: Instant; onVue: (v: VueEtat) => void }) {
  const [erreur, setErreur] = useState<string | null>(null);
  const [manque, setManque] = useState<number | null>(null);
  const [boutique, setBoutique] = useState(false);
  const [occupe, setOccupe] = useState(false);
  const r = vue.ravito;

  async function acheter(aliment: Aliment | "auto24h" | "auto30j") {
    setErreur(null);
    setManque(null);
    try {
      setOccupe(true);
      onVue(await (aliment === "auto24h" ? api.acheterRavitoAuto("24h") : aliment === "auto30j" ? api.acheterRavitoAuto("30j") : api.acheter(aliment, 1)));
    } catch (e) {
      if (e instanceof ErreurServeur && e.manque) setManque(e.manque);
      else setErreur(e instanceof Error ? e.message : String(e));
    } finally {
      setOccupe(false);
    }
  }

  const articles = [
    { aliment: "gel" as const, nom: "Gel", effet: `+${r.gel.energie} % d'énergie tout de suite · ${r.gel.estomac} points d'estomac`, prix: r.gel.prix },
    { aliment: "barre" as const, nom: "Barre", effet: `+${r.barre.energie} % d'énergie en ${r.barre.dureeH} h · ${r.barre.estomac} points d'estomac`, prix: r.barre.prix },
  ];

  if (boutique)
    return (
      <View style={{ flex: 1 }}>
        <EcranBoutique
          onFermer={() => (setBoutique(false), setManque(null))}
          onCredit={() => void api.etat().then(onVue).catch(() => {})}
        />
      </View>
    );

  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={styles.page}>
                <Text style={styles.solde}>{vue.coureur.pignons} pignons</Text>
        <View style={{ backgroundColor: "#0E2A30", borderRadius: 12, padding: 12 }}>
          <Jauges energie={jauges.energie} estomac={jauges.estomac} capacite={r.estomacCapacite} statut={jauges.statut} />
        </View>
        <Pressable accessibilityRole="button" onPress={() => setBoutique(true)} hitSlop={8}>
          <Text style={styles.lien}>Acheter des pignons</Text>
        </Pressable>
        {erreur && <Text style={styles.erreur}>{erreur}</Text>}
        {manque !== null && <PignonsManquants manque={manque} onPacks={() => setBoutique(true)} />}
        {articles.map((a) => (
          <View key={a.aliment} style={styles.article}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.nom}>
                {a.nom} <Text style={styles.stock}>· {vue.coureur.musette[a.aliment]} dans la musette</Text>
              </Text>
              <Text style={styles.effet}>{a.effet}</Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Acheter un ${a.nom.toLowerCase()} pour ${a.prix} pignons`}
              disabled={occupe}
              onPress={() => void acheter(a.aliment)}
              style={[styles.acheter, occupe && { opacity: 0.5 }]}
            >
              <Text style={styles.acheterTexte}>{a.prix} pignons</Text>
            </Pressable>
          </View>
        ))}
        <View style={[styles.article, { flexDirection: "column", alignItems: "stretch" }]}>
          <Text style={styles.nom}>Ravito automatique</Text>
          <Text style={styles.effet}>
            {vue.ravitoAuto.jusqua
              ? `Actif jusqu'au ${new Date(vue.ravitoAuto.jusqua).toLocaleString("fr-FR", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}.`
              : "Ton coureur mange seul ce qu'il a dans la musette, au bon moment et sans dépasser l'estomac."}{" "}
            Musette vide : il tombe en fringale et tu es prévenu.
          </Text>
          <View style={{ flexDirection: "row", gap: 10 }}>
            {(
              [
                ["auto24h", "24 h", vue.ravitoAuto.prix24h],
                ["auto30j", "30 jours", vue.ravitoAuto.prix30j],
              ] as const
            ).map(([id, duree, prix]) => (
              <Pressable
                key={id}
                accessibilityRole="button"
                accessibilityLabel={`${vue.ravitoAuto.jusqua ? "Prolonger" : "Activer"} le ravito automatique ${duree} pour ${prix} pignons`}
                disabled={occupe}
                onPress={() => void acheter(id)}
                style={[styles.acheter, { flex: 1, alignItems: "center" }, occupe && { opacity: 0.5 }]}
              >
                <Text style={styles.acheterTexte}>
                  {duree} · {prix} pignons
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
        <Text style={styles.aide}>
          L'estomac digère {r.digestionParH} points par heure. Un gel relance un coureur en fringale immédiatement.
        </Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { padding: 16, gap: 12 },
  titre: { fontSize: 26, fontWeight: "800", color: "#1f2328" },
  solde: { fontSize: 16, fontWeight: "700", color: "#9a6700" },
  erreur: { fontSize: 14, color: "#d1242f" },
  article: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: "#fff", borderRadius: 12, padding: 12 },
  nom: { fontSize: 16, fontWeight: "700", color: "#1f2328" },
  stock: { fontSize: 14, fontWeight: "400", color: "#59636e" },
  effet: { fontSize: 13, color: "#59636e" },
  acheter: { backgroundColor: "#d1242f", borderRadius: 10, paddingVertical: 10, paddingHorizontal: 14 },
  acheterTexte: { color: "#fff", fontWeight: "700", fontSize: 14 },
  aide: { fontSize: 13, color: "#59636e" },
  lien: { fontSize: 14, fontWeight: "600", color: "#0969da" },
});
