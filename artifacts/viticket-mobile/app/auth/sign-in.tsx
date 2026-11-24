import React, { useEffect, useState } from "react";
import { Platform, View } from "react-native";
import * as AuthSession from "expo-auth-session";
import * as WebBrowser from "expo-web-browser";
import { Feather } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter, type Href } from "expo-router";
import { useSignIn, useSSO } from "@clerk/expo";
import { AppButton, BodyText, BrandHeader, Field, Heading, InlineLink, Notice, Page, Panel } from "@/components/ui";
import { useColors } from "@/hooks/useColors";
import { safeReturnTo } from "@/lib/format";

WebBrowser.maybeCompleteAuthSession();

function messageFrom(error: unknown): string {
  if (error instanceof Error) return error.message;
  const first = (error as { errors?: { longMessage?: string; message?: string }[] } | null)?.errors?.[0];
  return first?.longMessage ?? first?.message ?? "Sign-in could not be completed. Check your details and try again.";
}

export default function SignInScreen() {
  const params = useLocalSearchParams<{ returnTo?: string }>();
  const returnTo = safeReturnTo(params.returnTo);
  const router = useRouter();
  const colors = useColors();
  const { signIn, fetchStatus } = useSignIn();
  const { startSSOFlow } = useSSO();
  const [emailAddress, setEmailAddress] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [verificationStep, setVerificationStep] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (Platform.OS !== "android") return;
    void WebBrowser.warmUpAsync();
    return () => { void WebBrowser.coolDownAsync(); };
  }, []);

  const finalize = async () => {
    await signIn.finalize({
      navigate: ({ session }) => {
        if (session?.currentTask) {
          setError("Your account needs one more security step. Complete it in your account, then return to ViTicket.");
          return;
        }
        router.replace(returnTo as Href);
      },
    });
  };

  const submit = async () => {
    setBusy(true);
    setError("");
    try {
      const result = await signIn.password({ emailAddress: emailAddress.trim(), password });
      if (result.error) {
        setError(messageFrom(result.error));
      } else if (signIn.status === "complete") {
        await finalize();
      } else if (signIn.status === "needs_client_trust" || signIn.status === "needs_second_factor") {
        const emailFactor = signIn.supportedSecondFactors?.find((factor) => factor.strategy === "email_code");
        if (!emailFactor) {
          setError("This account requires a verification method not available in the app. Sign in through the ViTicket website to continue.");
        } else {
          await signIn.mfa.sendEmailCode();
          setVerificationStep(true);
        }
      } else {
        setError("Your sign-in needs another account detail. Please try again or contact ViTicket support.");
      }
    } catch (err) {
      setError(messageFrom(err));
    } finally {
      setBusy(false);
    }
  };

  const verifyCode = async () => {
    setBusy(true);
    setError("");
    try {
      const result = await signIn.mfa.verifyEmailCode({ code: code.trim() });
      if (result.error) setError(messageFrom(result.error));
      else if (signIn.status === "complete") await finalize();
      else setError("The code was accepted, but the account is not ready yet. Try again or sign in on the website.");
    } catch (err) {
      setError(messageFrom(err));
    } finally {
      setBusy(false);
    }
  };

  const google = async () => {
    setBusy(true);
    setError("");
    try {
      const redirectUrl = AuthSession.makeRedirectUri({
        scheme: Platform.OS === "web" ? undefined : "viticket-mobile",
        path: "oauth",
      });
      const result = await startSSOFlow({ strategy: "oauth_google", redirectUrl });
      if (result.createdSessionId) {
        await result.setActive?.({
          session: result.createdSessionId,
          navigate: ({ session }) => {
            if (session?.currentTask) {
              setError("Your Google sign-in needs another security step. Sign in through the ViTicket website to continue.");
              return;
            }
            router.replace(returnTo as Href);
          },
        });
      } else {
        setError("Google sign-in needs an additional verification step. Try email and password or use the website.");
      }
    } catch (err) {
      setError(messageFrom(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Page>
      <BrandHeader right={<InlineLink label="Create account" onPress={() => router.push({ pathname: "/auth/sign-up", params: { returnTo } })} />} />
      <Heading eyebrow="Welcome back" title={verificationStep ? "Verify it’s you" : "Sign in"} subtitle={verificationStep ? `Enter the code sent to ${emailAddress}.` : "Sign in to reserve tickets and access your passes."} />
      <Panel>
        {verificationStep ? (
          <>
            <Field label="Email verification code" value={code} onChangeText={setCode} keyboardType="number-pad" autoComplete="one-time-code" testID="input-auth-code" />
            <AppButton label="Verify and continue" onPress={() => void verifyCode()} loading={busy || fetchStatus === "fetching"} disabled={!code.trim()} testID="button-verify-code" />
            <BodyText style={{ color: colors.mutedForeground, fontSize: 12, textAlign: "center" }}>If the code does not arrive, check your inbox and spam folder.</BodyText>
          </>
        ) : (
          <>
            <Field label="Email address" value={emailAddress} onChangeText={setEmailAddress} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete="email" placeholder="you@example.com" testID="input-auth-email" />
            <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" placeholder="Your password" testID="input-auth-password" />
            <AppButton label="Sign in" onPress={() => void submit()} loading={busy || fetchStatus === "fetching"} disabled={!emailAddress.trim() || !password} testID="button-sign-in" />
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <View style={{ flex: 1, height: 1, backgroundColor: colors.border }} />
              <BodyText style={{ color: colors.mutedForeground, fontSize: 11 }}>OR</BodyText>
              <View style={{ flex: 1, height: 1, backgroundColor: colors.border }} />
            </View>
            <AppButton
              label="Continue with Google"
              secondary
              onPress={() => void google()}
              loading={busy}
              icon={<Feather name="globe" size={16} color={colors.foreground} />}
              testID="button-google-sign-in"
            />
            <BodyText style={{ color: colors.mutedForeground, fontSize: 11, lineHeight: 17, textAlign: "center" }}>Google sign-in availability depends on the ViTicket account’s configured login providers.</BodyText>
          </>
        )}
        {error ? <Notice tone="warning">{error}</Notice> : null}
      </Panel>
      <BodyText style={{ color: colors.mutedForeground, textAlign: "center", fontSize: 12 }}>Your account and ticket details are protected by secure sign-in.</BodyText>
      <View nativeID="clerk-captcha" />
    </Page>
  );
}
