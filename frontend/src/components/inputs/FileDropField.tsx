import { useState, type MouseEvent, type ReactNode } from "react";
import { Box, Flex, FileUpload, HStack, Icon, IconButton, Image, Link, Spinner, Stack, StackSeparator, Text } from "@chakra-ui/react";
import { CloudUpload, ExternalLink, FileSpreadsheet, FileText, TriangleAlert, X } from "lucide-react";

import { formatFileSize } from "../../lib/fileSize";

export const description =
  "One file as a FIELD — a dashed box across the form at a set height, a file dropped on it or picked by a click. Empty, it shows a cloud-upload icon, a title and a line saying what to upload. Attached, the same box shows the file instead: a preview (the picture, or a document icon for a PDF) and its name over its size and *Open* — the preview and *Open* open the file in a new tab — and an × to take it off — never a card of its own under the box. Dropping or picking another file replaces it. Under the pointer the ground darkens a step and the edge and cloud take the hover colours; with a file dragged over it the whole box turns the main tone, its edge solid, saying to let go. A file too large (`maxBytes`) or of another kind (`accept`) is refused on the field — a red edge and a line under it saying which — before any upload. `FilesDropField` is the same box for SEVERAL files (a payment's transfer slips): the files stand inside it as rows, and its last line takes another.";

/** The file in the field — its name and kind, and where it opens once that is known. */
export interface DroppedFile {
  name: string;
  mimeType: string;
  /** Where it opens — empty while the link is still being read, or for a file not sent yet. */
  url: string;
  /** Its size, as the picked file itself says it — nothing is loaded to know it. Not given, none is shown. */
  sizeBytes?: number;
}

export interface FileDropFieldProps {
  /** What to put here — *Upload resi*. */
  title: string;
  /** The line under it — *Unggah file resi*. */
  description: string;
  /** The input's `accept` — a file of another kind is refused on the field. */
  accept: string;
  /** On a phone the picker opens the CAMERA, not the files — a photo taken where the person stands (`environment`). */
  capture?: "user" | "environment";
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
  /**
   * The link to the file — *Buka*, its icon saying the new tab. Not given where the file is one NOT SENT YET, held by the
   * form until its own button sends it (a statement to import): there is nothing to open, its size stands alone.
   */
  openText?: string;
  /** What the link is called to a screen reader and on hover — *Buka di tab baru*. */
  openLabel?: string;
  /** What the box says while a file is dragged over it — *Lepaskan untuk mengunggah*. */
  dropText: string;
  /** `lg` where the file is the form's source and is read from while typing — the order form's resi. */
  size?: "md" | "lg";
  /** `<testId>` the box, `-name`, `-size`, `-open`, `-remove`, `-preview`. */
  testId: string;
}

// A FILE AS A FIELD (owner, 2026-12-22, on the restock form's resi — and, later, some of the other upload forms):
//
//   ┌ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┐        ┌ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┐
//               ☁ upload                         [img]  resi-jne.jpg               ✕
//             Upload resi                               1,2 MB · Buka ↗
//          Unggah file resi
//   └ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┘        └ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┘
//
// One height in both states, so the form does not move when a file arrives. A click on the preview, the name's link or
// the × is its own — it never opens the picker the rest of the box opens.
export function FileDropField({
  title,
  description,
  attached,
  onFile,
  onRemove,
  removeLabel,
  openText,
  openLabel,
  size = "md",
  ...box
}: FileDropFieldProps) {
  const { disabled = false, busy = false, testId } = box;

  return (
    <DropBox {...box} maxFiles={1} onFiles={(files) => onFile(files[0]!)} h={size === "lg" ? "40" : "28"} attached={attached !== undefined}>
      {(settle) =>
        attached ? (
          <FileLine
            file={attached}
            preview={size === "lg" ? "32" : "20"}
            icon={size === "lg" ? "9" : "7"}
            openText={openText}
            openLabel={openLabel}
            removeLabel={removeLabel}
            testIdOf={(part) => `${testId}-${part}`}
            // Not while it uploads: the upload would land after and put the file back.
            onRemove={
              disabled || busy
                ? undefined
                : () => {
                    settle();
                    onRemove();
                  }
            }
          />
        ) : (
          <EmptyBox title={title} description={description} icon={size === "lg" ? "9" : "7"} />
        )
      }
    </DropBox>
  );
}

/** One of a `FilesDropField`'s files. */
export interface DroppedFileRow extends DroppedFile {
  id: string;
}

export interface FilesDropFieldProps
  extends Pick<
    FileDropFieldProps,
    | "title"
    | "description"
    | "accept"
    | "maxBytes"
    | "tooLargeText"
    | "wrongTypeText"
    | "busy"
    | "disabled"
    | "pickerKey"
    | "removeLabel"
    | "openText"
    | "openLabel"
    | "dropText"
    | "testId"
  > {
  /** The files in the box, in the order they were taken. */
  files: DroppedFileRow[];
  /** Files dropped or picked — several at once, never more than the box still takes. */
  onFiles: (files: File[]) => void;
  onRemove: (id: string) => void;
  /** The most files it holds. Full, it takes no more until one is taken off. */
  maxFiles: number;
  /** What it says of a pick that goes past `maxFiles` — *Maksimal 10 berkas*. */
  tooManyText: string;
  /** The box's last line once it holds a file — *Tambah bukti lain*. */
  addText: string;
  /** A refusal from outside the box — an upload that failed. Said where the box's own are. */
  error?: string;
}

// SEVERAL FILES IN ONE FIELD — the same box, never one box per file (owner, 2026-12-23, on a payment's transfer slips):
//
//   ┌ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┐
//     [img]  transfer-bca.jpg          ✕
//            1,2 MB · Buka ↗
//    ───────────────────────────────────
//     [doc]  bukti-2.pdf               ✕
//            1,2 MB · Buka ↗
//    ───────────────────────────────────
//             ☁ Tambah bukti lain
//   └ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┘
//
// Empty it is FileDropField's own box; the box grows with its files. Test ids: `<testId>-list`, and per file
// `-name-<id>`, `-open-<id>`, `-preview-<id>`, `-remove-<id>`.
export function FilesDropField({
  title,
  description,
  files,
  onFiles,
  onRemove,
  maxFiles,
  removeLabel,
  openText,
  openLabel,
  addText,
  ...box
}: FilesDropFieldProps) {
  const { disabled = false, testId } = box;
  const left = Math.max(0, maxFiles - files.length);

  return (
    <DropBox {...box} maxFiles={Math.max(1, left)} full={left === 0} onFiles={onFiles} minH="28" attached={files.length > 0}>
      {(settle) =>
        files.length === 0 ? (
          <EmptyBox title={title} description={description} icon="7" />
        ) : (
          <Stack w="full" gap="2" separator={<StackSeparator />}>
            <Stack gap="2" separator={<StackSeparator />} data-testid={`${testId}-list`}>
              {files.map((file) => (
                <FileLine
                  key={file.id}
                  file={file}
                  preview="12"
                  icon="5"
                  openText={openText}
                  openLabel={openLabel}
                  removeLabel={removeLabel}
                  testIdOf={(part) => `${testId}-${part}-${file.id}`}
                  onRemove={
                    disabled
                      ? undefined
                      : () => {
                          settle();
                          onRemove(file.id);
                        }
                  }
                />
              ))}
            </Stack>
            {left > 0 && (
              <HStack gap="2" justify="center" fontSize="sm" fontWeight="bold" data-testid={`${testId}-add`}>
                <Icon
                  as={CloudUpload}
                  boxSize="5"
                  color="fg.muted"
                  transitionProperty="color, translate"
                  transitionDuration="hover"
                  data-drop-icon=""
                />
                {addText}
              </HStack>
            )}
          </Stack>
        )
      }
    </DropBox>
  );
}

/** An empty box's words: what to put here, a cloud over it. */
function EmptyBox({ title, description, icon }: { title: string; description: string; icon: string }) {
  return (
    <>
      <Icon
        as={CloudUpload}
        boxSize={icon}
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
  );
}

/** A file in the box: its preview and name, both opening it, and its ×. */
function FileLine({
  file,
  preview,
  icon,
  openText,
  openLabel,
  removeLabel,
  testIdOf,
  onRemove,
}: {
  file: DroppedFile;
  /** The preview's side. */
  preview: string;
  /** The document icon in it, for a file that is not a picture. */
  icon: string;
  openText?: string;
  openLabel?: string;
  removeLabel: string;
  testIdOf: (part: "preview" | "name" | "size" | "open" | "remove") => string;
  /** Not given — no ×: a disabled field. */
  onRemove?: () => void;
}) {
  const own = (e: MouseEvent) => e.stopPropagation();
  // A picture that will not draw is shown as a document, never as the browser's broken image.
  const [broken, setBroken] = useState("");
  const mark = /spreadsheet|excel|csv/.test(file.mimeType) ? FileSpreadsheet : FileText;
  const opens = openText !== undefined;
  const link = {
    href: file.url || undefined,
    target: "_blank",
    rel: "noreferrer",
    onClick: own,
    title: openLabel,
    "aria-label": openLabel,
  } as const;

  const picture = (
    <Flex boxSize={preview} align="center" justify="center" borderRadius="l2" bg="bg.muted" color="fg.muted" overflow="hidden">
      {file.mimeType.startsWith("image/") && file.url && broken !== file.url ? (
        <Image src={file.url} alt="" boxSize="full" objectFit="cover" onError={() => setBroken(file.url)} />
      ) : (
        <Icon as={mark} boxSize={icon} />
      )}
    </Flex>
  );

  return (
    <Flex w="full" h="full" align="center" gap="3" px="1">
      {opens ? (
        <Link {...link} flexShrink={0} data-testid={testIdOf("preview")}>
          {picture}
        </Link>
      ) : (
        picture
      )}

      <Stack gap="1" minW="0" flex="1" align="start">
        <Text fontSize="sm" fontWeight="bold" lineClamp={1} wordBreak="break-all" data-testid={testIdOf("name")}>
          {file.name}
        </Text>
        {/* 1,2 MB · Buka ↗ */}
        <HStack gap="1.5" fontSize="xs" color="fg.muted" whiteSpace="nowrap">
          {file.sizeBytes !== undefined && (
            <Text as="span" data-testid={testIdOf("size")}>
              {formatFileSize(file.sizeBytes)}
            </Text>
          )}
          {file.sizeBytes !== undefined && opens && <span aria-hidden>·</span>}
          {opens && (
            <Link {...link} fontSize="xs" color="brand.fg" data-testid={testIdOf("open")}>
              {openText}
              <Icon as={ExternalLink} boxSize="3" />
            </Link>
          )}
        </HStack>
      </Stack>

      {onRemove && (
        <IconButton
          type="button"
          size="xs"
          variant="ghost"
          aria-label={removeLabel}
          data-testid={testIdOf("remove")}
          onClick={(e) => {
            own(e);
            onRemove();
          }}
        >
          <Icon as={X} boxSize="4" />
        </IconButton>
      )}
    </Flex>
  );
}

// THE BOX ITSELF — the dashed edge, the pointer's and a dragged file's looks, the wait and the refusal, for one file or
// several. What stands in it is its caller's.
function DropBox({
  accept,
  capture,
  maxBytes,
  maxFiles,
  tooLargeText,
  wrongTypeText,
  tooManyText,
  onFiles,
  busy = false,
  disabled = false,
  full = false,
  pickerKey,
  dropText,
  h,
  minH = "0",
  attached,
  error,
  testId,
  children,
}: Pick<FileDropFieldProps, "accept" | "capture" | "maxBytes" | "tooLargeText" | "wrongTypeText" | "busy" | "disabled" | "pickerKey" | "dropText" | "testId"> & {
  maxFiles: number;
  tooManyText?: string;
  onFiles: (files: File[]) => void;
  /** It holds all it may: no more is taken, and what it holds can still be taken off. */
  full?: boolean;
  h?: string;
  minH?: string;
  attached: boolean;
  error?: string;
  /** Given what a file taken off does here: it clears the refusal, and the picker forgets its files. */
  children: (settle: () => void) => ReactNode;
}) {
  const still = disabled || busy || full;
  // A REFUSED FILE IS SAID ON THE FIELD (owner, 2026-12-22 — every upload from here on): too large or of the wrong kind,
  // the box turns red and says which under it, before anything is sent; the next file taken, or the × , clears it.
  const [refused, setRefused] = useState<string | null>(null);
  const said = refused ?? (error || null);
  // A file taken off is also FORGOTTEN by the picker, with the refused one: it drops a file it still remembers, so the
  // same file picked again would do nothing.
  const [forgotten, setForgotten] = useState(0);

  function settle() {
    setRefused(null);
    setForgotten((n) => n + 1);
  }

  return (
    <FileUpload.Root
      key={`${pickerKey ?? 0}-${forgotten}`}
      accept={accept}
      capture={capture}
      maxFiles={maxFiles}
      disabled={still}
      w="full"
      colorPalette="brand"
      maxFileSize={maxBytes}
      invalid={said !== null}
      // Two callbacks, never `onFileChange`: that one hands over the LAST pick's refusals beside this pick's files. The
      // taken files come first, so of several the good ones go up and the refusal of the rest is still said.
      onFileAccept={({ files }) => {
        if (files.length === 0) return;
        setRefused(null);
        onFiles(files);
      }}
      onFileReject={({ files }) => {
        const errors = files.flatMap((rejected) => rejected.errors);
        if (errors.includes("FILE_TOO_LARGE")) setRefused(tooLargeText);
        else if (errors.includes("FILE_INVALID_TYPE")) setRefused(wrongTypeText);
        else if (errors.includes("TOO_MANY_FILES")) setRefused(tooManyText ?? wrongTypeText);
      }}
    >
      <FileUpload.HiddenInput data-testid={`${testId}-input`} />
      <FileUpload.Dropzone
        w="full"
        minH={minH}
        h={h}
        borderWidth="1px"
        borderColor={said ? "border.error" : "border.emphasized"}
        borderRadius="l2"
        gap="1"
        position="relative"
        cursor={disabled ? "not-allowed" : full ? "default" : "pointer"}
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
            : { bg: "bg.subtle", borderColor: said ? "border.error" : "border.fieldHover" }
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
        {children(settle)}

        {/* A FILE DRAGGED OVER IT — empty or attached, the box says one thing: let go here. Over an attached file that
            is the replacement, which is what a drop does (of several, one more). */}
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

      {said && (
        <Flex align="center" gap="1.5" color="fg.error" fontSize="xs" mt="1.5" data-testid={`${testId}-refused`}>
          <Icon as={TriangleAlert} boxSize="3.5" />
          {said}
        </Flex>
      )}
    </FileUpload.Root>
  );
}
