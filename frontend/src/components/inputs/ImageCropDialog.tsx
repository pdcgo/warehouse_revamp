import { useEffect, useRef, useState } from "react";
import { ImageCropper, useImageCropper } from "@ark-ui/react/image-cropper";
import { Box, Button, CloseButton, Dialog, Flex, Icon, Image, Portal, Spinner, Stack, Text } from "@chakra-ui/react";
import { Check } from "lucide-react";
import { useTranslation } from "react-i18next";

import { shrinkPhoto } from "../../lib/shrinkPhoto";
import { FilterChips } from "../chrome/FilterChips";

// A PHOTO CUT DOWN TO WHAT MATTERS (owner: *"berikan fitur crop image"*) — a frame over the picture, resized from its
// corners and moved by its middle; the wheel or two fingers zoom.
//
// ⚠ THE CUT IS MADE FROM THE FILE, not by the cropper's own `getCroppedImage`: that one draws at the size of the frame ON
// SCREEN, so a phone's photo would come out some 300px wide. Only the frame's place is taken from it.

export const description =
  "A picked photo, cropped — the frame is resized from its corners and moved by its middle, in a free shape or held to a ratio (the photo's own, 1:1, 4:3, 3:4, 16:9, 9:16). It hands back a new JPEG cut from the original file at full detail, at most 1600px on its longest side. Mount it with the file to crop, or with the address of a kept photo; Cancel hands back nothing.";

/** The photo itself; a kept one is only an address, so its bytes are read. */
async function fileOf(photo: File | string): Promise<File> {
  if (typeof photo !== "string") return photo;

  // Not from the cache: what an <img> left there may lack the headers a read needs.
  const answer = await fetch(photo, { cache: "no-store" });
  if (!answer.ok) throw new Error(String(answer.status));
  const bytes = await answer.blob();

  return new File([bytes], "photo.jpg", { type: bytes.type });
}

const CORNERS = ["nw", "ne", "se", "sw"] as const;

/** The shapes a frame can be held to, width : height — beside "free" and the photo's own. */
const RATIOS: Record<string, number> = { "1:1": 1, "4:3": 4 / 3, "3:4": 3 / 4, "16:9": 16 / 9, "9:16": 9 / 16 };

export function ImageCropDialog({
  photo,
  onCropped,
  onClose,
}: {
  /** A picked file, or the address of a photo already kept. */
  photo: File | string;
  onCropped: (file: File) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const content = useRef<HTMLDivElement>(null);
  const [error, setError] = useState("");
  const [picture, setPicture] = useState<{ file: File; url: string } | null>(null);

  // The picture's local address is made and released by the same effect: made while rendering, StrictMode's second run
  // would release the one still shown.
  useEffect(() => {
    let gone = false;
    let url = "";
    fileOf(photo).then(
      (file) => {
        if (gone) return;
        url = URL.createObjectURL(file);
        setPicture({ file, url });
      },
      () => !gone && setError(t("imageCrop.unread")),
    );

    return () => {
      gone = true;
      if (url) URL.revokeObjectURL(url);
    };
    // Not again for another language.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [photo]);
  const [cutting, setCutting] = useState(false);

  const [shape, setShape] = useState<{ name: string; ratio?: number }>({ name: "free" });

  const cropper = useImageCropper({
    aspectRatio: shape.ratio,
    // Room between two corners' touch areas to still move the frame.
    minWidth: 64,
    minHeight: 64,
    translations: {
      rootLabel: t("imageCrop.title"),
      rootRoleDescription: t("imageCrop.title"),
      previewLoading: t("common.loading"),
      previewDescription: () => t("imageCrop.help"),
      selectionLabel: () => t("imageCrop.area"),
      selectionRoleDescription: t("imageCrop.area"),
      selectionInstructions: t("imageCrop.keys"),
      selectionValueText: ({ width, height }) => `${width} × ${height}`,
    },
  });
  const ready = cropper.naturalSize.width > 0 && cropper.crop.width > 0;

  // A picked ratio starts from a frame as big as it fits: fitted into the last one instead, it gets smaller pick by pick.
  // Back to free keeps the frame as it lies.
  useEffect(() => {
    if (shape.ratio) cropper.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shape]);

  // A turned phone or a narrowed window draws the picture at another size, and the cropper keeps a zoomed picture's shift
  // from the old one — the photo would slide out of its own frame. So a zoomed one starts over.
  const { width, height } = cropper.viewportRect;
  useEffect(() => {
    if (cropper.zoom !== 1) cropper.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [width, height]);

  // Shut while the photo was still being cut: Cancel means it stays as it was.
  const shut = useRef(false);
  useEffect(() => {
    shut.current = false;
    return () => {
      shut.current = true;
    };
  }, []);

  async function cut() {
    if (!picture) return;
    setError("");
    setCutting(true);
    try {
      const cropped = await shrinkPhoto(picture.file, cropper.getCropData());
      if (!shut.current) onCropped(cropped);
    } catch {
      setError(t("imageCrop.failed"));
      setCutting(false);
    }
  }

  return (
    // No opening motion: the cropper measures the picture as it opens, and a dialog still growing measures too small.
    // The focus starts on the dialog itself: its first stop, the frame, is hidden until the picture is measured.
    <Dialog.Root
      open
      onOpenChange={(e) => !e.open && onClose()}
      placement="center"
      motionPreset="none"
      initialFocusEl={() => content.current}
    >
      <Portal>
        {/* Opened from inside forms and rows — nothing in here may reach them. */}
        <Dialog.Backdrop onClick={(e) => e.stopPropagation()} />
        <Dialog.Positioner onClick={(e) => e.stopPropagation()}>
          <Dialog.Content ref={content} data-testid="image-crop">
            <Dialog.Header>
              <Dialog.Title>{t("imageCrop.title")}</Dialog.Title>
            </Dialog.Header>

            <Dialog.Body>
              <Stack gap="field">
                <Text fontSize="sm" color="fg.muted">
                  {t("imageCrop.help")}
                </Text>

                {!picture && !error && <Spinner alignSelf="center" colorPalette="brand" />}

                <ImageCropper.RootProvider value={cropper}>
                  <Flex justify="center">
                    <ImageCropper.Viewport asChild>
                      {/* As big as the picture is drawn, and no bigger: the frame cannot leave the photo. */}
                      <Box w="fit-content" borderRadius="md" hidden={!picture}>
                        <ImageCropper.Image asChild>
                          <Image
                            src={picture?.url}
                            maxW="full"
                            maxH="55dvh"
                            data-testid="image-crop-picture"
                            onError={() => setError(t("imageCrop.failed"))}
                          />
                        </ImageCropper.Image>

                        <ImageCropper.Selection asChild>
                          <Box
                            cursor="move"
                            borderWidth="2px"
                            borderColor="white"
                            boxShadow="0 0 0 9999px rgba(0, 0, 0, 0.55)"
                            data-testid="image-crop-frame"
                            _focusVisible={{ outline: "2px solid", outlineColor: "brand.focusRing" }}
                          >
                            {CORNERS.map((position) => (
                              <ImageCropper.Handle key={position} position={position} asChild>
                                {/* A thumb's area around a small dot. */}
                                <Flex boxSize="11" align="center" justify="center" data-testid={`image-crop-${position}`}>
                                  <Box boxSize="4" borderRadius="full" bg="white" borderWidth="2px" borderColor="brand.solid" />
                                </Flex>
                              </ImageCropper.Handle>
                            ))}
                          </Box>
                        </ImageCropper.Selection>
                      </Box>
                    </ImageCropper.Viewport>
                  </Flex>
                </ImageCropper.RootProvider>

                {ready && (
                  <FilterChips
                    value={shape.name}
                    onChange={(name) =>
                      setShape({
                        name,
                        ratio: name === "original" ? cropper.naturalSize.width / cropper.naturalSize.height : RATIOS[name],
                      })
                    }
                    options={[
                      { value: "free", label: t("imageCrop.free") },
                      { value: "original", label: t("imageCrop.original") },
                      ...Object.keys(RATIOS).map((name) => ({ value: name, label: name })),
                    ]}
                    ariaLabel={t("imageCrop.ratio")}
                    testId="image-crop-ratio"
                  />
                )}

                {error && (
                  <Text color="error.fg" fontSize="sm" data-testid="image-crop-error">
                    {error}
                  </Text>
                )}
              </Stack>
            </Dialog.Body>

            <Dialog.Footer>
              <Button variant="outline" onClick={onClose}>
                {t("common.cancel")}
              </Button>
              <Button colorPalette="brand" loading={cutting} disabled={!ready} data-testid="image-crop-use" onClick={() => void cut()}>
                <Icon as={Check} boxSize="4" />
                {t("imageCrop.use")}
              </Button>
            </Dialog.Footer>

            <Dialog.CloseTrigger asChild>
              <CloseButton size="sm" aria-label={t("common.close")} />
            </Dialog.CloseTrigger>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
}
