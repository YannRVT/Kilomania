// Onglet Nuit : heure de coucher (20 h – 2 h, 8 h fixes), réveil anticipé, pause.
// Plage, durée et limites viennent du serveur : l'app ne propose que ce qu'il accepte.
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { api, type VueEtat } from "./api";

export const heureLocale = (min: number) => `${Math.floor(min / 60)} h${min % 60 ? ` ${String(min % 60).padStart(2, "0")}` : ""}`;

/** Créneaux proposés : de début à fin de la plage, en passant par minuit. */
function creneaux(plage: VueEtat["nuit"]["plage"]): number[] {
  const r: number[] = [];
  for (let m = plage.debutMin; ; m = (m + plage.pasMin) % 1440) {
    r.push(m);
    if (m === plage.finMin) return r;
  }
}

export function EcranNuit({ vue, onVue }: { vue: VueEtat; onVue: (v: VueEtat) => void }) {
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const n = vue.nuit;
  const dort = vue.coureur.statut === "nuit";
  const choisi = n.coucherEnAttenteMin ?? n.coucherMin;

  async function faire(f: () => Promise<VueEtat>) {
    setErreur(null);
    try {
      setOccupe(true);
      onVue(await f());
    } catch (e) {
      setErreur(e instanceof Error ? e.message : String(e));
    } finally {
      setOccupe(false);
    }
  }

  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={styles.page}>
        <Text style={styles.titre}>Nuit</Text>
        <Text style={styles.grand}>
          Coucher {heureLocale(n.coucherMin)} · réveil {heureLocale(n.reveilMin)}
        </Text>
        {n.coucherEnAttenteMin !== null && (
          <Text style={styles.attente}>
            Nouveau réglage : coucher {heureLocale(n.coucherEnAttenteMin)}, réveil {heureLocale(n.reveilEnAttenteMin!)}, appliqué à partir de la nuit suivante.
          </Text>
        )}
        {n.formeJusqua && <Text style={styles.forme}>Bonus de forme jusqu'à {new Date(n.formeJusqua).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}</Text>}
        {erreur && <Text style={styles.erreur}>{erreur}</Text>}

        <Text style={styles.section}>Heure de coucher</Text>
        {n.prochainReglageDansMin > 0 ? (
          <Text style={styles.aide}>Déjà changée aujourd'hui : de nouveau possible à minuit.</Text>
        ) : (
          <Text style={styles.aide}>Une fois par jour. Ton coureur dort 8 h.</Text>
        )}
        <View style={styles.grille}>
          {creneaux(n.plage).map((m) => (
            <Pressable
              key={m}
              accessibilityRole="button"
              accessibilityState={{ selected: m === choisi }}
              disabled={occupe || n.prochainReglageDansMin > 0 || m === choisi}
              onPress={() => void faire(() => api.reglerCoucher(m))}
              style={[styles.creneau, m === choisi && styles.creneauChoisi, n.prochainReglageDansMin > 0 && m !== choisi && { opacity: 0.4 }]}
            >
              <Text style={[styles.creneauTexte, m === choisi && { color: "#fff" }]}>{heureLocale(m)}</Text>
            </Pressable>
          ))}
        </View>

        <Text style={styles.section}>Maintenant</Text>
        {dort ? (
          <>
            <Text style={styles.aide}>
              Ton coureur dort jusqu'à {n.finNuitPrevue ? new Date(n.finNuitPrevue).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }) : "—"}. Le réveiller avant 7 h de sommeil fait perdre le bonus de forme.
            </Text>
            <Bouton titre="Réveiller mon coureur" disabled={occupe} onPress={() => void faire(api.reveiller)} />
          </>
        ) : n.pause ? (
          <>
            <Text style={styles.aide}>En pause : ton coureur récupère {n.recupPauseParH} % d'énergie par heure.</Text>
            <Bouton titre="Reprendre" disabled={occupe} onPress={() => void faire(api.reprendre)} />
          </>
        ) : (
          <>
            <Text style={styles.aide}>Pour attendre une accalmie ou retarder ton arrivée.</Text>
            <Bouton titre="Mettre en pause" disabled={occupe} onPress={() => void faire(api.pause)} />
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function Bouton({ titre, onPress, disabled }: { titre: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={[styles.bouton, disabled && { opacity: 0.5 }]}>
      <Text style={styles.boutonTexte}>{titre}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  page: { padding: 16, gap: 10 },
  titre: { fontSize: 26, fontWeight: "800", color: "#1f2328" },
  grand: { fontSize: 18, fontWeight: "700", color: "#1f2328" },
  attente: { fontSize: 14, color: "#9a6700" },
  forme: { fontSize: 14, color: "#1a7f37", fontWeight: "600" },
  erreur: { fontSize: 14, color: "#d1242f" },
  section: { fontSize: 15, fontWeight: "700", color: "#1f2328", marginTop: 8 },
  aide: { fontSize: 13, color: "#59636e" },
  grille: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  creneau: { borderWidth: 1, borderColor: "#d1d9e0", borderRadius: 10, paddingVertical: 8, paddingHorizontal: 12, backgroundColor: "#fff" },
  creneauChoisi: { backgroundColor: "#d1242f", borderColor: "#d1242f" },
  creneauTexte: { fontSize: 14, fontWeight: "600", color: "#1f2328" },
  bouton: { backgroundColor: "#d1242f", borderRadius: 12, paddingVertical: 14, alignItems: "center" },
  boutonTexte: { color: "#fff", fontSize: 16, fontWeight: "700" },
});
