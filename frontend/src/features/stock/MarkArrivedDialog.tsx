import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { Button, Dialog, Field, FileUpload, Icon, Portal, Stack, Text } from "@chakra-ui/react";
import { Camera, PackageOpen } from "lucide-react";

import { documentClient, rpcError } from "../../api/clients";
import type { Restock } from "../../gen/warehouse/stock/v1/restock_pb";
import { CurrencyInput } from "../../components/inputs/CurrencyInput";
import { toaster } from "../../components/feedback/Toaster";
import { type ReceiptValue, emptyReceipt, hasReceipt, useReceiptUpload } from "../../components/orders/ReceiptUpload";
import { useArriveStockRestock } from "./queries";

// TANDAI TIBA (restock_flow.md, *Tandai Tiba di Gudang*): the warehouse confirms the parcel is here, ongoing → arrived.
// The stock does not move — that is the placement. An extra courier fee is optional and billed to the team; its photo is
// optional too, because the warehouse and the team are one management. Not destructive, so the confirm is the brand
// colour; it cannot be taken back, so it asks.
//
// THE NOTE'S PHOTO IS SENT (owner: *"kalau itu salahmu, tolong koreksi sekarang"*) — uploaded as the WAREHOUSE's private
// document, SHARED with the selling team that is billed the fee (so it can open its proof), then sent as
// `image_of_proof_url`. Its field appears only once a fee is typed: RestockArrive keeps the photo only beside a fee above 0,
// so a photo with no fee would be dropped without a word.
//
// ONCE ARRIVED, STRAIGHT TO PLACEMENT (owner: *"saat di klik tandai tiba … saya ingin dia di arahkan ke halaman placement
// langsung saja"*) — putting it away is the next step for the same box, so the dialog does not drop the person back on the list.
export function MarkArrivedDialog({
  warehouseId,
  restock,
  onClose,
}: {
  warehouseId: bigint;
  restock: Restock;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const arrive = useArriveStockRestock();
  const [fee, setFee] = useState("");
  const [proof, setProof] = useState<ReceiptValue>(emptyReceipt);
  const { upload, busy: uploading, pickerKey } = useReceiptUpload({ teamId: warehouseId, onChange: setProof });
  const [sharing, setSharing] = useState(false);
  const [error, setError] = useState("");
  const receipt = restock.receipt;
  const value = /^\d+$/.test(fee) ? BigInt(fee) : 0n;
  const withProof = value > 0n && hasReceipt(proof);

  async function submit() {
    setError("");

    // Shared BEFORE the arrive, so a restock never names a note its team cannot open.
    if (withProof) {
      setSharing(true);
      try {
        await documentClient.shareDocument({ teamId: warehouseId, documentId: proof.documentId, withTeamId: restock.teamId });
      } catch (err) {
        setError(rpcError(err));
        return;
      } finally {
        setSharing(false);
      }
    }

    try {
      await arrive.mutateAsync({
        warehouseId,
        txId: restock.id,
        additionalShippingFee:
          value > 0n ? { value, imageOfProofUrl: withProof ? proof.documentId : undefined } : undefined,
      });
      toaster.create({ type: "success", title: t("stock.restockDetail.arrive.done", { receipt }) });
      onClose();
      navigate(`/stock/restock/${restock.id}/placement`);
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

                {value > 0n && (
                  <Field.Root data-testid="stock-arrive-proof-field">
                    <Field.Label>{t("stock.restockDetail.arrive.proof")}</Field.Label>
                    <FileUpload.Root
                      key={pickerKey}
                      accept="image/*,application/pdf"
                      maxFiles={1}
                      disabled={uploading}
                      onFileChange={(d) => {
                        const file = d.acceptedFiles[0];
                        if (file) void upload(file);
                      }}
                    >
                      <FileUpload.HiddenInput />
                      <FileUpload.Trigger asChild>
                        <Button variant="outline" loading={uploading} data-testid="stock-arrive-proof">
                          <Icon as={Camera} boxSize="4" />
                          {t("stock.restockDetail.arrive.choosePhoto")}
                        </Button>
                      </FileUpload.Trigger>
                    </FileUpload.Root>
                    <Field.HelperText data-testid="stock-arrive-proof-name">
                      {proof.filename || t("stock.restockDetail.arrive.proofHelp")}
                    </Field.HelperText>
                  </Field.Root>
                )}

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
              <Button
                colorPalette="brand"
                loading={arrive.isPending || sharing}
                disabled={uploading}
                data-testid="stock-arrive-confirm"
                onClick={submit}
              >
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
