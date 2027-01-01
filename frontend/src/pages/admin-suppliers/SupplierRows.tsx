import { useTranslation } from "react-i18next";
import { Box, Flex, Stack, Table, Text } from "@chakra-ui/react";

import { RowMenu, RowMenuButton, RowMenuDots, type RowMenuItem } from "../../components/chrome/RowMenu";
import { TeamItem } from "../../components/entity/TeamItem";
import { ChannelTypes } from "../../features/suppliers/ChannelTypes";
import type { DiscoverSupplier } from "../../features/suppliers/discover";
import type { SupplierFigureValues } from "../../features/suppliers/figureValues";
import {
  NO_FIGURE_MARKS,
  SupplierFigureCells,
  SupplierFigureHeaders,
  SupplierFigureLines,
} from "../../features/suppliers/SupplierFigures";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { useIsMobile } from "../../layouts/shell";
import { PRESSABLE, ROW_OPENS } from "../../lib/motion";

/** One row of the admin team's list — Discover's row (the supplier, its team, its live stores) and its Terjual / Siap. */
export interface AdminSupplierRow extends DiscoverSupplier {
  /** Terjual and Siap (InventoryService.SupplierGoods); null when none of its goods ever arrived. */
  figures: SupplierFigureValues | null;
}

// THE ROWS — Discover Supplier's table, the team in its *Tim* column, and a ⋯ at the right end (#568's accepted
// pictures 01–03, 23 and 25; the-admin-team-suppliers-prototype-is-accepted):
//
//   Pemasok              · Tim            · Toko pemasok   · Kontak        · Deskripsi        · Terjual · Siap · ⋯
//   PT Sumber Makmur       ▣ Toko Melati    [Shopee] [Tok…]  0812-1111-2222  Grosir kain dan …   1.507    151
//   Jl. Soekarno-Hatta …                                                                     pesanan …  restok …
//
// A row opens the supplier's page and lights up under the pointer (a-row-that-opens-its-record-lights-up); its acts are
// the ⋯'s menu (a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click — a supplier has no status step, so
// no step button). On a phone each supplier is a block — its name and ⋯ (the menu as a bottom sheet), its team, its
// stores or words saying it has none, its figures; no contact, no address (a-phone-supplier-is-its-name-and-stores).
// A store column shows the LIVE stores only — the list's CHANNELS slice leaves an archived store out
// (a-supplier-and-its-store-can-be-archived). `menuItems` absent: a reader offered no write — no ⋯ at all.
export function SupplierRows({
  suppliers,
  menuItems,
  onOpen,
}: {
  suppliers: AdminSupplierRow[];
  menuItems?: (s: AdminSupplierRow) => RowMenuItem[];
  onOpen: (s: AdminSupplierRow) => void;
}) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const menuTitle = (s: AdminSupplierRow) => t("suppliers.rowMenuTitle", { name: s.name });
  const storeTypes = (s: AdminSupplierRow) => <ChannelTypes channels={s.channels} />;
  const team = (s: AdminSupplierRow, size?: "xs") => (
    <TeamItem size={size} team={{ teamId: s.teamId, teamName: s.teamName, teamType: TeamType.SELLING }} />
  );

  if (isMobile) {
    return (
      <Stack gap="2" data-testid="admin-suppliers-table" data-view="blocks">
        {suppliers.map((s) => (
          <Stack
            key={s.id.toString()}
            data-testid={`admin-supplier-row-${s.id}`}
            borderWidth="1px"
            borderRadius="md"
            p="3"
            gap="1.5"
            {...PRESSABLE}
            onClick={() => onOpen(s)}
          >
            <Flex align="start" gap="2">
              <Text fontWeight="bold" flex="1" minW="0">
                {s.name}
              </Text>
              {menuItems && (
                <RowMenuButton
                  title={menuTitle(s)}
                  items={menuItems(s)}
                  label={t("suppliers.table.actions")}
                  testId={`admin-supplier-actions-${s.id}`}
                  menuTestId={`admin-supplier-row-menu-${s.id}`}
                />
              )}
            </Flex>
            {/* WHOSE IT IS — the block's second line, as the table's Tim column. */}
            <Box data-testid={`admin-supplier-row-${s.id}-team`}>{team(s, "xs")}</Box>
            {s.channels.length > 0 ? (
              storeTypes(s)
            ) : (
              <Text fontSize="sm" color="fg.muted" data-testid={`admin-supplier-row-${s.id}-no-stores`}>
                {t("suppliers.noStores")}
              </Text>
            )}
            <SupplierFigureLines figures={s.figures} marks={NO_FIGURE_MARKS} testId={`admin-supplier-row-${s.id}-figures`} />
          </Stack>
        ))}
      </Stack>
    );
  }

  const row = (s: AdminSupplierRow) => (
    <Table.Row key={s.id.toString()} data-testid={`admin-supplier-row-${s.id}`} {...ROW_OPENS} onClick={() => onOpen(s)}>
      <Table.Cell>
        <Stack gap="0">
          <Text fontWeight="bold">{s.name}</Text>
          <Text fontSize="xs" color="fg.muted" lineClamp={1}>
            {s.address || "—"}
          </Text>
        </Stack>
      </Table.Cell>
      <Table.Cell data-testid={`admin-supplier-row-${s.id}-team`}>
        <Box minW="10rem" maxW="15rem">
          {team(s)}
        </Box>
      </Table.Cell>
      <Table.Cell>{storeTypes(s)}</Table.Cell>
      <Table.Cell whiteSpace="nowrap">{s.contact || "—"}</Table.Cell>
      <Table.Cell maxW="xs">
        <Text fontSize="sm" color="fg.muted" lineClamp={2}>
          {s.description || "—"}
        </Text>
      </Table.Cell>
      <SupplierFigureCells figures={s.figures} id={s.id} testIdPrefix="admin-supplier" />
      {menuItems && (
        <Table.Cell textAlign="end">
          <RowMenuDots label={t("suppliers.table.actions")} testId={`admin-supplier-actions-${s.id}`} />
        </Table.Cell>
      )}
    </Table.Row>
  );

  return (
    <Table.Root size="sm" data-testid="admin-suppliers-table" data-view="table">
      <Table.Header>
        <Table.Row>
          <Table.ColumnHeader>{t("suppliers.discover.table.supplier")}</Table.ColumnHeader>
          <Table.ColumnHeader>{t("suppliers.discover.table.team")}</Table.ColumnHeader>
          <Table.ColumnHeader>{t("suppliers.discover.table.channels")}</Table.ColumnHeader>
          <Table.ColumnHeader>{t("suppliers.discover.table.contact")}</Table.ColumnHeader>
          <Table.ColumnHeader>{t("suppliers.discover.table.description")}</Table.ColumnHeader>
          <SupplierFigureHeaders marks={NO_FIGURE_MARKS} />
          {menuItems && <Table.ColumnHeader textAlign="end">{t("suppliers.table.actions")}</Table.ColumnHeader>}
        </Table.Row>
      </Table.Header>
      <Table.Body>
        {suppliers.map((s) =>
          menuItems ? (
            <RowMenu key={s.id.toString()} title={menuTitle(s)} items={menuItems(s)} testId={`admin-supplier-row-menu-${s.id}`}>
              {row(s)}
            </RowMenu>
          ) : (
            row(s)
          ),
        )}
      </Table.Body>
    </Table.Root>
  );
}
