import { Alert, Linking, Platform } from "react-native";

import { getOwnedSeelenplanerinUrl } from "@/lib/link-security";

export async function openSeelenplanerinUrl(value: string): Promise<boolean> {
  const safeUrl = getOwnedSeelenplanerinUrl(value);

  if (!safeUrl) {
    console.warn("[Link-Sicherheit] Fremder Link blockiert:", value);
    Alert.alert(
      "Link aus Sicherheitsgründen blockiert",
      "Die App öffnet für Shop, Buchung und Angebote ausschließlich dieseelenplanerin.de.",
    );
    return false;
  }

  try {
    if (Platform.OS !== "web") {
      await Linking.openURL(safeUrl);
    } else if (typeof window !== "undefined") {
      window.open(safeUrl, "_blank", "noopener,noreferrer");
    } else {
      await Linking.openURL(safeUrl);
    }
    return true;
  } catch (error) {
    console.error("[Link-Sicherheit] Link konnte nicht geöffnet werden:", error);
    Alert.alert("Link konnte nicht geöffnet werden", "Bitte versuche es noch einmal.");
    return false;
  }
}
