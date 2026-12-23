import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Badge, Box, Button, FileUpload, Flex, Icon, IconButton, Image, SimpleGrid, Spinner, Stack, Text } from "@chakra-ui/react";
import { ImagePlus, Plus, Star, TriangleAlert, X } from "lucide-react";
import { rpcError } from "../../../api/clients";
import { DocumentResourceType } from "../../../gen/warehouse/document/v1/document_pb";
import { useDocumentUpload } from "../../../features/documents/useDocumentUpload";
import { toaster } from "../../../components/feedback/Toaster";

// One product image, as the product RPCs carry it: the full public URL plus its (best-effort)
// thumbnail. Both come from the two-phase document_service upload.
export interface ProductImageValue {
  url: string;
  thumbnailUrl: string;
}

// WHERE A PICTURE DRAGGED FROM A WEB PAGE IS. A drag from a page carries no file — only the page's HTML for the picture
// (`text/html`, its <img src>) and the address it links to (`text/uri-list`). The <img> first: a picture inside a link
// lists the LINK's address, which is a page, not the picture.
function droppedImageUrl(data: DataTransfer): string {
  const html = data.getData("text/html");
  if (html) {
    const src = new DOMParser().parseFromString(html, "text/html").querySelector("img")?.getAttribute("src");
    if (src) return src;
  }

  return (
    data
      .getData("text/uri-list")
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find((l) => l !== "" && !l.startsWith("#")) ?? ""
  );
}

// The picture at an address, as a File the upload already knows how to send — or why it could not be had. A site that
// sends no CORS header cannot be read from a page at all: the browser refuses, and that is "blocked", not a bug here.
async function fileFromUrl(url: string): Promise<File | "blocked" | "not-image"> {
  let blob: Blob;
  try {
    const res = await fetch(url);
    if (!res.ok) return "blocked";
    blob = await res.blob();
  } catch {
    return "blocked";
  }

  if (!blob.type.startsWith("image/")) return "not-image";

  let base = "";
  try {
    base = url.startsWith("data:") ? "" : decodeURIComponent(new URL(url).pathname.split("/").pop() ?? "");
  } catch {
    base = "";
  }
  const ext = blob.type.slice("image/".length).split("+")[0] || "jpg";
  const name = /\.[a-z0-9]{2,5}$/i.test(base) ? base : `${base || "image"}.${ext}`;

  return new File([blob], name, { type: blob.type });
}

// ProductImagesInput manages a product's gallery — up to `max` images (default 5). Each picked file
// is uploaded via document_service (RequestUpload → PUT the bytes → ConfirmUpload, exactly like the
// team/profile picture) and the resulting public URL + thumbnail are appended. The FIRST image is
// the cover. Upload is scoped to `teamId` (document_service reads it via use_scope).
//
// ONE BIG BOX AND FOUR SMALL ONES (owner: *"untuk gambar aku ingin form drag drop juga, tampilkan 5 kotak, 1 kotak besar
// sebagai gambar utama"*, then *"oke coba dulu"* to the sketch, `the-gallery-is-a-cover-and-four`):
//
//   ┌──────────────────────┐
//   │ Sampul             ✕ │   the cover — the first image, always the big box
//   └──────────────────────┘
//   [ ★ ✕ ] [ ★ ✕ ] [ +   ] [ +   ]   the rest; ★ makes one the cover, + picks a file
//                   [ 4/5 ] [ 5/5 ]   an empty one says which of the five it is
//
// IT MOVES A LITTLE (owner, 2026-12-23): an empty box answers the pointer as the drop box does — its icon lifts into the
// main tone — and gives under a press; with a file dragged over the gallery every empty box's icon lifts at once; a
// picture settles into its box as it lands. No new timing: the app's own two beats (motion-is-small-quick-and-shared).
//
// FILES ARE DROPPED ANYWHERE ON THE GALLERY, several at once, and fill the empty boxes in order; clicking an empty box
// picks them instead. A PICTURE FROM A WEB PAGE drops too, and an image copied anywhere PASTES with Ctrl+V (owner: *"di
// produk aku seret file dari internet untuk gambar tidak bisa"*, a-picture-comes-from-the-web-by-drag-or-paste) — a page
// that will not hand its picture over is answered with how to copy it instead. The COVER CHANGES BY ★, not by dragging a box onto the big one: a reorder by drag does not work
// under a finger, and this form is used from a phone at the shelf too.
//
// `value` (the uploaded URLs) is our single source of truth for how many images exist. Chakra's
// FileUpload keeps its OWN cumulative list of picked File objects, which would drift from `value`
// (it accumulates across picks and is not touched by our Remove) — so we REMOUNT it after every
// commit (a bumped `pickerKey`) to reset that internal list. That way each pick's `acceptedFiles` is exactly the
// newly-chosen files, never a stale sum. `maxFiles` is NOT capped to the remaining room: past its cap the picker refuses
// the whole drop without a word, where `onFiles` keeps the first ones that fit and says so.
// How the gallery looks while something is dragged over it — a file, or a web page's picture.
const LIFTED = { color: "brand.fg", translate: "0 -2px" } as const;
const DRAGGING = {
  bg: "brand.subtle",
  outline: "2px dashed",
  outlineColor: "brand.solid",
  outlineOffset: "4px",
  "& [data-drop-icon]": LIFTED,
} as const;
// An empty box's icon, moving with the box it is in.
const DROP_ICON = { transitionProperty: "color, translate", transitionDuration: "hover", "data-drop-icon": "" } as const;
// The server's ceiling on one picture (docstore.go DefaultMaxSizeBytes), checked before any upload.
const MAX_IMAGE_MB = 15;
// More than any one drop — see `maxFiles` above.
const ANY_NUMBER = 1000;

export function ProductImagesInput({
  teamId,
  value,
  onChange,
  max = 5,
}: {
  teamId: bigint;
  value: ProductImageValue[];
  onChange: (images: ProductImageValue[]) => void;
  max?: number;
}) {
  const { t } = useTranslation();
  // How many files are uploading — the boxes they will fill spin in place meanwhile.
  const [pending, setPending] = useState(0);
  const [pickerKey, setPickerKey] = useState(0);
  // A synchronous guard: FileUpload can fire onFileChange more than once per pick (accept + reject
  // events), and React state updates lag — a ref prevents the second fire from re-uploading.
  const uploadingRef = useRef(false);

  const busy = pending > 0;
  const full = value.length >= max;

  // A picture dragged from a web page over the gallery — the dropzone lights only for FILES, so this lights it for a
  // page's picture too.
  const [webDrag, setWebDrag] = useState(false);
  // A picture refused before it was sent — too large, or not a picture — said under the gallery until the next one.
  const [refused, setRefused] = useState("");

  // commit updates the images AND resets the picker so its internal file list can't accumulate.
  function commit(next: ProductImageValue[]) {
    onChange(next);
    setPickerKey((k) => k + 1);
  }

  // RequestUpload → PUT the bytes → ConfirmUpload — every document's one hook (#244).
  const { upload: uploadDocument } = useDocumentUpload({ teamId, resourceType: DocumentResourceType.PRODUCT_IMAGE });

  async function uploadOne(file: File): Promise<ProductImageValue | null> {
    try {
      // A product image is public, so it comes back with a stable URL + thumb.
      const doc = await uploadDocument(file);

      return {
        url: doc.publicUrl || doc.thumbnailUrl,
        thumbnailUrl: doc.thumbnailUrl || doc.publicUrl,
      };
    } catch (err) {
      toaster.create({ type: "error", title: t("products.toast.uploadFailed"), description: rpcError(err) });

      return null;
    }
  }

  async function onFiles(files: File[]) {
    if (uploadingRef.current) {
      return;
    }

    const small = files.filter((file) => file.size <= MAX_IMAGE_MB * 1024 * 1024);
    setRefused(small.length < files.length ? t("orders.receiptTooLarge", { max: MAX_IMAGE_MB }) : "");

    // Only take as many as there is room for; ignore the rest with a nudge.
    const room = max - value.length;
    const take = small.slice(0, room);

    if (take.length === 0) {
      // Nothing to send — the picker still forgets the file, so the same one picked again is refused again.
      setPickerKey((k) => k + 1);
      return;
    }

    if (small.length > room) {
      toaster.create({
        type: "info",
        title: t("products.toast.tooManyImages", { max }),
        description: t("products.toast.keptFirst", { room }),
      });
    }

    uploadingRef.current = true;
    setPending(take.length);

    const added: ProductImageValue[] = [];
    for (const file of take) {
      const img = await uploadOne(file);

      if (img) {
        added.push(img);
      }
    }

    setPending(0);
    uploadingRef.current = false;

    // commit even when nothing uploaded successfully, to reset the picker for the next attempt.
    commit(added.length > 0 ? [...value, ...added] : value);
  }

  // A PICTURE FROM A WEB PAGE: fetched, then sent as a file. Its box spins while it is fetched.
  async function fromWeb(url: string) {
    if (uploadingRef.current || full) return;

    setPending(1);
    const file = await fileFromUrl(url);
    setPending(0);

    if (file === "blocked") {
      toaster.create({
        type: "warning",
        title: t("products.toast.webImageBlocked"),
        description: t("products.toast.webImageBlockedHow"),
      });
      return;
    }
    if (file === "not-image") {
      toaster.create({ type: "warning", title: t("products.toast.webNotImage") });
      return;
    }

    await onFiles([file]);
  }

  // A COPIED IMAGE PASTES (Ctrl+V) anywhere on the form — the way round a page that will not let its picture be fetched:
  // the browser copies the picture itself. Text pastes are left alone. Read through a ref, so the listener added once
  // always sees the gallery as it is now.
  const onFilesRef = useRef(onFiles);
  onFilesRef.current = onFiles;
  useEffect(() => {
    function onPaste(event: ClipboardEvent) {
      const images = [...(event.clipboardData?.files ?? [])].filter((file) => file.type.startsWith("image/"));
      if (images.length === 0) return;

      event.preventDefault();
      void onFilesRef.current(images);
    }

    window.addEventListener("paste", onPaste);

    return () => window.removeEventListener("paste", onPaste);
  }, []);

  function removeAt(index: number) {
    setRefused("");
    commit(value.filter((_, i) => i !== index));
  }

  // ★ — the picked image to the front; the others keep their order, so the old cover becomes the first small box.
  function makeCover(index: number) {
    commit([value[index]!, ...value.filter((_, i) => i !== index)]);
  }

  // One box: a picture, a spinner for a file on its way into it, or an empty box that picks files.
  function slot(index: number) {
    const cover = index === 0;
    const image = value[index];

    if (image) {
      return (
        <Box
          key={`${image.url}-${index}`}
          position="relative"
          borderWidth="1px"
          borderRadius="l2"
          overflow="hidden"
          bg="bg.muted"
          // It settles into its box as it lands — and the two that trade places by ★.
          animationName="scale-in, fade-in"
          animationDuration="enter"
          animationTimingFunction="ease-out"
          data-slot={cover ? "cover" : "small"}
        >
          <Image
            src={image.thumbnailUrl || image.url}
            alt={t("products.imageAlt", { n: index + 1 })}
            aspectRatio={1}
            objectFit="cover"
            w="full"
            data-testid={`product-image-${index}`}
          />

          {cover ? (
            <Badge position="absolute" top="2" left="2" size="sm" colorPalette="brand">
              {t("products.cover")}
            </Badge>
          ) : (
            <IconButton
              position="absolute"
              bottom="1"
              left="1"
              size="2xs"
              variant="solid"
              colorPalette="gray"
              aria-label={t("products.makeCover")}
              title={t("products.makeCover")}
              data-testid={`make-cover-product-image-${index}`}
              onClick={() => makeCover(index)}
            >
              <Icon as={Star} boxSize="3" />
            </IconButton>
          )}

          <IconButton
            position="absolute"
            top={cover ? "2" : "1"}
            right={cover ? "2" : "1"}
            size="2xs"
            variant="solid"
            colorPalette="error"
            aria-label={t("products.removeImage")}
            data-testid={`remove-product-image-${index}`}
            onClick={() => removeAt(index)}
          >
            <Icon as={X} boxSize="3" />
          </IconButton>
        </Box>
      );
    }

    if (index < value.length + pending) {
      return (
        <Box
          key={`uploading-${index}`}
          aspectRatio={1}
          borderWidth="1px"
          borderStyle="dashed"
          borderRadius="l2"
          display="flex"
          flexDirection="column"
          gap="1"
          alignItems="center"
          justifyContent="center"
          data-slot={cover ? "cover" : "small"}
          data-testid={`product-image-uploading-${index}`}
        >
          <Spinner size={cover ? "md" : "sm"} colorPalette="brand" />
          {!cover && <Position n={index + 1} max={max} />}
        </Box>
      );
    }

    // The FIRST empty box carries `add-product-image` — the one a person reaches for to add the next.
    const first = index === value.length + pending;

    return (
      <FileUpload.Trigger key={`empty-${index}`} asChild>
        <Button
          variant="outline"
          h="auto"
          w="full"
          aspectRatio={1}
          borderStyle="dashed"
          borderRadius="l2"
          color="fg.muted"
          flexDirection="column"
          gap={cover ? "2" : "1"}
          whiteSpace="normal"
          transitionProperty="background-color, border-color, scale"
          transitionDuration="hover"
          _hover={{ bg: "bg.subtle", borderColor: "border.fieldHover" }}
          _active={{ scale: "0.98" }}
          css={{ "&:hover:not(:disabled) [data-drop-icon]": LIFTED }}
          disabled={busy}
          aria-label={t("products.addImages")}
          data-slot={cover ? "cover" : "small"}
          data-testid={first ? "add-product-image" : `product-image-empty-${index}`}
        >
          {cover ? (
            <>
              <Icon as={ImagePlus} boxSize="8" {...DROP_ICON} />
              <Text textStyle="sm" maxW="15rem" textAlign="center">
                {t("products.imageDrop")}
              </Text>
            </>
          ) : (
            <>
              <Icon as={Plus} boxSize="5" {...DROP_ICON} />
              <Position n={index + 1} max={max} />
            </>
          )}
        </Button>
      </FileUpload.Trigger>
    );
  }

  return (
    <Stack gap="card" data-testid="product-images-input">
      {/* FULL WIDTH, both the root and the dropzone — FileUpload's root lays its children out at their own width, so
          the gallery shrank to its content: one size empty, another while uploading, a third once filled, and all of
          it pushed to the card's left edge (owner: *"tengahkan, ukurannya tidak konsisten"*). */}
      <FileUpload.Root
        key={pickerKey}
        w="full"
        accept="image/*"
        maxFiles={ANY_NUMBER}
        disabled={busy || full}
        onFileChange={(details) => {
          if (details.acceptedFiles.length > 0) {
            void onFiles(details.acceptedFiles);
          }
        }}
        onFileReject={({ files }) => {
          if (files.some((file) => file.errors.includes("FILE_INVALID_TYPE"))) setRefused(t("products.imageWrongType"));
        }}
      >
        <FileUpload.HiddenInput />
        {/* THE WHOLE GALLERY TAKES A DROP — the big box, the small ones, the gaps between. A click does not open the
            picker here (`disableClick`): the ★ and ✕ sit inside it, and only an EMPTY box picks files. While a file is
            dragged over it, the gallery says so in the main tone. */}
        <FileUpload.Dropzone
          disableClick
          display="block"
          w="full"
          // NEVER A POSTER (owner: *"gambar terlalu besar"*): the form's column holds the gallery to 22rem on a wide
          // screen; where the card is the whole width (a tablet), the boxes stop at 20rem.
          maxW="20rem"
          alignSelf="stretch"
          minH="auto"
          p="0"
          borderWidth="0"
          borderRadius="l2"
          bg="transparent"
          _hover={{ bg: "transparent" }}
          _dragging={DRAGGING}
          css={webDrag ? DRAGGING : undefined}
          // A page's picture carries no file, so the dropzone ignores it: read its address here instead. A drop WITH
          // files is the dropzone's own.
          onDragOver={(e) => {
            const types = [...e.dataTransfer.types];
            if (!busy && !full && !types.includes("Files") && (types.includes("text/uri-list") || types.includes("text/html"))) {
              setWebDrag(true);
            }
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setWebDrag(false);
          }}
          onDrop={(e) => {
            setWebDrag(false);
            if (busy || full || e.dataTransfer.files.length > 0) return;

            const url = droppedImageUrl(e.dataTransfer);
            if (url) void fromWeb(url);
          }}
          data-web-dragging={webDrag || undefined}
          data-testid="product-images-dropzone"
        >
          <Stack gap="2">
            {slot(0)}
            <SimpleGrid columns={max - 1} gap="2">
              {Array.from({ length: max - 1 }, (_, i) => slot(i + 1))}
            </SimpleGrid>
          </Stack>
        </FileUpload.Dropzone>
      </FileUpload.Root>

      {refused && (
        <Flex align="center" gap="1.5" color="fg.error" fontSize="xs" data-testid="product-images-refused">
          <Icon as={TriangleAlert} boxSize="3.5" />
          {refused}
        </Flex>
      )}

      <Text color="fg.muted" fontSize="xs" data-testid="product-images-help">
        {t("products.imagesHelp", { used: value.length, max })}
      </Text>
    </Stack>
  );
}

/** Which of the gallery's boxes an empty small one is — *3/5*. */
function Position({ n, max }: { n: number; max: number }) {
  return (
    <Text as="span" fontSize="xs" fontWeight="normal" color="fg.muted" fontVariantNumeric="tabular-nums">
      {n}/{max}
    </Text>
  );
}
