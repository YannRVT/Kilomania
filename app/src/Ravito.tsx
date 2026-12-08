// Jauges d'énergie et d'estomac, et onglet Ravito (achat en pignons).
// Prix et effets viennent du serveur (vue.ravito) : l'app n'en garde aucune copie.
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { EcranBoutique, PignonsManquants } from "./Boutique";
import { api, ErreurServeur, type Aliment, type VueEtat } from "./api";
import type { Instant } from "./trace";

function Barre({ libelle, valeur, max, couleur, texte }: { libelle: string; valeur: number; max: number; couleur: string; texte: string }) {
  const f = Math.max(0, Math.min(1, valeur / max));
  return (
    <View style={styles.jauge} accessibilityLabel={`${libelle} ${texte}`}>
      <Text style={styles.jaugeLibelle}>{libelle}</Text>
      <View style={styles.jaugeFond}>
        <View style={[styles.jaugePlein, { width: `${f * 100}%`, backgroundColor: couleur }]} />
      </View>
      <Text style={styles.jaugeValeur}>{texte}</Text>
    </View>
  );
}

export function Jauges({ energie, estomac, capacite }: { energie: number; estomac: number; capacite: number }) {
  const couleur = energie < 20 ? "#d1242f" : energie < 50 ? "#f08c00" : "#1a7f37";
  return (
    <View style={{ gap: 4, marginTop: 6 }}>
      <Barre libelle="Énergie" valeur={energie} max={100} couleur={couleur} texte={`${Math.floor(energie)} %`} />
      <Barre libelle="Estomac" valeur={estomac} max={capacite} couleur="#8250df" texte={`${Math.round(estomac)} / ${capacite}`} />
    </View>
  );
}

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
      <SafeAreaView edges={["top"]} style={{ flex: 1 }}>
        <EcranBoutique
          onFermer={() => (setBoutique(false), setManque(null))}
          onCredit={() => void api.etat().then(onVue).catch(() => {})}
        />
      </SafeAreaView>
    );

  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={styles.page}>
        <Text style={styles.titre}>Ravito</Text>
        <Text style={styles.solde}>{vue.coureur.pignons} pignons</Text>
        <Jauges energie={jauges.energie} estomac={jauges.estomac} capacite={r.estomacCapacite} />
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
    </SafeAreaView>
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
  jauge: { flexDirection: "row", alignItems: "center", gap: 8 },
  jaugeLibelle: { width: 62, fontSize: 12, color: "#59636e" },
  jaugeFond: { flex: 1, height: 8, borderRadius: 4, backgroundColor: "#eaeef2", overflow: "hidden" },
  jaugePlein: { height: 8, borderRadius: 4 },
  jaugeValeur: { width: 56, fontSize: 12, color: "#1f2328", textAlign: "right" },
});
