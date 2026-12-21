import React, { useEffect, useRef } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ClerkLoaded, ClerkProvider, useAuth } from "@clerk/expo";
import { tokenCache } from "@clerk/expo/token-cache";
import { DMSans_400Regular, DMSans_500Medium, DMSans_600SemiBold, DMSans_700Bold, useFonts } from "@expo-google-fonts/dm-sans";
import { setAuthTokenGetter, setBaseUrl, useRecordSiteVisit } from "@workspace/api-client-react";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { SavedEventsProvider } from "@/lib/saved-events";
import { useColors } from "@/hooks/useColors";
import { usePathname } from "expo-router";
import { classifyMobileVisitPath, getMobileVisitorId } from "@/lib/site-visits";

const domain = process.env.EXPO_PUBLIC_DOMAIN;
const apiDomain = process.env.EXPO_PUBLIC_API_DOMAIN || domain;
if (apiDomain) setBaseUrl(`https://${apiDomain}`);

const publishableKey = process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY ?? "";
const proxyUrl = process.env.EXPO_PUBLIC_CLERK_PROXY_URL || undefined;

void SplashScreen.preventAutoHideAsync();

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 20_000, retry: 1, refetchOnWindowFocus: false },
  },
});

function AuthTokenBridge() {
  const { getToken } = useAuth();
  useEffect(() => {
    setAuthTokenGetter(() => getToken());
    return () => setAuthTokenGetter(null);
  }, [getToken]);
  return null;
}

function MobileVisitTracker() {
  const pathname = usePathname();
  const recordVisit = useRecordSiteVisit({ mutation: { retry: false } });
  const mutateRef = useRef(recordVisit.mutate);
  const lastPath = useRef<string | null>(null);
  mutateRef.current = recordVisit.mutate;

  useEffect(() => {
    if (lastPath.current === pathname) return;
    lastPath.current = pathname;
    const route = classifyMobileVisitPath(pathname);
    if (!route) return;
    void getMobileVisitorId().then((visitorId) => {
      if (visitorId) mutateRef.current({ data: { visitorId, channel: "mobile", route } });
    });
  }, [pathname]);

  return null;
}

function RootLayoutNav() {
  const colors = useColors();
  return (
    <>
      <StatusBar style="light" />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.background },
          animation: "slide_from_right",
        }}
      >
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="event/[id]" />
        <Stack.Screen name="checkout/[id]" />
        <Stack.Screen name="tickets/[id]" />
        <Stack.Screen name="auth/sign-in" />
        <Stack.Screen name="auth/sign-up" />
      </Stack>
    </>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    DMSans_400Regular,
    DMSans_500Medium,
    DMSans_600SemiBold,
    DMSans_700Bold,
  });

  useEffect(() => {
    if (fontsLoaded || fontError) void SplashScreen.hideAsync();
  }, [fontsLoaded, fontError]);

  if (!fontsLoaded && !fontError) return null;

  return (
    <ClerkProvider publishableKey={publishableKey} tokenCache={tokenCache} proxyUrl={proxyUrl}>
      <ClerkLoaded>
        <SafeAreaProvider>
          <ErrorBoundary>
            <QueryClientProvider client={queryClient}>
              <GestureHandlerRootView style={{ flex: 1 }}>
                <KeyboardProvider>
                  <AuthTokenBridge />
                  <SavedEventsProvider>
                    <RootLayoutNav />
                    <MobileVisitTracker />
                  </SavedEventsProvider>
                </KeyboardProvider>
              </GestureHandlerRootView>
            </QueryClientProvider>
          </ErrorBoundary>
        </SafeAreaProvider>
      </ClerkLoaded>
    </ClerkProvider>
  );
}
