import type { MessageInitShape } from "@bufbuild/protobuf";
import { Code, ConnectError } from "@connectrpc/connect";
import i18next from "i18next";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { DocumentServiceErrorSchema } from "../../gen/warehouse/document/v1/document_error_pb";
import { DocumentResourceType } from "../../gen/warehouse/document/v1/document_pb";
import en from "../../i18n/locales/en.json";
import id from "../../i18n/locales/id.json";
import { documentRefusal } from "./document";

// EVERY DocumentServiceError CASE IS SAID (each-service-declares-its-refusals-as-one-error-oneof): in English and in
// Indonesian, a sentence — never the raw key, never empty, its fields filled. A case of the proto left out of here fails
// the count below.

type DocumentCase = MessageInitShape<typeof DocumentServiceErrorSchema>["err"];

const MiB = 1024n * 1024n;

const CASES: DocumentCase[] = [
  { case: "documentNotFound", value: {} },
  { case: "shareWithSelf", value: {} },
  { case: "resourceTypeUnknown", value: { resourceType: 99 as DocumentResourceType } },
  { case: "orderLabelsNotUploaded", value: {} },
  { case: "appIconWrongType", value: {} },
  { case: "fileTooLarge", value: { sizeBytes: 20n * MiB, maxBytes: 15n * MiB, resourceType: DocumentResourceType.ORDER_RECEIPT } },
  { case: "uploadTokenMalformed", value: {} },
  { case: "uploadTokenInvalid", value: {} },
  { case: "uploadTokenExpired", value: {} },
  { case: "noPendingUpload", value: {} },
  { case: "fileNotUploaded", value: {} },
  { case: "uploadedFileTooLarge", value: { maxBytes: MiB, resourceType: DocumentResourceType.APP_ICON } },
  { case: "appIconNotFound", value: {} },
  { case: "notAnAppIcon", value: {} },
];

/** The values each sentence is said with — a size in MB, as the reader writes it in both languages. */
const VARS: Partial<Record<string, Record<string, string>>> = {
  fileTooLarge: { size: "20 MB", limit: "15 MB" },
  uploadedFileTooLarge: { limit: "1 MB" },
};

const SENTENCE = "the server's sentence";

const refused = (err: DocumentCase) =>
  new ConnectError(SENTENCE, Code.InvalidArgument, undefined, [{ desc: DocumentServiceErrorSchema, value: { err } }]);

beforeAll(async () => {
  await i18next.init({
    resources: { en: { translation: en }, id: { translation: id } },
    lng: "en",
    fallbackLng: false,
    interpolation: { escapeValue: false },
  });
});

afterAll(async () => {
  await i18next.changeLanguage("en");
});

describe("documentRefusal", () => {
  it("lists every case of DocumentServiceError", () => {
    const oneof = DocumentServiceErrorSchema.oneofs.find((o) => o.name === "err");
    expect(CASES.map((c) => c?.case).sort()).toEqual(oneof?.fields.map((f) => f.localName).sort());
  });

  for (const lang of ["en", "id"] as const) {
    it.each(CASES.map((c) => [c!.case!, c] as const))(`says %s in ${lang}`, async (name, err) => {
      await i18next.changeLanguage(lang);

      const said = documentRefusal(refused(err));

      expect(said).toBeTruthy();
      expect(said).not.toContain("serviceError.");
      expect(said).not.toContain("{{");
      expect(said).not.toBe(SENTENCE);
      expect(i18next.exists(`serviceError.document.${name}`, { lng: lang, fallbackLng: false })).toBe(true);
      // Its own words — this language's entry for THIS case, never another case's (a reader arm on another key).
      expect(said).toBe(i18next.getFixedT(lang)(`serviceError.document.${name}`, VARS[name] ?? {}));
    });
  }

  it("says a size in MB, never in bytes", async () => {
    await i18next.changeLanguage("en");

    expect(documentRefusal(refused(CASES[5]))).toBe("This file is 20 MB — the most for this kind of file is 15 MB.");
    expect(documentRefusal(refused(CASES[11]))).toBe("The uploaded file is larger than the 1 MB allowed for this kind of file.");
  });

  it("answers undefined for an error with no DocumentServiceError", () => {
    expect(documentRefusal(new ConnectError(SENTENCE, Code.NotFound))).toBeUndefined();
  });
});
