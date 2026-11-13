import { useState } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Button, Dialog, Field, FileUpload, HStack, Icon, Portal, Stack, Text } from "@chakra-ui/react";
import { Camera, PackageOpen } from "lucide-react";

import { rpcError } from "../../api/clients";
import type { Restock } from "../../gen/warehouse/stock/v1/restock_pb";
import { CurrencyInput } from "../../components/inputs/CurrencyInput";
import { toaster } from "../../components/feedback/Toaster";
import { useArriveStockRestock } from "./queries";

// TANDAI TIBA (restock_flow.md, *Tandai Tiba di Gudang*): the warehouse confirms the parcel is here, ongoing → arrived.
// The stock does not move — that is the placement. An extra courier fee is optional and billed to the team; its photo is
// optional too, because the warehouse and the team are one management. Not destructive, so the confirm is the brand
// colour; it cannot be taken back, so it asks.
//
// ⚠ The photo is picked and NOT SENT — there is no upload contract for stock_service yet. Each page passes its own
// `dropped` mark (`proofMark`), numbered in its own pending list.
export function MarkArrivedDialog({
  warehouseId,
  restock,
  proofMark,
  onClose,
}: {
  warehouseId: bigint;
  restock: Restock;
  proofMark?: ReactNode;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const arrive = useArriveStockRestock();
  const [fee, setFee] = useState("");
  const [photo, setPhoto] = useState("");
  const [error, setError] = useState("");
  const receipt = restock.receipt;

  async function submit() {
    setError("");
    const value = /^\d+$/.test(fee) ? BigInt(fee) : 0n;

    try {
      // shortcut: the photo is not sent — no upload contract yet (the page's `proof` mark); send it once one exists.
      await arrive.mutateAsync({
        warehouseId,
        txId: restock.id,
        additionalShippingFee: value > 0n ? { value } : undefined,
      });
      toaster.create({ type: "success", title: t("stock.restockDetail.arrive.done", { receipt }) });
      onClose();
    } catch (err) {
      setError(rpcError(err));
    }
  }

  return (
    <Dialog.Root open onOpenChange={(e) => !e.open && onClose()} placement="center">
      <Portal>
        {/* A list row opens the restock — nothing in here may reach it. */}
        <Dialog.Backdrop onClick={(e) => e.stopPropagation()} />
        <Dialog.Positioner onClick={(e) => e.stopPropagation()}>
          <Dialog.Content data-testid="stock-arrive-dialog">
            <Dialog.Header>
              <Dialog.Title>{t("stock.restockDetail.arrive.title")}</Dialog.Title>
            </Dialog.Header>

            <Dialog.Body>
              <Stack gap="field">
                <Text fontSize="sm" color="fg.muted">
                  {t("stock.restockDetail.arrive.lead", { receipt })}
                </Text>

                <Field.Root>
                  <Field.Label>{t("stock.restockDetail.arrive.fee")}</Field.Label>
                  <CurrencyInput value={fee} onChange={setFee} data-testid="stock-arrive-fee" />
                  <Field.HelperText>{t("stock.restockDetail.arrive.feeHelp")}</Field.HelperText>
                </Field.Root>

                <Field.Root>
                  <HStack gap="2">
                    <Field.Label>{t("stock.restockDetail.arrive.proof")}</Field.Label>
                    {proofMark}
                  </HStack>
                  <FileUpload.Root accept="image/*" onFileChange={(d) => setPhoto(d.acceptedFiles[0]?.name ?? "")}>
                    <FileUpload.HiddenInput />
                    <FileUpload.Trigger asChild>
                      <Button variant="outline" data-testid="stock-arrive-proof">
                        <Icon as={Camera} boxSize="4" />
                        {t("stock.restockDetail.arrive.choosePhoto")}
                      </Button>
                    </FileUpload.Trigger>
                  </FileUpload.Root>
                  <Field.HelperText>{photo || t("stock.restockDetail.arrive.proofHelp")}</Field.HelperText>
                </Field.Root>

                {error && (
                  <Text color="error.fg" fontSize="sm" data-testid="stock-arrive-error">
                    {error}
                  </Text>
                )}
              </Stack>
            </Dialog.Body>

            <Dialog.Footer>
              <Button variant="outline" onClick={onClose}>
                {t("stock.restockDetail.arrive.back")}
              </Button>
              <Button colorPalette="brand" loading={arrive.isPending} data-testid="stock-arrive-confirm" onClick={submit}>
                <Icon as={PackageOpen} boxSize="4" />
                {t("stock.restockDetail.arrive.confirm")}
              </Button>
            </Dialog.Footer>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
}
