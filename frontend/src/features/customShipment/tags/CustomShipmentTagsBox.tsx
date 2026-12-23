import { useMemo, useState } from "react";
import { Button, Card, Combobox, Flex, HStack, Icon, Portal, Span, Stack, Text, createListCollection } from "@chakra-ui/react";
import { Lock, Plus, Settings2, Tags } from "lucide-react";
import { useTranslation } from "react-i18next";

import { SectionEmpty } from "../../../components/chrome/DetailSection";
import { PhoneFoot } from "../../../components/chrome/PhoneFoot";
import { EmptyHint } from "../../../components/feedback/EmptyHint";
import { TagAddSheet } from "../../restock/RestockTagAdder";
import { RestockTagChip } from "../../restock/RestockTagChips";
import { RowTagsCard, SystemTagNote } from "../../restock/RowTagsParts";
import type { CustomShipmentTag, CustomShipmentTagType } from "./customShipmentTags";
import { cleanTagName, tagNameKey, tagNamed } from "./customShipmentTags";
import type { CustomShipmentTagsApi } from "./tagQueries";
import { CustomShipmentTagManageDialog } from "./CustomShipmentTagManageDialog";

// THE TAGS BOX of a parcel's pages — the selling team's custom-shipment page and the warehouse's pick page alike (backlog
// #193, on the accepted order-tag design: the-order-tags-prototype-is-accepted). A COPY of the order pages' OrderTagsBox
// with the parcels' test ids and words. The tags are the parcel's own (CustomShipment.tags); every change goes to
// CustomShipmentService (tagQueries.ts), which answers the parcel's tags — set into the page's cache.
//
//   ┌ Tag ────────────────────────────────────────────────┐
//   │ [🔒 Cek Gudang] [Sampel VIP ×] [Fragile ×]           │   ← the system's first, locked; a custom one has its ×
//   │ [ Tambah tag…                                  ⌄ ] │   ← the parcels' one list, searched as you type
//   │ Tim penjual dan gudangnya melihat tag yang sama.      │
//   └─────────────────────────────────────────────────────┘
//
// The rules it plays (docs/business/custom_shipments/context_decision.md, custom-shipments-have-their-own-tag-list —
// the order tags' rules on the parcels' own list):
//   · ONE LIST, ONE NAME ONE TAG: typing searches every team's CUSTOM SHIPMENT tags (never an order's, a restock's or a
//     product's); a name nobody has used offers *Buat tag "…"*; a name that exists, in any case, offers THAT tag first
//     and no create — never a twin;
//   · A SYSTEM TAG IS THE ADMINS': a team's user sees it locked (no ×) and finds one only greyed in the add list, saying
//     only an admin can put it on; Root / the Administrator get its ×, see system tags offered, and a second create,
//     *Buat tag sistem "…"*. There are no app-owned parcel tags for now, so nothing is locked for an admin;
//   · WHO MAY TAG: anyone the screen lets write — every role on the selling side or the warehouse's but a monitor, in
//     EVERY status; a custom tag comes off by anyone who may tag, whoever put it on. A monitor sees the tags read-only —
//     no add box, no ×, no Kelola tag;
//   · RENAME AND DELETE ARE THE ADMINS': only Root / the Administrator see *Kelola tag* (CustomShipmentTagManageDialog).

export function CustomShipmentTagsBox({
  parcelId,
  tags,
  api,
  compact = false,
  fill = false,
}: {
  parcelId: bigint;
  tags: CustomShipmentTag[];
  api: CustomShipmentTagsApi;
  /**
   * A PHONE'S TAG TAB, as the restock page's (RestockTagsBox `fill`): the chips and the hint in a card, and the actions
   * full-width buttons held at the foot of the screen — *Tambah Tag*, which opens the restock's own add sheet
   * (TagAddSheet), and the admins' *Kelola Tag* under it.
   */
  fill?: boolean;
  /**
   * In a list row's dialog / phone sheet (#202, #230 — custom-shipment-tags-are-edited-in-the-row-too): the same chips, ×
   * and add box, without the hint line and *Kelola tag* — the admins' rename and delete stay on the parcel's page.
   */
  compact?: boolean;
}) {
  const { t } = useTranslation();
  const [managing, setManaging] = useState(false);
  const hasSystem = tags.some((tag) => tag.type === "SYSTEM");

  // A custom tag comes off by anyone who may tag; a system tag only by an admin.
  const removable = (tag: CustomShipmentTag) => api.writable && (tag.type === "CUSTOM" || api.admin);

  const hint = api.admin
    ? t("customShipment.tags.adminHint")
    : hasSystem
      ? `${t("customShipment.tags.shared")} ${t("customShipment.tags.lockedHint")}`
      : t("customShipment.tags.shared");

  if (fill) {
    return (
      <Stack gap="card" flex="1" minW="0" data-testid="custom-shipment-tags-box">
        <Card.Root data-testid="custom-shipment-tags-card">
          <Card.Body>
            <Stack gap="3">
              {tags.length === 0 ? (
                <EmptyHint icon={Tags} title={t("customShipment.tags.none")} size="sm" testId="custom-shipment-tags-empty" />
              ) : (
                <HStack gap="2" wrap="wrap" data-testid="custom-shipment-tags">
                  {tags.map((tag) => (
                    <RestockTagChip
                      key={tag.id.toString()}
                      tag={tag}
                      maxW="full"
                      size="lg"
                      onRemove={removable(tag) ? () => void api.remove(parcelId, tag) : undefined}
                      testId={`custom-shipment-tag-${tag.id}`}
                    />
                  ))}
                </HStack>
              )}
              <Text fontSize="xs" color="fg.muted" data-testid="custom-shipment-tags-hint">
                {hint}
              </Text>
            </Stack>
          </Card.Body>
        </Card.Root>

        {(api.writable || api.admin) && (
          <PhoneFoot testId="custom-shipment-tags-foot">
            <Stack gap="2">
              {/* The restock's own add sheet — a search over the parcels' list, one height, only its rows scroll. */}
              {api.writable && (
                <TagAddSheet
                  requestId={parcelId}
                  on={tags}
                  // The parcels' api reads as the restocks': an admin makes a system tag here as in the add box.
                  api={{ ...api, createSystem: api.admin }}
                  big
                  prefix="custom-shipment-tag"
                />
              )}
              {api.admin && (
                <Button variant="outline" w="full" size="md" onClick={() => setManaging(true)} data-testid="custom-shipment-tag-manage">
                  <Icon as={Settings2} boxSize="4" />
                  {t("customShipment.tags.manage.open")}
                </Button>
              )}
            </Stack>
          </PhoneFoot>
        )}

        {api.admin && <CustomShipmentTagManageDialog api={api} open={managing} onOpenChange={setManaging} />}
      </Stack>
    );
  }

  const chips =
    tags.length === 0 ? (
      <SectionEmpty>{t("customShipment.tags.none")}</SectionEmpty>
    ) : (
      <HStack gap="2" wrap="wrap" data-testid="custom-shipment-tags">
        {tags.map((tag) => (
          <RestockTagChip
            key={tag.id.toString()}
            tag={tag}
            maxW="full"
            // In a row's popup as the restock's: a size up, a custom tag with its icon too.
            size={compact ? "lg" : "md"}
            withIcon={compact}
            onRemove={removable(tag) ? () => void api.remove(parcelId, tag) : undefined}
            testId={`custom-shipment-tag-${tag.id}`}
          />
        ))}
      </HStack>
    );

  return (
    <Stack gap="3" data-testid="custom-shipment-tags-box">
      {compact ? <RowTagsCard testId="custom-shipment-tags-card">{chips}</RowTagsCard> : chips}

      {api.writable && <TagAdder parcelId={parcelId} on={tags} api={api} withIcon={compact} />}

      {compact && api.writable && !api.admin && <SystemTagNote testId="custom-shipment-tags-system-note" />}

      {/* The hint and the admins' Kelola tag — the parcel page's only; a row's dialog / sheet goes without both (#202). */}
      {!compact && (
        <>
          <Flex align="center" gap="2" wrap="wrap">
            <Text fontSize="xs" color="fg.muted" flex="1" minW="12rem" data-testid="custom-shipment-tags-hint">
              {hint}
            </Text>
            {api.admin && (
              <Button size="xs" variant="outline" colorPalette="gray" onClick={() => setManaging(true)} data-testid="custom-shipment-tag-manage">
                <Icon as={Settings2} boxSize="4" />
                {t("customShipment.tags.manage.open")}
              </Button>
            )}
          </Flex>

          {api.admin && <CustomShipmentTagManageDialog api={api} open={managing} onOpenChange={setManaging} />}
        </>
      )}
    </Stack>
  );
}

type AddOption =
  | { kind: "tag"; tag: CustomShipmentTag; locked: boolean }
  | { kind: "on"; tag: CustomShipmentTag }
  | { kind: "create"; type: CustomShipmentTagType; name: string };

function optionValue(option: AddOption): string {
  if (option.kind === "create") return `create:${option.type}`;
  return `${option.kind}:${option.tag.id}`;
}

function optionText(option: AddOption): string {
  return option.kind === "create" ? option.name : option.tag.name;
}

/**
 * THE ADD BOX — a combobox over the parcels' one list, the parcel's own tags left out. Its options, in order: the tag whose
 * name IS what was typed (any case) first, then the others that contain it; then, only when no tag has that name, the
 * create(s). A pick puts the tag on at once and empties the field for the next.
 */
function TagAdder({
  parcelId,
  on,
  api,
  withIcon,
}: {
  parcelId: bigint;
  on: CustomShipmentTag[];
  api: CustomShipmentTagsApi;
  /** The popup's options draw a custom tag with its icon, as its chips do. */
  withIcon: boolean;
}) {
  const { t } = useTranslation();
  const [typed, setTyped] = useState("");

  const options = useMemo<AddOption[]>(() => {
    const key = tagNameKey(typed);
    const onIds = new Set(on.map((tag) => tag.id.toString()));
    const exact = tagNamed(api.catalogue, typed);
    const matching = api.catalogue.filter((tag) => key === "" || tagNameKey(tag.name).includes(key));
    const ordered = exact ? [exact, ...matching.filter((tag) => tag.id !== exact.id)] : matching;

    const out: AddOption[] = [];

    for (const tag of ordered) {
      // A system tag is put on by an admin alone.
      const locked = tag.type === "SYSTEM" && !api.admin;

      if (onIds.has(tag.id.toString())) {
        // Only the one named exactly is said to be on already — the answer to "why is there no Create?".
        if (exact && tag.id === exact.id) out.push({ kind: "on", tag });
        continue;
      }

      // A team's user is shown a system tag only once they type toward it, greyed — never as a list of things they may
      // not pick.
      if (locked && key === "") continue;

      out.push({ kind: "tag", tag, locked });
    }

    if (!exact && key !== "") {
      out.push({ kind: "create", type: "CUSTOM", name: cleanTagName(typed) });
      if (api.admin) out.push({ kind: "create", type: "SYSTEM", name: cleanTagName(typed) });
    }

    return out;
  }, [typed, on, api.catalogue, api.admin]);

  const collection = useMemo(
    () =>
      createListCollection<AddOption>({
        items: options,
        itemToValue: optionValue,
        itemToString: optionText,
        isItemDisabled: (option) => option.kind === "on" || (option.kind === "tag" && option.locked),
      }),
    [options],
  );

  // A pick puts the tag on at once; a create makes it first — or gets the tag that already has the name, never a twin.
  const pick = async (value: string | undefined) => {
    const option = options.find((o) => optionValue(o) === value);
    if (!option || (option.kind !== "tag" && option.kind !== "create")) return;

    setTyped("");
    const tag = option.kind === "tag" ? option.tag : await api.create(option.name, option.type);
    if (tag) await api.add(parcelId, tag);
  };

  return (
    <Combobox.Root
      collection={collection}
      inputValue={typed}
      onInputValueChange={(e) => setTyped(e.inputValue)}
      value={[]}
      onValueChange={(e) => void pick(e.value[0])}
      openOnClick
      selectionBehavior="clear"
      inputBehavior="autohighlight"
      data-testid="custom-shipment-tag-add"
    >
      <Combobox.Control>
        <Combobox.Input placeholder={t("customShipment.tags.add")} aria-label={t("customShipment.tags.addLabel")} data-testid="custom-shipment-tag-add-input" />
        <Combobox.IndicatorGroup>
          <Combobox.Trigger />
        </Combobox.IndicatorGroup>
      </Combobox.Control>

      <Portal>
        <Combobox.Positioner>
          <Combobox.Content data-testid="custom-shipment-tag-add-options">
            <Combobox.Empty>{t("customShipment.tags.typeToCreate")}</Combobox.Empty>
            {options.map((option) => (
              <Combobox.Item item={option} key={optionValue(option)} data-testid={addOptionTestId(option)}>
                <AddOptionLabel option={option} withIcon={withIcon} />
              </Combobox.Item>
            ))}
          </Combobox.Content>
        </Combobox.Positioner>
      </Portal>
    </Combobox.Root>
  );
}

function addOptionTestId(option: AddOption): string {
  if (option.kind === "create") return `custom-shipment-tag-add-create-${option.type.toLowerCase()}`;
  return option.kind === "on" ? `custom-shipment-tag-add-on-${option.tag.id}` : `custom-shipment-tag-add-option-${option.tag.id}`;
}

function AddOptionLabel({ option, withIcon }: { option: AddOption; withIcon: boolean }) {
  const { t } = useTranslation();

  if (option.kind === "create") {
    const system = option.type === "SYSTEM";

    return (
      <Flex align="center" gap="2" minW="0">
        <Icon as={system ? Lock : Plus} boxSize="4" color={system ? "purple.fg" : "fg.muted"} flexShrink={0} />
        <Span truncate>
          {system ? t("customShipment.tags.createSystem", { name: option.name }) : t("customShipment.tags.createCustom", { name: option.name })}
        </Span>
      </Flex>
    );
  }

  const note = option.kind === "on" ? t("customShipment.tags.alreadyOn") : option.locked ? t("customShipment.tags.adminOnly") : undefined;

  return (
    <Flex align="center" gap="2" minW="0" w="full">
      <RestockTagChip tag={option.tag} maxW="14rem" withIcon={withIcon} />
      {note && (
        <Text fontSize="xs" color="fg.muted" truncate>
          {note}
        </Text>
      )}
    </Flex>
  );
}
