import { useState } from "react";
import type { FormEvent } from "react";
import { Box, Button, Field, Flex, Heading, Input, Spinner, Stack, Text } from "@chakra-ui/react";
import { CircleUser, KeyRound } from "lucide-react";
import { useTranslation } from "react-i18next";
import { rpcError, userClient } from "../../api/clients";
import { useAuth } from "../../features/auth/AuthContext";
import { toaster } from "../../components/feedback/Toaster";
// Every card is a section that folds from its title, as on Settings (profile-is-laid-out-as-settings).
import { FoldSection, READABLE_FIELD_MAX_W, SAVE_AT_THE_RIGHT } from "../../components/chrome/FoldSection";
import { useSeedOnce } from "../../lib/useSeedOnce";
import { usePageTitle } from "../../layouts/PageTitleProvider";
import { useProfileDetail } from "./queries";
import { ChangePasswordDialog } from "./components/ChangePasswordDialog";
import { ProfilePicture } from "./components/ProfilePicture";
import { PushNotificationsSection } from "./components/PushNotificationsSection";
import { profileFold } from "./components/profileFolds";

// ProfilePage is the caller editing THEMSELVES.
//
// Every RPC it uses (ProfileDetail, UpdateProfile, ResetPassword) has NO user_id field at all — the subject is
// always the token holder. That is not a check that can be forgotten; it is a shape that cannot
// express the wrong thing.
//
// NO AGEN AI SECTION (the-mcp-is-a-built-in-app, *Profile*; the-mcp-app-prototype-is-accepted): the person's agents and
// the URL to connect one moved to the Agen AI (MCP) app's page in Aplikasi (pages/apps/detail/ConnectorAppScreen.tsx) —
// Profile keeps Data diri, Kata sandi and Notifikasi, with no link left behind.
export function ProfilePage() {
  const { t } = useTranslation();
  // The tab reads the page's own heading, not the menu's "Profile" (the-browser-tab-names-the-page-and-its-record).
  usePageTitle({ heading: t("account.myProfile") });
  const { identity } = useAuth();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [avatarUrl, setAvatarUrl] = useState("");
  // What is STORED — the form's starting point, and what a save compares against. Only a field that differs from it
  // is sent: UpdateProfile reads an absent field as "leave alone", so a name-only save cannot blank the email or the
  // phone a password reset goes to.
  const [saved, setSaved] = useState({ name: "", email: "", phone: "" });
  const [busy, setBusy] = useState(false);

  // ProfileDetail is the caller's OWN row, email and phone included — what UserByIDs' PublicUser never carries. A query
  // hook (#122); the form takes its answer ONCE for this person, from the answer given since the page opened, so a
  // re-read never overwrites what is being typed (useSeedOnce).
  const profile = useProfileDetail({ identityId: identity?.identityId });
  const seeded = useSeedOnce(identity?.identityId.toString() ?? "", profile.isFetchedAfterMount, () => {
    // Non-fatal: the form starts empty, and a save still sends only what was typed.
    if (profile.isError) return;

    const me = profile.data;
    const stored = { name: me?.name ?? "", email: me?.email ?? "", phone: me?.phoneNumber ?? "" };

    setSaved(stored);
    setName(stored.name);
    setEmail(stored.email);
    setPhone(stored.phone);
    setAvatarUrl(me?.avatarUrl ?? "");
  });
  const loading = !seeded;

  async function save(event: FormEvent) {
    event.preventDefault();

    setBusy(true);

    try {
      const res = await userClient.updateProfile({
        name: name !== saved.name ? name : undefined,
        email: email !== saved.email ? email : undefined,
        phoneNumber: phone !== saved.phone ? phone : undefined,
      });

      // The server's answer is the new baseline — a phone comes back in its one stored form.
      const user = res.user;
      if (user) {
        setSaved({ name: user.name, email: user.email, phone: user.phoneNumber });
        setName(user.name);
        setEmail(user.email);
        setPhone(user.phoneNumber);
      }

      toaster.create({ type: "success", title: t("account.profileUpdated") });
    } catch (err) {
      toaster.create({ type: "error", title: t("account.updateFailed"), description: rpcError(err) });
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return <Spinner colorPalette="brand" />;
  }

  return (
    // FULL WIDTH, as Settings (profile-is-laid-out-as-settings): no cap on the page — the sections span the canvas, and
    // the fields keep themselves readable (READABLE_FIELD_MAX_W) rather than the page holding everything to one 448px column.
    <Stack gap="section" data-testid="profile-page">
      <Heading size="md">{t("account.myProfile")}</Heading>

      {/* DATA DIRI — the picture and the details, once two cards, now one (as Settings' Profil tim): the picture beside
          "Masuk sebagai" and the three fields, stacked where both do not fit (a phone). The picture keeps its own upload;
          Simpan saves only the fields that changed. */}
      <FoldSection {...profileFold("details")} icon={CircleUser} title={t("account.personalDetails")} testId="profile-details">
        <form onSubmit={save}>
          <Stack gap="card">
            <Flex gap="section" wrap="wrap" align="start">
              <Box flexShrink={0} maxW="full">
                <ProfilePicture
                  avatarUrl={avatarUrl || undefined}
                  name={name || identity?.username}
                  onUpdated={(newAvatarUrl) => setAvatarUrl(newAvatarUrl)}
                />
              </Box>

              <Stack gap="card" flex="1" minW="min(100%, 15rem)" maxW={READABLE_FIELD_MAX_W}>
                <Text color="fg.muted" fontSize="sm" data-testid="profile-username">
                  {t("account.signedInAs")} <strong>{identity?.username}</strong>
                </Text>

                <Field.Root>
                  <Field.Label>{t("account.name")}</Field.Label>
                  <Input value={name} data-testid="profile-name" onChange={(e) => setName(e.target.value)} />
                </Field.Root>

                <Field.Root>
                  <Field.Label>{t("account.email")}</Field.Label>
                  <Input value={email} data-testid="profile-email" onChange={(e) => setEmail(e.target.value)} />
                </Field.Root>

                <Field.Root>
                  <Field.Label>{t("account.phone")}</Field.Label>
                  <Input value={phone} data-testid="profile-phone" onChange={(e) => setPhone(e.target.value)} />
                </Field.Root>
              </Stack>
            </Flex>

            <Button type="submit" colorPalette="brand" {...SAVE_AT_THE_RIGHT} loading={busy} data-testid="save-profile">
              {t("account.save")}
            </Button>
          </Stack>
        </form>
      </FoldSection>

      {/* KATA SANDI — the warning and Ganti kata sandi (its dialog), as before; the button at its own width at the
          section's right end, as every action on a page laid out as Settings. */}
      <FoldSection {...profileFold("password")} icon={KeyRound} title={t("account.password")} testId="profile-password">
        <Stack gap="card">
          <Text color="fg.muted" fontSize="sm">
            {t("account.changePasswordWarning")}
          </Text>

          <Box alignSelf="flex-end">
            <ChangePasswordDialog />
          </Box>
        </Stack>
      </FoldSection>

      {/* NOTIFIKASI — the person's own Notifikasi push switch (the-notifications-are-pushed-through-fcm), live since
          #335: this browser's permission and the person's switch, from the app's notification feed. */}
      <PushNotificationsSection />
    </Stack>
  );
}
