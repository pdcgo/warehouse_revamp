import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { FilterBar, SettledSearch } from "../../../components/chrome/FilterBar";

// THE SEARCH HOLDS WHAT IS TYPED; THE PAGE TAKES THE SETTLED WORD (#483, the owner's OK for this page's search).
//
// The word used to live in the page (its `q` in the URL), so every key drew the whole of Discover again — twice: the
// box's change, then the address it wrote. Measured on a page of 20 cards: ~7,300 components and ~170 ms of rendering
// a key, every card drawn twice; on a slower CPU (3.5×) one to two seconds a key, past the search's own 250 ms pause,
// so every prefix (k, kop, kopi) became a read and a grid of its own.
//
// Now a key draws the box alone. Once typing pauses — the same 250 ms — the word goes to the page ONCE, and the page
// does with it what it always did with a new search: the address, back to page one, one read. Since #500 the box is
// the list pages' shared one, `SettledSearch` (components/chrome/FilterBar.tsx; the word's own rules in
// lib/useSettlingWord.ts).
//
//   key  key  key  key ─ 250 ms ─▶ onSearch("kopi") ─▶ ?q=kopi, page 1, ProductDiscover q="kopi"
//   (the box)                       (the page)
//
// A word the PAGE sets — Hapus Filter emptying the search, Back to an older address — is shown in the box at once, and
// is not handed back.

interface SearchProps {
  /** The page's word — its `q`. */
  word: string;
  /** A new word, settled — the page's new search. */
  onSearch: (word: string) => void;
}

/** The box over the grid on a desktop — beside the count and the sort. */
export function DiscoverSearch({ word, onSearch }: SearchProps) {
  const { t } = useTranslation();

  return <SettledSearch word={word} onSearch={onSearch} placeholder={t("discover.searchPlaceholder")} testId="discover-search" />;
}

/**
 * Below `lg`: the strip — the box in the row, the page's filter groups (`children`) in the sheet behind the Filter button.
 * The strip finds its search by TYPE (FilterBar), SettledSearch as FilterSearch; a key draws the box alone, never the
 * strip or the groups — their element comes from the page, unchanged between keys.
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

  return (
    <FilterBar testId="discover-filter" sheetBelow="lg" active={active} count={count} onClear={onClear}>
      <SettledSearch word={word} onSearch={onSearch} placeholder={t("discover.searchPlaceholder")} testId="discover-search" />
      {children}
    </FilterBar>
  );
}
