import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { FilterBar, FilterSearch } from "../../../components/chrome/FilterBar";
import { useDebounced } from "../../../lib/useDebounced";

// THE SEARCH HOLDS WHAT IS TYPED; THE PAGE TAKES THE SETTLED WORD (#483, the owner's OK for this page's search).
//
// The word used to live in the page (its `q` in the URL), so every key drew the whole of Discover again — twice: the
// box's change, then the address it wrote. Measured on a page of 20 cards: ~7,300 components and ~170 ms of rendering
// a key, every card drawn twice; on a slower CPU (3.5×) one to two seconds a key, past the search's own 250 ms pause,
// so every prefix (k, kop, kopi) became a read and a grid of its own.
//
// Now a key draws the box alone. Once typing pauses — the same 250 ms (useDebounced) — the word goes to the page ONCE,
// and the page does with it what it always did with a new search: the address, back to page one, one read.
//
//   key  key  key  key ─ 250 ms ─▶ onSearch("kopi") ─▶ ?q=kopi, page 1, ProductDiscover q="kopi"
//   (the box)                       (the page)
//
// A word the PAGE sets — Hapus Filter emptying the search, Back to an older address — is shown in the box at once, and
// is not handed back.

/** The word typed, held here, and handed to `onSearch` once typing pauses. */
function useSettlingWord(word: string, onSearch: (word: string) => void): [string, (next: string) => void] {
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

  // The settled word, once. Only while it is still what the box holds: a pause that ran out just as the page set a word
  // of its own is an old word, and the box already shows the page's.
  useEffect(() => {
    if (settled !== typed || settled === handed.current) return;
    handed.current = settled;
    latest.current(settled);
  }, [settled, typed]);

  return [typed, setTyped];
}

interface SearchProps {
  /** The page's word — its `q`. */
  word: string;
  /** A new word, settled — the page's new search. */
  onSearch: (word: string) => void;
}

/** The box over the grid on a desktop — beside the count and the sort. */
export function DiscoverSearch({ word, onSearch }: SearchProps) {
  const { t } = useTranslation();
  const [typed, setTyped] = useSettlingWord(word, onSearch);

  return (
    <FilterSearch value={typed} onChange={setTyped} placeholder={t("discover.searchPlaceholder")} testId="discover-search" />
  );
}

/**
 * Below `lg`: the strip — the box in the row, the page's filter groups (`children`) in the sheet behind the Filter button.
 * The strip finds its search by TYPE (FilterBar), so the box is drawn here, as the strip's own child; a key draws the
 * strip and the box, never the groups — their element comes from the page, unchanged between keys.
 */
export function DiscoverSearchBar({
  word,
  onSearch,
  active,
  count,
  onClear,
  children,
}: SearchProps & { active: boolean; count: number; onClear: () => void; children: ReactNode }) {
  const { t } = useTranslation();
  const [typed, setTyped] = useSettlingWord(word, onSearch);

  return (
    <FilterBar testId="discover-filter" sheetBelow="lg" active={active} count={count} onClear={onClear}>
      <FilterSearch value={typed} onChange={setTyped} placeholder={t("discover.searchPlaceholder")} testId="discover-search" />
      {children}
    </FilterBar>
  );
}
