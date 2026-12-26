import { describe, expect, it } from "vitest";
import { isUsername } from "./username";

// a-username-may-hold-an-underscore — the same rule as user.proto's pattern ^[a-z0-9_]+$ (the length, 3–100, is the
// server's; the dialogs send and show its refusal).

describe("isUsername", () => {
  it("takes lowercase letters, digits and _ — a _ may lead, trail or repeat", () => {
    for (const ok of ["root", "ani", "user2024", "john_doe", "_heri", "heri_", "heri__s"]) {
      expect(isUsername(ok), ok).toBe(true);
    }
  });

  it("refuses capitals, dots, dashes, spaces and anything else", () => {
    for (const bad of ["", "John", "John_Doe", "john.doe", "john-doe", "john doe", "john!", "jöhn"]) {
      expect(isUsername(bad), bad).toBe(false);
    }
  });
});
