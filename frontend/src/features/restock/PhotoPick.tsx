import type { ReactNode } from "react";
import { Box, Button, FileUpload, Flex, HStack, Icon, IconButton, Image, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { Camera, X } from "lucide-react";

import type { DoorPhoto } from "./doorPhoto";
import { useDoorPhoto } from "./useDoorPhoto";

// ONE PHOTO TAKEN AT THE DOOR — the broken units' (a-broken-product-carries-a-photo); the courier's slip is the drop box
// beside it (PhotoDrop). One per thing, replaced rather than added to, as the restock's Foto resi is.
// Optional wherever it sits: it never holds an act up — only an upload still running does, for the seconds it runs.
//
// On a phone the picker opens the CAMERA (`capture`): the person is standing over the box, and a gallery is one more step
// between them and the picture.
//
// KEPT, the way the restock's label photo is — see useDoorPhoto.
//
// `box` — A BOX ACROSS THE FORM, the whole box the button (the-cod-form-is-drawn-after-the-mock): the
// camera and *Tambah Foto* in it while empty; the photo, its name, ✕ and Ganti in it once picked. Without it, the small
// button beside the photo it always was (the broken units).
//
// A photo the restock ALREADY keeps (no file here — the slip noted at Tiba, as Terima opens with it) is shown from its
// signed link, named as kept; it is replaced or removed like any other.
export function PhotoPick({
  value,
  onChange,
  uploadTo,
  alt,
  mark,
  box = false,
  testId,
}: {
  value: DoorPhoto | null;
  onChange: (photo: DoorPhoto | null) => void;
  /** The team the photo is kept under — given, a pick is uploaded at once; absent, it is only shown. */
  uploadTo?: bigint;
  /** What the picture shows — said to a screen reader. */
  alt: string;
  mark?: ReactNode;
  /** A box across the form, the whole box the button while empty — see above. */
  box?: boolean;
  /**
   * `<testId>-pick`, `<testId>-input`, `<testId>-shown` (its `data-state`: `kept`, `uploading` or `shown`),
   * `<testId>-remove`.
   */
  testId: string;
}) {
  const { t } = useTranslation();
  const { file, shown, busy, pickerKey, pick, state } = useDoorPhoto({ value, onChange, uploadTo });

  // The empty box IS the picker's button.
  const wholeBox = box && !value;

  return (
    <Flex
      gap="2"
      align="center"
      wrap="wrap"
      w={box ? "full" : undefined}
      // Once picked, the box frames the photo and its buttons.
      {...(box && value ? { borderWidth: "1px", borderColor: "border", rounded: "control", p: "3" } : {})}
      data-testid={testId}
    >
      {value && (
        <HStack gap="2" minW="0" flex="1" data-state={state} data-testid={`${testId}-shown`}>
          {shown ? (
            <Image src={shown} alt={alt} boxSize="12" objectFit="cover" borderRadius="md" opacity={busy ? 0.6 : 1} />
          ) : (
            <Box boxSize="12" borderRadius="md" bg="bg.muted" flexShrink={0} />
          )}
          <Text fontSize="xs" color="fg.muted" lineClamp={1} minW="0">
            {file ? file.name : t("restock.photo.kept")}
          </Text>
          <IconButton
            size="xs"
            variant="ghost"
            aria-label={t("restock.photo.remove")}
            data-testid={`${testId}-remove`}
            // Not while it uploads: the upload would land after and put the photo back.
            disabled={busy}
            onClick={() => onChange(null)}
          >
            <Icon as={X} boxSize="4" />
          </IconButton>
        </HStack>
      )}

      {/* Remounted per pick (and after every upload), so picking the same file twice is still a pick. */}
      <FileUpload.Root
        key={`${file ? `${file.name}:${file.lastModified}` : value ? `kept:${value.documentId}` : "none"}:${pickerKey}`}
        accept="image/*"
        capture="environment"
        maxFiles={1}
        disabled={busy}
        onFileChange={(details) => {
          const picked = details.acceptedFiles[0];
          if (picked) pick(picked);
        }}
        w={wholeBox ? "full" : "auto"}
      >
        <FileUpload.HiddenInput data-testid={`${testId}-input`} />
        <FileUpload.Trigger asChild>
          {wholeBox ? (
            <Button
              variant="outline"
              w="full"
              h="auto"
              py="3"
              justifyContent="flex-start"
              fontWeight="bold"
              loading={busy}
              data-testid={`${testId}-pick`}
            >
              <Icon as={Camera} boxSize="4" />
              {t("restock.photo.add")}
            </Button>
          ) : (
            <Button size="xs" variant="outline" loading={busy} data-testid={`${testId}-pick`}>
              <Icon as={Camera} boxSize="4" />
              {value ? t("restock.photo.replace") : t("restock.photo.add")}
            </Button>
          )}
        </FileUpload.Trigger>
      </FileUpload.Root>

      {mark}
    </Flex>
  );
}
