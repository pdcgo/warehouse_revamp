import { useEffect, useState } from "react";
import type { ElementType } from "react";
import { Combobox, HStack, Icon, Portal, Span, Spinner, useListCollection } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import type { ShipmentChannel } from "../../gen/warehouse/shipment/v1/shipment_pb";
import { useShipmentChannelOptions } from "../../features/shipment/queries";
import { BrandLogo } from "../badges/BrandLogo";
import { ShipmentChannelBadge } from "../badges/ShipmentChannelBadge";
import { useIsMobile } from "../../layouts/shell";
import { searchOnlyWhatIsTyped } from "../../lib/comboboxSearch";
import { ComboboxTextOnFill } from "./ComboboxTextOnFill";
import { SelectSheet } from "./SelectSheet";

export interface ShipmentChannelSelectProps {
  /** Selected channel ID — what orders.shipment_channel_id stores. 0n / undefined = none. */
  value?: bigint;
  onChange?: (channelId: bigint) => void;
  placeholder?: string;
  disabled?: boolean;
  /** A small icon at the field's start, for a FILTER on a strip (a-strip-filter-carries-its-icon). Nothing by default. */
  icon?: ElementType;
  /**
   * Given, a PHONE gets a drawer from the bottom under this title instead of the dropdown (SelectSheet — owner,
   * 2026-12-22, on the restock form). Omitted, a phone keeps the dropdown.
   */
  sheetTitle?: string;
}

// A courier matches its name or its code — the dropdown and the drawer alike.
const channelMatches = (channel: ShipmentChannel, needle: string) =>
  channel.name.toLowerCase().includes(needle) || channel.code.toLowerCase().includes(needle);

// ShipmentChannelSelect picks a courier for an order or a draft.
//
// Emits the channel ID, never a code or a name — the order stores the id
// (shipment-channel-is-an-id-into-shipment-service). Offers LIVE channels only: a deleted courier cannot
// be chosen for new work, though an old order still names it through ShipmentChannelBadge.
//
// For records that store the channel ID. Records still storing a courier CODE use ShippingSelect, which
// reads the same catalogue (the-old-catalogue-bridges-by-code). The interaction rules are shared: opens on click, matches name OR code, clearing
// emits "none", and a pre-set value's text is read again once the options land, so it shows its name.
export const description =
  "Searchable courier picker over live shipment channels — matches name or code, renders each option as its ShipmentChannelBadge (the courier's logo and name), emits the channel id, and can be cleared back to none.";

export function ShipmentChannelSelect({ value, onChange, placeholder, disabled, icon, sheetTitle }: ShipmentChannelSelectProps) {
  const { t } = useTranslation();
  const phone = useIsMobile();
  const query = useShipmentChannelOptions();
  const channels = query.data ?? [];
  const loading = query.isPending;
  const error = query.isError;

  const { collection, filter, set } = useListCollection<ShipmentChannel>({
    initialItems: channels,
    itemToString: (channel) => channel.name,
    itemToValue: (channel) => channel.id.toString(),
    filter: (_itemText, filterText, channel) => {
      const q = filterText.trim().toLowerCase();
      return !q || channelMatches(channel, q);
    },
  });

  // Flips once, in the same effect that fills the collection — so the field's text is read again only after the items
  // are really in it.
  const [seeded, setSeeded] = useState(false);

  useEffect(() => {
    set(channels);
    if (query.data) setSeeded(true);
    // `channels` is a fresh [] while pending; key on the data identity instead.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [set, query.data]);

  if (phone && sheetTitle !== undefined) {
    return (
      <SelectSheet<ShipmentChannel>
        title={sheetTitle}
        items={query.data}
        valueOf={(channel) => channel.id.toString()}
        matches={channelMatches}
        renderOption={(channel) => <ShipmentChannelBadge channelId={channel.id} channel={channel} size="md" />}
        // The field's face: the logo and the name, plain — a field stays a field.
        renderValue={(channel) => (
          <HStack gap="2" minW="0">
            <BrandLogo courier={channel.code} />
            <Span lineClamp={1}>{channel.name}</Span>
          </HStack>
        )}
        value={value && value > 0n ? value.toString() : null}
        onPick={(channel) => onChange?.(channel.id)}
        onClear={() => onChange?.(0n)}
        placeholder={error ? t("shipmentChannels.select.unavailable") : (placeholder ?? t("shipmentChannels.select.placeholder"))}
        searchPlaceholder={t("shipmentChannels.select.search")}
        emptyText={t("shipmentChannels.select.empty")}
        noMatchText={t("shipmentChannels.select.empty")}
        errorText={error ? t("shipmentChannels.select.unavailable") : undefined}
        disabled={disabled}
        icon={icon}
        testId="shipment-channel-select"
        optionTestId={(channel) => `shipment-channel-option-${channel.code}`}
      />
    );
  }

  return (
    <Combobox.Root
      // NEVER REMOUNTED when the options land (#394, as ShopSelect and TeamSelect since #388): a `key` (seeding → ready)
      // remounted the field so a pre-set id would show its name — and threw the focused field away with it: a dialog
      // whose focus started here lost it to the page. The text is read again in place (ComboboxTextOnFill, below), once
      // the collection is SEEDED — not when the query finishes, and not on its length:
      //  - on `loading`: the collection fills one render after the data lands, so the read sees an
      //    empty one and a pre-set id resolves to "" (APresetIdShowsItsName).
      //  - on `items.length`: a search matching nothing empties it too.
      openOnClick
      collection={collection}
      disabled={disabled}
      value={value && value > 0n ? [value.toString()] : []}
      onValueChange={(e) => {
        const picked = e.value[0];
        onChange?.(picked ? BigInt(picked) : 0n);
      }}
      // Only a keystroke searches; a pick, a blur or a click-to-open starts over — so the list reopens whole.
      {...searchOnlyWhatIsTyped(filter)}
      data-testid="shipment-channel-select"
    >
      <ComboboxTextOnFill filled={seeded ? "ready" : null} />
      <Combobox.Control position="relative">
        {icon && (
          <Icon
            as={icon}
            boxSize="4"
            color="fg.muted"
            position="absolute"
            insetStart="3"
            top="50%"
            translate="0 -50%"
            pointerEvents="none"
            zIndex="1"
            data-testid="shipment-channel-select-icon"
          />
        )}
        <Combobox.Input
          ps={icon ? "9" : undefined}
          placeholder={error ? t("shipmentChannels.select.unavailable") : (placeholder ?? t("shipmentChannels.select.placeholder"))}
        />
        <Combobox.IndicatorGroup>
          <Combobox.ClearTrigger />
          <Combobox.Trigger />
        </Combobox.IndicatorGroup>
      </Combobox.Control>

      <Portal>
        <Combobox.Positioner>
          <Combobox.Content>
            {loading ? (
              <Combobox.Empty>
                <Spinner size="sm" colorPalette="brand" />
              </Combobox.Empty>
            ) : (
              <>
                <Combobox.Empty>
                  {error ? t("shipmentChannels.select.unavailable") : t("shipmentChannels.select.empty")}
                </Combobox.Empty>
                {collection.items.map((channel) => (
                  <Combobox.Item
                    item={channel}
                    key={channel.id.toString()}
                    data-testid={`shipment-channel-option-${channel.code}`}
                  >
                    {/* The BADGE, not the bare name — the courier looks the same here as on the order
                        it ends up on. The row is passed along, so the badge needs no second lookup and
                        keeps its treatment for a channel that has since been deleted. */}
                    <ShipmentChannelBadge channelId={channel.id} channel={channel} size="md" />
                    <Combobox.ItemIndicator />
                  </Combobox.Item>
                ))}
              </>
            )}
          </Combobox.Content>
        </Combobox.Positioner>
      </Portal>
    </Combobox.Root>
  );
}
