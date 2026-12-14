import { useState } from "react";
import { Avatar, Button, FileUpload, HStack, Icon, Stack, Text } from "@chakra-ui/react";
import { Camera } from "lucide-react";
import { useTranslation } from "react-i18next";
import { rpcError, userClient } from "../../../api/clients";
import { DocumentResourceType } from "../../../gen/warehouse/document/v1/document_pb";
import { useDocumentUpload } from "../../../features/documents/useDocumentUpload";
import { useTeam } from "../../../features/team/TeamContext";
import { toaster } from "../../../components/feedback/Toaster";

interface ProfilePictureProps {
  avatarUrl?: string;
  name?: string;
  onUpdated: (newAvatarUrl: string) => void;
}

// ProfilePicture shows the caller's avatar and lets them replace it.
//
// The upload is TWO-PHASE against document_service, exactly as the contract demands: RequestUpload
// hands back a short-lived storage URL, the browser PUTs the raw bytes straight there (the server
// never touches them), then ConfirmUpload turns the pending row into a finished Document. Only then
// do we point the profile at the (compact) thumbnail via UpdateProfile.
//
// The upload is SCOPED to the current team — document_service reads team_id from the request body
// (the (use_scope) option), so with no current team there is nothing to scope to and the control
// is disabled.
export function ProfilePicture({ avatarUrl, name, onUpdated }: ProfilePictureProps) {
  const { t } = useTranslation();
  const { current } = useTeam();
  const [busy, setBusy] = useState(false);
  // RequestUpload → PUT the bytes → ConfirmUpload — every document's one hook (#244), scoped to the current team.
  const { upload: uploadDocument } = useDocumentUpload({
    teamId: current?.teamId ?? 0n,
    resourceType: DocumentResourceType.PROFILE_PICTURE,
  });

  const noTeam = !current;

  async function upload(file: File) {
    if (!current) {
      return;
    }

    setBusy(true);

    try {
      // 1–3. Upload the file into document storage and confirm it.
      const doc = await uploadDocument(file);

      // Prefer the compact thumbnail (that is the whole point of an avatar); fall back to the
      // full public URL if the server did not emit one.
      const url = doc.thumbnailUrl || doc.publicUrl;

      // 4. Point the profile at it.
      await userClient.updateProfile({ avatarUrl: url });

      onUpdated(url);
      toaster.create({ type: "success", title: t("account.profilePictureUpdated") });
    } catch (err) {
      toaster.create({ type: "error", title: t("account.uploadFailed"), description: rpcError(err) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <HStack gap="card" align="center">
      <Avatar.Root size="2xl" colorPalette="brand" data-testid="profile-picture">
        <Avatar.Fallback name={name} />
        <Avatar.Image src={avatarUrl || undefined} alt={name} />
      </Avatar.Root>

      <Stack gap="1">
        <FileUpload.Root
          accept="image/*"
          disabled={busy || noTeam}
          onFileChange={(details) => {
            const file = details.acceptedFiles[0];

            if (file) {
              void upload(file);
            }
          }}
        >
          <FileUpload.HiddenInput />
          <FileUpload.Trigger asChild>
            <Button
              variant="outline"
              colorPalette="brand"
              loading={busy}
              disabled={noTeam}
              data-testid="change-picture"
            >
              <Icon as={Camera} />
              {t("account.changePicture")}
            </Button>
          </FileUpload.Trigger>
        </FileUpload.Root>

        <Text color="fg.muted" fontSize="xs">
          {noTeam ? t("account.selectTeamForPicture") : t("account.pictureHint")}
        </Text>
      </Stack>
    </HStack>
  );
}
