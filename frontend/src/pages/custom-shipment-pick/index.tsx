import { useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Heading, Stack, Text } from "@chakra-ui/react";
import { PackageOpen } from "lucide-react";

import { rpcError } from "../../api/clients";
import { toaster } from "../../components/feedback/Toaster";
import { CustomShipmentStatusBadge } from "../../features/customShipment/CustomShipmentBadges";
import { pickSourceOf, toPick } from "../../features/customShipment/customShipmentPick";
import { CUSTOM_SHIPMENTS_PATH, customShipmentPath } from "../../features/customShipment/customShipments";
import { useCustomShipmentPicks, useMarkCustomShipmentsPicked } from "../../features/customShipment/queries";
import { bulkPickIdsOf } from "../../features/picking/bulkPick";
import { PickListView, type PickWords } from "../../features/picking/PickListView";
import { useProductsByIds } from "../../features/products/queries";
import { canWrite, useTeam } from "../../features/team/TeamContext";
import { useTeamsByIds } from "../../features/teams/queries";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { cameFrom, fromHere } from "../../lib/cameFrom";

export function parseShipmentId(raw: string | undefined): bigint {
  try {
    return raw && /^\d+$/.test(raw) ? BigInt(raw) : 0n;
  } catch {
    return 0n;
  }
}

// THE PARCELS' PICK LIST — the orders' page (PickListView) for the custom shipments this warehouse sends:
//
//   /inventories/custom-shipments/pick?ids=801,802   *Ambil* — the list's bulk card, a row, the parcel's page
//
// Only what is picked differs: a sample's racks are those its take drew at create; a reship's units were never on a rack
// (a-restocks-broken-units-are-just-broken-for-now), so its lines name none. The grouped view is per parcel, and the
// button marks the ticked ones Sudah Diambil. One that is not just asked for is listed and left out of the walk.
export function CustomShipmentPickPage() {
  const location = useLocation();
  const ids = useMemo(() => bulkPickIdsOf(location.search), [location.search]);

  // Keyed by its parcels: another set never inherits a count.
  return <PickPage key={ids.join(",")} ids={ids} />;
}

function PickPage({ ids }: { ids: bigint[] }) {
  const { current } = useTeam();
  const location = useLocation();
  const navigate = useNavigate();
  const { t } = useTranslation();
  // EVERY WAY OUT GOES WHERE THE PAGE WAS OPENED (a-form-returns-where-it-was-opened) — read once.
  const [backTo] = useState(() => cameFrom(location) ?? CUSTOM_SHIPMENTS_PATH);

  const isWarehouse = current?.teamType === TeamType.WAREHOUSE;
  const warehouseId = isWarehouse ? current?.teamId : undefined;
  const query = useCustomShipmentPicks({ warehouseId, ids });
  const mark = useMarkCustomShipmentsPicked();
  const parcels = query.data?.parcels;

  const sources = useMemo(() => parcels?.map(pickSourceOf), [parcels]);
  const coverIds = useMemo(
    () => (parcels ?? []).filter((p) => toPick(p.shipment.status)).flatMap((p) => p.shipment.items.map((item) => item.productId)),
    [parcels],
  );
  const covers = useProductsByIds({ teamId: warehouseId, productIds: coverIds }).data;
  const teams = useTeamsByIds({ ids: (parcels ?? []).map((p) => p.shipment.teamId) }).data;

  if (!current || warehouseId === undefined) {
    return (
      <Stack gap="section">
        <Heading size="md">{t("bulkPick.title")}</Heading>
        <Text color="fg.muted" data-testid="custom-shipment-wrong-team">
          {t("customShipment.warehouseOnly")}
        </Text>
      </Stack>
    );
  }

  const parcelOf = (id: bigint) => parcels?.find((p) => p.shipment.id === id)?.shipment;
  /** Who it goes to, and whose goods. */
  const lineOf = (id: bigint) => {
    const parcel = parcelOf(id);
    if (!parcel) return "";

    return t("customShipment.pick.rowLine", {
      to: parcel.recipient.name,
      owner: teams?.[parcel.teamId.toString()]?.name ?? t("customShipment.teamRef", { id: parcel.teamId.toString() }),
    });
  };

  async function setPicked(shipmentIds: bigint[]): Promise<boolean> {
    const results = await mark.mutateAsync({ teamId: warehouseId!, ids: shipmentIds });
    const done = results.filter((result) => result.reason === "").length;
    const refused = results.filter((result) => result.reason !== "");

    if (done > 0) toaster.create({ type: "success", title: t("customShipment.pick.picked", { count: done }) });
    if (refused.length > 0) {
      toaster.create({
        type: "error",
        title: t("customShipment.toast.refused"),
        description: refused.map((result) => `#${result.id}: ${result.reason}`).join(" · "),
      });
    }
    return done > 0;
  }

  const title = (id: bigint | string) => t("customShipment.detail.title", { id: id.toString() });
  const words: PickWords = {
    back: t("customShipment.detail.back"),
    forSources: (count) => t("customShipment.pick.forParcels", { count }),
    group: t("customShipment.pick.group"),
    groupIcon: PackageOpen,
    groupLine: t("customShipment.pick.groupLine"),
    list: {
      title: t("customShipment.table.parcel"),
      line: t("customShipment.pick.listLine"),
      checkAll: t("warehousePick.orders.checkAll"),
      check: (id) => t("customShipment.pick.check", { id }),
      open: (id) => t("customShipment.pick.open", { id }),
      leftOut: t("customShipment.pick.leftOut"),
      set: (count) => (count > 0 ? t("customShipment.pick.setPicked", { count }) : t("customShipment.pick.set")),
    },
    empty: { title: t("customShipment.pick.empty.title"), hint: t("customShipment.pick.empty.hint") },
    notFound: { title: t("customShipment.pick.notFound.title"), hint: t("customShipment.pick.notFound.hint") },
    nothing: { title: t("warehousePick.nothing.title"), hint: t("customShipment.pick.nothingHint") },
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
      headOf={(id) => ({ icon: PackageOpen, title: title(id), sub: lineOf(id) })}
      rowOf={(id) => {
        const parcel = parcelOf(id);

        return { title: title(id), sub: lineOf(id), status: parcel ? <CustomShipmentStatusBadge status={parcel.status} /> : null };
      }}
      setting={mark.isPending}
      onSet={setPicked}
      onOpen={(id) => navigate(customShipmentPath(id), { state: fromHere(location) })}
      onBack={() => navigate(backTo)}
    />
  );
}
