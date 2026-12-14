import { useRef } from "react";
import { Code, ConnectError } from "@connectrpc/connect";

import {
  useAppCreate,
  useAppDelete,
  useAppUpdate,
  useAppVersionCreate,
  useAppVersionDelete,
} from "../../features/apps/queries";
import { useDocumentUpload } from "../../features/documents/useDocumentUpload";
import { ROOT_TEAM_ID } from "../../features/team/TeamContext";
import { DocumentResourceType } from "../../gen/warehouse/document/v1/document_pb";
import type { TeamType } from "../../gen/warehouse/team/v1/team_pb";

// What the Apps page asks of its writer — app_service's writes (features/apps/queries.ts), each returning when the write
// is done. A refusal the person can act on rejects with `AppsRefused`, which the dialog says inside itself (the
// prototype's places); anything else rejects as the server answered it.

/** An app as the Tambah / Ubah form sends it — the name, the description and the guide trimmed. */
export interface AppDraft {
  name: string;
  description: string;
  showTo: TeamType[];
  /** Cara pakai — sent on EVERY save: AppUpdate replaces it whole, so a save that left it out would wipe it. */
  usage: string;
  /**
   * The icon: a picked File (PNG / JPG / WebP ≤ 1 MB — the picker checked it), uploaded on the save; `null` = take the
   * app's icon off; `undefined` = untouched — Ubah keeps it and sends neither.
   */
  icon: File | null | undefined;
}

/** A version as Unggah Versi sends it — the version text trimmed, ONE file. */
export interface VersionDraft {
  version: string;
  note: string;
  file: File;
}

/**
 * The server's refusals a dialog says inside itself: a name another app has, a version the app already has, a file the
 * version refused (AppVersionCreate's INVALID_ARGUMENT — not a confirmed app file of the root team), an icon refused
 * (its upload — RequestUpload's type / size check, ConfirmUpload's sniff of the landed bytes — or the write's
 * INVALID_ARGUMENT: not a confirmed app icon).
 */
export type AppsRefusal = "name-taken" | "version-taken" | "file-refused" | "icon-refused";

export class AppsRefused extends Error {
  readonly reason: AppsRefusal;

  constructor(reason: AppsRefusal, cause?: unknown) {
    super(reason, { cause });
    this.reason = reason;
  }
}

export interface AppsActions {
  createApp: (draft: AppDraft) => Promise<void>;
  updateApp: (appId: bigint, draft: AppDraft) => Promise<void>;
  /** `onProgress` hears the upload's percent, 0–100, while the file goes up. */
  uploadVersion: (appId: bigint, draft: VersionDraft, onProgress: (percent: number) => void) => Promise<void>;
  /** The version AND its file go (the decision: the file is deleted from storage with it). */
  deleteVersion: (versionId: bigint) => Promise<void>;
  /** The app, every version and every file. */
  deleteApp: (appId: bigint) => Promise<void>;
}

/** `err` as the refusal it stands for when the server answered `code`; else `err` itself. */
const refusedAs = (err: unknown, code: Code, reason: AppsRefusal) =>
  err instanceof ConnectError && err.code === code ? new AppsRefused(reason, err) : err;

/** The page's writer: app_service's writes, their refusals turned into the dialogs' words. */
export function useAppsActions(): AppsActions {
  const create = useAppCreate();
  const update = useAppUpdate();
  const remove = useAppDelete();
  const removeVersion = useAppVersionDelete();
  const createVersion = useAppVersionCreate();
  // Unggah Versi's file: an APP_FILE of the ROOT team — the only team document_service takes one from (Root, 50 MiB).
  const { upload } = useDocumentUpload({ teamId: ROOT_TEAM_ID, resourceType: DocumentResourceType.APP_FILE });
  // The form's icon: a PUBLIC APP_ICON of the root team (Root alone; PNG / JPEG / WebP ≤ 1 MiB), uploaded on the SAVE.
  const { upload: uploadIcon } = useDocumentUpload({ teamId: ROOT_TEAM_ID, resourceType: DocumentResourceType.APP_ICON });
  // A refused write keeps its uploaded icon (rpc.md), so the next Simpan of the SAME pick names it again — never a second
  // upload of one file.
  const uploadedIcons = useRef(new WeakMap<File, string>());

  async function iconDocumentOf(file: File): Promise<string> {
    const known = uploadedIcons.current.get(file);
    if (known !== undefined) return known;
    let id: string;
    try {
      id = (await uploadIcon(file)).id;
    } catch (err) {
      throw new AppsRefused("icon-refused", err);
    }
    uploadedIcons.current.set(file, id);

    return id;
  }

  /** A write's refusal as the dialog says it — INVALID_ARGUMENT is the icon's only when one was sent. */
  const refusedWrite = (err: unknown, sentIcon: boolean) => {
    const named = refusedAs(err, Code.AlreadyExists, "name-taken");

    return sentIcon ? refusedAs(named, Code.InvalidArgument, "icon-refused") : named;
  };

  return {
    createApp: async (draft) => {
      const { icon, ...fields } = draft;
      const iconDocumentId = icon ? await iconDocumentOf(icon) : undefined;
      try {
        await create.mutateAsync({ ...fields, iconDocumentId });
      } catch (err) {
        throw refusedWrite(err, iconDocumentId !== undefined);
      }
    },
    updateApp: async (appId, draft) => {
      const { icon, ...fields } = draft;
      // The icon three ways: a pick REPLACES it, `null` TAKES IT OFF, untouched sends NEITHER (the server keeps it).
      const iconChange = icon ? { iconDocumentId: await iconDocumentOf(icon) } : icon === null ? { removeIcon: true } : {};
      try {
        await update.mutateAsync({ appId, ...fields, ...iconChange });
      } catch (err) {
        throw refusedWrite(err, "iconDocumentId" in iconChange);
      }
    },
    uploadVersion: async (appId, draft, onProgress) => {
      // The upload's own refusals (RequestUpload, the PUT, ConfirmUpload) reject as the server said them.
      const document = await upload(draft.file, onProgress);
      try {
        await createVersion.mutateAsync({ appId, version: draft.version, note: draft.note, documentId: document.id });
      } catch (err) {
        throw refusedAs(refusedAs(err, Code.AlreadyExists, "version-taken"), Code.InvalidArgument, "file-refused");
      }
    },
    deleteVersion: async (versionId) => {
      await removeVersion.mutateAsync(versionId);
    },
    deleteApp: async (appId) => {
      await remove.mutateAsync(appId);
    },
  };
}
