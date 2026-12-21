import { useState } from "react";
import { Box, Button, Card, Flex, HStack, Icon, Stack, Text } from "@chakra-ui/react";
import { Lock, Settings2, Tags } from "lucide-react";
import { useTranslation } from "react-i18next";

import { PhoneFoot } from "../../components/chrome/PhoneFoot";
import { SectionEmpty } from "../../components/chrome/DetailSection";
import { EmptyHint } from "../../components/feedback/EmptyHint";
import { TagAdder, TagAddSheet } from "./RestockTagAdder";
import { RestockTagChip } from "./RestockTagChips";
import type { RestockTag } from "./restockTags";
import { isAppTag } from "./restockTags";
import type { RestockTagsApi } from "./tagQueries";
import { RestockTagManageDialog } from "./RestockTagManageDialog";

// THE TAGS BOX of a restock's detail page — the selling team's and the warehouse's alike (backlog #87, live since
// the-restock-tags-prototype-is-accepted). The tags are the restock's own (`RestockRequest.tags`, as Detail reads them);
// every change goes to the server (tagQueries.ts) and the page re-reads.
//
//   ┌ 🏷 Tag ───────────────────────────────────────┐
//   │ [🔒 Diperiksa Admin] [Lebaran 2026 ×] [Prioritas ×] │   ← the system's first, locked; a custom one has its ×
//   │ [ Tambah tag…                           ⌄ ]   │   ← the app-wide list, searched as you type
//   │ Tag restok terlihat oleh penjual dan gudang.  │
//   └───────────────────────────────────────────────┘
//
// The rules it plays (docs/business/inventory/restock_decision.md):
//   · ONE APP-WIDE LIST, ONE NAME ONE TAG (custom-tags-are-shared-system-tags-are-the-admins-and-the-apps): typing searches
//     every team's tags; a name nobody has used offers *Buat tag "…"*; a name that exists, in any case, offers THAT tag
//     first and no create — "prioritas" puts the existing *Prioritas* on, it never makes a twin;
//   · A SYSTEM TAG IS THE ADMINS' AND THE APP'S: a team's user sees it locked (no ×), and finds one only greyed in the
//     add list, saying only an admin can put it on; Root / the Administrator get its ×, see system tags offered, and a
//     second create, *Buat tag sistem "…"* — but never from a selling or a warehouse team, which is every team this box
//     is in today (a-system-tag-is-not-made-from-a-selling-or-warehouse-team, `api.createSystem`). The APP's own — the problem tags, put on at Terima
//     (a-restock-problem-is-a-system-tag) — stay locked for an admin too: when they come off is not decided;
//   · WHO MAY TAG: anyone the screen lets write on the restock — every role on either side but a monitor, in EVERY status
//     (the owner's 🔄 under the-restock-tags-prototype-is-accepted, as the-note-is-edited-in-any-status); a custom tag
//     comes off by anyone who may tag, whoever put it on — a restock's tags are the restock's, one set for both sides;
//   · RENAME AND DELETE ARE THE ADMINS' (the owner, 2026-11-18, a 🔄 line under the same decision): only Root / the
//     Administrator see *Kelola tag*, which opens the app-wide list with its rename and delete (RestockTagManageDialog).

export function RestockTagsBox({
  requestId,
  tags,
  api,
  compact = false,
  fill = false,
  atFoot = false,
}: {
  requestId: bigint;
  tags: RestockTag[];
  api: RestockTagsApi;
  /**
   * In a list row's popup (#234 — ubah-tag-is-in-every-tagged-lists-row-menu: both restock lists open this box from the
   * row's *Ubah Tag*): the same chips, × and add box, without the hint line and *Kelola tag* — the admins' rename and
   * delete stay on the restock's page. As OrderTagsBox's `compact`.
   */
  compact?: boolean;
  /**
   * A PHONE'S TAG TAB: the chips and the hint in a card (a-phone-detail-pages-sections-are-not-cards — the Tag tab keeps
   * one), and the actions full-width buttons at the foot of the screen (a-phones-tab-button-sits-at-the-foot) — over the
   * tab bar while the tags are few, after them once they fill the screen: *Tambah Tag*, which opens a sheet
   * (a-phone-adds-a-tag-in-a-sheet), and the admins' *Kelola Tag* under it.
   */
  fill?: boolean;
  /**
   * With `fill`, on a page with no tab bar (a-phone-detail-page-has-no-tab-bar): the buttons a size up and held at the
   * foot of the screen (PhoneFoot).
   */
  atFoot?: boolean;
}) {
  const { t } = useTranslation();
  const [managing, setManaging] = useState(false);
  const hasSystem = tags.some((tag) => tag.type === "SYSTEM");

  // A custom tag comes off by anyone who may tag; a system tag only by an admin — and the app's own (the problem tags)
  // by nobody here: when they come off waits on the problem's solution (isAppTag).
  const removable = (tag: RestockTag) => api.writable && (tag.type === "CUSTOM" || (api.admin && !isAppTag(tag)));

  const hint = api.admin
    ? t("restock.tags.adminHint")
    : hasSystem
      ? `${t("restock.tags.shared")} ${t("restock.tags.lockedHint")}`
      : t("restock.tags.shared");

  const chips =
    tags.length === 0 ? (
      fill ? (
        <EmptyHint icon={Tags} title={t("restock.tags.none")} size="sm" testId="restock-tags-empty" />
      ) : (
        <SectionEmpty>{t("restock.tags.none")}</SectionEmpty>
      )
    ) : (
      <HStack gap="2" wrap="wrap" data-testid="restock-tags">
        {tags.map((tag) => (
          <RestockTagChip
            key={tag.id.toString()}
            tag={tag}
            maxW="full"
            // In a row's popup a size up, and a custom tag with its icon too (the-ubah-tag-popup-shows-the-restock).
            size={compact || fill ? "lg" : "md"}
            withIcon={compact}
            onRemove={removable(tag) ? () => void api.remove(requestId, tag) : undefined}
            testId={`restock-tag-${tag.id}`}
          />
        ))}
      </HStack>
    );

  if (fill) {
    return (
      <Stack gap="card" flex="1" minW="0" data-testid="restock-tags-box">
        <Card.Root data-testid="restock-tags-card">
          <Card.Body>
            <Stack gap="3">
              {chips}
              <Text fontSize="xs" color="fg.muted" data-testid="restock-tags-hint">
                {hint}
              </Text>
            </Stack>
          </Card.Body>
        </Card.Root>

        {(api.writable || api.admin) &&
          (() => {
            const buttons = (
              <Stack gap="2" mt={atFoot ? undefined : "auto"}>
                {api.writable && <TagAddSheet requestId={requestId} on={tags} api={api} big={atFoot} />}
                {api.admin && (
                  <Button
                    variant="outline"
                    w="full"
                    size={atFoot ? "md" : undefined}
                    onClick={() => setManaging(true)}
                    data-testid="restock-tag-manage"
                  >
                    <Icon as={Settings2} boxSize="4" />
                    {t("restock.tags.manage.open")}
                  </Button>
                )}
              </Stack>
            );

            return atFoot ? <PhoneFoot testId="restock-tags-foot">{buttons}</PhoneFoot> : buttons;
          })()}

        {api.admin && <RestockTagManageDialog api={api} open={managing} onOpenChange={setManaging} />}
      </Stack>
    );
  }

  return (
    <Stack gap="3" data-testid="restock-tags-box">
      {/* In a row's popup the chips sit in a card of their own, never shorter than two rows of them (owner) — so the
          dialog does not shrink
          to a sliver for a restock with one tag, and does not jump while two rows' worth come and go. */}
      {compact ? (
        <Box borderWidth="1px" borderColor="border" borderRadius="l2" p="3" minH="6rem" data-testid="restock-tags-card">
          {chips}
        </Box>
      ) : (
        chips
      )}

      {api.writable && <TagAdder requestId={requestId} on={tags} api={api} withIcon={compact} />}

      {/* NO SYSTEM TAG IS MADE HERE, said in a row's popup to whoever may tag (owner,
          a-system-tag-is-not-made-from-a-selling-or-warehouse-team) — Root acting in the team
          too: the add box offers no *Buat tag sistem*, so the popup says why. */}
      {compact && api.writable && !api.createSystem && (
        <Flex align="center" gap="1.5" color="fg.muted" data-testid="restock-tags-system-note">
          <Icon as={Lock} boxSize="3.5" flexShrink={0} />
          <Text fontSize="xs">{t("restock.tags.systemNote")}</Text>
        </Flex>
      )}

      {/* The hint and the admins' Kelola tag — the restock pages' only; a row's popup goes without both (#234). */}
      {!compact && (
        <>
          <Flex align="center" gap="2" wrap="wrap">
            <Text fontSize="xs" color="fg.muted" flex="1" minW="12rem" data-testid="restock-tags-hint">
              {hint}
            </Text>
            {api.admin && (
              <Button size="xs" variant="outline" colorPalette="gray" onClick={() => setManaging(true)} data-testid="restock-tag-manage">
                <Icon as={Settings2} boxSize="4" />
                {t("restock.tags.manage.open")}
              </Button>
            )}
          </Flex>

          {api.admin && <RestockTagManageDialog api={api} open={managing} onOpenChange={setManaging} />}
        </>
      )}
    </Stack>
  );
}
