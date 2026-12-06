// Push : demande l'autorisation et enregistre le jeton Expo de l'appareil auprès du serveur.
// Le serveur programme et envoie les notifications ; l'app ne fait que les recevoir.
import Constants from "expo-constants";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import { api } from "./api";

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

/** Identifiant du projet EAS, exigé par Expo pour délivrer un jeton push. */
function projetEas(): string | undefined {
  return process.env.EXPO_PUBLIC_EAS_PROJECT_ID ?? Constants.easConfig?.projectId ?? Constants.expoConfig?.extra?.eas?.projectId;
}

/** Renvoie false si le push est indisponible (refusé, simulateur, projet EAS absent). Jamais d'exception. */
export async function activerPush(): Promise<boolean> {
  try {
    const projectId = projetEas();
    if (!projectId) {
      console.warn("Push désactivé : EXPO_PUBLIC_EAS_PROJECT_ID manquant (voir le README).");
      return false;
    }
    if (Platform.OS === "android")
      await Notifications.setNotificationChannelAsync("default", { name: "Kilomania", importance: Notifications.AndroidImportance.HIGH });
    const droit = await Notifications.getPermissionsAsync();
    const statut = droit.granted ? droit.status : (await Notifications.requestPermissionsAsync()).status;
    if (statut !== "granted") return false;
    const { data } = await Notifications.getExpoPushTokenAsync({ projectId });
    await api.enregistrerAppareil(data);
    return true;
  } catch (e) {
    console.warn("Push indisponible :", e);
    return false;
  }
}
