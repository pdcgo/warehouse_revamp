import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { useDebounced } from "./useDebounced";

// THE WORD A SEARCH BOX HOLDS WHILE IT IS TYPED, AND HANDS ON ONCE TYPING PAUSES (#483 on Discover, made shared by #500,
// the-list-searches-settle-in-their-box-warehouse-first).
//
// A list page used to hold the typed word itself — `useUrlState("q")` — so every key drew the WHOLE page twice (its own
// state, then the address it wrote), every row with it; on a phone that was 0.7–1.8 s a key at 20 rows (#490). Now the
// box holds the word while it is typed, and the page gets it once, 250 ms after the last key (useDebounced) — the same
// pause its read always waited for — and does with it what it always did: the address, back to page one, one read.
//
//   key  key  key  key ─ 250 ms ─▶ onSearch("kopi") ─▶ ?q=kopi, page 1, one read
//   (the box alone)                 (the page)
//
// A word the PAGE sets — Hapus Filter emptying the search, Back to an older address — is shown in the box at once, and
// is not handed back.

/**
 * The word typed, held here, and handed to `onSearch` once typing pauses. `word` is the page's word: the last one handed
 * to it, or one it set itself. Answers what the box shows and the box's own setter.
 */
export function useSettlingWord(word: string, onSearch: (word: string) => void): [string, (next: string) => void] {
  const [typed, setTyped] = useState(word);
  const settled = useDebounced(typed);
  // The word the page holds: the last one handed to it, or the one it set itself.
  const handed = useRef(word);
  // The page's newest handler — its own changes with every render of the page, and a pause must not be cut short by it.
  const latest = useRef(onSearch);
  useLayoutEffect(() => {
    latest.current = onSearch;
  });

  // A word from the page: the box shows it, and has nothing to hand back.
  useEffect(() => {
    if (word === handed.current) return;
    handed.current = word;
    setTyped(word);
  }, [word]);

  // The settled word, once. Only while it is still what the box holds (#487): a pause that ran out just as the page set
  // a word of its own is an old word, and the box already shows the page's.
  useEffect(() => {
    if (settled !== typed || settled === handed.current) return;
    handed.current = settled;
    latest.current(settled);
  }, [settled, typed]);

  return [typed, setTyped];
}
