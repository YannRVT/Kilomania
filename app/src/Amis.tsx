// Onglet Amis : mon code et mon lien à partager, ajout par code, invitation reçue par lien, liste et fil d'activité.
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Alert, Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View } from "react-native";
import { api, type Invitation, type VueAmis } from "./api";
import { formatHeure } from "./trace";

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** `codeInvitation` : code reçu par un lien de partage (kilomania://ami/CODE), présenté jusqu'à `onFermerInvitation`. */
export function EcranAmis({
  codeInvitation,
  onFermerInvitation,
  surLaCarte,
  onVoirSurCarte,
}: {
  codeInvitation: string | null;
  onFermerInvitation: () => void;
  /** Pseudos des amis dont la position est connue (GET /connus). */
  surLaCarte: Set<string>;
  onVoirSurCarte: (pseudo: string) => void;
}) {
  const [v, setV] = useState<VueAmis | null>(null);
  const [code, setCode] = useState("");
  const [invitation, setInvitation] = useState<Invitation | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);

  const faire = useCallback(async (f: () => Promise<VueAmis | void>) => {
    setErreur(null);
    setOccupe(true);
    try {
      const r = await f();
      if (r) setV(r);
    } catch (e) {
      setErreur(message(e));
    } finally {
      setOccupe(false);
    }
  }, []);

  useEffect(() => void faire(() => api.amis()), [faire]);
  useEffect(() => {
    if (!codeInvitation) return setInvitation(null);
    void faire(async () => setInvitation(await api.invitation(codeInvitation)));
  }, [codeInvitation, faire]);

  const ajouter = (c: string) =>
    faire(async () => {
      const r = await api.ajouterAmi(c);
      setCode("");
      onFermerInvitation();
      return r;
    });
  const retirer = (pseudo: string, c: string) =>
    Alert.alert(`Retirer ${pseudo} ?`, "Vous ne verrez plus l'activité l'un de l'autre.", [
      { text: "Annuler", style: "cancel" },
      { text: "Retirer", style: "destructive", onPress: () => void faire(() => api.retirerAmi(c)) },
    ]);
  const partager = () =>
    v && void Share.share({ message: `Rejoins-moi sur Kilomania ! Mon code ami : ${v.code}\n${v.lien}` }).catch(() => undefined);

  if (!v)
    return (
      <View style={[styles.plein, styles.centre]}>
        {erreur ? <Text style={styles.erreur}>{erreur}</Text> : <ActivityIndicator />}
      </View>
    );

  return (
    <View style={styles.plein}>
      <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
                {invitation && (
          <View style={styles.carte}>
            <Text style={styles.section}>{invitation.soiMeme ? "C'est ton propre lien" : `${invitation.pseudo} t'invite`}</Text>
            {invitation.soiMeme ? (
              <Text style={styles.petit}>Envoie-le à tes amis pour qu'ils t'ajoutent.</Text>
            ) : invitation.deja ? (
              <Text style={styles.petit}>{invitation.pseudo} est déjà dans tes amis.</Text>
            ) : (
              <Bouton titre={`Ajouter ${invitation.pseudo}`} onPress={() => void ajouter(invitation.code)} desactive={occupe} />
            )}
            <Lien titre="Fermer" onPress={onFermerInvitation} />
          </View>
        )}

        <View style={styles.carte}>
          <Text style={styles.petit}>Ton code ami</Text>
          <Text style={styles.code} selectable>
            {v.code}
          </Text>
          <Bouton titre="Partager mon lien" onPress={partager} />
        </View>

        <View style={styles.carte}>
          <Text style={styles.section}>Ajouter un ami</Text>
          <View style={styles.rangee}>
            <TextInput
              style={[styles.champ, { flex: 1 }]}
              placeholder="Code ami (6 caractères)"
              value={code}
              onChangeText={setCode}
              autoCapitalize="characters"
              autoCorrect={false}
              maxLength={8}
              onSubmitEditing={() => void ajouter(code)}
            />
            <Pressable
              accessibilityRole="button"
              disabled={occupe || code.trim().length === 0}
              onPress={() => void ajouter(code)}
              style={[styles.petitBouton, (occupe || code.trim().length === 0) && { opacity: 0.5 }]}
            >
              <Text style={styles.boutonTexte}>Ajouter</Text>
            </Pressable>
          </View>
          {erreur && <Text style={styles.erreur}>{erreur}</Text>}
        </View>

        {v.amis.length === 0 ? (
          <View style={styles.carte}>
            <Text style={styles.section}>Pas encore d'ami</Text>
            <Text style={styles.texte}>
              Partage ton lien par SMS ou WhatsApp : tes amis t'ajoutent en un geste, et tu suis leurs cols et leurs étapes ici. Tes contacts ne sont
              jamais importés.
            </Text>
            <Bouton titre="Inviter des amis" onPress={partager} />
          </View>
        ) : (
          <>
            <Text style={styles.section}>Fil d'activité</Text>
            {v.fil.length === 0 ? (
              <Text style={styles.petit}>Rien pour l'instant : l'activité de tes amis apparaîtra ici.</Text>
            ) : (
              v.fil.map((x, i) => (
                <View key={`${x.t}-${i}`} style={styles.ligneFil}>
                  <Text style={styles.texte}>{x.texte}</Text>
                  <Text style={styles.petit}>{quand(x.t)}</Text>
                </View>
              ))
            )}
            <Text style={styles.section}>
              {v.amis.length} ami{v.amis.length > 1 ? "s" : ""}
            </Text>
            {v.amis.map((a) => (
              <View key={a.code} style={[styles.ligneFil, styles.rangee]}>
                <Text style={styles.texte}>
                  {a.pseudo} <Text style={styles.petit}>· niveau {a.niveau}</Text>
                </Text>
                <View style={[styles.rangee, { gap: 16 }]}>
                  {surLaCarte.has(a.pseudo) && <Lien titre="Sur la carte" onPress={() => onVoirSurCarte(a.pseudo)} />}
                  <Lien titre="Retirer" onPress={() => retirer(a.pseudo, a.code)} />
                </View>
              </View>
            ))}
          </>
        )}
      </ScrollView>
    </View>
  );
}

function quand(t: string): string {
  const d = new Date(t);
  const aujourdhui = new Date().toDateString() === d.toDateString();
  return aujourdhui ? formatHeure(t) : `${d.toLocaleDateString("fr-FR", { day: "numeric", month: "short" })}, ${formatHeure(t)}`;
}

function Bouton({ titre, onPress, desactive }: { titre: string; onPress: () => void; desactive?: boolean }) {
  return (
    <Pressable accessibilityRole="button" disabled={desactive} onPress={onPress} style={[styles.bouton, desactive && { opacity: 0.5 }]}>
      <Text style={styles.boutonTexte}>{titre}</Text>
    </Pressable>
  );
}

function Lien({ titre, onPress }: { titre: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} hitSlop={10}>
      <Text style={styles.lien}>{titre}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  plein: { flex: 1, backgroundColor: "#f6f8fa" },
  centre: { alignItems: "center", justifyContent: "center" },
  page: { padding: 16, gap: 12 },
  titre: { fontSize: 26, fontWeight: "800", color: "#1f2328" },
  section: { fontSize: 17, fontWeight: "700", color: "#1f2328" },
  texte: { fontSize: 15, color: "#1f2328", lineHeight: 21, flexShrink: 1 },
  petit: { fontSize: 13, color: "#59636e" },
  erreur: { fontSize: 14, color: "#d1242f" },
  code: { fontSize: 32, fontWeight: "800", letterSpacing: 4, color: "#1f2328" },
  carte: { backgroundColor: "#fff", borderRadius: 12, padding: 14, gap: 8 },
  rangee: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  champ: { borderWidth: 1, borderColor: "#d1d9e0", borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16, backgroundColor: "#fff" },
  bouton: { backgroundColor: "#d1242f", borderRadius: 12, paddingVertical: 12, paddingHorizontal: 20, alignItems: "center" },
  petitBouton: { backgroundColor: "#d1242f", borderRadius: 10, paddingVertical: 11, paddingHorizontal: 14 },
  boutonTexte: { color: "#fff", fontSize: 16, fontWeight: "700" },
  lien: { color: "#1f6feb", fontSize: 15, fontWeight: "600" },
  ligneFil: { backgroundColor: "#fff", borderRadius: 10, padding: 12, gap: 2 },
});
