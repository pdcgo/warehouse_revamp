import { type FormEvent, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, CloseButton, Dialog, Field, Fieldset, Icon, Input, Portal, Stack, Text } from "@chakra-ui/react";
import { Code, ConnectError } from "@connectrpc/connect";
import { Plus, Save } from "lucide-react";

import { rpcError } from "../../api/clients";
import { toaster } from "../../components/feedback/Toaster";
import { CharCount } from "../../components/inputs/CharCount";
import { DocumentResourceType } from "../../gen/warehouse/document/v1/document_pb";
import type { Rack } from "../../gen/warehouse/stock/v1/rack_pb";
import { shrinkPhoto } from "../../lib/shrinkPhoto";
import { useDocumentUpload } from "../documents/useDocumentUpload";
import { PhotoPick } from "../restock/PhotoPick";
import { type DoorPhoto, keptDoorPhoto } from "../restock/doorPhoto";
import { useSaveStockRack } from "./queries";

// rack.proto: a name is 1–100 — the box stops where the server would refuse, and the count says so
// (a-limited-field-shows-its-count).
const NAME_MAX = 100;

// New Rack and Edit Rack — one form, opened by the page (its New Rack, a row's ✎), in the existing rack form's shape:
// the error over the fields, an example and a count under each, the save button carrying its icon. rack_flow.md lets the
// admin change exactly what it lets them set: the name, unique in this warehouse whatever its case
// (nama-rak-unik-per-gudang), and a picture. There is no delete (rak-tidak-bisa-dihapus), so the dialog offers none.
//
// The picture goes up ON THE SAVE, so a form shut without saving leaves no file behind. It is stored as a product image is:
// the public kind with a lasting address, which a list draws without asking for a link per row.
export function RackFormDialog({
  warehouseId,
  rack,
  open,
  onOpenChange,
}: {
  warehouseId: bigint;
  rack?: Rack;
  open: boolean;
  /** The dialog's open state changed — including the close that follows a successful save. */
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation();
  const editing = rack !== undefined;

  const [name, setName] = useState(rack?.name ?? "");
  const [photo, setPhoto] = useState<DoorPhoto | null>(rack?.imageUrl ? keptDoorPhoto("", rack.imageUrl) : null);
  const [error, setError] = useState("");
  const [uploading, setUploading] = useState(false);
  const save = useSaveStockRack();
  const { upload } = useDocumentUpload({ teamId: warehouseId, resourceType: DocumentResourceType.PRODUCT_IMAGE });
  // A refused save keeps its uploaded photo, so saving again does not send the same file twice.
  const uploaded = useRef<{ file: File; url: string } | null>(null);
  const busy = uploading || save.isPending;
  // Shut while the photo was still going up: Cancel means nothing is saved.
  const shut = useRef(false);
  useEffect(() => {
    shut.current = false;
    return () => {
      shut.current = true;
    };
  }, []);

  // What the save says of the photo: nothing when it was not touched, "" when it was taken off, else its new address.
  async function pictureUrl(): Promise<string | undefined> {
    const file = photo?.file;
    if (!file) return rack?.imageUrl && !photo ? "" : undefined;
    if (uploaded.current?.file !== file) {
      uploaded.current = { file, url: (await upload(await shrinkPhoto(file))).publicUrl };
    }

    return uploaded.current.url;
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    const trimmed = name.trim();

    let imageUrl: string | undefined;
    setUploading(true);
    try {
      imageUrl = await pictureUrl();
    } catch {
      setError(t("stock.racks.form.imageFailed"));
      return;
    } finally {
      setUploading(false);
    }
    if (shut.current) return;

    save.mutate(
      { warehouseId, rackId: rack?.id, name: trimmed, imageUrl },
      {
        onSuccess: () => {
          toaster.create({
            type: "success",
            title: editing ? t("stock.racks.form.saved") : t("stock.racks.form.created", { name: trimmed }),
          });
          onOpenChange(false);
        },
        // A taken name is the one error a person will hit here — say which name clashed, not the server's raw text.
        onError: (err) =>
          setError(
            ConnectError.from(err).code === Code.AlreadyExists
              ? t("stock.racks.form.duplicateName", { name: trimmed })
              : rpcError(err),
          ),
      },
    );
  }

  return (
    <Dialog.Root open={open} onOpenChange={(e) => onOpenChange(e.open)}>
      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner>
          <Dialog.Content data-testid="rack-form">
            <form onSubmit={submit}>
              <Dialog.Header>
                <Dialog.Title>{editing ? t("stock.racks.form.editTitle") : t("stock.racks.form.newTitle")}</Dialog.Title>
              </Dialog.Header>

              <Dialog.Body>
                <Stack gap="card">
                  {error && (
                    <Text color="error.fg" data-testid="rack-form-error">
                      {error}
                    </Text>
                  )}

                  <Field.Root required>
                    <Field.Label>
                      {t("stock.racks.form.name")}
                      <Field.RequiredIndicator />
                    </Field.Label>
                    <Input
                      value={name}
                      maxLength={NAME_MAX}
                      // Still while it saves — read-only, so the focus stays to correct a refused name.
                      readOnly={busy}
                      placeholder={t("stock.racks.form.namePlaceholder")}
                      data-testid="rack-name"
                      onChange={(e) => setName(e.target.value)}
                    />
                    <Field.HelperText>{t("stock.racks.form.nameHelp")}</Field.HelperText>
                    <CharCount value={name} max={NAME_MAX} testId="rack-name-count" />
                  </Field.Root>

                  <Field.Root>
                    <Field.Label>{t("stock.racks.form.image")}</Field.Label>
                    {/* A photo changed while it saves would not be the one sent. */}
                    <Fieldset.Root disabled={busy}>
                      <PhotoPick value={photo} onChange={setPhoto} alt={name} fromGallery crop testId="rack-photo" />
                    </Fieldset.Root>
                    <Field.HelperText>{t("stock.racks.form.imageHelp")}</Field.HelperText>
                  </Field.Root>
                </Stack>
              </Dialog.Body>

              <Dialog.Footer>
                <Dialog.ActionTrigger asChild>
                  <Button variant="outline">{t("stock.racks.form.cancel")}</Button>
                </Dialog.ActionTrigger>
                <Button
                  type="submit"
                  colorPalette="brand"
                  loading={busy}
                  disabled={name.trim() === ""}
                  data-testid="submit-rack"
                >
                  <Icon as={editing ? Save : Plus} boxSize="4" />
                  {editing ? t("stock.racks.form.save") : t("stock.racks.form.create")}
                </Button>
              </Dialog.Footer>

              <Dialog.CloseTrigger asChild>
                <CloseButton size="sm" />
              </Dialog.CloseTrigger>
            </form>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
}
