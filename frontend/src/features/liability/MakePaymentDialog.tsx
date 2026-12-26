import { useMemo, useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  Button,
  CloseButton,
  Dialog,
  Drawer,
  Field,
  HStack,
  Portal,
  Stack,
  Text,
  Textarea,
} from "@chakra-ui/react";

import { rpcError } from "../../api/clients";
import { CurrencyInput } from "../../components/inputs/CurrencyInput";
import { FilesDropField } from "../../components/inputs/FileDropField";
import { FinancialAccountSelect } from "../../components/pickers/FinancialAccountSelect";
import { TeamSelect } from "../../components/teams/TeamSelect";
import { formatRupiah } from "../../lib/money";
import { useDocumentLinks } from "../documents/queries";
import { useProofUpload, type UploadedProof } from "../documents/useProofUpload";
import { useRecordPayment } from "./queries";

// What a transfer slip arrives as: a photo or screenshot of it, or the bank's PDF.
const PROOF_ACCEPT = "image/*,application/pdf";
// The contract's own ceiling — `LiabilityPaymentRecordRequest.document_ids` takes at most 10.
const MAX_PROOFS = 10;
// The server's ceiling on one file (docstore.go DefaultMaxSizeBytes), checked on the field before any upload.
const MAX_PROOF_MB = 15;

/** A team this team OWES, and how much — one choice of the dialog's team field (Kewajiban ▸ Pembayaran). Its type is
 * the team field's own badge (TeamSelect reads it with the name). */
export interface OwedTeam {
  teamId: bigint;
  name: string;
  /** What this team owes it, in rupiah — a positive figure. */
  owed: number;
}

/** The team a payment went to — what `onRecorded` is told. */
export interface PaidTeam {
  teamId: bigint;
  name: string;
}

export interface MakePaymentDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  payerTeamId: bigint;
  /** THE TEAM PAGE: the pair's team, fixed — the dialog names it and asks nothing about it. */
  creditor?: PaidTeam;
  /**
   * KEWAJIBAN ▸ PEMBAYARAN: no team yet — the FIRST field picks one of the teams this team owes, each with what it owes
   * (each-payment-tab-splits-by-status's 🔄 *And My Payment records a payment, in a modal*). Only these: the server
   * refuses a payment to a team owed nothing (the-debtor-claims-the-creditor-decides).
   */
  owedTeams?: OwedTeam[];
  /** A phone: a bottom sheet, Batal | send as two halves under the thumb — else the centred dialog. */
  sheet?: boolean;
  /** Told once the payment is recorded, with the team it went to. */
  onRecorded?: (paid: PaidTeam) => void;
}

// MAKE A PAYMENT — a focused form for a payment YOU are sending. It has NO ledger effect until the creditor confirms it
// arrived (two-phase, #188). Offered only while this team OWES the counterparty (the-debtor-claims-the-creditor-decides)
// — the server refuses anyone else.
//
// ONE FORM FOR TWO PAGES (owner, *"and in my payment, add feature add payment with show up with modal"*): the team page's
// *Buat Pembayaran* opens it on its pair's team; Kewajiban ▸ Pembayaran's *Buat Pembayaran* opens it with the team as
// its first field. Moved here from `pages/liability-detail/components/` so both draw this one, never a copy. ONE NAME
// for the act on both pages (owner, *"not add payment but create payment"*): *Buat Pembayaran*, en *Create Payment* —
// the button, the title and the send button alike (a-button-says-its-dialogs-title).
export function MakePaymentDialog({
  open,
  onOpenChange,
  payerTeamId,
  creditor,
  owedTeams,
  sheet = false,
  onRecorded,
}: MakePaymentDialogProps) {
  const { t } = useTranslation();
  const record = useRecordPayment();

  // THE TEAM PICKED in the team field — 0 until one is. The team page's is fixed (`creditor`).
  const [pickedId, setPickedId] = useState(0n);
  const picked = owedTeams?.find((team) => team.teamId === pickedId);
  const to: PaidTeam | undefined = creditor ?? (picked ? { teamId: picked.teamId, name: picked.name } : undefined);
  // The team field's list — the owed teams in the page's order — and what each is owed, beside it in the list.
  const owedIds = useMemo(() => owedTeams?.map((team) => team.teamId) ?? [], [owedTeams]);
  const owedNote = (id: bigint) => {
    const team = owedTeams?.find((owed) => owed.teamId === id);
    if (!team) return null;

    return (
      <Text ms="auto" fontSize="sm" color="fg.muted" whiteSpace="nowrap" data-testid={`record-team-owed-${id}`}>
        {t("liabilityDetail.recordTeamOwed", { amount: formatRupiah(team.owed) })}
      </Text>
    );
  };

  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [proofs, setProofs] = useState<UploadedProof[]>([]);
  // WHICH OF YOUR ACCOUNTS PAID — the payer's half of a-team-payment-posts-on-accept. When they
  // accept, this account goes down and theirs goes up, so it is chosen here, by the one person who
  // knows which bank the transfer left from.
  const [fromAccountId, setFromAccountId] = useState(0n);
  // Remounting the picker after every upload resets Chakra's own file list, which otherwise accumulates across picks
  // (ReceiptUpload's and ProductImagesInput's reason for the same key).
  const [pickerKey, setPickerKey] = useState(0);
  // Slips going up — one after another, until the last of the pick. The ref is the synchronous guard: FileUpload can fire
  // onFileChange twice for one pick, and state lags.
  const [uploading, setUploading] = useState(false);
  const uploadingRef = useRef(false);

  // A slip is SHARED with the team it pays as it uploads — so none is taken before that team is known.
  const proof = useProofUpload({ teamId: payerTeamId, shareWithTeamId: to?.teamId ?? 0n });
  const links = useDocumentLinks({ teamId: payerTeamId, documentIds: proofs.map((p) => p.id) });
  const busy = record.isPending || uploading;

  // ⚠ PROOF IS PART OF "READY", not a nicety. The contract requires amount > 0 AND at least one
  // document (a-payment-must-carry-proof) — this mirrors the server rather than inventing a second
  // idea of ready, so the button is disabled instead of the send being refused after the fact.
  // ⚠ AND THE ACCOUNT. The acceptance has to post OUT of somewhere; a payment with no account is one
  // the financial accounts can never hear. The server requires it too, and refuses one not yours.
  const ready = to !== undefined && amount !== "" && Number(amount) > 0 && proofs.length > 0 && fromAccountId > 0n;

  function change(next: boolean) {
    onOpenChange(next);
    if (!next) {
      setPickedId(0n);
      setAmount("");
      setNote("");
      setError("");
      setFromAccountId(0n);
      // ⚠ THE UPLOADED FILES ARE NOT DELETED, only forgotten. They are already shared with the
      // creditor and a share cannot be withdrawn; a cancelled dialog leaves an orphan document, which
      // is the cheap side of that trade.
      setProofs([]);
      proof.setError("");
    }
  }

  // ANOTHER TEAM PICKED: the slips already attached were shared with the first one, so they go — the new team could not
  // open them (the same orphan trade as a cancelled dialog).
  function pickTeam(id: bigint) {
    if (id === pickedId) return;
    setPickedId(id);
    setProofs([]);
    proof.setError("");
  }

  async function pick(files: File[]) {
    if (files.length === 0 || uploadingRef.current) return;

    uploadingRef.current = true;
    setUploading(true);
    try {
      for (const file of files) {
        const uploaded = await proof.upload(file);
        // One that failed stops the pick — its reason is on the field, and the next upload would wipe it.
        if (!uploaded) break;
        setProofs((prev) => [...prev, uploaded]);
      }
    } finally {
      uploadingRef.current = false;
      setUploading(false);
      setPickerKey((k) => k + 1);
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!ready || !to) return;
    setError("");

    record.mutate(
      {
        teamId: payerTeamId,
        creditorTeamId: to.teamId,
        amount: Number(amount),
        note,
        documentIds: proofs.map((p) => p.id),
        fromAccountId,
      },
      {
        onSuccess: () => {
          change(false);
          onRecorded?.(to);
        },
        onError: (err) => setError(rpcError(err)),
      },
    );
  }

  const title = t("liabilityDetail.recordTitle");
  const Description = sheet ? Drawer.Description : Dialog.Description;

  const body = (
    <Stack gap="field">
      <Text color="fg.muted" fontSize="sm">
        {to ? t("liabilityDetail.recordDescription", { name: to.name }) : t("liabilityDetail.recordDescriptionPick")}
      </Text>

      {/* WHO IT PAYS — the first field, only where no team is given: the shared TeamSelect offering exactly the teams
          this team owes, each with its type and what it owes (the-liability-popups-pick-a-team-with-team-select). Inline,
          not portalled — a portalled list sits outside the modal's boundary and cannot be clicked. */}
      {owedTeams && (
        <Field.Root required>
          <Field.Label>{t("liabilityDetail.recordTeam")}</Field.Label>
          <TeamSelect
            testId="record-team"
            onlyTeamIds={owedIds}
            value={pickedId}
            onChange={pickTeam}
            disabled={busy}
            portalled={false}
            placeholder={t("liabilityDetail.recordTeamPlaceholder")}
            optionNote={owedNote}
          />
          <Field.HelperText data-testid="record-team-help">
            {picked ? t("liabilityDetail.recordTeamOwed", { amount: formatRupiah(picked.owed) }) : t("liabilityDetail.recordTeamHelp")}
          </Field.HelperText>
        </Field.Root>
      )}

      <Field.Root required>
        <Field.Label>{t("liabilityDetail.recordAmount")}</Field.Label>
        <CurrencyInput value={amount} onChange={setAmount} disabled={busy} data-testid="record-amount" />
      </Field.Root>

      {/* PAID FROM — any active account of yours, as every Paid from (any-active-account-pays). */}
      <Field.Root required>
        <Field.Label>{t("liabilityDetail.recordFromAccount")}</Field.Label>
        <FinancialAccountSelect
          teamId={payerTeamId}
          value={fromAccountId}
          onChange={setFromAccountId}
          autoPickSingle
          disabled={busy}
          placeholder={t("liabilityDetail.recordFromAccountPlaceholder")}
          testId="record-from-account"
        />
        <Field.HelperText>{t("liabilityDetail.recordFromAccountHelp")}</Field.HelperText>
      </Field.Root>

      <Field.Root>
        <Field.Label>
          {t("liabilityDetail.recordNote")}{" "}
          <Text as="span" color="fg.subtle" fontWeight="normal">
            {t("liabilityDetail.recordNoteOptional")}
          </Text>
        </Field.Label>
        <Textarea
          value={note}
          disabled={busy}
          placeholder={t("liabilityDetail.recordNotePlaceholder")}
          data-testid="record-note"
          onChange={(e) => setNote(e.target.value)}
        />
        <Field.HelperText>{t("liabilityDetail.recordNoteHelp")}</Field.HelperText>
      </Field.Root>

      {/* PROOF OF THE TRANSFER — required (a-payment-must-carry-proof).
          `balance_context.md` §Payment Flow has the payer BRING it and the creditor CHECK
          IT MANUALLY, so a payment with nothing attached asks them to accept on your
          word. Uploading also SHARES the file with them: without that they would get
          NotFound on the one thing they have to look at.

          The resi's drop box, for several files (FilesDropField): the slips stand inside it, and a file too large, of
          another kind, or whose upload failed is said under it. */}
      <Field.Root required>
        <Field.Label>{t("liabilityDetail.recordProof")}</Field.Label>
        <FilesDropField
          title={t("liabilityDetail.recordProofDropTitle")}
          description={t("liabilityDetail.recordProofDropHint")}
          accept={PROOF_ACCEPT}
          maxBytes={MAX_PROOF_MB * 1024 * 1024}
          tooLargeText={t("orders.receiptTooLarge", { max: MAX_PROOF_MB })}
          wrongTypeText={t("orders.receiptWrongType")}
          maxFiles={MAX_PROOFS}
          tooManyText={t("liabilityDetail.recordProofTooMany", { max: MAX_PROOFS })}
          files={proofs.map((p) => ({ id: p.id, name: p.filename, mimeType: p.mimeType, url: links[p.id] ?? "", sizeBytes: p.sizeBytes }))}
          onFiles={(files) => void pick(files)}
          onRemove={(id) => {
            proof.setError("");
            setProofs((prev) => prev.filter((p) => p.id !== id));
          }}
          busy={uploading}
          disabled={record.isPending || to === undefined}
          pickerKey={pickerKey}
          removeLabel={t("liabilityDetail.recordProofRemove")}
          openText={t("common.open")}
          openLabel={t("orders.receiptOpen")}
          dropText={t("orders.receiptDropRelease")}
          addText={t("liabilityDetail.recordProofAttachAnother")}
          error={proof.error}
          testId="record-proof"
        />
        <Field.HelperText>
          {to
            ? t("liabilityDetail.recordProofHelp", { files: MAX_PROOFS, max: MAX_PROOF_MB })
            : t("liabilityDetail.recordProofTeamFirst")}
        </Field.HelperText>
      </Field.Root>

      {error && (
        <Description color="error.fg" data-testid="record-error">
          {error}
        </Description>
      )}
    </Stack>
  );

  const send = (flex?: string) => (
    <Button type="submit" colorPalette="brand" flex={flex} loading={busy} disabled={!ready} data-testid="record-submit">
      {t("liabilityDetail.recordSubmit")}
    </Button>
  );

  // ⚠ noValidate — `ready` above IS this form's validation. The proof's hidden input is `required` (from its Field) and
  // is emptied after every upload so the same file can be picked again, so the browser saw an empty required field and
  // silently swallowed every submit: Make Payment could not be sent from this screen at all.
  const form = (header: ReactNode, inner: ReactNode, footer: ReactNode) => (
    <form onSubmit={submit} noValidate>
      {header}
      {inner}
      {footer}
    </form>
  );

  if (sheet) {
    // A PHONE: the bottom sheet (a phone's edit is a sheet), Batal | send as two equal halves under the thumb. A tap
    // outside never throws what was typed away.
    return (
      <Drawer.Root open={open} onOpenChange={(e) => change(e.open)} placement="bottom" closeOnInteractOutside={false}>
        <Portal>
          <Drawer.Backdrop />
          <Drawer.Positioner>
            <Drawer.Content roundedTop="l3" maxH="90dvh" data-testid="record-payment-sheet">
              {form(
                <Drawer.Header>
                  <Drawer.Title>{title}</Drawer.Title>
                </Drawer.Header>,
                <Drawer.Body>{body}</Drawer.Body>,
                <Drawer.Footer>
                  <HStack gap="2" w="full">
                    <Button variant="outline" flex="1" disabled={busy} data-testid="record-cancel" onClick={() => change(false)}>
                      {t("common.cancel")}
                    </Button>
                    {send("1")}
                  </HStack>
                </Drawer.Footer>,
              )}
              {/* After the body, so the first field takes the focus as the sheet opens, not ×. */}
              <Drawer.CloseTrigger asChild>
                <CloseButton size="sm" />
              </Drawer.CloseTrigger>
            </Drawer.Content>
          </Drawer.Positioner>
        </Portal>
      </Drawer.Root>
    );
  }

  return (
    <Dialog.Root open={open} onOpenChange={(e) => change(e.open)} placement="center">
      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner>
          <Dialog.Content data-testid="record-payment-dialog">
            {form(
              <Dialog.Header>
                <Dialog.Title>{title}</Dialog.Title>
              </Dialog.Header>,
              <Dialog.Body>{body}</Dialog.Body>,
              <Dialog.Footer>
                <Dialog.ActionTrigger asChild>
                  <Button variant="outline" disabled={busy}>
                    {t("common.cancel")}
                  </Button>
                </Dialog.ActionTrigger>
                {send()}
              </Dialog.Footer>,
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
