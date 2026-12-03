import { ThemedView } from "@/components/themed-view";
import * as Api from "@/lib/_core/api";
import * as Auth from "@/lib/_core/auth";
import * as Linking from "expo-linking";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Text } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

export default function OAuthCallback() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    code?: string;
    state?: string;
    error?: string;
    sessionToken?: string;
    user?: string;
  }>();
  const [status, setStatus] = useState<"processing" | "success" | "error">("processing");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handled = useRef<string | null>(null);
  useEffect(() => {
    const handleCallback = async () => {
      try {
        if (params.sessionToken || params.user) throw new Error("Direkte Tokenübergabe ist nicht erlaubt. Bitte Anmeldung neu starten.");
        let code = typeof params.code === "string" ? params.code : null;
        let state = typeof params.state === "string" ? params.state : null;
        if (params.error) throw new Error("Die Anmeldung wurde nicht abgeschlossen.");
        if (!code || !state) {
          const initial = await Linking.getInitialURL();
          if (initial) {
            const url = new URL(initial);
            if (url.searchParams.has("sessionToken") || url.searchParams.has("user")) throw new Error("Bitte Anmeldung neu starten.");
            code = url.searchParams.get("code"); state = url.searchParams.get("state");
          }
        }
        if (!code || !state) throw new Error("Anmeldecode oder sicherer State fehlt.");
        if (handled.current === state) return;
        handled.current = state;
        const result = await Api.exchangeOAuthCode(code, state);
        if (!result.sessionToken || !result.user) throw new Error("Anmeldung konnte nicht bestätigt werden.");
        await Auth.setSessionToken(result.sessionToken);
        await Auth.setUserInfo({ ...result.user, lastSignedIn: new Date(result.user.lastSignedIn || Date.now()) });
        setStatus("success"); router.replace("/(tabs)");
      } catch (error) {
        setStatus("error"); setErrorMessage(error instanceof Error ? error.message : "Anmeldung fehlgeschlagen");
      }
    };
    void handleCallback();
  }, [params.code, params.state, params.error, params.sessionToken, params.user, router]);

  return (
    <SafeAreaView className="flex-1" edges={["top", "bottom", "left", "right"]}>
      <ThemedView className="flex-1 items-center justify-center gap-4 p-5">
        {status === "processing" && (
          <>
            <ActivityIndicator size="large" />
            <Text className="mt-4 text-base leading-6 text-center text-foreground">
              Completing authentication...
            </Text>
          </>
        )}
        {status === "success" && (
          <>
            <Text className="text-base leading-6 text-center text-foreground">
              Authentication successful!
            </Text>
            <Text className="text-base leading-6 text-center text-foreground">
              Redirecting...
            </Text>
          </>
        )}
        {status === "error" && (
          <>
            <Text className="mb-2 text-xl font-bold leading-7 text-error">
              Authentication failed
            </Text>
            <Text className="text-base leading-6 text-center text-foreground">
              {errorMessage}
            </Text>
          </>
        )}
      </ThemedView>
    </SafeAreaView>
  );
}
