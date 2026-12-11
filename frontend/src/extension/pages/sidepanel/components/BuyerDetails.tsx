import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { Box, Button, CloseButton, Dialog, Field, Icon, Input, Portal, Spinner, Stack, Text } from "@chakra-ui/react";
import { UserPen } from "lucide-react";
import { useTranslation } from "react-i18next";

import { rpcError } from "../../../../api/clients";
import { CustomerInfoForm } from "../../../../components/customers/CustomerInfoForm";
import { toaster } from "../../../../components/feedback/Toaster";
import { useOrderDraft, useUpdateOrderDraft } from "../../../../features/orderDrafts/queries";
import { useRegionMatch } from "../../../../features/region/queries";
import type { OrderDraft } from "../../../../gen/warehouse/selling/v1/order_draft_pb";
import { extensionSessionStore } from "../../../platform";
import type { ShopeeOrderRead } from "../../../shopee/types";
import {
  addressLineOf,
  buyerOfDraft,
  buyerOfRead,
  changedFields,
  draftUpdateOf,
  hasTyped,
  readAddressLineOf,
  readRegionNames,
  readTypedBuyer,
  shownDraftBuyerOf,
  withTyped,
  writeTypedBuyer,
} from "../buyerEntry";
import type { Buyer, TypedBuyer } from "../buyerEntry";

// THE BUYER, FILLED IN BY HAND (the-panel-fills-in-the-buyer-by-hand, owner 2026-12-11) — the send area's part of it.
// Rules in ../buyerEntry.ts; this file holds the three React pieces SendCard puts together:
//   useTypedBuyer   what was typed for this order number with no draft of one's own — chrome.storage.session
//                   (platform.ts `extensionSessionStore`), read when the card mounts, kept on Simpan, forgotten once a
//                   push wrote it to the draft
//   BuyerSummary    the send area's compact block: name · phone, the username, the address on one line
//   BuyerDialog     *Isi data pembeli* / *Ubah data pembeli* — the web app's CustomerInfoForm (name, phone, the
//                   address's AddressPicker) with the buyer's username under the phone, in a centred dialog as the
//                   panel's other edit (Edit Resi). Mounted only while open.
// Test ids: `swx-send-buyer` (`data-mode="kept|draft"`, `data-set="yes|no"`), `swx-send-buyer-open`,
// `swx-send-buyer-summary` (+ `-name`, `-phone`, `-username`, `-address`), `swx-send-buyer-kept`; the dialog
// `swx-buyer-dialog` (`data-mode`), `swx-buyer-intro`, `swx-buyer-hint`, `swx-buyer-username`, `swx-buyer-save`,
// `swx-buyer-error`, the form's own `swx-buyer-customer-name` / `-customer-phone` / `swx-buyer-address` and the picker's
// `address-*`.

/** The typed buyer kept for `key` (buyerEntry.ts `buyerKey`) — `loaded` once the store answered. */
export function useTypedBuyer(key: string): {
  typed: TypedBuyer;
  loaded: boolean;
  keep: (typed: TypedBuyer) => void;
  forget: () => void;
} {
  const [state, setState] = useState<{ key: string; typed: TypedBuyer; loaded: boolean }>({ key, typed: {}, loaded: false });

  useEffect(() => {
    let live = true;

    void readTypedBuyer(extensionSessionStore, key).then((typed) => {
      if (live) setState({ key, typed, loaded: true });
    });

    return () => {
      live = false;
    };
  }, [key]);

  const current = state.key === key;
  const keep = (typed: TypedBuyer) => {
    setState({ key, typed, loaded: true });
    void writeTypedBuyer(extensionSessionStore, key, typed);
  };

  const typed = current ? state.typed : {};

  return {
    typed,
    loaded: current && state.loaded,
    keep,
    // Nothing kept → nothing to forget: no write at all.
    forget: () => {
      if (hasTyped(typed)) keep({});
    },
  };
}

/** The send area's compact block — what is set. */
export function BuyerSummary({ buyer, kept }: { buyer: Buyer; kept: boolean }) {
  const { t } = useTranslation();
  const who = [buyer.name.trim(), buyer.phone.trim()].filter((part) => part !== "");
  const address = addressLineOf(buyer.address);

  return (
    <Box borderWidth="1px" borderRadius="l2" px="3" py="2" fontSize="sm" data-testid="swx-send-buyer-summary">
      {who.length > 0 && (
        <Text fontWeight="medium" data-testid="swx-send-buyer-who">
          {buyer.name.trim() !== "" && <span data-testid="swx-send-buyer-name">{buyer.name.trim()}</span>}
          {who.length === 2 && " · "}
          {buyer.phone.trim() !== "" && <span data-testid="swx-send-buyer-phone">{buyer.phone.trim()}</span>}
        </Text>
      )}
      {buyer.username.trim() !== "" && (
        <Text color="fg.muted" data-testid="swx-send-buyer-username">
          {buyer.username.trim()}
        </Text>
      )}
      {address !== "" && (
        <Text color="fg.muted" lineClamp={2} title={address} data-testid="swx-send-buyer-address">
          {address}
        </Text>
      )}
      {kept && (
        <Text fontSize="xs" color="fg.muted" mt="1" data-testid="swx-send-buyer-kept">
          {t("swx:panel.buyer.kept")}
        </Text>
      )}
    </Box>
  );
}

/** Where Simpan goes: kept in the panel (no draft of one's own), or written to one's own draft at once. */
export type BuyerTarget =
  | { kind: "kept"; onKeep: (typed: TypedBuyer) => void }
  | { kind: "draft"; teamId: bigint; draftId: bigint; onWritten: () => void };

export function BuyerDialog({
  onClose,
  read,
  typed,
  target,
}: {
  onClose: () => void;
  read: ShopeeOrderRead;
  /** What was typed before (kept) — the dialog starts with it in place. */
  typed: TypedBuyer;
  target: BuyerTarget;
}) {
  const { t } = useTranslation();

  return (
    <Dialog.Root open onOpenChange={(e) => !e.open && onClose()} placement="center" scrollBehavior="inside">
      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner>
          <Dialog.Content data-testid="swx-buyer-dialog" data-mode={target.kind}>
            <Dialog.Header>
              <Dialog.Title>{t("swx:panel.buyer.title")}</Dialog.Title>
            </Dialog.Header>
            {target.kind === "kept" ? (
              <KeptStart read={read} typed={typed} onClose={onClose} onKeep={target.onKeep} />
            ) : (
              <DraftStart read={read} typed={typed} onClose={onClose} target={target} />
            )}
            <Dialog.CloseTrigger asChild>
              <CloseButton size="sm" />
            </Dialog.CloseTrigger>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
}

/** No draft of one's own: the start is the read (its address on the place its names match) with what was typed. */
function KeptStart({
  read,
  typed,
  onClose,
  onKeep,
}: {
  read: ShopeeOrderRead;
  typed: TypedBuyer;
  onClose: () => void;
  onKeep: (typed: TypedBuyer) => void;
}) {
  const { t } = useTranslation();
  const names = readRegionNames(read);
  // The address typed before is the start as it is; else the read's names are matched to one place, as the finalize page.
  const match = useRegionMatch({ ...names, enabled: typed.address === undefined });
  const asking = typed.address === undefined && match.fetchStatus === "fetching" && match.isPending;

  if (asking) {
    return <Loading onClose={onClose} />;
  }

  const start = withTyped(buyerOfRead(read, match.data ?? null), typed);
  const hint = typed.address === undefined ? readAddressLineOf(read) : "";

  return (
    <BuyerForm
      start={start}
      intro={t("swx:panel.buyer.introKept", { number: read.orderSn })}
      hint={hint !== "" ? t("swx:panel.buyer.readAddress", { address: hint }) : ""}
      onClose={onClose}
      toSave={(changed) => ({ ...typed, ...changed })}
      onSave={async (next) => {
        onKeep(next);
        onClose();
      }}
    />
  );
}

/** One's own draft: the start is the draft itself, read fresh as the dialog opens (as Edit Resi reads its order). */
function DraftStart({
  read,
  typed,
  onClose,
  target,
}: {
  read: ShopeeOrderRead;
  typed: TypedBuyer;
  onClose: () => void;
  target: Extract<BuyerTarget, { kind: "draft" }>;
}) {
  const { t } = useTranslation();
  const draft = useOrderDraft({ teamId: target.teamId, draftId: target.draftId });
  const update = useUpdateOrderDraft();
  // FRESH: the read that answers after the dialog opened — mounting it reads the draft again (the app's queries are
  // stale at once), as Edit Resi's dialog reads its order; an answer cached before the dialog opened is not used.
  const [openedAt] = useState(() => Date.now());
  const answered = !draft.isFetching && (draft.dataUpdatedAt >= openedAt || draft.errorUpdatedAt >= openedAt);

  if (!answered) {
    return <Loading onClose={onClose} />;
  }

  const fresh: { draft: OrderDraft | null } | { error: string } =
    draft.isError ? { error: rpcError(draft.error) } : { draft: draft.data ?? null };

  if ("error" in fresh || fresh.draft === null) {
    return (
      <>
        <Dialog.Body>
          <Stack gap="1" data-testid="swx-buyer-error">
            <Text fontWeight="medium">{t("swx:panel.buyer.readFailed")}</Text>
            {"error" in fresh && (
              <Text fontSize="sm" color="fg.error">
                {fresh.error}
              </Text>
            )}
          </Stack>
        </Dialog.Body>
        <Dialog.Footer>
          <Button variant="outline" onClick={onClose}>
            {t("common.cancel")}
          </Button>
        </Dialog.Footer>
      </>
    );
  }

  const start = withTyped(buyerOfDraft(fresh.draft), typed);
  // A draft whose names match no single place opens with the levels empty: its own address said above the picker.
  const own = addressLineOf(shownDraftBuyerOf(fresh.draft, {}).address);
  const hint = typed.address === undefined && !fresh.draft.regionMatch && own !== "" ? t("swx:panel.buyer.draftAddress", { address: own }) : "";

  return (
    <BuyerForm
      start={start}
      intro={t("swx:panel.buyer.introDraft", { number: read.orderSn })}
      hint={hint}
      onClose={onClose}
      busy={update.isPending}
      toSave={(changed) => ({ ...typed, ...changed })}
      onSave={async (next) => {
        await update.mutateAsync({ teamId: target.teamId, draftId: target.draftId, ...draftUpdateOf(next) });
        toaster.create({ type: "success", title: t("swx:panel.buyer.saved") });
        target.onWritten();
        onClose();
      }}
    />
  );
}

function Loading({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();

  return (
    <>
      <Dialog.Body>
        <Spinner size="sm" data-testid="swx-buyer-loading" />
      </Dialog.Body>
      <Dialog.Footer>
        <Button variant="outline" onClick={onClose}>
          {t("common.cancel")}
        </Button>
      </Dialog.Footer>
    </>
  );
}

/** The form itself — the web app's CustomerInfoForm, the username under the phone. Simpan sends what changed since
 *  `start` (with what `toSave` adds); nothing changed and nothing to add → Simpan waits. */
function BuyerForm({
  start,
  intro,
  hint,
  onClose,
  busy = false,
  toSave,
  onSave,
}: {
  start: Buyer;
  intro: string;
  hint: string;
  onClose: () => void;
  busy?: boolean;
  toSave: (changed: TypedBuyer) => TypedBuyer;
  onSave: (next: TypedBuyer) => Promise<void>;
}) {
  const { t } = useTranslation();
  // Where the dialog started, frozen as it opened: a read answering again later never moves what counts as changed.
  const [origin] = useState<Buyer>(start);
  const [values, setValues] = useState<Buyer>(start);
  const [error, setError] = useState<string | null>(null);
  const next = toSave(changedFields(origin, values));

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    try {
      await onSave(next);
    } catch (err) {
      setError(rpcError(err));
    }
  }

  return (
    // `display: contents` — the form adds no box, so the dialog's body is its content's own flex child and scrolls inside
    // the dialog (the address picker is tall in a 400 px panel) while the footer stays in view.
    <form onSubmit={submit} style={{ display: "contents" }}>
      <Dialog.Body>
        <Stack gap="field">
          <Text fontSize="sm" color="fg.muted" data-testid="swx-buyer-intro">
            {intro}
          </Text>
          <CustomerInfoForm
            idPrefix="swx-buyer"
            customerNameRequired={false}
            customerName={values.name}
            onCustomerNameChange={(name) => setValues((v) => ({ ...v, name }))}
            customerPhone={values.phone}
            onCustomerPhoneChange={(phone) => setValues((v) => ({ ...v, phone }))}
            address={values.address}
            onAddressChange={(address) => setValues((v) => ({ ...v, address }))}
            addressHint={
              hint !== "" ? (
                <Text fontSize="sm" color="fg.muted" data-testid="swx-buyer-hint">
                  {hint}
                </Text>
              ) : undefined
            }
            addressKecamatanSearch
            customerExtra={
              <Field.Root>
                <Field.Label>{t("orderForm.extra.buyerUsername")}</Field.Label>
                <Input
                  value={values.username}
                  maxLength={100}
                  placeholder={t("orderForm.extra.buyerUsernamePlaceholder")}
                  data-testid="swx-buyer-username"
                  onChange={(e) => setValues((v) => ({ ...v, username: e.target.value }))}
                />
              </Field.Root>
            }
          />
          {error !== null && (
            <Text color="fg.error" fontSize="sm" data-testid="swx-buyer-error">
              {error}
            </Text>
          )}
        </Stack>
      </Dialog.Body>
      <Dialog.Footer>
        <Button variant="outline" onClick={onClose} disabled={busy}>
          {t("common.cancel")}
        </Button>
        <Button type="submit" colorPalette="brand" loading={busy} disabled={!hasTyped(next)} data-testid="swx-buyer-save">
          {t("swx:panel.buyer.save")}
        </Button>
      </Dialog.Footer>
    </form>
  );
}

/** The send area's button: *Isi data pembeli*, *Ubah data pembeli* once any is set. */
export function BuyerOpenButton({ set, disabled, onClick }: { set: boolean; disabled: boolean; onClick: () => void }) {
  const { t } = useTranslation();

  return (
    <Button size="xs" variant="outline" alignSelf="start" disabled={disabled} onClick={onClick} data-testid="swx-send-buyer-open">
      <Icon as={UserPen} boxSize="3.5" />
      {set ? t("swx:panel.buyer.edit") : t("swx:panel.buyer.fill")}
    </Button>
  );
}
