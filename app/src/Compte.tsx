// Réglages du compte (phase 24) : unités, e-mail pour retrouver son coureur sur un autre téléphone,
// connexion depuis un nouveau téléphone, suppression du compte (7 jours pour annuler).
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { api, ErreurServeur, type VueCompte } from "./api";

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
const dateLongue = (iso: string) => new Date(iso).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });

/** Section « Compte » de l'onglet Réglages. `onUnites` : recharger la vue pour réafficher dans les nouvelles unités. */
export function SectionCompte({ onUnites }: { onUnites: () => void }) {
  const [c, setC] = useState<VueCompte | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");

  useEffect(() => void api.compte().then(setC, (e) => setErreur(message(e))), []);

  const faire = useCallback(async (f: () => Promise<VueCompte>) => {
    setErreur(null);
    setOccupe(true);
    try {
      setC(await f());
      return true;
    } catch (e) {
      setErreur(message(e));
      return false;
    } finally {
      setOccupe(false);
    }
  }, []);

  if (!c) return erreur ? <Text style={styles.erreur}>{erreur}</Text> : <ActivityIndicator />;

  function supprimer() {
    Alert.alert(
      "Supprimer ton compte ?",
      "Ton coureur, ta progression, tes pignons et tes amis seront effacés dans 7 jours. Tu disparais tout de suite des classements et de la carte, et tes autres téléphones sont déconnectés. Tu peux annuler pendant 7 jours depuis ce téléphone.",
      [
        { text: "Garder mon compte", style: "cancel" },
        { text: "Supprimer", style: "destructive", onPress: () => void faire(api.demanderSuppression).then((ok) => ok && onUnites()) },
      ],
    );
  }

  return (
    <View style={{ gap: 12 }}>
      <Text style={styles.section}>Unités</Text>
      <View accessibilityRole="radiogroup" style={styles.choix}>
        {(
          [
            ["km", "Kilomètres"],
            ["mi", "Miles"],
          ] as const
        ).map(([u, nom]) => (
          <Pressable
            key={u}
            accessibilityRole="radio"
            accessibilityState={{ selected: c.unites === u }}
            disabled={occupe}
            onPress={() => void faire(() => api.reglerUnites(u)).then((ok) => ok && onUnites())}
            style={[styles.option, c.unites === u && styles.optionActive]}
          >
            <Text style={[styles.optionTexte, c.unites === u && styles.optionTexteActive]}>{nom}</Text>
          </Pressable>
        ))}
      </View>

      <Text style={styles.section}>Compte</Text>
      {c.email ? (
        <Text style={styles.texte}>
          Adresse : {c.email}. Sur un autre téléphone, choisis « J'ai déjà un compte » et saisis-la pour retrouver ton coureur.
        </Text>
      ) : c.emailEnAttente ? (
        <View style={{ gap: 8 }}>
          <Text style={styles.texte}>Saisis le code envoyé à {c.emailEnAttente}.</Text>
          <TextInput
            value={code}
            onChangeText={setCode}
            keyboardType="number-pad"
            maxLength={8}
            textContentType="oneTimeCode"
            autoComplete="one-time-code"
            accessibilityLabel="Code reçu par e-mail"
            style={styles.champ}
          />
          <Pressable accessibilityRole="button" disabled={occupe || code.length !== 6} onPress={() => void faire(() => api.validerEmail(code))} style={[styles.bouton, (occupe || code.length !== 6) && styles.inactif]}>
            <Text style={styles.boutonTexte}>Valider</Text>
          </Pressable>
          <Pressable accessibilityRole="button" disabled={occupe} onPress={() => void faire(() => api.rattacherEmail(c.emailEnAttente!))} hitSlop={8}>
            <Text style={styles.lien}>Renvoyer le code</Text>
          </Pressable>
        </View>
      ) : (
        <View style={{ gap: 8 }}>
          <Text style={styles.texte}>Ajoute ton adresse e-mail pour retrouver ton coureur si tu changes de téléphone. Sans elle, ta progression ne vit que sur ce téléphone.</Text>
          <TextInput
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
            autoCapitalize="none"
            autoComplete="email"
            textContentType="emailAddress"
            placeholder="ton@adresse.fr"
            accessibilityLabel="Adresse e-mail"
            style={styles.champ}
          />
          <Pressable accessibilityRole="button" disabled={occupe || !email.includes("@")} onPress={() => void faire(() => api.rattacherEmail(email))} style={[styles.bouton, (occupe || !email.includes("@")) && styles.inactif]}>
            <Text style={styles.boutonTexte}>Recevoir un code</Text>
          </Pressable>
        </View>
      )}

      <Text style={styles.section}>Confidentialité</Text>
      <Text style={styles.texte}>
        Nous gardons ton pseudo, ta tranche d'âge, ton pays, ta progression et, si tu l'ajoutes, ton adresse e-mail. Les inconnus ne voient ton coureur qu'anonymement sur la carte.
      </Text>
      <Pressable accessibilityRole="button" disabled={occupe} onPress={supprimer} hitSlop={8}>
        <Text style={[styles.lien, styles.danger]}>Supprimer mon compte et mes données</Text>
      </Pressable>
      {erreur && <Text style={styles.erreur}>{erreur}</Text>}
    </View>
  );
}

/** Nouveau téléphone : retrouver son compte par l'adresse e-mail rattachée et un code reçu. */
export function EcranConnexion({ onConnecte, onRetour }: { onConnecte: () => void; onRetour: () => void }) {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [envoye, setEnvoye] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);

  async function faire(f: () => Promise<unknown>) {
    setErreur(null);
    setOccupe(true);
    try {
      await f();
    } catch (e) {
      setErreur(message(e));
    } finally {
      setOccupe(false);
    }
  }

  return (
    <View style={[styles.page, { gap: 12 }]}>
      <Text style={styles.titre}>Retrouver mon coureur</Text>
      {!envoye ? (
        <>
          <Text style={styles.texte}>Saisis l'adresse e-mail ajoutée dans les Réglages de ton ancien téléphone.</Text>
          <TextInput
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
            autoCapitalize="none"
            autoComplete="email"
            textContentType="emailAddress"
            placeholder="ton@adresse.fr"
            accessibilityLabel="Adresse e-mail"
            style={styles.champ}
          />
          <Pressable
            accessibilityRole="button"
            disabled={occupe || !email.includes("@")}
            onPress={() => void faire(async () => (await api.codeConnexion(email), setEnvoye(true)))}
            style={[styles.bouton, (occupe || !email.includes("@")) && styles.inactif]}
          >
            <Text style={styles.boutonTexte}>Recevoir un code</Text>
          </Pressable>
        </>
      ) : (
        <>
          <Text style={styles.texte}>Si un compte utilise {email.trim()}, un code vient d'y être envoyé.</Text>
          <TextInput
            value={code}
            onChangeText={setCode}
            keyboardType="number-pad"
            maxLength={8}
            textContentType="oneTimeCode"
            autoComplete="one-time-code"
            accessibilityLabel="Code reçu par e-mail"
            style={styles.champ}
          />
          <Pressable
            accessibilityRole="button"
            disabled={occupe || code.length !== 6}
            onPress={() => void faire(async () => (await api.seConnecter(email, code), onConnecte()))}
            style={[styles.bouton, (occupe || code.length !== 6) && styles.inactif]}
          >
            <Text style={styles.boutonTexte}>Me connecter</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={() => (setEnvoye(false), setCode(""))} hitSlop={8}>
            <Text style={styles.lien}>Changer d'adresse ou renvoyer le code</Text>
          </Pressable>
        </>
      )}
      {erreur && <Text style={styles.erreur}>{erreur}</Text>}
      <Pressable accessibilityRole="button" onPress={onRetour} hitSlop={8}>
        <Text style={styles.lien}>Retour à l'inscription</Text>
      </Pressable>
    </View>
  );
}

/** Compte dont la suppression est demandée : rien d'autre que la date d'effacement et l'annulation. */
export function EcranSuppression({ effacementLe, onAnnule }: { effacementLe: string | null; onAnnule: () => void }) {
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  return (
    <View style={[styles.page, { gap: 12, flex: 1, justifyContent: "center" }]}>
      <Text style={styles.titre}>Suppression demandée</Text>
      <Text style={styles.texte}>
        Ton compte et tes données seront effacés{effacementLe ? ` le ${dateLongue(effacementLe)}` : " dans quelques jours"}. Jusque-là, tu peux changer d'avis : ton coureur, tes pignons et tes amis
        t'attendent intacts.
      </Text>
      <Pressable
        accessibilityRole="button"
        disabled={occupe}
        onPress={async () => {
          setErreur(null);
          setOccupe(true);
          try {
            await api.annulerSuppression();
            onAnnule();
          } catch (e) {
            setErreur(e instanceof ErreurServeur ? e.message : message(e));
          } finally {
            setOccupe(false);
          }
        }}
        style={[styles.bouton, occupe && styles.inactif]}
      >
        <Text style={styles.boutonTexte}>Annuler la suppression</Text>
      </Pressable>
      {erreur && <Text style={styles.erreur}>{erreur}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { padding: 20 },
  titre: { fontSize: 22, fontWeight: "700", color: "#1f2328" },
  section: { fontSize: 13, fontWeight: "700", color: "#59636e", textTransform: "uppercase", marginTop: 8 },
  texte: { fontSize: 15, color: "#1f2328", lineHeight: 21 },
  champ: { borderWidth: 1, borderColor: "#d0d7de", borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16, backgroundColor: "#fff" },
  bouton: { backgroundColor: "#d1242f", borderRadius: 10, paddingVertical: 12, alignItems: "center" },
  boutonTexte: { color: "#fff", fontWeight: "700", fontSize: 15 },
  inactif: { opacity: 0.5 },
  lien: { fontSize: 14, fontWeight: "600", color: "#0969da" },
  danger: { color: "#d1242f" },
  erreur: { fontSize: 14, color: "#d1242f" },
  choix: { flexDirection: "row", gap: 8 },
  option: { flex: 1, borderWidth: 1, borderColor: "#d0d7de", borderRadius: 10, paddingVertical: 10, alignItems: "center", backgroundColor: "#fff" },
  optionActive: { borderColor: "#d1242f", backgroundColor: "#ffebe9" },
  optionTexte: { fontSize: 15, color: "#1f2328" },
  optionTexteActive: { fontWeight: "700", color: "#d1242f" },
});
