// THE SIZE A STORY'S PLAY RUNS AT, WITHOUT SIZING THE REVIEWER'S CANVAS (a-default-story-pins-no-viewport).
//
// The `viewport` global does both: the test run (1200×900 when a story names none) and the canvas in Storybook, which then
// opens at 1440 whatever the window is. A play that reads a wide table needs the first; only a story ABOUT a width wants the
// second.
//
//   globals: testsAt("desktop1440")                        the test runs at 1440, the canvas keeps the reviewer's size
//   globals: { viewport: { value: "desktop1440" } }        both — a story whose claim is that width
const testing = "__vitest_browser__" in globalThis;

export function testsAt(viewport: string): { viewport?: { value: string } } {
  return testing ? { viewport: { value: viewport } } : {};
}
