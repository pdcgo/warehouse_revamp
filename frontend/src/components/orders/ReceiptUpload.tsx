import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, FileUpload, Flex, Icon, IconButton, Stack, Text } from "@chakra-ui/react";
import { FileText, ImageIcon, Paperclip, X } from "lucide-react";
import { rpcError } from "../../api/clients";
import { useDocumentLink } from "../../features/documents/queries";
import { useDocumentUpload } from "../../features/documents/useDocumentUpload";
import { DocumentResourceType } from "../../gen/warehouse/document/v1/document_pb";
import { toaster } from "../feedback/Toaster";
import { FileDropField } from "../inputs/FileDropField";
import type { FileDropFieldProps } from "../inputs/FileDropField";

// What the order carries: a REFERENCE to the uploaded document, not the file. Matches
// warehouse.selling.v1.OrderReceipt — but `sizeBytes`, which is the screen's own and never sent.
export interface ReceiptValue {
  documentId: string;
  filename: string;
  mimeType: string;
  /** The picked file's size. Not known for one the record already held: nothing the server answers says it. */
  sizeBytes?: number;
}

export const emptyReceipt: ReceiptValue = { documentId: "", filename: "", mimeType: "" };

export function hasReceipt(r: ReceiptValue): boolean {
  return r.documentId !== "";
}

// What a shipping receipt actually arrives as: a photo taken of the courier's slip, or the PDF the
// marketplace prints. Both, deliberately — narrowing this to images would make the person print and
// photograph a PDF they already have.
const ACCEPT = "image/*,application/pdf";

// The server's own ceiling (docstore.DefaultMaxSizeBytes) — 15 MB
// (an-attached-file-is-up-to-15-mb-and-two-checks-run-at-once). Checked here too so an oversized file is
// refused before it is uploaded rather than after — the same file, the same answer, one round-trip
// earlier.
//
// ⚠ NOT the label check's cap. A PDF over LABEL_MAX_BYTES (2 MB) still uploads; it is only never read.
export const MAX_BYTES = 15 * 1024 * 1024;

function isPdf(mimeType: string): boolean {
  return mimeType === "application/pdf";
}

// ReceiptUpload attaches ONE shipping receipt to the order being written (owner).
//
// The bytes go straight to storage through document_service's two-phase upload (RequestUpload → PUT
// → ConfirmUpload), exactly as a product image does; what comes back and is held here is the
// document's id plus its labels. The document is PRIVATE — an ORDER_RECEIPT names a buyer and where
// their parcel went — so there is no preview to render from a public URL. Reading it back is a
// signed-URL call on the order's detail page.
//
// ONE receipt, replaced rather than accumulated: an order ships once, and a list of receipts would
// leave "which of these is the real one?" for somebody to answer later.
/**
 * THE UPLOAD ITSELF, without any markup — so a second control can perform it.
 *
 * ⚠ IT EXISTS BECAUSE THERE ARE TWO WAYS IN NOW (owner): the button below, and DROPPING a file on
 * the receipt preview. Both are the same three steps (RequestUpload → PUT → ConfirmUpload), the same
 * size guard and the same error toast — and a second copy of that sequence is a copy that falls
 * behind the first the day the flow changes.
 */
export function useReceiptUpload({
  teamId,
  onChange,
  onFile,
  failedTitle,
}: {
  teamId: bigint;
  onChange: (receipt: ReceiptValue) => void;
  /**
   * The picked FILE itself, the moment its upload starts — and `null` if that upload fails. The label
   * check reads these bytes BESIDE the upload (receipt-check-takes-the-file-bytes), never the stored copy.
   */
  onFile?: (file: File | null) => void;
  /**
   * The failure toast's title — the receipt's by default. Another file sent the same way (a photo taken at a restock's
   * door, features/restock/PhotoPick) says what IT is.
   */
  failedTitle?: string;
}) {
  const { t } = useTranslation();
  // The three upload calls — every document's one hook (#244).
  const { upload: uploadDocument } = useDocumentUpload({ teamId, resourceType: DocumentResourceType.ORDER_RECEIPT });
  const [busy, setBusy] = useState(false);
  // Remounting the picker after every commit resets its internal file list, which otherwise
  // accumulates across picks and would make the next pick's acceptedFiles a stale sum (the same
  // reason ProductImagesInput carries this key).
  const [pickerKey, setPickerKey] = useState(0);
  // A synchronous guard: FileUpload can fire onFileChange twice for one pick, and state lags.
  const uploadingRef = useRef(false);

  async function upload(file: File) {
    if (uploadingRef.current) {
      return;
    }

    if (file.size > MAX_BYTES) {
      toaster.create({
        type: "error",
        title: t("orders.receiptTooLarge", { max: MAX_BYTES / (1024 * 1024) }),
      });
      setPickerKey((k) => k + 1);

      return;
    }

    uploadingRef.current = true;
    setBusy(true);
    onFile?.(file);

    try {
      // RequestUpload → PUT → ConfirmUpload (useDocumentUpload). A receipt is PRIVATE, so no public URL comes back — the
      // id is what the order stores.
      const doc = await uploadDocument(file);

      onChange({
        documentId: doc.id,
        filename: doc.filename,
        mimeType: doc.mimeType || file.type,
        sizeBytes: file.size,
      });
    } catch (err) {
      // A file that never arrived is not one to read numbers from.
      onFile?.(null);
      toaster.create({ type: "error", title: failedTitle ?? t("orders.receiptFailed"), description: rpcError(err) });
    } finally {
      setBusy(false);
      uploadingRef.current = false;
      setPickerKey((k) => k + 1);
    }
  }

  return { upload, busy, pickerKey };
}

// ReceiptUpload attaches ONE shipping receipt to the order being written (owner) — the button half.
// The preview beside it (see ShippingReceiptCard) is the other, and both share `useReceiptUpload`.
export function ReceiptUpload({
  teamId,
  value,
  onChange,
  onFile,
  disabled,
}: {
  teamId: bigint;
  value: ReceiptValue;
  onChange: (receipt: ReceiptValue) => void;
  /** See `useReceiptUpload`. */
  onFile?: (file: File | null) => void;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  const { upload, busy, pickerKey } = useReceiptUpload({ teamId, onChange, onFile });

  return (
    <Stack gap="card" data-testid="order-receipt-upload">
      {hasReceipt(value) && (
        <Flex
          align="center"
          gap="2"
          borderWidth="1px"
          borderRadius="md"
          px="3"
          py="2"
          data-testid="order-receipt-attached"
        >
          {/* The file's KIND, from its mime type — a PDF and a photo of a slip are the same
              attachment to this form, and the icon is the only thing that says which arrived. */}
          <Icon as={isPdf(value.mimeType) ? FileText : ImageIcon} boxSize="4" color="fg.muted" />
          <Text fontSize="sm" lineClamp={1} flex="1">
            {value.filename}
          </Text>
          <IconButton
            size="xs"
            variant="ghost"
            aria-label={t("orders.receiptRemove")}
            data-testid="order-receipt-remove"
            disabled={disabled || busy}
            // Detaches it from the ORDER only. The uploaded document is left where it is: nothing
            // here owns it yet, and deleting a file because a form changed its mind is how a receipt
            // disappears from an order that was already placed with it.
            onClick={() => onChange(emptyReceipt)}
          >
            <Icon as={X} boxSize="4" />
          </IconButton>
        </Flex>
      )}

      <FileUpload.Root
        key={pickerKey}
        accept={ACCEPT}
        maxFiles={1}
        disabled={disabled || busy}
        onFileChange={(details) => {
          const file = details.acceptedFiles[0];
          if (file) void upload(file);
        }}
      >
        <FileUpload.HiddenInput />
        <FileUpload.Trigger asChild>
          <Button
            variant="outline"
            colorPalette="brand"
            loading={busy}
            disabled={disabled}
            data-testid="order-receipt-pick"
          >
            <Icon as={Paperclip} boxSize="4" />
            {hasReceipt(value) ? t("orders.receiptReplace") : t("orders.receiptAttach")}
          </Button>
        </FileUpload.Trigger>
      </FileUpload.Root>

      <Text fontSize="xs" color="fg.muted">
        {t("orders.receiptHelp")}
      </Text>
    </Stack>
  );
}

/**
 * THE RECEIPT AS A FIELD (owner, 2026-12-22, on the restock form) — FileDropField over the same upload: a box across the
 * form a file is dropped on or picked into; attached, the box shows the file's preview and name (both opening it in a
 * new tab, through its download link) and an × — no card under a button. The order form's is the larger one (`lg`).
 */
export function ReceiptDropField({
  teamId,
  value,
  onChange,
  onFile,
  disabled,
  size,
  testId = "receipt-drop",
}: {
  teamId: bigint;
  value: ReceiptValue;
  onChange: (receipt: ReceiptValue) => void;
  /** See `useReceiptUpload`. */
  onFile?: (file: File | null) => void;
  disabled?: boolean;
  size?: FileDropFieldProps["size"];
  testId?: string;
}) {
  const { t } = useTranslation();
  const { upload, busy, pickerKey } = useReceiptUpload({ teamId, onChange, onFile });
  const { url } = useDocumentLink({ teamId, documentId: value.documentId });

  return (
    <FileDropField
      title={t("orders.receiptDropTitle")}
      description={t("orders.receiptDropHint")}
      accept={ACCEPT}
      // The server's ceiling, checked on the field before any upload (owner, 2026-12-22).
      maxBytes={MAX_BYTES}
      tooLargeText={t("orders.receiptTooLarge", { max: MAX_BYTES / (1024 * 1024) })}
      wrongTypeText={t("orders.receiptWrongType")}
      attached={hasReceipt(value) ? { name: value.filename, mimeType: value.mimeType, url, sizeBytes: value.sizeBytes } : undefined}
      onFile={(file) => void upload(file)}
      // Detaches it from the form only — the uploaded document stays where it is (ReceiptUpload's ×, above).
      onRemove={() => onChange(emptyReceipt)}
      busy={busy}
      disabled={disabled}
      pickerKey={pickerKey}
      removeLabel={t("orders.receiptRemove")}
      openText={t("common.open")}
      openLabel={t("orders.receiptOpen")}
      dropText={t("orders.receiptDropRelease")}
      size={size}
      testId={testId}
    />
  );
}
