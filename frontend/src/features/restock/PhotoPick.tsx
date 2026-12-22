import { useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Box, Button, FileUpload, Flex, HStack, Icon, IconButton, Image, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { Camera, Crop, FileText, X } from "lucide-react";

import { ImageCropDialog } from "../../components/inputs/ImageCropDialog";
import { useReceiptUpload } from "../../components/orders/ReceiptUpload";
import type { DoorPhoto } from "./doorPhoto";

// ONE PHOTO TAKEN AT THE DOOR — the broken units' (a-broken-product-carries-a-photo) and the courier's slip
// (the-courier-slip-has-an-optional-photo). One per thing, replaced rather than added to, as the restock's Foto resi is.
// Optional wherever it sits: it never holds an act up — only an upload still running does, for the seconds it runs.
//
// On a phone the picker opens the CAMERA (`capture`): the person is standing over the box, and a gallery is one more step
// between them and the picture.
//
// KEPT, the way the restock's label photo is (`uploadTo` — the warehouse's team): the moment a photo is picked it goes up
// through document_service's two-phase upload, an order receipt as the label photo's ReceiptUpload stores it
// (useReceiptUpload: the same 15 MB ceiling, the same refusal), and the act — Terima, or Tandai Tiba for the slip
// (the-courier-charge-is-noted-at-tiba-and-final-at-terima) — sends its document id. A failed upload is said in a toast
// and the photo goes back to what it was. WITHOUT `uploadTo` the file is only shown, never uploaded: an upload nothing
// points at is a file nobody can find again.
//
// `box` — A BOX ACROSS THE FORM, the whole box the button (the courier's slip, the-cod-form-is-drawn-after-the-mock): the
// camera and *Tambah Foto* in it while empty; the photo, its name, ✕ and Ganti in it once picked. Without it, the small
// button beside the photo it always was (the broken units).
//
// A photo the restock ALREADY keeps (no file here — the slip noted at Tiba, as Terima opens with it) is shown from its
// signed link, named as kept; it is replaced or removed like any other.
//
// WITH `crop` the preview is bigger and carries a Crop button; what it leaves of the photo is a new pick, sent the same way.
export function PhotoPick({
  value,
  onChange,
  uploadTo,
  fromGallery,
  pdf,
  crop,
  alt,
  mark,
  box = false,
  testId,
}: {
  value: DoorPhoto | null;
  onChange: (photo: DoorPhoto | null) => void;
  /** The team the photo is kept under — given, a pick is uploaded at once; absent, it is only shown. */
  uploadTo?: bigint;
  /** Lets a phone choose a picture it already has, instead of going straight to the camera. */
  fromGallery?: boolean;
  /** A PDF is taken too — named, not drawn. */
  pdf?: boolean;
  /** The picture can be cropped, from a button on its preview. */
  crop?: boolean;
  /** What the picture shows — said to a screen reader. */
  alt: string;
  mark?: ReactNode;
  /** A box across the form, the whole box the button while empty — see above. */
  box?: boolean;
  /**
   * `<testId>-pick`, `<testId>-input`, `<testId>-shown` (its `data-state`: `kept`, `uploading` or `shown`),
   * `<testId>-remove`, `<testId>-crop`.
   */
  testId: string;
}) {
  const { t } = useTranslation();
  const file = value?.file ?? null;
  // A local preview of the picked file, released when it is replaced or the control goes.
  const url = useMemo(() => (file ? URL.createObjectURL(file) : ""), [file]);
  useEffect(() => () => (url ? URL.revokeObjectURL(url) : undefined), [url]);
  // What is shown: the picked file, or — for a photo the restock already keeps — its signed link ("" until read).
  const shown = url || (value?.link ?? "");
  const isPdf = file?.type === "application/pdf";
  const bigPreview = crop && shown !== "" && !isPdf;

  // What was there before the pick — put back if its upload fails — and the file being sent.
  const before = useRef<DoorPhoto | null>(null);
  const sending = useRef<File | null>(null);

  const { upload, busy, pickerKey } = useReceiptUpload({
    teamId: uploadTo ?? 0n,
    failedTitle: t("restock.photo.uploadFailed"),
    // The upload has started (past the size check): show the photo at once, still uploading.
    onFile: (started) => {
      if (started) {
        sending.current = started;
        onChange({ file: started, documentId: "" });
        return;
      }
      // It failed — said in the hook's toast — so the photo goes back to what it was.
      onChange(before.current);
    },
    onChange: (receipt) => {
      if (sending.current) onChange({ file: sending.current, documentId: receipt.documentId });
    },
  });

  function pick(picked: File) {
    if (uploadTo === undefined) {
      onChange({ file: picked, documentId: "" });
      return;
    }

    before.current = value;
    void upload(picked);
  }

  const state = !value ? "" : uploadTo === undefined ? "shown" : value.documentId ? "kept" : "uploading";

  // Read from the VALUE too: unmounted mid-upload and shown again, this control has forgotten an upload that still lands.
  const uploading = busy || state === "uploading";

  const [cropping, setCropping] = useState(false);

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
      {/* On a line of its own, so the name and the buttons keep their width on a phone. */}
      {bigPreview && (
        <Flex flexBasis="full">
          <Box position="relative">
            <Image
              src={shown}
              alt={alt}
              w="44"
              h="32"
              objectFit="contain"
              bg="bg.muted"
              borderRadius="md"
              opacity={uploading ? 0.6 : 1}
            />
            <Button
              size="xs"
              // A thumb's size on a phone.
              minH={{ base: "11", md: "8" }}
              position="absolute"
              top="1"
              insetEnd="1"
              bg="blackAlpha.700"
              color="white"
              _hover={{ bg: "blackAlpha.800" }}
              disabled={uploading}
              data-testid={`${testId}-crop`}
              onClick={() => setCropping(true)}
            >
              <Icon as={Crop} boxSize="4" />
              {t("imageCrop.open")}
            </Button>
          </Box>
        </Flex>
      )}

      {value && (
        <HStack gap="2" minW="0" flex="1" data-state={state} data-testid={`${testId}-shown`}>
          {isPdf ? (
            <Icon as={FileText} boxSize="8" color="fg.muted" />
          ) : bigPreview ? null : shown ? (
            <Image src={shown} alt={alt} boxSize="12" objectFit="cover" borderRadius="md" opacity={uploading ? 0.6 : 1} />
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
            disabled={uploading}
            onClick={() => onChange(null)}
          >
            <Icon as={X} boxSize="4" />
          </IconButton>
        </HStack>
      )}

      {/* Remounted per pick (and after every upload), so picking the same file twice is still a pick. */}
      <FileUpload.Root
        key={`${file ? `${file.name}:${file.lastModified}` : value ? `kept:${value.documentId}` : "none"}:${pickerKey}`}
        accept={pdf ? "image/*,application/pdf" : "image/*"}
        capture={fromGallery ? undefined : "environment"}
        maxFiles={1}
        disabled={uploading}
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
              loading={uploading}
              data-testid={`${testId}-pick`}
            >
              <Icon as={Camera} boxSize="4" />
              {t("restock.photo.add")}
            </Button>
          ) : (
            <Button size="xs" variant="outline" loading={uploading} data-testid={`${testId}-pick`}>
              <Icon as={Camera} boxSize="4" />
              {value ? t("restock.photo.replace") : t("restock.photo.add")}
            </Button>
          )}
        </FileUpload.Trigger>
      </FileUpload.Root>

      {mark}

      {cropping && (
        <ImageCropDialog
          photo={file ?? shown}
          onClose={() => setCropping(false)}
          onCropped={(cropped) => {
            setCropping(false);
            pick(cropped);
          }}
        />
      )}
    </Flex>
  );
}
