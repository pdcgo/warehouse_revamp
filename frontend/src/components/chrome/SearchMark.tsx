import { Highlight } from "@chakra-ui/react";

// THE SEARCHED PIECE, MARKED YELLOW — every place the list's search term sits in a value, case-blind: the same
// contains-match the server narrowed the list by, so a row says WHY it is there. With no term the text is drawn as it is.
//
// A marker pen, not a status: Chakra's own yellow, never the warning tone.
export const description =
  "A value on a list's row with the searched piece marked yellow — every place the term sits in it, case-blind, as the server matched it. With no term it is the text alone.";

export function SearchMark({ text, term }: { text: string; term?: string }) {
  const word = term?.trim() ?? "";

  if (word === "" || text === "") return <>{text}</>;

  return (
    <Highlight
      query={word}
      ignoreCase
      matchAll
      // Bright in the dark too, its letters dark on it: Chakra's dark yellow is a brown, and reads as a warning badge.
      styles={{ bg: { base: "yellow.200", _dark: "yellow.300" }, color: { base: "inherit", _dark: "yellow.950" }, rounded: "xs" }}
    >
      {text}
    </Highlight>
  );
}
