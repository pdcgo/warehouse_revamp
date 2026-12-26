import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Button, Field, HStack, Icon, Stack, Text } from "@chakra-ui/react";
import { Code, ConnectError } from "@connectrpc/connect";
import { PackagePlus } from "lucide-react";

import { rpcError } from "../../../api/clients";
import { DialogSheet } from "../../../components/chrome/DialogSheet";
import { ProductSelect } from "../../../components/products/ProductSelect";
import { toaster } from "../../../components/feedback/Toaster";
import { useAddFoundOpnameRow } from "../../../features/opname/queries";
import { useIsMobile } from "../../../layouts/shell";

// ADD A PRODUCT FOUND HERE — a product on the rack that the list does not name (a-counter-may-add-a-product-found-here).
// It joins the session at a book figure of 0 on this rack, and its other racks join too, so a move nets out.
//
// Except a product its team NEVER HAD in this warehouse: that is not stock here yet. The counter is told to take it off
// the rack and tell the selling team, who brings it in by a restock (a-unit-never-stocked-here-comes-in-by-restock).
export function AddFoundDialog({
  warehouseId,
  sessionId,
  placementId,
  rackCode,
  open,
  onOpenChange,
}: {
  warehouseId: bigint;
  sessionId: bigint;
  placementId: bigint;
  rackCode: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const add = useAddFoundOpnameRow();

  const [product, setProduct] = useState<{ id: bigint; name: string } | null>(null);
  const [error, setError] = useState("");
  const [neverHere, setNeverHere] = useState(false);

  function close(next: boolean) {
    if (!next) {
      setProduct(null);
      setError("");
      setNeverHere(false);
    }
    onOpenChange(next);
  }

  function submit() {
    if (!product) return;
    setError("");
    setNeverHere(false);
    add.mutate(
      { teamId: warehouseId, sessionId, placementId, productId: product.id },
      {
        onSuccess: (res) => {
          toaster.create({
            type: "success",
            title: t("opnameSession.found.done", { product: product.name, code: rackCode, others: res.rows.length - 1 }),
          });
          close(false);
        },
        onError: (err) => {
          if (ConnectError.from(err).code === Code.FailedPrecondition) setNeverHere(true);
          else setError(rpcError(err));
        },
      },
    );
  }

  const half = isMobile ? "1" : undefined;

  return (
    <DialogSheet
      sheet={isMobile}
      open={open}
      onOpenChange={close}
      size="md"
      title={t("opnameSession.found.title", { code: rackCode })}
      contentTestId="opname-found-dialog"
      body={
        <Stack gap="card">
          <Text fontSize="sm" color="fg.muted">
            {t("opnameSession.found.help")}
          </Text>
          <Field.Root required>
            <Field.Label>
              {t("opnameSession.found.product")}
              <Field.RequiredIndicator />
            </Field.Label>
            {/* What this warehouse holds or has held (a-warehouse-picks-only-what-it-has-held) — a product its team
                never had here is not stock here yet, so it is not offered; the refusal below stays as the backstop. */}
            <ProductSelect
              teamId={warehouseId}
              scope="warehouse"
              portalled={false}
              sheetTitle={t("opnameSession.found.product")}
              value={product?.id ?? 0n}
              placeholder={t("opnameSession.found.productPlaceholder")}
              onChange={(p) => {
                setProduct(p ? { id: p.id, name: p.name } : null);
                setNeverHere(false);
              }}
            />
            <Field.HelperText>{t("inventory.pickHeldHelp")}</Field.HelperText>
          </Field.Root>
          {neverHere && (
            <Alert.Root status="warning" data-testid="opname-found-never-here">
              <Alert.Indicator />
              <Alert.Content>
                <Alert.Title>{t("opnameSession.found.neverHereTitle")}</Alert.Title>
                <Alert.Description>{t("opnameSession.found.neverHereBody")}</Alert.Description>
              </Alert.Content>
            </Alert.Root>
          )}
          {error && (
            <Alert.Root status="error" data-testid="opname-found-error">
              <Alert.Indicator />
              <Alert.Content>
                <Alert.Description>{error}</Alert.Description>
              </Alert.Content>
            </Alert.Root>
          )}
        </Stack>
      }
      footer={
        <HStack gap="2" w={isMobile ? "full" : undefined}>
          <Button variant="outline" flex={half} onClick={() => close(false)} data-testid="opname-found-cancel">
            {t("opnameSession.create.dismiss")}
          </Button>
          <Button
            colorPalette="brand"
            flex={half}
            disabled={!product || neverHere}
            loading={add.isPending}
            onClick={submit}
            data-testid="opname-found-submit"
          >
            <Icon as={PackagePlus} boxSize="4" />
            {t("opnameSession.found.submit")}
          </Button>
        </HStack>
      }
    />
  );
}
