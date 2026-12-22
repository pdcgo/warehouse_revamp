import { useState, type MouseEvent } from "react";
import { Box, Flex, FileUpload, Icon, IconButton, Image, Link, Spinner, Stack, Text } from "@chakra-ui/react";
import { CloudUpload, ExternalLink, FileText, TriangleAlert, X } from "lucide-react";

export const description =
  "One file as a FIELD — a dashed box across the form at a set height, a file dropped on it or picked by a click. Empty, it shows a cloud-upload icon, a title and a line saying what to upload. Attached, the same box shows the file instead: a preview (the picture, or a document icon for a PDF) and its name, both opening the file in a new tab, and an × to take it off — never a card of its own under the box. Dropping or picking another file replaces it. Under the pointer the ground darkens a step and the edge and cloud take the hover colours; with a file dragged over it the whole box turns the main tone, its edge solid, saying to let go. A file too large (`maxBytes`) or of another kind (`accept`) is refused on the field — a red edge and a line under it saying which — before any upload.";

/** The file in the field — its name and kind, and where it opens once that is known. */
export interface DroppedFile {
  name: string;
  mimeType: string;
  /** Where it opens — empty while the link is still being read. */
  url: string;
}

export interface FileDropFieldProps {
  /** What to put here — *Upload resi*. */
  title: string;
  /** The line under it — *Unggah file resi*. */
  description: string;
  /** The input's `accept` — a file of another kind is refused on the field. */
  accept: string;
  /** The largest file taken, in bytes — a larger one is refused ON THE FIELD, before any upload. */
  maxBytes: number;
  /** What the field says of a file over `maxBytes` — *Berkas itu lebih besar dari 15 MB*. */
  tooLargeText: string;
  /** What it says of a file not of `accept`'s kinds. */
  wrongTypeText: string;
  attached?: DroppedFile;
  /** A file dropped or picked. */
  onFile: (file: File) => void;
  onRemove: () => void;
  /** Uploading — the box waits under a spinner. */
  busy?: boolean;
  disabled?: boolean;
  /** Changed after each pick, so the picker forgets the file it holds (see useReceiptUpload). */
  pickerKey?: number;
  /** The × — *Lepas resi*. */
  removeLabel: string;
  /** The link to the file — *Buka di tab baru*. */
  openLabel: string;
  /** What the box says while a file is dragged over it — *Lepaskan untuk mengunggah*. */
  dropText: string;
  /** `<testId>` the box, `-name`, `-open`, `-remove`, `-preview`. */
  testId: string;
}

// A FILE AS A FIELD (owner, 2026-12-22, on the restock form's resi — and, later, some of the other upload forms):
//
//   ┌ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┐        ┌ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┐
//               ☁ upload                         [img]  resi-jne.jpg               ✕
//             Upload resi                               Buka di tab baru ↗
//          Unggah file resi
//   └ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┘        └ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┘
//
// One height in both states, so the form does not move when a file arrives. A click on the preview, the name's link or
// the × is its own — it never opens the picker the rest of the box opens.
export function FileDropField({
  title,
  description,
  accept,
  maxBytes,
  tooLargeText,
  wrongTypeText,
  attached,
  onFile,
  onRemove,
  busy = false,
  disabled = false,
  pickerKey,
  removeLabel,
  openLabel,
  dropText,
  testId,
}: FileDropFieldProps) {
  const own = (e: MouseEvent) => e.stopPropagation();
  const still = disabled || busy;
  // A REFUSED FILE IS SAID ON THE FIELD (owner, 2026-12-22 — every upload from here on): too large or of the wrong kind,
  // the box turns red and says which under it, before anything is sent; the next file taken, or the × , clears it.
  const [refused, setRefused] = useState<string | null>(null);
  const image = attached?.mimeType.startsWith("image/") ?? false;

  return (
    <FileUpload.Root
      key={pickerKey}
      accept={accept}
      maxFiles={1}
      disabled={disabled || busy}
      w="full"
      colorPalette="brand"
      maxFileSize={maxBytes}
      invalid={refused !== null}
      onFileChange={(details) => {
        const file = details.acceptedFiles[0];
        if (file) {
          setRefused(null);
          onFile(file);
          return;
        }
        const errors = details.rejectedFiles[0]?.errors ?? [];
        if (errors.length > 0) setRefused(errors.includes("FILE_TOO_LARGE") ? tooLargeText : wrongTypeText);
      }}
    >
      <FileUpload.HiddenInput />
      <FileUpload.Dropzone
        w="full"
        minH="0"
        h="28"
        borderWidth="1px"
        borderColor={refused ? "border.error" : "border.emphasized"}
        borderRadius="l2"
        gap="1"
        position="relative"
        cursor={disabled ? "not-allowed" : "pointer"}
        bg={disabled ? "bg.muted" : "bg"}
        // The box ANSWERS THE POINTER (owner, 2026-12-22): under it, the ground goes a step darker and the edge takes the
        // fields' hover colour, the cloud the main tone; with a file dragged over it, the box turns the main tone, its
        // edge solid, and says to let go (below). Written here, not left to the recipe — this box's own `bg` and
        // `borderColor` win over the recipe's hover and dragging.
        transitionProperty="background-color, border-color"
        transitionDuration="hover"
        _hover={
          still
            ? undefined
            : { bg: "bg.subtle", borderColor: refused ? "border.error" : "border.fieldHover" }
        }
        _dragging={{ bg: "brand.subtle", borderColor: "brand.solid", borderStyle: "solid" }}
        css={
          still
            ? undefined
            : { "&:hover [data-drop-icon]": { color: "brand.fg", translate: "0 -2px" } }
        }
        data-testid={testId}
        data-attached={attached ? "" : undefined}
      >
        {attached ? (
          <Flex w="full" h="full" align="center" gap="3" px="1">
            <Link
              href={attached.url || undefined}
              target="_blank"
              rel="noreferrer"
              onClick={own}
              flexShrink={0}
              aria-label={openLabel}
              data-testid={`${testId}-preview`}
            >
              <Flex boxSize="20" align="center" justify="center" borderRadius="l2" bg="bg.muted" color="fg.muted" overflow="hidden">
                {image && attached.url ? (
                  <Image src={attached.url} alt="" boxSize="full" objectFit="cover" />
                ) : (
                  <Icon as={FileText} boxSize="7" />
                )}
              </Flex>
            </Link>

            <Stack gap="1" minW="0" flex="1" align="start">
              <Text fontSize="sm" fontWeight="bold" lineClamp={1} wordBreak="break-all" data-testid={`${testId}-name`}>
                {attached.name}
              </Text>
              <Link
                href={attached.url || undefined}
                target="_blank"
                rel="noreferrer"
                onClick={own}
                fontSize="xs"
                color="brand.fg"
                data-testid={`${testId}-open`}
              >
                {openLabel}
                <Icon as={ExternalLink} boxSize="3" />
              </Link>
            </Stack>

            {!disabled && (
              <IconButton
                type="button"
                size="xs"
                variant="ghost"
                aria-label={removeLabel}
                data-testid={`${testId}-remove`}
                onClick={(e) => {
                  own(e);
                  setRefused(null);
                  onRemove();
                }}
              >
                <Icon as={X} boxSize="4" />
              </IconButton>
            )}
          </Flex>
        ) : (
          <>
            <Icon
              as={CloudUpload}
              boxSize="7"
              color="fg.muted"
              transitionProperty="color, translate"
              transitionDuration="hover"
              data-drop-icon=""
            />
            <FileUpload.DropzoneContent>
              <Text fontSize="sm" fontWeight="bold">
                {title}
              </Text>
              <Text fontSize="xs" color="fg.muted">
                {description}
              </Text>
            </FileUpload.DropzoneContent>
          </>
        )}

        {/* A FILE DRAGGED OVER IT — empty or attached, the box says one thing: let go here. Over an attached file that
            is the replacement, which is what a drop does. */}
        <FileUpload.Context>
          {(api) =>
            api.dragging && !still ? (
              <Flex
                position="absolute"
                inset="0"
                direction="column"
                align="center"
                justify="center"
                gap="1"
                bg="brand.subtle"
                color="brand.fg"
                borderRadius="l2"
                pointerEvents="none"
                data-testid={`${testId}-dragging`}
              >
                <Icon as={CloudUpload} boxSize="8" />
                <Text fontSize="sm" fontWeight="bold">
                  {dropText}
                </Text>
              </Flex>
            ) : null
          }
        </FileUpload.Context>

        {busy && (
          <Box position="absolute" inset="0" display="flex" alignItems="center" justifyContent="center" bg="bg/70" borderRadius="l2">
            <Spinner colorPalette="brand" />
          </Box>
        )}
      </FileUpload.Dropzone>

      {refused && (
        <Flex align="center" gap="1.5" color="fg.error" fontSize="xs" mt="1.5" data-testid={`${testId}-refused`}>
          <Icon as={TriangleAlert} boxSize="3.5" />
          {refused}
        </Flex>
      )}
    </FileUpload.Root>
  );
}
