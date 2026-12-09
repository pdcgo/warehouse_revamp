import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Badge,
  Checkbox,
  Flex,
  HStack,
  Heading,
  Input,
  Spacer,
  Spinner,
  Stack,
  Table,
  Text,
} from "@chakra-ui/react";
import { ArchiveRestore, Pencil, Trash2 } from "lucide-react";
import { rpcError } from "../../api/clients";
import type { ShipmentChannel } from "../../gen/warehouse/shipment/v1/shipment_pb";
import { RowMenu, RowMenuButton, RowMenuDots, type RowMenuItem } from "../../components/chrome/RowMenu";
import { BrandLogo } from "../../components/badges/BrandLogo";
import { ConfirmDialog } from "../../components/feedback/ConfirmDialog";
import { useIsMobile } from "../../layouts/shell";
import { Pagination } from "../../components/chrome/Pagination";
import { RefreshOverlay } from "../../components/feedback/RefreshOverlay";
import { toaster } from "../../components/feedback/Toaster";
import {
  useDeleteShipmentChannel,
  useRestoreShipmentChannel,
  useShipmentChannels,
} from "../../features/shipment/queries";
import { ShipmentChannelFormDialog } from "./components/ShipmentChannelFormDialog";
import { formatUnixDate } from "../../lib/datetime";
import { boolCodec, textCodec, useUrlState } from "../../lib/urlState";

const PAGE_SIZE_OPTIONS = [10, 20, 50];

// ShipmentChannelsPage — root curates the GLOBAL courier catalogue.
// Design: docs/business/shipment/context_decision.md.
//
// Mounted at /shipping, offered in the nav to root only (only-root-manages-channels).
//
// The rules this screen carries:
//  - deleted channels are HIDDEN by default and shown on request, because root restores from here;
//  - a live row offers Edit and Delete (confirmed); a deleted row offers Restore only;
//  - the code is never editable (a-code-never-changes).
//
// THE TRACKING LINK column (the-tracking-link-prototype-is-accepted): after Description, each courier's link with its
// `{resi}`, or a dash — so root sees which couriers' orders open no tracking page (`ShipmentChannel.tracking_url`).
//
// THE KODE PELACAKAN column (the-biteship-tracking-design-is-accepted): after the link, the code Biteship knows the
// courier by, mono like Kode, or a dash — so root sees which couriers' orders the app tracks
// (`ShipmentChannel.biteship_courier_code`).
export function ShipmentChannelsPage() {
  const { t } = useTranslation();

  // THE SEARCH AND "SHOW DELETED" LIVE IN THE URL (a-lists-filters-live-in-the-url) — a refresh keeps the same list.
  const [q, setQ] = useUrlState("q", "", textCodec);
  const [includeDeleted, setIncludeDeleted] = useUrlState("deleted", false, boolCodec);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [editing, setEditing] = useState<ShipmentChannel | null>(null);
  // The channel whose Delete is being confirmed — the confirm is mounted once, beside the table, never inside a row.
  const [deleting, setDeleting] = useState<ShipmentChannel | null>(null);
  const isMobile = useIsMobile();

  const query = useShipmentChannels({ q, includeDeleted, page, pageSize });
  const deleteChannel = useDeleteShipmentChannel();
  const restoreChannel = useRestoreShipmentChannel();

  const channels = query.data?.channels ?? [];
  const totalItems = query.data?.totalItems ?? 0;
  const loading = query.isPending;
  const error = query.isError ? rpcError(query.error) : "";

  async function remove(channel: ShipmentChannel) {
    try {
      await deleteChannel.mutateAsync({ channelId: channel.id });
      toaster.create({ type: "success", title: t("shipmentChannels.deletedToast", { name: channel.name }) });
    } catch (err) {
      toaster.create({ type: "error", title: t("shipmentChannels.failed"), description: rpcError(err) });
    }
  }

  // No confirm: a restore puts a channel back into the pickers, and deleting it again undoes that.
  function restore(channel: ShipmentChannel) {
    restoreChannel.mutate(
      { channelId: channel.id },
      {
        onSuccess: () =>
          toaster.create({ type: "success", title: t("shipmentChannels.restoredToast", { name: channel.name }) }),
        onError: (err) =>
          toaster.create({ type: "error", title: t("shipmentChannels.failed"), description: rpcError(err) }),
      },
    );
  }

  // A ROW'S ACTS ARE ITS MENU (a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click, #208): a courier has
  // no status step, so the row keeps no button. A live courier's Ubah, then Hapus (risky: red, last, after a rule); a
  // deleted one's Pulihkan. They open from the row's ⋯ in its Actions column — a dropdown under it on a desktop (a
  // right-click is the browser's own; the row opens nothing on a click, as before), a bottom sheet on a phone, where this
  // table stays a table.
  //
  //   ┌ Kurir J&T  ┐        ┌ Kurir Lion   ┐
  //   │ ✎ Ubah     │        │ ↺ Pulihkan   │   a deleted courier
  //   │ ────────── │        └──────────────┘
  //   │ 🗑 Hapus    │
  //   └────────────┘
  function menuItems(channel: ShipmentChannel): RowMenuItem[] {
    if (channel.isDeleted) {
      return [{ id: "restore", label: t("shipmentChannels.restore"), icon: ArchiveRestore, testId: `restore-${channel.code}`, onSelect: () => restore(channel) }];
    }

    return [
      { id: "edit", label: t("shipmentChannels.edit"), icon: Pencil, testId: `edit-${channel.code}`, onSelect: () => setEditing(channel) },
      { id: "delete", label: t("shipmentChannels.delete"), icon: Trash2, testId: `delete-${channel.code}`, danger: true, onSelect: () => setDeleting(channel) },
    ];
  }

  const menuTitle = (channel: ShipmentChannel) => t("shipmentChannels.rowMenuTitle", { name: channel.name });

  return (
    <Stack gap="section">
      <Flex align="center" gap="card">
        <Heading size="md">{t("shipmentChannels.title")}</Heading>
        <Spacer />
        <ShipmentChannelFormDialog />
      </Flex>

      <Flex gap="card" wrap="wrap" align="center">
        <Input
          maxW="sm"
          placeholder={t("shipmentChannels.searchPlaceholder")}
          value={q}
          data-testid="shipment-channel-search"
          onChange={(e) => {
            setPage(1);
            setQ(e.target.value);
          }}
        />
        <Checkbox.Root
          checked={includeDeleted}
          onCheckedChange={(e) => {
            setPage(1);
            setIncludeDeleted(!!e.checked);
          }}
          data-testid="shipment-channel-show-deleted"
        >
          <Checkbox.HiddenInput />
          <Checkbox.Control />
          <Checkbox.Label>{t("shipmentChannels.showDeleted")}</Checkbox.Label>
        </Checkbox.Root>
      </Flex>

      {error && (
        <Text color="error.fg" data-testid="shipment-channels-error">
          {error}
        </Text>
      )}

      {loading ? (
        <Spinner colorPalette="brand" />
      ) : (
        <RefreshOverlay busy={query.isFetching && !query.isPending}>
          <Table.ScrollArea>
            <Table.Root size="sm" data-testid="shipment-channels-table">
              <Table.Header>
                <Table.Row>
                  <Table.ColumnHeader>{t("shipmentChannels.code")}</Table.ColumnHeader>
                  <Table.ColumnHeader>{t("shipmentChannels.name")}</Table.ColumnHeader>
                  <Table.ColumnHeader>{t("shipmentChannels.desc")}</Table.ColumnHeader>
                  <Table.ColumnHeader>{t("shipmentChannels.trackingUrl")}</Table.ColumnHeader>
                  <Table.ColumnHeader>{t("shipmentChannels.biteshipCode")}</Table.ColumnHeader>
                  <Table.ColumnHeader>{t("shipmentChannels.status")}</Table.ColumnHeader>
                  <Table.ColumnHeader>{t("shipmentChannels.updated")}</Table.ColumnHeader>
                  <Table.ColumnHeader textAlign="end">{t("shipmentChannels.actions")}</Table.ColumnHeader>
                </Table.Row>
              </Table.Header>

              <Table.Body>
                {channels.map((channel) => (
                  <RowMenu
                    key={channel.id.toString()}
                    title={menuTitle(channel)}
                    items={isMobile ? [] : menuItems(channel)}
                    testId={`shipment-channel-row-menu-${channel.code}`}
                  >
                    <Table.Row data-testid={`shipment-channel-row-${channel.code}`}>
                      <Table.Cell fontFamily="mono">{channel.code}</Table.Cell>
                      {/* The name after its logo, as every badge draws it — a deleted one without (a-marketplace-and-a-courier-carry-their-logo). */}
                      <Table.Cell color={channel.isDeleted ? "fg.muted" : undefined}>
                        <HStack gap="1.5">
                          {!channel.isDeleted && <BrandLogo courier={channel.code} />}
                          {channel.name}
                        </HStack>
                      </Table.Cell>
                      <Table.Cell color="fg.muted" maxW="xs" truncate>
                        {channel.desc || "—"}
                      </Table.Cell>
                      <Table.Cell
                        fontFamily="mono"
                        fontSize="xs"
                        color={channel.trackingUrl ? undefined : "fg.muted"}
                        maxW="xs"
                        truncate
                        title={channel.trackingUrl || undefined}
                        data-testid={`shipment-channel-tracking-${channel.code}`}
                      >
                        {channel.trackingUrl || "—"}
                      </Table.Cell>
                      <Table.Cell
                        fontFamily="mono"
                        color={channel.biteshipCourierCode ? undefined : "fg.muted"}
                        data-testid={`shipment-channel-biteship-${channel.code}`}
                      >
                        {channel.biteshipCourierCode || "—"}
                      </Table.Cell>
                      <Table.Cell>
                        <Badge
                          colorPalette={channel.isDeleted ? "gray" : "success"}
                          data-testid={`shipment-channel-status-${channel.code}`}
                        >
                          {channel.isDeleted ? t("shipmentChannels.deleted") : t("shipmentChannels.live")}
                        </Badge>
                      </Table.Cell>
                      <Table.Cell color="fg.muted">
                        {/* Jakarta's day (a-table-date-is-short-and-every-time-is-wib, #169), not the browser's. */}
                        {channel.updatedAt ? formatUnixDate(channel.updatedAt.seconds) : "—"}
                      </Table.Cell>

                      {/* The row's ⋯: the menu under it on a desktop (a right-click is the browser's own), a sheet on a phone. */}
                      <Table.Cell textAlign="end">
                        {isMobile ? (
                          <RowMenuButton
                            title={menuTitle(channel)}
                            items={menuItems(channel)}
                            label={t("shipmentChannels.actions")}
                            testId={`shipment-channel-actions-${channel.code}`}
                            menuTestId={`shipment-channel-row-menu-${channel.code}`}
                          />
                        ) : (
                          <RowMenuDots label={t("shipmentChannels.actions")} testId={`shipment-channel-actions-${channel.code}`} />
                        )}
                      </Table.Cell>
                    </Table.Row>
                  </RowMenu>
                ))}
              </Table.Body>
            </Table.Root>
          </Table.ScrollArea>
        </RefreshOverlay>
      )}

      {!loading && channels.length === 0 && !error && (
        <Text color="fg.muted" data-testid="shipment-channels-empty">
          {t("shipmentChannels.empty")}
        </Text>
      )}

      <Pagination
        count={totalItems}
        pageSize={pageSize}
        page={page}
        onPageChange={setPage}
        pageSizeOptions={PAGE_SIZE_OPTIONS}
        onPageSizeChange={(n) => {
          setPageSize(n);
          setPage(1);
        }}
      />

      {/* DELETE confirms — a soft delete; opened from a row's menu, mounted here beside the table. */}
      {deleting && (
        <ConfirmDialog
          open
          onOpenChange={(o) => {
            if (!o) setDeleting(null);
          }}
          title={t("shipmentChannels.deleteTitle")}
          message={t("shipmentChannels.deleteConfirm", { name: deleting.name })}
          confirmLabel={t("shipmentChannels.delete")}
          destructive
          onConfirm={() => remove(deleting)}
        />
      )}

      {editing && (
        <ShipmentChannelFormDialog
          key={editing.id.toString()}
          channel={editing}
          open
          onOpenChange={(o) => {
            if (!o) setEditing(null);
          }}
        />
      )}
    </Stack>
  );
}
