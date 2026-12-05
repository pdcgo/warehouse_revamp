import { useCallback, useState } from "react";

import { documentClient } from "../../api/clients";
import type { DocumentResourceType } from "../../gen/warehouse/document/v1/document_pb";

/** One file uploaded and confirmed — the document row a domain write then names. */
export interface UploadedDocument {
  id: string;
  filename: string;
  sizeBytes: bigint;
  /** The type the file was stored as — a receipt keeps it to tell a PDF from a photo. */
  mimeType: string;
  /** Empty for a private document (a receipt, a proof) — those are read through GetDownloadUrl. */
  publicUrl: string;
  /** The compact copy of a public picture, when the server made one — empty otherwise. */
  thumbnailUrl: string;
}

/** What the PUT to storage needs — RequestUpload's answer, and the file. */
export interface PutFileArgs {
  url: string;
  method: string;
  headers: Record<string, string>;
  file: File;
  /** The bytes sent so far, as a percent 0–100 — called while the file goes up. */
  onProgress?: (percent: number) => void;
}

// THE PUT, THROUGH XHR — the one browser call that reports an UPLOAD's progress (`fetch` has no upload progress), so the
// dialog's bar follows the real bytes. A store's refusal (a non-2xx answer) and a dropped connection both reject.
export function putFile(args: PutFileArgs): Promise<void> {
  const { url, method, headers, file, onProgress } = args;

  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(method || "PUT", url);
    // ⚠ THE HEADERS MUST BE ECHOED. The signed URL is signed over them, so a PUT that drops one is rejected by the store
    // rather than by us — and the failure would arrive as an opaque 403.
    for (const [name, value] of Object.entries(headers)) {
      xhr.setRequestHeader(name, value);
    }
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        onProgress?.(Math.min(100, (event.loaded * 100) / event.total));
      }
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve();
      } else {
        reject(new Error(`upload failed with ${xhr.status}`));
      }
    };
    xhr.onerror = () => reject(new Error("upload failed: the connection dropped"));
    xhr.onabort = () => reject(new Error("upload aborted"));
    xhr.send(file);
  });
}

// ONE FILE INTO DOCUMENT STORAGE — THREE CALLS, and the ONE place they are written (#244: every document upload in the
// app goes through here — a receipt or a restock photo, a product image, a profile or team picture, an app's file and
// icon, and a payment's proof, which adds its share after it in useProofUpload.ts):
//
//   RequestUpload → PUT the bytes (XHR, with progress) → ConfirmUpload
//
// The browser uploads straight to storage; document_service signs the PUT and, on the confirm, checks the bytes landed
// and turns the row active. What the file is FOR is the caller's next write, naming the returned document id (an app
// version: AppVersionCreate, docs/services/app_service/rpc.md) or its picture's URL (TeamUpdate, UpdateProfile). A
// refusal from any of the three REJECTS — the caller says it where the person is (a dialog, a toast), so this hook keeps
// no error of its own.
export function useDocumentUpload(args: { teamId: bigint; resourceType: DocumentResourceType }) {
  const { teamId, resourceType } = args;
  const [progress, setProgress] = useState<number | null>(null);

  const upload = useCallback(
    async (file: File, onProgress?: (percent: number) => void): Promise<UploadedDocument> => {
      const report = (percent: number) => {
        setProgress(percent);
        onProgress?.(percent);
      };
      report(0);

      try {
        const requested = await documentClient.requestUpload({
          teamId,
          resourceType,
          contentType: file.type || "application/octet-stream",
          sizeBytes: BigInt(file.size),
          filename: file.name,
        });

        await putFile({ url: requested.uploadUrl, method: requested.method, headers: requested.headers, file, onProgress: report });

        const confirmed = await documentClient.confirmUpload({ uploadToken: requested.uploadToken });
        const document = confirmed.document;
        if (!document) {
          throw new Error("the upload confirmed but returned no document");
        }

        return {
          id: document.id,
          filename: document.filename || file.name,
          sizeBytes: document.sizeBytes,
          mimeType: document.mimeType,
          publicUrl: document.publicUrl,
          thumbnailUrl: document.thumbnailUrl,
        };
      } finally {
        setProgress(null);
      }
    },
    [teamId, resourceType],
  );

  return { upload, progress, uploading: progress !== null };
}
