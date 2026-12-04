import { describe, expect, it } from "vitest";

import { APP_LIMITS, downloadName, iconRefusal } from "./limits";

// THE LIMITS the Apps dialogs hold before a request: the description is a short *what it does*, ≤ 300
// (apps-get-a-detail-page-an-icon-and-a-markdown-guide — it was ≤ 1000); the Cara pakai guide ≤ 5000; an icon ≤ 1 MB.
describe("APP_LIMITS", () => {
  it("holds the description to 300, the guide to 5000 and an icon to 1 MB", () => {
    expect(APP_LIMITS.description).toBe(300);
    expect(APP_LIMITS.usage).toBe(5000);
    expect(APP_LIMITS.iconBytes).toBe(1024 * 1024);
  });
});

// AN ICON is checked BEFORE any upload: a PNG, JPG or WebP, at most 1 MB — the type said first.
describe("iconRefusal", () => {
  const MB = 1024 * 1024;
  it.each([
    ["image/png", MB, null],
    ["image/jpeg", 200 * 1024, null],
    ["image/webp", 1, null],
    ["image/png", MB + 1, "size"],
    ["image/gif", 10, "type"],
    ["image/svg+xml", 10, "type"],
    ["", 10, "type"],
    ["image/gif", 5 * MB, "type"],
  ])("%s of %d bytes → %s", (type, size, want) => {
    expect(iconRefusal({ type, size })).toBe(want);
  });
});

// THE DOWNLOAD NAME the upload dialog and the history say — the same table app_service's downloadName is pinned by
// (app_version_download_url_test.go), so the name on screen is the name the click saves.
describe("downloadName", () => {
  it.each([
    ["San Warehouse Extension", "1.2.0", "build.zip", "San Warehouse Extension-1.2.0.zip"],
    ["Tools: A/B", 'v2 "beta"', "x.ZIP", "Tools- A-B-v2 -beta-.ZIP"],
    ["Backup", "1.0", "dump.tar.gz", "Backup-1.0.tar.gz"],
    ["Readme", "1", "README", "Readme-1"],
    ["Weird", "1", "file.thisisnotanextensionatall", "Weird-1"],
    ["Dots", "1.", "a.apk", "Dots-1.apk"],
    ["Tab\tName", "1", "C:\\fakepath\\setup.exe", "Tab-Name-1.exe"],
  ])("%s + %s + %s → %s", (app, version, filename, want) => {
    expect(downloadName(app, version, filename)).toBe(want);
  });
});
