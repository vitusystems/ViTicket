import React, { useState } from "react";
import { View } from "react-native";
import { useLocalSearchParams, useRouter, type Href } from "expo-router";
import { useSignUp } from "@clerk/expo";
import { AppButton, BodyText, BrandHeader, Field, Heading, InlineLink, Notice, Page, Panel } from "@/components/ui";
import { useColors } from "@/hooks/useColors";
import { safeReturnTo } from "@/lib/format";

function messageFrom(error: unknown): string {
  if (error instanceof Error) return error.message;
  const first = (error as { errors?: { longMessage?: string; message?: string }[] } | null)?.errors?.[0];
  return first?.longMessage ?? first?.message ?? "Your account could not be created. Check your details and try again.";
}

export default function SignUpScreen() {
  const params = useLocalSearchParams<{ returnTo?: string }>();
  const returnTo = safeReturnTo(params.returnTo);
  const router = useRouter();
  const colors = useColors();
  const { signUp, fetchStatus } = useSignUp();
  const [emailAddress, setEmailAddress] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [verificationStep, setVerificationStep] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const finalize = async () => {
    await signUp.finalize({
      navigate: ({ session }) => {
        if (session?.currentTask) {
          setError("Your account needs one more security step. Complete it in your account, then return to ViTicket.");
          return;
        }
        router.replace(returnTo as Href);
      },
    });
  };

  const createAccount = async () => {
    setBusy(true);
    setError("");
    try {
      const result = await signUp.password({ emailAddress: emailAddress.trim(), password });
      if (result.error) {
        setError(messageFrom(result.error));
        return;
      }
      const sent = await signUp.verifications.sendEmailCode();
      if (sent.error) setError(messageFrom(sent.error));
      else setVerificationStep(true);
    } catch (err) {
      setError(messageFrom(err));
    } finally {
      setBusy(false);
    }
  };

  const verifyEmail = async () => {
    setBusy(true);
    setError("");
    try {
      const result = await signUp.verifications.verifyEmailCode({ code: code.trim() });
      if (result.error) {
        setError(messageFrom(result.error));
      } else if (signUp.status === "complete") {
        await finalize();
      } else if (signUp.status === "missing_requirements") {
        setError("The email is verified, but this account needs more information. Please complete sign-up on the ViTicket website.");
      } else {
        setError("The email could not be verified. Check the code and try again.");
      }
    } catch (err) {
      setError(messageFrom(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Page>
      <BrandHeader right={<InlineLink label="Sign in" onPress={() => router.push({ pathname: "/auth/sign-in", params: { returnTo } })} />} />
      <Heading eyebrow="Join ViTicket" title={verificationStep ? "Check your email" : "Create your account"} subtitle={verificationStep ? `Enter the verification code sent to ${emailAddress}.` : "One account for your saved events, bookings, and tickets."} />
      <Panel>
        {verificationStep ? (
          <>
            <Field label="Email verification code" value={code} onChangeText={setCode} keyboardType="number-pad" autoComplete="one-time-code" testID="input-signup-code" />
            <AppButton label="Verify email" onPress={() => void verifyEmail()} loading={busy || fetchStatus === "fetching"} disabled={!code.trim()} testID="button-signup-verify" />
            <AppButton label="Send a new code" onPress={async () => {
              const result = await signUp.verifications.sendEmailCode();
              if (result.error) setError(messageFrom(result.error));
              else setError("A new verification code was sent.");
            }} secondary />
          </>
        ) : (
          <>
            <Field label="Email address" value={emailAddress} onChangeText={setEmailAddress} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete="email" placeholder="you@example.com" testID="input-signup-email" />
            <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" placeholder="Create a password" testID="input-signup-password" />
            <BodyText style={{ color: colors.mutedForeground, fontSize: 12, lineHeight: 18 }}>We’ll email you a code to verify your address before tickets can be linked to this account.</BodyText>
            <AppButton label="Create account" onPress={() => void createAccount()} loading={busy || fetchStatus === "fetching"} disabled={!emailAddress.trim() || password.length < 8} testID="button-create-account" />
          </>
        )}
        {error ? <Notice tone={error.startsWith("A new") ? "success" : "warning"}>{error}</Notice> : null}
      </Panel>
      <View nativeID="clerk-captcha" />
    </Page>
  );
}
