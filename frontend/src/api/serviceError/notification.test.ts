import type { MessageInitShape } from "@bufbuild/protobuf";
import { Code, ConnectError } from "@connectrpc/connect";
import i18next from "i18next";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { NotificationServiceErrorSchema } from "../../gen/warehouse/notification/v1/notification_error_pb";
import en from "../../i18n/locales/en.json";
import id from "../../i18n/locales/id.json";
import { notificationRefusal } from "./notification";

// EVERY NotificationServiceError CASE IS SAID (each-service-declares-its-refusals-as-one-error-oneof): in English and in
// Indonesian, a sentence — never the raw key, never empty, never the event id or a team id. A case of the proto left out
// of here fails the count below.

type NotificationCase = MessageInitShape<typeof NotificationServiceErrorSchema>["err"];

const CASES: NotificationCase[] = [
  { case: "notificationInvalid", value: { eventId: "restock-created:46", teamId: 9331003n } },
];

const refused = (err: NotificationCase) =>
  new ConnectError("the server's English sentence", Code.InvalidArgument, undefined, [
    { desc: NotificationServiceErrorSchema, value: { err } },
  ]);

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

describe("notificationRefusal", () => {
  it("lists every case of NotificationServiceError", () => {
    const oneof = NotificationServiceErrorSchema.oneofs.find((o) => o.name === "err");
    expect(CASES.map((c) => c?.case).sort()).toEqual(oneof?.fields.map((f) => f.localName).sort());
  });

  for (const lang of ["en", "id"] as const) {
    it.each(CASES.map((c) => [c!.case!, c] as const))(`says %s in ${lang}`, async (name, err) => {
      await i18next.changeLanguage(lang);

      const said = notificationRefusal(refused(err));

      expect(said).toBeTruthy();
      expect(said).not.toContain("serviceError.");
      expect(said).not.toContain("{{");
      expect(said).not.toBe("the server's English sentence");
      expect(said).not.toContain("9331003");
      expect(said).not.toContain("restock-created");
      expect(i18next.exists(`serviceError.notification.${name}`, { lng: lang, fallbackLng: false })).toBe(true);
      // Its own words — this language's entry for THIS case, never another case's (a reader arm on another key).
      expect(said).toBe(i18next.getFixedT(lang)(`serviceError.notification.${name}`));
    });
  }

  it("answers undefined for an error with no NotificationServiceError", () => {
    expect(notificationRefusal(new ConnectError("no detail", Code.InvalidArgument))).toBeUndefined();
  });
});
