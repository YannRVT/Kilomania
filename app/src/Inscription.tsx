// Inscription : pseudo, cycliste (homme ou femme, prénom, maillot, vélo), tranche d'âge,
// e-mail d'un parent pour les moins de 15 ans. Les listes viennent du serveur.
import { useEffect, useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

/** Pays de la région du téléphone (« fr-FR » → « FR ») ; le serveur retient la France à défaut. */
function paysDuTelephone(): string | undefined {
  try {
    // Hermes n'a pas Intl.Locale : on lit la sous-étiquette de région (« fr-FR », « en-Latn-US »).
    return /-([A-Z]{2})(?:-|$)/.exec(Intl.DateTimeFormat().resolvedOptions().locale)?.[1];
  } catch {
    return undefined;
  }
}
import { api, ErreurServeur, type OptionsInscription, type ResultatInscription } from "./api";

type Tranche = OptionsInscription["tranches"][number];
const TRANCHES: Record<Tranche, string> = { moins15: "Moins de 15 ans", "15a17": "15 à 17 ans", "18plus": "18 ans ou plus" };

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function EcranInscription({ onFini, onDejaUnCompte }: { onFini: (r: ResultatInscription) => void; onDejaUnCompte: () => void }) {
  const [options, setOptions] = useState<OptionsInscription | null>(null);
  const [pseudo, setPseudo] = useState("");
  const [genre, setGenre] = useState<"homme" | "femme" | null>(null);
  const [prenom, setPrenom] = useState("");
  const [maillot, setMaillot] = useState<string | null>(null);
  const [velo, setVelo] = useState<string | null>(null);
  const [tranche, setTranche] = useState<Tranche | null>(null);
  const [emailParent, setEmailParent] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);

  async function charger() {
    setErreur(null);
    try {
      const o = await api.optionsInscription();
      setOptions(o);
      setMaillot((m) => m ?? o.maillots[0]?.id ?? null);
      setVelo((v) => v ?? o.velos[0]?.id ?? null);
    } catch (e) {
      setErreur(message(e));
    }
  }
  useEffect(() => void charger(), []);

  const complet =
    pseudo.trim().length >= 3 && genre && prenom.trim().length > 0 && maillot && velo && tranche && (tranche !== "moins15" || emailParent.includes("@"));

  async function valider() {
    if (!complet) return;
    setErreur(null);
    setOccupe(true);
    try {
      onFini(
        await api.creerJoueur({
          pseudo: pseudo.trim(),
          cycliste: { genre: genre!, prenom: prenom.trim(), maillot: maillot!, velo: velo! },
          trancheAge: tranche!,
          pays: paysDuTelephone(),
          ...(tranche === "moins15" ? { emailParent: emailParent.trim() } : {}),
        }),
      );
    } catch (e) {
      setErreur(message(e));
    } finally {
      setOccupe(false);
    }
  }

  if (!options)
    return (
      <SafeAreaView style={[styles.plein, styles.centre]}>
        <Text style={styles.texte}>{erreur ?? "Chargement…"}</Text>
        {erreur && <Bouton titre="Réessayer" onPress={() => void charger()} />}
      </SafeAreaView>
    );

  return (
    <SafeAreaView style={styles.plein}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
          <Text style={styles.logo}>Kilomania</Text>
          <Text style={styles.texte}>Crée ton coureur. Il partira du point zéro, devant Notre-Dame de Paris.</Text>
          <Pressable accessibilityRole="button" onPress={onDejaUnCompte} hitSlop={10}>
            <Text style={styles.lien}>J'ai déjà un compte sur un autre téléphone</Text>
          </Pressable>

          <Text style={styles.section}>Ton pseudo</Text>
          <TextInput style={styles.champ} placeholder="Pseudo" value={pseudo} onChangeText={setPseudo} autoCapitalize="none" autoCorrect={false} maxLength={20} />

          <Text style={styles.section}>Ton cycliste</Text>
          <Choix valeurs={[["homme", "Coureur"], ["femme", "Coureuse"]] as const} actif={genre} onChoix={setGenre} />
          <TextInput style={styles.champ} placeholder="Son prénom" value={prenom} onChangeText={setPrenom} maxLength={20} />
          <Text style={styles.aide}>Maillot</Text>
          <View style={styles.rangee}>
            {options.maillots.map((m) => (
              <Pressable
                key={m.id}
                accessibilityRole="radio"
                accessibilityLabel={`Maillot ${m.nom}`}
                accessibilityState={{ selected: maillot === m.id }}
                onPress={() => setMaillot(m.id)}
                style={[styles.pastille, { backgroundColor: m.couleur }, maillot === m.id && styles.pastilleActive]}
              />
            ))}
          </View>
          <Text style={styles.aide}>Vélo de départ</Text>
          <Choix valeurs={options.velos.map((v) => [v.id, v.nom] as const)} actif={velo} onChoix={setVelo} />
          <Text style={styles.aide}>Coureur ou coureuse, le choix est purement visuel : mêmes forces pour tous.</Text>

          <Text style={styles.section}>Ton âge</Text>
          <Choix valeurs={options.tranches.map((t) => [t, TRANCHES[t]] as const)} actif={tranche} onChoix={setTranche} />
          {tranche === "moins15" && (
            <>
              <Text style={styles.aide}>Avant de jouer, un parent doit donner son accord. Il recevra un e-mail.</Text>
              <TextInput
                style={styles.champ}
                placeholder="E-mail d'un parent"
                value={emailParent}
                onChangeText={setEmailParent}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="email-address"
                textContentType="emailAddress"
              />
            </>
          )}

          {erreur && <Text style={styles.erreur}>{erreur}</Text>}
          <Bouton titre={occupe ? "Création…" : "C'est parti"} onPress={() => void valider()} desactive={occupe || !complet} />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

/** Compte de moins de 15 ans en attente : le parent n'a pas encore cliqué sur le lien de l'e-mail. */
export function EcranAttente({ emailParent, onActif }: { emailParent: string | null; onActif: () => void }) {
  const [info, setInfo] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);

  async function faire(f: () => Promise<void>) {
    setInfo(null);
    setOccupe(true);
    try {
      await f();
    } catch (e) {
      setInfo(message(e));
    } finally {
      setOccupe(false);
    }
  }
  const verifier = () =>
    faire(async () => {
      try {
        await api.etat();
        onActif();
      } catch (e) {
        if (e instanceof ErreurServeur && e.code === "attente_consentement") setInfo("Pas encore d'accord. Demande à ton parent de regarder ses e-mails.");
        else throw e;
      }
    });
  const renvoyer = () =>
    faire(async () => {
      const r = await api.renvoyerConsentement();
      setInfo(`E-mail renvoyé à ${r.emailParent}.`);
    });

  return (
    <SafeAreaView style={[styles.plein, styles.centre]}>
      <View style={[styles.page, { width: "100%" }]}>
        <Text style={styles.logo}>Kilomania</Text>
        <Text style={styles.section}>On attend l'accord de ton parent</Text>
        <Text style={styles.texte}>
          Un e-mail est parti{emailParent ? ` à ${emailParent}` : ""}. Dès que ton parent clique sur « J'accepte », ton coureur t'attend devant Notre-Dame.
        </Text>
        {info && <Text style={styles.aide}>{info}</Text>}
        <Bouton titre="C'est fait, je vérifie" onPress={() => void verifier()} desactive={occupe} />
        <Pressable accessibilityRole="button" onPress={() => void renvoyer()} disabled={occupe} hitSlop={10}>
          <Text style={styles.lien}>Renvoyer l'e-mail</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const ECRANS_TUTORIEL = [
  ["Choisis tes étapes", "Touche une ville sur la carte : ton coureur y roule tout seul, même quand l'app est fermée. Tu peux en préparer plusieurs d'avance."],
  ["Garde de l'énergie", "Ton coureur se fatigue en roulant. Donne-lui un gel ou une barre avant 30 %, sinon c'est la fringale : il s'arrête."],
  ["La nuit, il dort", "Ton coureur se couche en même temps que toi et repart au réveil. Règle l'heure du coucher dans l'onglet Nuit."],
] as const;

/** Tutoriel de 3 écrans après l'inscription ; « Passer » mène directement au choix de la première étape. */
export function Tutoriel({ onFini }: { onFini: () => void }) {
  const [i, setI] = useState(0);
  const [titre, texte] = ECRANS_TUTORIEL[i];
  const dernier = i === ECRANS_TUTORIEL.length - 1;
  return (
    <SafeAreaView style={styles.plein}>
      <View style={[styles.page, { flex: 1, justifyContent: "center" }]}>
        <Text style={styles.aide}>
          {i + 1} / {ECRANS_TUTORIEL.length}
        </Text>
        <Text style={styles.logo}>{titre}</Text>
        <Text style={styles.texte}>{texte}</Text>
        <Bouton titre={dernier ? "Choisir ma première étape" : "Suivant"} onPress={() => (dernier ? onFini() : setI(i + 1))} />
        {!dernier && (
          <Pressable accessibilityRole="button" onPress={onFini} hitSlop={10} style={{ alignSelf: "center" }}>
            <Text style={styles.lien}>Passer</Text>
          </Pressable>
        )}
      </View>
    </SafeAreaView>
  );
}

function Choix<T extends string>({ valeurs, actif, onChoix }: { valeurs: readonly (readonly [T, string])[]; actif: T | null; onChoix: (v: T) => void }) {
  return (
    <View style={styles.rangee}>
      {valeurs.map(([v, libelle]) => (
        <Pressable
          key={v}
          accessibilityRole="radio"
          accessibilityState={{ selected: actif === v }}
          onPress={() => onChoix(v)}
          style={[styles.choix, actif === v && styles.choixActif]}
        >
          <Text style={[styles.choixTexte, actif === v && styles.choixTexteActif]}>{libelle}</Text>
        </Pressable>
      ))}
    </View>
  );
}

function Bouton({ titre, onPress, desactive }: { titre: string; onPress: () => void; desactive?: boolean }) {
  return (
    <Pressable accessibilityRole="button" disabled={desactive} onPress={onPress} style={[styles.bouton, desactive && { opacity: 0.5 }]}>
      <Text style={styles.boutonTexte}>{titre}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  plein: { flex: 1, backgroundColor: "#f6f8fa" },
  centre: { alignItems: "center", justifyContent: "center" },
  page: { padding: 24, gap: 12 },
  logo: { fontSize: 30, fontWeight: "800", color: "#d1242f" },
  section: { fontSize: 17, fontWeight: "700", color: "#1f2328", marginTop: 8 },
  texte: { fontSize: 15, color: "#1f2328", lineHeight: 21 },
  aide: { fontSize: 13, color: "#59636e" },
  erreur: { fontSize: 14, color: "#d1242f" },
  lien: { color: "#1f6feb", fontSize: 15, fontWeight: "600", textAlign: "center" },
  champ: { borderWidth: 1, borderColor: "#d1d9e0", borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16, backgroundColor: "#fff" },
  rangee: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  choix: { borderWidth: 1, borderColor: "#d1d9e0", borderRadius: 20, paddingHorizontal: 14, paddingVertical: 8, backgroundColor: "#fff" },
  choixActif: { borderColor: "#d1242f", backgroundColor: "#fff0f0" },
  choixTexte: { fontSize: 15, color: "#1f2328" },
  choixTexteActif: { color: "#d1242f", fontWeight: "700" },
  pastille: { width: 36, height: 36, borderRadius: 18, borderWidth: 1, borderColor: "#d1d9e0" },
  pastilleActive: { borderWidth: 3, borderColor: "#1f2328" },
  bouton: { backgroundColor: "#d1242f", borderRadius: 12, paddingVertical: 14, paddingHorizontal: 20, alignItems: "center", marginTop: 6 },
  boutonTexte: { color: "#fff", fontSize: 16, fontWeight: "700" },
});
