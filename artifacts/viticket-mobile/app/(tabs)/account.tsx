import React from "react";
import { View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { useAuth, useClerk, useUser } from "@clerk/expo";
import { useGetAccount } from "@workspace/api-client-react";
import { AuthRequired } from "@/components/AuthRequired";
import { AppButton, BodyText, BrandHeader, Heading, LoadingState, Notice, Page, Panel } from "@/components/ui";
import { useColors } from "@/hooks/useColors";

export default function AccountScreen() {
  const { isSignedIn, userId } = useAuth();
  const { user } = useUser();
  const { signOut } = useClerk();
  const colors = useColors();
  const account = useGetAccount({ query: { enabled: Boolean(userId) } });

  return (
    <Page tabs>
      <BrandHeader />
      <Heading eyebrow="Profile" title="Your account" subtitle="Your ViTicket identity and account details." />
      {!isSignedIn ? <AuthRequired title="Sign in to see your profile" message="Use your ViTicket account to access saved events, bookings, and tickets." /> : null}
      {isSignedIn && user ? (
        <>
          <Panel>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 13 }}>
              <View style={{ height: 52, width: 52, borderRadius: 6, backgroundColor: colors.secondary, alignItems: "center", justifyContent: "center" }}>
                <Feather name="user" size={22} color={colors.primary} />
              </View>
              <View style={{ flex: 1, gap: 3 }}>
                <BodyText style={{ fontFamily: "DMSans_700Bold", fontSize: 17 }}>{user.fullName || "ViTicket user"}</BodyText>
                <BodyText style={{ color: colors.mutedForeground, fontSize: 12 }}>{user.primaryEmailAddress?.emailAddress ?? "No email address"}</BodyText>
              </View>
            </View>
          </Panel>
          {account.isLoading ? <LoadingState label="Loading account access…" /> : account.isError ? <Notice tone="warning">Your profile is available, but account access details could not be loaded. {account.error.message}</Notice> : (
            <Panel>
              <BodyText style={{ fontFamily: "DMSans_700Bold", fontSize: 15 }}>Account access</BodyText>
              <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 12 }}>
                <BodyText style={{ color: colors.mutedForeground }}>Role</BodyText>
                <BodyText style={{ fontFamily: "DMSans_600SemiBold", textTransform: "capitalize" }}>{account.data?.role ?? "Buyer"}</BodyText>
              </View>
            </Panel>
          )}
          <Panel>
            <BodyText style={{ fontFamily: "DMSans_700Bold", fontSize: 15 }}>Account and security</BodyText>
            <BodyText style={{ color: colors.mutedForeground, lineHeight: 19, fontSize: 13 }}>Your sign-in is protected by ViTicket’s account provider. Sign out on shared devices.</BodyText>
          </Panel>
          <View style={{ flex: 1, minHeight: 42 }} />
          <AppButton
            label="Sign out"
            secondary
            icon={<Feather name="log-out" size={16} color={colors.foreground} />}
            onPress={() => void signOut()}
            testID="button-sign-out"
          />
        </>
      ) : null}
    </Page>
  );
}
