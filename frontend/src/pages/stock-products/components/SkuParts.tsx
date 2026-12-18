import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Badge, Grid, HStack, Icon, IconButton, Menu, Portal, Text, Tooltip } from "@chakra-ui/react";
import { ArrowRightLeft, CircleHelp, MoreHorizontal, PackageCheck, PackageX, Pencil, Truck } from "lucide-react";

import { useClosingMenuLetsGoOfTheFocus } from "../../../components/chrome/RowMenu";
import { AdjustStockDialog } from "../../../features/stock/AdjustStockDialog";
import { MoveRackDialog } from "../../../features/stock/MoveRackDialog";
import type { StockSkuRow } from "../../../features/stock/queries";
import { isWarehouseAdmin } from "../../../features/stock/warehouseAdmin";
import { canWrite, useTeam } from "../../../features/team/TeamContext";

// The pieces of one SKU that the table, the phone block and the card all show the same way.

export const FIGURES = ["ready", "ongoing", "broken", "lost"] as const;

// Four figures that read alike — each carries its own icon in its role colour (owner, 2026-11-18).
export const FIGURE_LOOK = {
  ready: { icon: PackageCheck, color: "success.fg" },
  ongoing: { icon: Truck, color: "info.fg" },
  broken: { icon: PackageX, color: "warning.fg" },
  lost: { icon: CircleHelp, color: "error.fg" },
} as const;

export function FigureIcon({ figure }: { figure: (typeof FIGURES)[number] }) {
  return (
    <Icon as={FIGURE_LOOK[figure].icon} boxSize="4" color={FIGURE_LOOK[figure].color} data-testid={`stock-figure-icon-${figure}`} />
  );
}

/**
 * The four figures, each behind its icon. A phone block reads them two by two, with their words. A card (`compact`) puts
 * them on ONE line, icon and number only, and names each in a tooltip on hover (owner, 2026-11-18: *"icon nya bikin
 * sebaris, dan ketika di hover ada tooltipnya"*).
 */
export function SkuFigures({ row, compact = false }: { row: StockSkuRow; compact?: boolean }) {
  const { t } = useTranslation();

  if (compact) {
    return (
      <HStack justify="space-between" gap="1.5" wrap="wrap" fontSize="sm" data-testid={`stock-card-figures-${row.productCode}`}>
        {FIGURES.map((f) => (
          <Tooltip.Root key={f} openDelay={100} closeDelay={80}>
            <Tooltip.Trigger asChild>
              <HStack
                gap="1"
                tabIndex={0}
                cursor="default"
                aria-label={`${t(`stock.products.figure.${f}`)} ${row[f]}`}
                data-testid={`stock-card-${f}-${row.productCode}`}
              >
                <FigureIcon figure={f} />
                <Text>{row[f].toString()}</Text>
              </HStack>
            </Tooltip.Trigger>
            <Portal>
              <Tooltip.Positioner>
                <Tooltip.Content data-testid={`stock-card-${f}-hint-${row.productCode}`}>
                  {t(`stock.products.figure.${f}`)}: {row[f].toString()}
                </Tooltip.Content>
              </Tooltip.Positioner>
            </Portal>
          </Tooltip.Root>
        ))}
      </HStack>
    );
  }

  return (
    <Grid templateColumns="repeat(2, max-content)" columnGap="4" rowGap="0.5" fontSize="sm">
      {FIGURES.map((f) => (
        <HStack
          key={f}
          gap="1"
          title={t(`stock.products.figure.${f}`)}
          aria-label={`${t(`stock.products.figure.${f}`)} ${row[f]}`}
        >
          <FigureIcon figure={f} />
          <Text>
            {t(`stock.products.figure.${f}`)} {row[f].toString()}
          </Text>
        </HStack>
      ))}
    </Grid>
  );
}

/** The name, and the label when its seller archived it. */
export function SkuName({ row }: { row: StockSkuRow }) {
  const { t } = useTranslation();

  return (
    <HStack gap="2" minW="0">
      <Text lineClamp={2}>{row.name}</Text>
      {row.archived && (
        <Badge colorPalette="gray" flexShrink={0} data-testid={`stock-archived-${row.productCode}`}>
          {t("products.picker.archived")}
        </Badge>
      )}
    </HStack>
  );
}

// The inventory Products' overflow: Adjust (the warehouse's admin only) and Move, each opening its dialog on this SKU.
export function SkuActions({ row }: { row: StockSkuRow }) {
  const { current } = useTeam();
  const { t } = useTranslation();
  const letGo = useClosingMenuLetsGoOfTheFocus();
  const [opened, setOpened] = useState<"adjust" | "move" | null>(null);

  if (!current || !canWrite(current)) return null;

  const code = row.productCode;

  return (
    <>
    <Menu.Root onOpenChange={letGo.onOpenChange} onSelect={(e) => setOpened(e.value === "adjust" ? "adjust" : "move")}>
      <Menu.Trigger asChild>
        <IconButton size="xs" variant="ghost" aria-label={t("inventory.rowActions")} data-testid={`row-actions-${code}`}>
          <Icon as={MoreHorizontal} boxSize="4" />
        </IconButton>
      </Menu.Trigger>

      <Portal>
        <Menu.Positioner>
          <Menu.Content ref={letGo.contentRef}>
            {isWarehouseAdmin(current.role) && (
              <Menu.Item value="adjust" data-testid={`adjust-${code}`}>
                <Icon as={Pencil} boxSize="4" />
                {t("inventory.adjust")}
              </Menu.Item>
            )}

            <Menu.Item value="move" data-testid={`move-${code}`}>
              <Icon as={ArrowRightLeft} boxSize="4" />
              {t("inventory.move")}
            </Menu.Item>
          </Menu.Content>
        </Menu.Positioner>
      </Portal>
    </Menu.Root>
    {opened === "adjust" && (
      <AdjustStockDialog warehouseId={current.teamId} from={{ sku: row }} open onOpenChange={() => setOpened(null)} />
    )}
    {opened === "move" && (
      <MoveRackDialog
        warehouseId={current.teamId}
        from={{ sku: { id: row.skuId, name: row.name } }}
        open
        onOpenChange={() => setOpened(null)}
      />
    )}
    </>
  );
}
