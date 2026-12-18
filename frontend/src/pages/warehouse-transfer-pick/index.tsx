import { useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Heading, Span, Stack, Text } from "@chakra-ui/react";
import { ArrowLeftRight } from "lucide-react";

import { rpcError } from "../../api/clients";
import { WarehouseTransferStatusBadge } from "../../components/badges/WarehouseTransferStatusBadge";
import { toaster } from "../../components/feedback/Toaster";
import { NotImplemented } from "../../features/pending/NotImplemented";
import { NotImplementedSummary } from "../../features/pending/NotImplementedSummary";
import { bulkPickIdsOf } from "../../features/picking/bulkPick";
import { PickListView, type PickWords } from "../../features/picking/PickListView";
import { useProductsByIds } from "../../features/products/queries";
import { useRacks } from "../../features/racks/queries";
import { canWrite, useTeam } from "../../features/team/TeamContext";
import { useTeamsByIds } from "../../features/teams/queries";
import { useProcessWarehouseTransfers, useTransferPicks } from "../../features/warehouseTransfer/queries";
import { TRANSFER_PATH } from "../../features/warehouseTransfer/summary";
import { pickSourceOf, toPick } from "../../features/warehouseTransfer/transferPick";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { cameFrom, fromHere } from "../../lib/cameFrom";
import { WAREHOUSE_TRANSFER_PICK_PENDING } from "./pending";

// THE TRANSFERS' PICK LIST — the orders' page (PickListView) for the stock transfers this warehouse sends:
//
//   /inventories/transfer/pick?ids=601,609   *Ambil* — the list's bulk card, a row, the transfer's page
//
// Only what is picked differs: a transfer carries its own racks, chosen when it was created, so nothing is joined to it;
// the grouped view is per transfer; and the button marks the ticked ones Selesai Diproses — picked and packed, waiting to
// be shipped. One that is not just opened is listed and left out of the walk.
export function WarehouseTransferPickPage() {
  const location = useLocation();
  const ids = useMemo(() => bulkPickIdsOf(location.search), [location.search]);

  // Keyed by its transfers: another set never inherits a count.
  return <PickPage key={ids.join(",")} ids={ids} />;
}

function PickPage({ ids }: { ids: bigint[] }) {
  const { current } = useTeam();
  const location = useLocation();
  const navigate = useNavigate();
  const { t } = useTranslation();
  // EVERY WAY OUT GOES WHERE THE PAGE WAS OPENED (a-form-returns-where-it-was-opened) — read once: the view's own writes
  // replace the address.
  const [backTo] = useState(() => cameFrom(location) ?? TRANSFER_PATH);

  const isWarehouse = current?.teamType === TeamType.WAREHOUSE;
  const warehouseId = isWarehouse ? current?.teamId : undefined;
  const query = useTransferPicks({ warehouseId, ids });
  const process = useProcessWarehouseTransfers();
  const transfers = query.data?.transfers;

  const racks = useRacks({ warehouseId: warehouseId ?? 0n, enabled: warehouseId !== undefined }).data;
  const rackCodes = useMemo(() => new Map((racks ?? []).map((rack) => [rack.id.toString(), rack.code])), [racks]);
  const sources = useMemo(() => transfers?.map((transfer) => pickSourceOf(transfer, rackCodes)), [transfers, rackCodes]);
  const coverIds = useMemo(
    () => (transfers ?? []).filter((r) => toPick(r.status)).flatMap((r) => r.items.map((item) => item.productId)),
    [transfers],
  );
  const covers = useProductsByIds({ teamId: warehouseId, productIds: coverIds }).data;
  const teams = useTeamsByIds({ ids: (transfers ?? []).flatMap((r) => [r.teamId, r.toWarehouseId]) }).data;

  if (!current || warehouseId === undefined) {
    return (
      <Stack gap="section">
        <Heading size="md">{t("bulkPick.title")}</Heading>
        <Text color="fg.muted" data-testid={current ? "pick-transfer-not-warehouse" : "pick-transfer-no-team"}>
          {t(current ? "warehouseTransfer.pick.warehouseOnly" : "warehouseTransfer.selectTeam")}
        </Text>
      </Stack>
    );
  }

  const transferOf = (id: bigint) => transfers?.find((transfer) => transfer.id === id);
  /** Where it goes, and whose goods. */
  const lineOf = (id: bigint) => {
    const transfer = transferOf(id);
    if (!transfer) return "";

    return t("warehouseTransfer.pick.rowLine", {
      to:
        teams?.[transfer.toWarehouseId.toString()]?.name ??
        t("warehouseTransfer.warehouseRef", { id: transfer.toWarehouseId.toString() }),
      owner: teams?.[transfer.teamId.toString()]?.name ?? `#${transfer.teamId}`,
    });
  };

  // MARK THE TICKED ONES SELESAI DIPROSES — each by its own call (pending.ts), its own answer: the refused are named.
  async function setProcessed(transferIds: bigint[]): Promise<boolean> {
    const results = await process.mutateAsync({ teamId: warehouseId!, transferIds });
    const done = results.filter((result) => result.reason === "").length;
    const refused = results.filter((result) => result.reason !== "");

    if (done > 0) toaster.create({ type: "success", title: t("warehouseTransfer.pick.processed", { count: done }) });
    if (refused.length > 0) {
      toaster.create({
        type: "error",
        title: t("warehouseTransfer.toast.processFailed"),
        description: refused.map((result) => `#${result.id}: ${result.reason}`).join(" · "),
      });
    }
    return done > 0;
  }

  const words: PickWords = {
    back: t("warehouseTransfer.detail.back"),
    forSources: (count) => t("warehouseTransfer.pick.forTransfers", { count }),
    group: t("warehouseTransfer.pick.group"),
    groupIcon: ArrowLeftRight,
    groupLine: t("warehouseTransfer.pick.groupLine"),
    list: {
      title: t("warehouseTransfer.table.transfer"),
      line: t("warehouseTransfer.pick.listLine"),
      checkAll: t("warehousePick.orders.checkAll"),
      check: (id) => t("warehouseTransfer.pick.check", { id }),
      open: (id) => t("warehouseTransfer.pick.open", { id }),
      leftOut: t("warehouseTransfer.pick.leftOut"),
      set: (count) =>
        count > 0 ? t("warehouseTransfer.pick.setProcessed", { count }) : t("warehouseTransfer.pick.set"),
      setNote: (
        <>
          <Span me="1.5">{t("warehouseTransfer.pick.setNote")}</Span>
          <NotImplemented list={WAREHOUSE_TRANSFER_PICK_PENDING} id="oneByOne" />
        </>
      ),
    },
    empty: { title: t("warehouseTransfer.pick.empty.title"), hint: t("warehouseTransfer.pick.empty.hint") },
    notFound: { title: t("warehouseTransfer.pick.notFound.title"), hint: t("warehouseTransfer.pick.notFound.hint") },
    nothing: { title: t("warehousePick.nothing.title"), hint: t("warehouseTransfer.pick.nothingHint") },
  };

  return (
    <PickListView
      asked={ids.length > 0}
      loading={query.isPending}
      error={query.isError ? rpcError(query.error) : ""}
      sources={sources}
      codes={query.data?.codes}
      covers={covers}
      warehouseId={warehouseId}
      writer={canWrite(current)}
      words={words}
      headOf={(id) => ({
        icon: ArrowLeftRight,
        title: t("warehouseTransfer.detail.title", { id: id.toString() }),
        sub: lineOf(id),
      })}
      rowOf={(id) => {
        const transfer = transferOf(id);

        return {
          title: t("warehouseTransfer.detail.title", { id: id.toString() }),
          sub: lineOf(id),
          status: transfer ? <WarehouseTransferStatusBadge status={transfer.status} /> : null,
        };
      }}
      marks={<NotImplementedSummary list={WAREHOUSE_TRANSFER_PICK_PENDING} />}
      setting={process.isPending}
      onSet={setProcessed}
      onOpen={(id) => navigate(`${TRANSFER_PATH}/${id}`, { state: fromHere(location) })}
      onBack={() => navigate(backTo)}
    />
  );
}
