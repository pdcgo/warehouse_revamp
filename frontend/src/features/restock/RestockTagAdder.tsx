import { useMemo, useRef, useState } from "react";
import {
  Button,
  CloseButton,
  Combobox,
  Drawer,
  Flex,
  Icon,
  Input,
  InputGroup,
  Portal,
  Span,
  Stack,
  Text,
  createListCollection,
} from "@chakra-ui/react";
import { Lock, Plus, Search, Tags } from "lucide-react";
import { useTranslation } from "react-i18next";

import { EmptyHint } from "../../components/feedback/EmptyHint";
import { RestockTagChip } from "./RestockTagChips";
import type { RestockTag, RestockTagType } from "./restockTags";
import { cleanTagName, isAppTag, tagNameKey, tagNamed } from "./restockTags";
import type { RestockTagsApi } from "./tagQueries";

// PUTTING A TAG ON A RESTOCK — the two ways of the Tag box (RestockTagsBox), over ONE list of options (useAddOptions), so
// what may be put on, what is greyed and what may be made is decided once:
//
//   TagAdder      the add box — a combobox in the box itself: a desktop's, and a list row's popup
//   TagAddSheet   a phone's Tag tab — a button opening a bottom sheet with the search and the options

type AddOption =
  | { kind: "tag"; tag: RestockTag; locked: false | "admin" | "app" }
  | { kind: "on"; tag: RestockTag }
  | { kind: "create"; type: RestockTagType; name: string };

function optionValue(option: AddOption): string {
  if (option.kind === "create") return `create:${option.type}`;
  return `${option.kind}:${option.tag.id}`;
}

function optionText(option: AddOption): string {
  return option.kind === "create" ? option.name : option.tag.name;
}

/**
 * WHAT MAY BE ADDED for what was typed, in order: the tag whose name IS what was typed (any case) first, then the others
 * that contain it; then, only when no tag has that name, the create(s).
 */
function useAddOptions(typed: string, on: RestockTag[], api: RestockTagsApi): AddOption[] {
  return useMemo<AddOption[]>(() => {
    const key = tagNameKey(typed);
    const onIds = new Set(on.map((tag) => tag.id.toString()));
    const exact = tagNamed(api.catalogue, typed);
    const matching = api.catalogue.filter((tag) => key === "" || tagNameKey(tag.name).includes(key));
    const ordered = exact ? [exact, ...matching.filter((tag) => tag.id !== exact.id)] : matching;

    const out: AddOption[] = [];

    for (const tag of ordered) {
      // The app's own tags are put on by the app alone; another system tag by an admin alone.
      const locked = isAppTag(tag) ? "app" : tag.type === "SYSTEM" && !api.admin ? "admin" : false;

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
      // Never from a selling or a warehouse team, Root's included (a-system-tag-is-not-made-from-a-selling-or-warehouse-team).
      if (api.createSystem) out.push({ kind: "create", type: "SYSTEM", name: cleanTagName(typed) });
    }

    return out;
  }, [typed, on, api.catalogue, api.admin, api.createSystem]);
}

/** Shown, but not to be picked: a tag already on, or a system one that is not the reader's to put on. */
function isLocked(option: AddOption): boolean {
  return option.kind === "on" || (option.kind === "tag" && option.locked !== false);
}

/**
 * THE ADD BOX — a combobox over the app-wide list, the restock's own tags left out (useAddOptions). A pick puts the tag on
 * at once and empties the field for the next.
 */
export function TagAdder({
  requestId,
  on,
  api,
  withIcon,
}: {
  requestId: bigint;
  on: RestockTag[];
  api: RestockTagsApi;
  /** The popup's options draw a custom tag with its icon, as its chips do. */
  withIcon: boolean;
}) {
  const { t } = useTranslation();
  const [typed, setTyped] = useState("");

  const options = useAddOptions(typed, on, api);

  const collection = useMemo(
    () =>
      createListCollection<AddOption>({
        items: options,
        itemToValue: optionValue,
        itemToString: optionText,
        isItemDisabled: isLocked,
      }),
    [options],
  );

  // A pick puts the tag on at once; a create makes it first — or gets the tag that already has the name, never a twin.
  const pick = async (value: string | undefined) => {
    const option = options.find((o) => optionValue(o) === value);
    if (!option || (option.kind !== "tag" && option.kind !== "create")) return;

    setTyped("");
    const tag = option.kind === "tag" ? option.tag : await api.create(option.name, option.type);
    if (tag) await api.add(requestId, tag);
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
      data-testid="restock-tag-add"
    >
      <Combobox.Control>
        <Combobox.Input placeholder={t("restock.tags.add")} aria-label={t("restock.tags.addLabel")} data-testid="restock-tag-add-input" />
        <Combobox.IndicatorGroup>
          <Combobox.Trigger />
        </Combobox.IndicatorGroup>
      </Combobox.Control>

      <Portal>
        <Combobox.Positioner>
          <Combobox.Content data-testid="restock-tag-add-options">
            <Combobox.Empty>{t("restock.tags.typeToCreate")}</Combobox.Empty>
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

/**
 * TAMBAH TAG ON A PHONE (a-phone-adds-a-tag-in-a-sheet) — a button at the foot of the Tag tab opening a bottom sheet: the
 * search on top, the same options as the add box's under it, each a row a thumb can hit. A tap puts the tag on and closes
 * the sheet, so the chip is seen landing in the card; a name nobody has used is made from the same list. The sheet keeps
 * one height while it is searched — only its rows scroll. The search is not focused on opening: the keyboard would cover
 * half of the list.
 */
export function TagAddSheet({
  requestId,
  on,
  api,
  big = false,
  prefix = "restock-tag",
}: {
  requestId: bigint;
  on: RestockTag[];
  api: RestockTagsApi;
  /** A size up — at the foot of a page with no tab bar. */
  big?: boolean;
  /** The test ids' stem — another domain's tags in the same sheet (the custom shipments': `custom-shipment-tag`). */
  prefix?: string;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [saving, setSaving] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const options = useAddOptions(typed, on, api);

  const close = () => {
    setOpen(false);
    setTyped("");
  };

  const pick = async (option: AddOption | undefined) => {
    if (!option || option.kind === "on" || isLocked(option) || saving) return;

    setSaving(true);
    const tag = option.kind === "tag" ? option.tag : await api.create(option.name, option.type);
    // Refused: the server's words are in a toast, and what was typed stays.
    if (tag) {
      await api.add(requestId, tag);
      close();
    }
    setSaving(false);
  };

  return (
    <>
      <Button colorPalette="brand" w="full" size={big ? "md" : undefined} onClick={() => setOpen(true)} data-testid={`${prefix}-add-open`}>
        <Icon as={Plus} boxSize="4" />
        {t("restock.tags.addButton")}
      </Button>

      <Drawer.Root
        open={open}
        onOpenChange={(e) => (e.open ? setOpen(true) : close())}
        placement="bottom"
        initialFocusEl={() => closeRef.current}
        lazyMount
        unmountOnExit
      >
        <Portal>
          <Drawer.Backdrop />
          <Drawer.Positioner>
            <Drawer.Content roundedTop="l3" h="min(88dvh, 48rem)" data-testid={`${prefix}-add-sheet`}>
              <Drawer.Header>
                <Drawer.Title>{t("restock.tags.addButton")}</Drawer.Title>
              </Drawer.Header>
              <Drawer.CloseTrigger asChild>
                <CloseButton ref={closeRef} size="sm" data-testid={`${prefix}-add-close`} />
              </Drawer.CloseTrigger>
              <Drawer.Body display="flex" flexDirection="column" gap="3" overflow="hidden">
                <InputGroup startElement={<Icon as={Search} boxSize="4" />}>
                  <Input
                    size="md"
                    value={typed}
                    onChange={(e) => setTyped(e.target.value)}
                    // The keyboard's Go puts on the first one that can be.
                    onKeyDown={(e) => {
                      if (e.key === "Enter") void pick(options.find((option) => !isLocked(option)));
                    }}
                    placeholder={t("restock.tags.searchOrCreate")}
                    aria-label={t("restock.tags.addLabel")}
                    data-testid={`${prefix}-add-search`}
                  />
                </InputGroup>

                {options.length === 0 ? (
                  <EmptyHint icon={Tags} title={t("restock.tags.typeToCreate")} size="sm" testId={`${prefix}-add-empty`} />
                ) : (
                  // The scrollbar rides the sheet's edge, out through the body's padding; the rows stand out by their own
                  // padding on the left, so their chips line up under the search.
                  <Stack gap="0" flex="1" minH="0" layerStyle="scrollList" ms="-2" me="-6" pe="6" data-testid={`${prefix}-add-options`}>
                    {options.map((option) => (
                      <Button
                        key={optionValue(option)}
                        variant="ghost"
                        h="12"
                        w="full"
                        px="2"
                        flexShrink={0}
                        justifyContent="flex-start"
                        fontWeight="normal"
                        disabled={isLocked(option) || saving}
                        onClick={() => void pick(option)}
                        data-testid={addOptionTestId(option, prefix)}
                      >
                        <AddOptionLabel option={option} withIcon large />
                      </Button>
                    ))}
                  </Stack>
                )}
              </Drawer.Body>
            </Drawer.Content>
          </Drawer.Positioner>
        </Portal>
      </Drawer.Root>
    </>
  );
}

function addOptionTestId(option: AddOption, prefix = "restock-tag"): string {
  if (option.kind === "create") return `${prefix}-add-create-${option.type.toLowerCase()}`;
  return option.kind === "on" ? `${prefix}-add-on-${option.tag.id}` : `${prefix}-add-option-${option.tag.id}`;
}

function AddOptionLabel({
  option,
  withIcon,
  large = false,
}: {
  option: AddOption;
  withIcon: boolean;
  /** The sheet's — its chips a size up, as the Tag tab's. */
  large?: boolean;
}) {
  const { t } = useTranslation();

  if (option.kind === "create") {
    const system = option.type === "SYSTEM";

    return (
      <Flex align="center" gap="2" minW="0">
        <Icon as={system ? Lock : Plus} boxSize="4" color={system ? "purple.fg" : "fg.muted"} flexShrink={0} />
        <Span truncate>
          {system ? t("restock.tags.createSystem", { name: option.name }) : t("restock.tags.createCustom", { name: option.name })}
        </Span>
      </Flex>
    );
  }

  const note =
    option.kind === "on"
      ? t("restock.tags.alreadyOn")
      : option.locked === "app"
        ? t("restock.tags.byApp")
        : option.locked === "admin"
          ? t("restock.tags.adminOnly")
          : undefined;

  return (
    <Flex align="center" gap="2" minW="0" w="full">
      <RestockTagChip tag={option.tag} maxW="14rem" size={large ? "lg" : "md"} withIcon={withIcon} />
      {note && (
        <Text fontSize="xs" color="fg.muted" truncate>
          {note}
        </Text>
      )}
    </Flex>
  );
}
