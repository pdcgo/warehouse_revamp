import { type FormEvent, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Button, Field, HStack, Icon, Stack } from "@chakra-ui/react";
import { ClipboardList } from "lucide-react";

import { rpcError } from "../../../api/clients";
import { OpnamePlan } from "../../../gen/warehouse/inventory/v1/opname_pb";
import { TeamType } from "../../../gen/warehouse/team/v1/team_pb";
import { DialogSheet } from "../../../components/chrome/DialogSheet";
import { RadioPills } from "../../../components/inputs/RadioPills";
import { RackSelect } from "../../../components/pickers/RackSelect";
import { ProductSelect } from "../../../components/products/ProductSelect";
import { TeamSelect } from "../../../components/teams/TeamSelect";
import { toaster } from "../../../components/feedback/Toaster";
import { useCreateOpnameSession } from "../../../features/opname/queries";
import { useIsMobile } from "../../../layouts/shell";

type PlanChoice = "all" | "team" | "product" | "placement";

const PLAN: Record<PlanChoice, OpnamePlan> = {
  all: OpnamePlan.ALL,
  team: OpnamePlan.TEAM,
  product: OpnamePlan.PRODUCT,
  placement: OpnamePlan.PLACEMENT,
};

// NEW SESSION — the warehouse admin plans a count (opname.md §Stock Opname Flow: Plan Opname All Rack · Specific Team ·
// Specific Product · Specific Placement). The team, product or rack is only a FILTER on the snapshot, never stored
// (the-plan-target-is-only-a-filter). Creating it snapshots the shelf book and LOCKS those rows until finalize or cancel
// — said on the dialog, because it stops goods moving on those racks.
export function NewSessionDialog({
  warehouseId,
  open,
  onOpenChange,
  onCreated,
}: {
  warehouseId: bigint;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (sessionId: bigint) => void;
}) {
  const { t } = useTranslation();
  // A dialog on a desktop, a drawer on a phone (a-phones-dialog-is-a-drawer).
  const isMobile = useIsMobile();
  const formId = useId();
  const create = useCreateOpnameSession();

  const [plan, setPlan] = useState<PlanChoice>("all");
  const [teamId, setTeamId] = useState(0n);
  const [productId, setProductId] = useState(0n);
  const [rack, setRack] = useState("");
  const [error, setError] = useState("");

  const placementId = rack !== "" ? BigInt(rack) : 0n;
  const targetMissing =
    (plan === "team" && teamId === 0n) ||
    (plan === "product" && productId === 0n) ||
    (plan === "placement" && placementId === 0n);
  const canSubmit = !targetMissing && !create.isPending;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!canSubmit) return;

    setError("");
    create.mutate(
      {
        teamId: warehouseId,
        plan: PLAN[plan],
        filterTeamId: plan === "team" ? teamId : 0n,
        filterProductId: plan === "product" ? productId : 0n,
        filterPlacementId: plan === "placement" ? placementId : 0n,
      },
      {
        onSuccess: (res) => {
          toaster.create({ type: "success", title: t("opnameSession.create.done", { id: res.session?.id.toString() ?? "" }) });
          onOpenChange(false);
          if (res.session) onCreated(res.session.id);
        },
        onError: (err) => setError(rpcError(err)),
      },
    );
  }

  const half = isMobile ? "1" : undefined;

  return (
    <DialogSheet
      sheet={isMobile}
      open={open}
      onOpenChange={onOpenChange}
      size="md"
      title={t("opnameSession.create.title")}
      contentTestId="opname-new-session-dialog"
      body={
        <form id={formId} onSubmit={submit}>
          <Stack gap="card">
            {error && (
              <Alert.Root status="error" data-testid="opname-new-session-error">
                <Alert.Indicator />
                <Alert.Content>
                  <Alert.Description>{error}</Alert.Description>
                </Alert.Content>
              </Alert.Root>
            )}

            <Field.Root required>
              <Field.Label>
                {t("opnameSession.create.plan")}
                <Field.RequiredIndicator />
              </Field.Label>
              <RadioPills
                value={plan}
                onChange={setPlan}
                ariaLabel={t("opnameSession.create.plan")}
                testId="opname-plan"
                options={(["all", "team", "product", "placement"] as const).map((v) => ({
                  value: v,
                  label: t(`opnameSession.plan.${v}`),
                  testId: `opname-plan-${v}`,
                }))}
              />
            </Field.Root>

            {plan === "team" && (
              <Field.Root required>
                <Field.Label>
                  {t("opnameSession.create.team")}
                  <Field.RequiredIndicator />
                </Field.Label>
                <TeamSelect
                  value={teamId > 0n ? teamId : undefined}
                  teamType={TeamType.SELLING}
                  // All of them sell, so an option is told by its code, not its type.
                  showType={false}
                  optionCode
                  portalled={false}
                  sheetTitle={t("opnameSession.create.team")}
                  placeholder={t("opnameSession.create.teamPlaceholder")}
                  onChange={setTeamId}
                />
              </Field.Root>
            )}

            {plan === "product" && (
              <Field.Root required>
                <Field.Label>
                  {t("opnameSession.create.product")}
                  <Field.RequiredIndicator />
                </Field.Label>
                {/* A count counts what is here: the products this warehouse holds or has held
                    (a-warehouse-picks-only-what-it-has-held). An Admin may not discover every team's catalogue. */}
                <ProductSelect
                  teamId={warehouseId}
                  scope="warehouse"
                  portalled={false}
                  sheetTitle={t("opnameSession.create.product")}
                  value={productId}
                  placeholder={t("opnameSession.create.productPlaceholder")}
                  onChange={(p) => setProductId(p?.id ?? 0n)}
                />
                <Field.HelperText>{t("inventory.pickHeldHelp")}</Field.HelperText>
              </Field.Root>
            )}

            {plan === "placement" && (
              <Field.Root required>
                <Field.Label>
                  {t("opnameSession.create.rack")}
                  <Field.RequiredIndicator />
                </Field.Label>
                <RackSelect
                  warehouseId={warehouseId}
                  value={rack}
                  onChange={setRack}
                  sheetTitle={t("opnameSession.create.rack")}
                  placeholder={t("opnameSession.create.rackPlaceholder")}
                  // A count's row is a product on a RACK — what is not put away has none, so it is not offered.
                  allowUnplaced={false}
                  testId="opname-plan-rack"
                />
                <Field.HelperText>{t("opnameSession.create.rackHelp")}</Field.HelperText>
              </Field.Root>
            )}

            {/* WHAT IT STOPS — said before it starts, since goods on those racks do not move until it ends. */}
            <Alert.Root status="warning" size="sm" data-testid="opname-new-session-lock">
              <Alert.Indicator />
              <Alert.Content>
                <Alert.Title>{t(`opnameSession.create.scope.${plan}`)}</Alert.Title>
                <Alert.Description>{t("opnameSession.create.lock")}</Alert.Description>
              </Alert.Content>
            </Alert.Root>
          </Stack>
        </form>
      }
      footer={
        <HStack gap="2" w={isMobile ? "full" : undefined}>
          <Button variant="outline" flex={half} onClick={() => onOpenChange(false)} data-testid="opname-new-session-cancel">
            {t("opnameSession.create.dismiss")}
          </Button>
          <Button
            type="submit"
            form={formId}
            colorPalette="brand"
            flex={half}
            disabled={!canSubmit}
            loading={create.isPending}
            data-testid="opname-new-session-submit"
          >
            <Icon as={ClipboardList} boxSize="4" />
            {t(isMobile ? "opnameSession.create.submitShort" : "opnameSession.create.submit")}
          </Button>
        </HStack>
      }
    />
  );
}
