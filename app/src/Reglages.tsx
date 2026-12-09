// Onglet Réglages : activer ou couper chaque type de notification, voir les dernières et les prochaines.
import { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { api, type TypeNotif, type VueNotifications } from "./api";
import { SectionCompte } from "./Compte";

const LIBELLES: Record<TypeNotif, [string, string]> = {
  energie: ["Énergie basse", "Il faut agir"],
  fringale: ["Fringale", "Il faut agir"],
  stock: ["Musette vide sous ravito automatique", "Il faut agir"],
  arrivee: ["Arrivée sans étape suivante", "Il faut agir"],
  colFerme: ["Col fermé par la neige", "Il faut agir"],
  meteo: ["Tempête ou canicule sur ta route", "Il faut agir"],
  col: ["Cols franchis", "Grands cols : fierté (6 par jour au plus) ; autres : résumé"],
  ville: ["Nouvelles villes", "Dans un résumé"],
  reprise: ["Reprise après fringale", "Dans un résumé"],
};

const heure = (iso: string) => new Date(iso).toLocaleString("fr-FR", { weekday: "short", hour: "2-digit", minute: "2-digit" });

export function EcranReglages({ onCompte }: { onCompte: () => void }) {
  const [v, setV] = useState<VueNotifications | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  async function faire(f: () => Promise<VueNotifications>) {
    setErreur(null);
    try {
      setV(await f());
    } catch (e) {
      setErreur(e instanceof Error ? e.message : String(e));
    }
  }
  useEffect(() => void faire(api.notifications), []);

  const envoyees = v?.notifications.filter((n) => n.envoyee).reverse() ?? [];
  const prevues = v?.notifications.filter((n) => !n.envoyee) ?? [];
  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={styles.page}>
        <Text style={styles.titre}>Réglages</Text>
        <SectionCompte onUnites={onCompte} />
        {erreur && <Text style={styles.erreur}>{erreur}</Text>}
        <Text style={styles.section}>Notifications</Text>
        <Text style={styles.aide}>Jamais pendant ta nuit : un résumé t'attend au réveil.</Text>
        {v?.types.map(({ type, actif }) => (
          <View key={type} style={styles.ligne}>
            <View style={{ flex: 1 }}>
              <Text style={styles.libelle}>{LIBELLES[type][0]}</Text>
              <Text style={styles.aide}>{LIBELLES[type][1]}</Text>
            </View>
            <Switch
              accessibilityLabel={LIBELLES[type][0]}
              value={actif}
              onValueChange={(on) => void faire(() => api.reglerNotifications({ [type]: on }))}
            />
          </View>
        ))}
        {prevues.length > 0 && <Text style={styles.section}>À venir</Text>}
        {prevues.map((n, i) => (
          <Notif key={`p${i}`} n={n} />
        ))}
        {envoyees.length > 0 && <Text style={styles.section}>Reçues</Text>}
        {envoyees.map((n, i) => (
          <Notif key={`e${i}`} n={n} />
        ))}
        {!v && !erreur && <Text style={styles.aide}>Chargement…</Text>}
        {erreur && (
          <Pressable accessibilityRole="button" onPress={() => void faire(api.notifications)}>
            <Text style={styles.lien}>Réessayer</Text>
          </Pressable>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function Notif({ n }: { n: VueNotifications["notifications"][number] }) {
  return (
    <View style={styles.notif}>
      <Text style={styles.libelle}>
        {n.titre} <Text style={styles.aide}>· {heure(n.envoi)}</Text>
      </Text>
      <Text style={styles.texte}>{n.texte}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { padding: 16, gap: 10 },
  titre: { fontSize: 26, fontWeight: "800", color: "#1f2328" },
  erreur: { fontSize: 14, color: "#d1242f" },
  section: { fontSize: 15, fontWeight: "700", color: "#1f2328", marginTop: 8 },
  aide: { fontSize: 13, color: "#59636e", fontWeight: "400" },
  ligne: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: "#fff", borderRadius: 10, padding: 12 },
  libelle: { fontSize: 15, fontWeight: "600", color: "#1f2328" },
  texte: { fontSize: 14, color: "#1f2328" },
  notif: { backgroundColor: "#fff", borderRadius: 10, padding: 12, gap: 2 },
  lien: { fontSize: 15, color: "#0969da", fontWeight: "600" },
});
