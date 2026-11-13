import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, CloseButton, Dialog, Field, FileUpload, Icon, Input, Portal, Stack, Text } from "@chakra-ui/react";
import { Code, ConnectError } from "@connectrpc/connect";
import { ImagePlus, Plus, Save } from "lucide-react";

import { rpcError } from "../../../api/clients";
import { toaster } from "../../../components/feedback/Toaster";
import { CharCount } from "../../../components/inputs/CharCount";
import { NotImplemented } from "../../../features/pending/NotImplemented";
import { useSaveStockRack } from "../../../features/stock/queries";
import type { Rack } from "../../../gen/warehouse/stock/v1/rack_pb";
import { RACKS_PENDING } from "../pending";

// rack.proto: a name is 1–100 — the box stops where the server would refuse, and the count says so
// (a-limited-field-shows-its-count).
const NAME_MAX = 100;

// New Rack and Edit Rack — one form, opened by the page (its New Rack, a row's ✎), in the existing rack form's shape:
// the error over the fields, an example and a count under each, the save button carrying its icon. rack_flow.md lets the
// admin change exactly what it lets them set: the name, unique in this warehouse whatever its case
// (nama-rak-unik-per-gudang), and a picture. There is no delete (rak-tidak-bisa-dihapus), so the dialog offers none.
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
  const [error, setError] = useState("");
  const save = useSaveStockRack();

  function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    const trimmed = name.trim();

    save.mutate(
      // The picture is not sent: there is no upload contract yet (pending `image`). Editing keeps what is there.
      { warehouseId, rackId: rack?.id, name: trimmed, imageUrl: rack?.imageUrl },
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
                      placeholder={t("stock.racks.form.namePlaceholder")}
                      data-testid="rack-name"
                      onChange={(e) => setName(e.target.value)}
                    />
                    <Field.HelperText>{t("stock.racks.form.nameHelp")}</Field.HelperText>
                    <CharCount value={name} max={NAME_MAX} testId="rack-name-count" />
                  </Field.Root>

                  <Field.Root>
                    <Field.Label>
                      {t("stock.racks.form.image")}
                      <NotImplemented list={RACKS_PENDING} id="image" />
                    </Field.Label>
                    <FileUpload.Root accept="image/*" maxFiles={1}>
                      <FileUpload.HiddenInput />
                      <FileUpload.Trigger asChild>
                        <Button variant="outline">
                          <Icon as={ImagePlus} boxSize="4" />
                          {t("stock.racks.form.chooseImage")}
                        </Button>
                      </FileUpload.Trigger>
                      <FileUpload.List />
                    </FileUpload.Root>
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
                  loading={save.isPending}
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
