import { useState } from "react";
import { Flex, HStack, Icon, Spinner, Stack, Text } from "@chakra-ui/react";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, History } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";

import { rpcError } from "../../../api/clients";
import { referenceQuery } from "../../../api/queryClient";
import { Section } from "../../../components/chrome/DetailSection";
import { GrowingPager } from "../../../components/chrome/GrowingPager";
import { RefreshOverlay } from "../../../components/feedback/RefreshOverlay";
import { ActorName } from "../../../components/entity/ActorName";
import { categoryTreeQuery } from "../../../features/categories/queries";
import { useProductLogs } from "../../../features/products/productLogs";
import { idsOnceRead, useScreenPeople } from "../../../features/users/queries";
import { unnamed } from "../../../features/users/screenPeople";
import type { ProductLog, ProductLogChange } from "../../../gen/warehouse/product/v1/product_log_pb";
import { ProductLogField, ProductLogKind } from "../../../gen/warehouse/product/v1/product_log_pb";
import { formatUnixDateTime } from "../../../lib/datetime";
import { formatMarkup } from "../../../lib/markup";
import { personName } from "../../../lib/users";
import { productSection, productSectionDomId } from "../sections";

const PAGE_SIZE = 10;

// THE RIWAYAT PRODUK CARD (backlog #150; the-team-code-and-product-tags-prototype-is-accepted, *the history*: its own card
// after Produk Turunan, with a *Riwayat* nav entry — not a row in Info). The product's own changes, newest first: the code
// it took when its team's code changed (a-team-code-change-recomposes-its-product-codes) — old → new, who, when — and,
// since #179, each edit Root or the Administrator saved from outside the team (a-root-edit-of-a-product-writes-a-riwayat-line):
// *Produk diubah*, each changed field old → new (a long text or the pictures named only), who, always badged. The team's
// own edits write no line. ProductLogList, paged (HARD RULE 9); the people named by ONE UserByIDs (useScreenPeople), an
// override with the shared "by Root team" badge. The page draws it for the owning team's roles, Root and the
// Administrator only — never on a warehouse's product page or Discover (those are other pages).
export function ProductLogSection({ teamId, productId }: { teamId: bigint; productId: bigint }) {
  const { t } = useTranslation();
  const entry = productSection("history");
  const [page, setPage] = useState(1);

  const logs = useProductLogs({ teamId, productId, page, pageSize: PAGE_SIZE });
  const people = useScreenPeople([idsOnceRead(logs, (data) => data.logs.map((log) => log.actorId))]);

  const lines = logs.data?.logs ?? [];
  const total = logs.data?.totalItems ?? 0;
  const fits = page === 1 && total <= PAGE_SIZE;

  const nameOf = (id: bigint) => personName(people.byId?.get(id.toString()) ?? unnamed(id));

  return (
    <Section id={productSectionDomId("history")} icon={History} title={t(entry.titleKey)} testId="pd-section-history">
      {logs.isPending ? (
        <Spinner colorPalette="brand" size="sm" data-testid="product-history-loading" />
      ) : logs.isError ? (
        <Text color="error.fg" fontSize="sm" data-testid="product-history-error">
          {rpcError(logs.error)}
        </Text>
      ) : lines.length === 0 ? (
        <Text fontSize="sm" color="fg.muted" data-testid="product-history-none">
          {t("products.history.none")}
        </Text>
      ) : (
        <Stack gap="2">
          <RefreshOverlay busy={logs.isFetching && !logs.isPending}>
            <Stack gap="0" divideY="1px" data-testid="product-history">
              {lines.map((log) => (
                <HistoryLine key={log.id.toString()} log={log} by={log.actorId > 0n ? nameOf(log.actorId) : ""} />
              ))}
            </Stack>
          </RefreshOverlay>

          {!fits && (
            <Flex justify="end">
              <GrowingPager
                page={page}
                onPageChange={setPage}
                hasNext={logs.isPlaceholderData ? undefined : page * PAGE_SIZE < total}
                resetKey={productId.toString()}
                pageSize={PAGE_SIZE}
                testId="product-history-pager"
              />
            </Flex>
          )}
        </Stack>
      )}
    </Section>
  );
}

function HistoryLine({ log, by }: { log: ProductLog; by: string }) {
  const { t } = useTranslation();
  const edited = log.kind === ProductLogKind.UPDATED;

  return (
    <Stack gap="1" py="2.5" data-testid={`product-history-line-${log.id}`}>
      <HStack gap="2" justify="space-between" wrap="wrap">
        <Text fontSize="sm" fontWeight="bold" data-testid={`product-history-line-${log.id}-title`}>
          {t(edited ? "products.history.updated" : "products.history.codeChanged")}
        </Text>
        <Text fontSize="xs" color="fg.muted" data-testid={`product-history-line-${log.id}-at`}>
          {formatUnixDateTime(log.createdAtUnix)}
        </Text>
      </HStack>
      {edited ? (
        <Stack gap="0.5" data-testid={`product-history-line-${log.id}-changes`}>
          {log.changes.map((change, i) => (
            <ChangeRow key={`${change.field}-${i}`} lineId={log.id} change={change} />
          ))}
        </Stack>
      ) : (
        /* Old → new, each code whole (a code is read and typed, never cut). */
        <HStack gap="1.5" wrap="wrap" fontFamily="mono" fontSize="sm">
          <Text as="span" color="fg.muted" textDecoration="line-through" data-testid={`product-history-line-${log.id}-old`}>
            {log.oldCode}
          </Text>
          <Icon as={ArrowRight} boxSize="3.5" color="fg.muted" />
          <Text as="span" fontWeight="bold" data-testid={`product-history-line-${log.id}-new`}>
            {log.newCode}
          </Text>
        </HStack>
      )}
      {by && (
        <Text as="div" fontSize="xs" color="fg.muted">
          <ActorName
            name={t("products.history.by", { name: by })}
            isOverride={log.isOverride}
            size="xs"
            testId={`product-history-line-${log.id}-by`}
          />
        </Text>
      )}
    </Stack>
  );
}

// ONE FIELD AN EDIT CHANGED (a-root-edit-of-a-product-writes-a-riwayat-line, as the accepted mock's name line): its label,
// then the old value struck through → the new one in bold — a code in the code's own type; the description and the
// pictures named only ("changed"), since neither has a short text value.
function ChangeRow({ lineId, change }: { lineId: bigint; change: ProductLogChange }) {
  const { t } = useTranslation();
  const key = FIELD_KEY[change.field] ?? "unknown";
  const testId = `product-history-line-${lineId}-change-${key}`;
  const namedOnly = change.field === ProductLogField.DESCRIPTION || change.field === ProductLogField.IMAGES;
  const mono = change.field === ProductLogField.PRODUCT_CODE;
  const categoryNames = useCategoryNames(change.field === ProductLogField.CATEGORY);
  const show = (value: string) => changeValue(t, change.field, value, categoryNames);

  return (
    <HStack gap="1.5" wrap="wrap" fontSize="sm" data-testid={testId}>
      <Text as="span">{t(FIELD_LABEL[change.field] ?? "products.history.changedField")}:</Text>
      {namedOnly ? (
        <Text as="span" color="fg.muted" data-testid={`${testId}-named`}>
          {t("products.history.changed")}
        </Text>
      ) : (
        <>
          <Text
            as="span"
            color="fg.muted"
            textDecoration="line-through"
            fontFamily={mono ? "mono" : undefined}
            data-testid={`${testId}-old`}
          >
            {show(change.oldValue)}
          </Text>
          <Icon as={ArrowRight} boxSize="3.5" color="fg.muted" />
          <Text as="span" fontWeight="bold" fontFamily={mono ? "mono" : undefined} data-testid={`${testId}-new`}>
            {show(change.newValue)}
          </Text>
        </>
      )}
    </HStack>
  );
}

/** The field's word in a test id — stable, never translated. */
const FIELD_KEY: Partial<Record<ProductLogField, string>> = {
  [ProductLogField.PRODUCT_CODE]: "code",
  [ProductLogField.NAME]: "name",
  [ProductLogField.DESCRIPTION]: "description",
  [ProductLogField.CATEGORY]: "category",
  [ProductLogField.IMAGES]: "images",
  [ProductLogField.CROSS_MARKUP]: "markup",
  [ProductLogField.CROSS_LOCKED]: "lock",
  [ProductLogField.RESERVED_STOCK]: "minimum",
};

/** Each field by the label the product's own screens give it — the form's, the lock popover's. */
const FIELD_LABEL: Partial<Record<ProductLogField, string>> = {
  [ProductLogField.PRODUCT_CODE]: "products.field.sku",
  [ProductLogField.NAME]: "products.field.name",
  [ProductLogField.DESCRIPTION]: "products.field.description",
  [ProductLogField.CATEGORY]: "products.field.category",
  [ProductLogField.IMAGES]: "products.images",
  [ProductLogField.CROSS_MARKUP]: "products.field.crossMarkup",
  [ProductLogField.CROSS_LOCKED]: "products.lock.title",
  [ProductLogField.RESERVED_STOCK]: "products.lock.minLabel",
};

/** A stored value as a person reads it: the markup in percent, the lock in words, the minimum in pcs, a category by name. */
function changeValue(t: TFunction, field: ProductLogField, value: string, categoryNames: Map<string, string>): string {
  switch (field) {
    case ProductLogField.CROSS_MARKUP:
      return formatMarkup(Number(value));
    case ProductLogField.CROSS_LOCKED:
      return value === "true" ? t("products.lock.short.always") : t("products.history.notLocked");
    case ProductLogField.RESERVED_STOCK:
      return t("products.stat.pcs", { n: Number(value) });
    case ProductLogField.CATEGORY:
      return value === "0" || value === "" ? "—" : (categoryNames.get(value) ?? `#${value}`);
    default:
      return value;
  }
}

/** The category tree's names by id — read only when a line names a category (the picker feed, referenceQuery). */
function useCategoryNames(enabled: boolean): Map<string, string> {
  const tree = useQuery({ ...categoryTreeQuery(), ...referenceQuery, enabled });

  return new Map((tree.data ?? []).map((c) => [c.id.toString(), c.name]));
}
