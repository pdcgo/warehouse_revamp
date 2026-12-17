import { HStack, Icon, Tag } from "@chakra-ui/react";
import { Lock, Tag as TagIcon } from "lucide-react";
import { useTranslation } from "react-i18next";

import type { RestockTag } from "./restockTags";

// A RESTOCK'S TAG AS A CHIP (backlog #87, live) — Chakra's Tag, the chip the Analytic composer's metrics already are
// (no new design language). A CUSTOM tag is the plain grey chip; a SYSTEM tag is told apart at a glance — its own tint
// and a lock before its name — because nobody but an admin and the app's own tasks may change it
// (custom-tags-are-shared-system-tags-are-the-admins-and-the-apps). A long name is cut at the chip's width and said whole
// on hover.

export const description =
  "A restock's tag as a chip (Chakra Tag): custom = grey; system = its own tint with a lock before the name. Cuts a long name at its width, whole on hover. With `onRemove` it carries a ×. `size=\"lg\"` and `withIcon` (a tag icon before a custom tag's name too) are the Ubah Tag popup's.";

export function RestockTagChip({
  tag,
  maxW = "10rem",
  shrink = false,
  size = "md",
  withIcon = false,
  onRemove,
  testId,
}: {
  tag: RestockTag;
  /** A size up in the Ubah Tag popup (owner, the-ubah-tag-popup-shows-the-restock). */
  size?: "md" | "lg";
  /**
   * A CUSTOM tag carries an icon too — a tag's, where a system tag has its lock (owner). The Ubah Tag popup's; a list's
   * narrow cell keeps its room for the name.
   */
  withIcon?: boolean;
  maxW?: string;
  /** In a one-line row (the narrow Tag column, #223) the chip gives way — its name cut, whole on hover — so what follows it stays on the line. */
  shrink?: boolean;
  /** Given only to someone who may take this tag off — a custom tag for a writer, any tag for an admin. */
  onRemove?: () => void;
  testId?: string;
}) {
  const { t } = useTranslation();
  const system = tag.type === "SYSTEM";

  return (
    <Tag.Root
      size={size}
      variant="surface"
      colorPalette={system ? "purple" : "gray"}
      maxW={maxW}
      flexShrink={shrink ? 1 : 0}
      minW={shrink ? "0" : undefined}
      title={system ? `${tag.name} — ${t("restock.tags.system")}` : tag.name}
      data-testid={testId}
      data-tag-type={system ? "system" : "custom"}
    >
      {system && (
        <Tag.StartElement>
          <Icon as={Lock} aria-label={t("restock.tags.system")} data-testid={testId ? `${testId}-lock` : undefined} />
        </Tag.StartElement>
      )}
      {!system && withIcon && (
        <Tag.StartElement>
          <Icon as={TagIcon} aria-hidden data-testid={testId ? `${testId}-icon` : undefined} />
        </Tag.StartElement>
      )}
      <Tag.Label>{tag.name}</Tag.Label>
      {onRemove && (
        <Tag.EndElement>
          <Tag.CloseTrigger
            aria-label={t("restock.tags.remove", { name: tag.name })}
            onClick={(e) => {
              e.stopPropagation();
              onRemove();
            }}
            data-testid={testId ? `${testId}-remove` : undefined}
          />
        </Tag.EndElement>
      )}
    </Tag.Root>
  );
}

/**
 * THE NARROW TAG COLUMN (#223 — a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click, 🔄 2026-12-02): on
 * Pesanan and Restok Masuk a row's tags are its FIRST chip and a `+N`, on one line, the two together capped at this
 * width — the width the old two chips took goes to the row's shop, by-line and margin, and its step button + ⋯.
 */
export const NARROW_TAG_CELL_MAX_W = "6rem";

/**
 * A ROW'S TAGS — the first `max` chips and a `+N` for the rest, whose hover names them. In a table cell they wrap inside
 * 10.5rem — two lines at most, as every other cell (one-context-per-column-and-never-three-lines) — so the column stays
 * narrow; a phone's block wraps them across its width. `narrow`: the first chip and the `+N` on ONE line inside
 * `NARROW_TAG_CELL_MAX_W` — the chip's name gives way (cut, whole on hover) so the `+N` always shows. Nothing at all when
 * the restock has none.
 */
export function RestockTagChips({
  tags,
  max = 2,
  wrap = false,
  narrow = false,
  line = false,
  testId,
}: {
  tags: RestockTag[];
  max?: number;
  /** A phone's block: wrap across the block's width. Otherwise a table cell: wrap inside 10.5rem. */
  wrap?: boolean;
  /** The narrow Tag column (#223): one chip + `+N`, one line, inside `NARROW_TAG_CELL_MAX_W` (`max` is then 1). */
  narrow?: boolean;
  /** A phone's block on ONE line across its width: two chips, their names giving way, then *+N lainnya*. */
  line?: boolean;
  testId: string;
}) {
  const { t } = useTranslation();
  if (tags.length === 0) return null;

  const first = narrow ? 1 : max;
  const shown = tags.slice(0, first);
  const rest = tags.slice(first);

  return (
    // ⚠ A table cell's chips hold their column by an explicit width (`max-content`, capped): a chip's cut label lets a
    // flex row's min-content fall to nothing, and the table then squeezed the column and drew the chips over the next one.
    <HStack
      gap="1"
      rowGap="1"
      wrap={narrow || line ? "nowrap" : "wrap"}
      w={wrap || line ? undefined : "max-content"}
      maxW={wrap || line ? undefined : narrow ? NARROW_TAG_CELL_MAX_W : "10.5rem"}
      minW="0"
      data-testid={testId}
    >
      {shown.map((tag) => (
        <RestockTagChip key={tag.id.toString()} tag={tag} maxW="8rem" shrink={narrow || line} testId={`${testId}-${tag.id}`} />
      ))}
      {rest.length > 0 && (
        <Tag.Root
          size="md"
          variant="subtle"
          colorPalette="gray"
          flexShrink={0}
          title={rest.map((tag) => tag.name).join(", ")}
          data-testid={`${testId}-more`}
        >
          <Tag.Label>{line ? t("restock.tags.more", { count: rest.length }) : `+${rest.length}`}</Tag.Label>
        </Tag.Root>
      )}
    </HStack>
  );
}
