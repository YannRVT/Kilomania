// Boutique de packs de pignons (phase 20). Le store (via RevenueCat) encaisse ; le serveur ne crédite
// qu'après avoir vérifié le reçu auprès de RevenueCat. L'app n'ajoute jamais de pignons elle-même.
import { useEffect, useState } from "react";
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import Purchases, { PURCHASES_ERROR_CODE, type PurchasesError, type PurchasesStoreProduct } from "react-native-purchases";
import { api, ErreurServeur, identifiantJoueur, type VueAchats, type VueBoutique } from "./api";

const CLE_REVENUECAT = Platform.OS === "ios" ? process.env.EXPO_PUBLIC_REVENUECAT_IOS : process.env.EXPO_PUBLIC_REVENUECAT_ANDROID;

/** Configure RevenueCat une fois, avec l'identifiant du joueur : le serveur retrouve ainsi ses reçus. */
let configuration: Promise<void> | null = null;
function configurer(): Promise<void> {
  if (!CLE_REVENUECAT) return Promise.reject(new Error("La boutique n'est pas disponible sur cette version de l'app."));
  configuration ??= identifiantJoueur().then((appUserID) => Purchases.configure({ apiKey: CLE_REVENUECAT, appUserID }));
  return configuration.catch((e) => {
    configuration = null;
    throw e;
  });
}

function messageStore(e: unknown): string | null {
  const err = e as Partial<PurchasesError>;
  switch (err.code) {
    case PURCHASES_ERROR_CODE.PURCHASE_CANCELLED_ERROR:
      return "Achat annulé. Rien n'a été débité, ton solde n'a pas changé.";
    case PURCHASES_ERROR_CODE.PAYMENT_PENDING_ERROR:
      return "Demande envoyée : l'achat attend l'autorisation d'un parent. Les pignons arriveront dès qu'il sera accepté.";
    case PURCHASES_ERROR_CODE.PURCHASE_NOT_ALLOWED_ERROR:
      return "Les achats ne sont pas autorisés sur cet appareil (contrôle parental ou réglages du store).";
    case undefined:
      return null;
    default:
      return "L'achat n'a pas abouti. Aucun pignon n'a été crédité ni débité : réessaie dans un instant.";
  }
}

const enTexte = (e: unknown) => (e instanceof Error ? e.message : String(e));

function resume(r: VueAchats): string | null {
  if (!r.credites.length) return null;
  const total = r.credites.reduce((s, c) => s + c.pignons, 0);
  return `+${total.toLocaleString("fr-FR")} pignons crédités (${r.credites.map((c) => c.pack).join(", ")}).`;
}

export function EcranBoutique({ onFermer, onCredit }: { onFermer: () => void; onCredit: () => void }) {
  const [vue, setVue] = useState<VueBoutique | null>(null);
  const [produits, setProduits] = useState<Map<string, PurchasesStoreProduct>>(new Map());
  const [message, setMessage] = useState<{ texte: string; erreur: boolean } | null>(null);
  const [occupe, setOccupe] = useState<string | null>(null);

  useEffect(() => {
    api
      .boutique()
      .then(async (v) => {
        setVue(v);
        if (!v.disponible) return;
        await configurer();
        const p = await Purchases.getProducts(v.packs.map((x) => x.produit), Purchases.PRODUCT_CATEGORY.NON_SUBSCRIPTION);
        setProduits(new Map(p.map((x) => [x.identifier, x])));
      })
      .catch((e) => setMessage({ texte: enTexte(e), erreur: true }));
  }, []);

  /** Le serveur vérifie les reçus et crédite ce qui ne l'a pas encore été. */
  async function synchroniser() {
    const r = await api.synchroniserAchats();
    setVue(r);
    if (r.credites.length) onCredit();
    return r;
  }

  async function acheter(produit: string) {
    const p = produits.get(produit);
    if (!p) return setMessage({ texte: "Ce pack n'est pas proposé par le store pour le moment.", erreur: true });
    setMessage(null);
    setOccupe(produit);
    try {
      await Purchases.purchaseStoreProduct(p);
    } catch (e) {
      setOccupe(null);
      return setMessage({ texte: messageStore(e) ?? enTexte(e), erreur: (e as PurchasesError).code !== PURCHASES_ERROR_CODE.PAYMENT_PENDING_ERROR });
    }
    try {
      const r = await synchroniser();
      setMessage({ texte: resume(r) ?? "Achat reçu : les pignons arrivent dès que le store le confirme.", erreur: false });
    } catch (e) {
      // Payé mais pas encore crédité : le reçu reste chez RevenueCat, « Restaurer » le créditera (une seule fois).
      setMessage({ texte: `${enTexte(e)} Ton achat est conservé : touche « Restaurer mes achats » pour le récupérer.`, erreur: true });
    } finally {
      setOccupe(null);
    }
  }

  async function restaurer() {
    setMessage(null);
    setOccupe("restaurer");
    try {
      await configurer();
      await Purchases.restorePurchases();
      const r = await synchroniser();
      setMessage({ texte: resume(r) ?? "Tous tes achats sont déjà crédités.", erreur: false });
    } catch (e) {
      setMessage({ texte: messageStore(e) ?? enTexte(e), erreur: true });
    } finally {
      setOccupe(null);
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.page}>
      <View style={styles.entete}>
        <Text style={styles.titre}>Pignons</Text>
        <Pressable accessibilityRole="button" onPress={onFermer} hitSlop={12}>
          <Text style={styles.lien}>Retour au ravito</Text>
        </Pressable>
      </View>
      {!vue ? (
        message ? null : <ActivityIndicator />
      ) : (
        <>
          <Text style={styles.solde}>{vue.pignons.toLocaleString("fr-FR")} pignons</Text>
          {vue.premierAchatDouble && <Text style={styles.bonus}>Premier achat : pignons doublés, une seule fois.</Text>}
          {!vue.disponible && <Text style={styles.aide}>La boutique n'est pas disponible pour le moment.</Text>}
        </>
      )}
      {message && <Text style={message.erreur ? styles.erreur : styles.ok}>{message.texte}</Text>}
      {vue?.packs.map((p) => (
        <View key={p.produit} style={styles.pack}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={styles.nom}>{p.nom}</Text>
            <Text style={styles.pignons}>
              {p.pignonsCredites.toLocaleString("fr-FR")} pignons
              {p.pignonsCredites !== p.pignons && <Text style={styles.barre}> {p.pignons.toLocaleString("fr-FR")}</Text>}
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Acheter le pack ${p.nom}, ${p.pignonsCredites} pignons, pour ${p.euros} euros`}
            disabled={!vue.disponible || occupe !== null}
            onPress={() => void acheter(p.produit)}
            style={[styles.acheter, (!vue.disponible || occupe !== null) && { opacity: 0.5 }]}
          >
            {occupe === p.produit ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.acheterTexte}>{produits.get(p.produit)?.priceString ?? `${p.euros.toFixed(2).replace(".", ",")} €`}</Text>
            )}
          </Pressable>
        </View>
      ))}
      {vue?.disponible && (
        <Pressable accessibilityRole="button" disabled={occupe !== null} onPress={() => void restaurer()} hitSlop={8}>
          <Text style={[styles.lien, { textAlign: "center" }]}>{occupe === "restaurer" ? "Restauration…" : "Restaurer mes achats"}</Text>
        </Pressable>
      )}
      <Text style={styles.aide}>
        Paiement géré par {Platform.OS === "ios" ? "l'App Store" : "Google Play"}. Pour un compte enfant, le store demande l'accord d'un parent avant
        l'achat.
      </Text>
    </ScrollView>
  );
}

/** Pignons manquants pour un article : combien, comment en gagner, et le lien vers les packs (P20-C6). */
export function PignonsManquants({ manque, onPacks }: { manque: number; onPacks: () => void }) {
  return (
    <View style={styles.manque}>
      <Text style={styles.erreur}>Il te manque {manque.toLocaleString("fr-FR")} pignons.</Text>
      <Text style={styles.aide}>
        Gagne-en en roulant : chaque nouvelle ville traversée, chaque col franchi, les défis du jour, les badges et ta ligue en rapportent.
      </Text>
      <Pressable accessibilityRole="button" onPress={onPacks} hitSlop={8}>
        <Text style={styles.lien}>Voir les packs de pignons</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { padding: 16, gap: 12 },
  entete: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between" },
  titre: { fontSize: 26, fontWeight: "800", color: "#1f2328" },
  solde: { fontSize: 16, fontWeight: "700", color: "#9a6700" },
  bonus: { fontSize: 14, fontWeight: "600", color: "#1a7f37" },
  erreur: { fontSize: 14, color: "#d1242f" },
  ok: { fontSize: 14, color: "#1a7f37" },
  pack: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: "#fff", borderRadius: 12, padding: 12 },
  nom: { fontSize: 16, fontWeight: "700", color: "#1f2328" },
  pignons: { fontSize: 14, color: "#9a6700", fontWeight: "600" },
  barre: { textDecorationLine: "line-through", color: "#8c959f", fontWeight: "400" },
  acheter: { backgroundColor: "#d1242f", borderRadius: 10, paddingVertical: 10, paddingHorizontal: 14, minWidth: 84, alignItems: "center" },
  acheterTexte: { color: "#fff", fontWeight: "700", fontSize: 14 },
  lien: { fontSize: 14, fontWeight: "600", color: "#0969da" },
  aide: { fontSize: 13, color: "#59636e" },
  manque: { gap: 6, backgroundColor: "#fff8f8", borderRadius: 12, padding: 12 },
});
