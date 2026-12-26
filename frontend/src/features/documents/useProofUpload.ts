import { useCallback, useState } from "react";

import { documentClient, rpcError } from "../../api/clients";
import { DocumentResourceType } from "../../gen/warehouse/document/v1/document_pb";
import { useDocumentUpload } from "./useDocumentUpload";

// One file that has finished uploading and been shared with the counterparty.
export interface UploadedProof {
  id: string;
  filename: string;
  /** What it was stored as — a picture is previewed, a PDF drawn as a document. */
  mimeType: string;
  /** The picked file's size. */
  sizeBytes: number;
}

// ⚠ FOUR CALLS, AND THE SHARE IS ONE OF THEM (a-payment-must-carry-proof).
//
//   RequestUpload → PUT the bytes → ConfirmUpload → ShareDocument
//
// The first three are every document's upload (useDocumentUpload.ts, #244); the share is this hook's own.
//
// The share is the whole reason this is a hook rather than three lines in a dialog. A payment's proof
// is uploaded by the PAYER and has to be read by the CREDITOR, and `GetDownloadUrl` scopes every read
// to the owning team — so without the fourth call the creditor gets NotFound on the one file they are
// being asked to check.
//
// ⚠ THE PAYER GRANTS IT, AS THEMSELVES. That is what keeps document_service from ever asking another
// service for permission, and what keeps its invariant intact: there is no read without a row saying
// you may. The alternative was an internal signing path that let liability_service vouch for the
// reader — one bug in its relation check would leak every private file in the system.
export function useProofUpload(args: { teamId: bigint; shareWithTeamId: bigint }) {
  const { teamId, shareWithTeamId } = args;
  const { upload: uploadDocument } = useDocumentUpload({ teamId, resourceType: DocumentResourceType.PAYMENT_PROOF });

  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");

  const upload = useCallback(
    async (file: File): Promise<UploadedProof | undefined> => {
      setUploading(true);
      setError("");

      try {
        const document = await uploadDocument(file);

        // ⚠ WITHOUT THIS THE CREDITOR CANNOT OPEN IT. It is a separate call rather than a flag on the
        // upload because sharing is an act about a named counterparty, not a property of a file.
        await documentClient.shareDocument({
          teamId,
          documentId: document.id,
          withTeamId: shareWithTeamId,
        });

        return { id: document.id, filename: document.filename, mimeType: document.mimeType, sizeBytes: file.size };
      } catch (err) {
        setError(rpcError(err));

        return undefined;
      } finally {
        setUploading(false);
      }
    },
    [teamId, shareWithTeamId, uploadDocument],
  );

  return { upload, uploading, error, setError };
}
