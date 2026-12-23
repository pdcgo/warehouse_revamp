import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Badge, Box, Flex, HStack, Icon, Span, Stack, Text } from "@chakra-ui/react";
import { ImageOff, PackageMinus, PackageX } from "lucide-react";

// HOW A COUNTED LINE SAYS ITS FIGURES AND WHAT WENT WRONG — shared by the warehouse's restock page and its transfer page, so
// the same box reads the same whichever document it came on.

// A PILL, ITS FIGURE IN A CIRCLE AT ITS END — a rack and the units on it, what went wrong and how many, or on a phone a
// count and its figure. A grey pill, or with `tinted` the figure's tone pale; the circle filled in that tone. One size,
// on a table and on a phone's block alike (a-phones-counts-are-pills).
export function CountPill({
  label,
  figure,
  palette,
  tinted = false,
  bold,
  testId,
  labelTestId,
  figureTestId,
}: {
  label: ReactNode;
  /** A count — or the words a correction makes of one, *1 + 2 (koreksi)*. */
  figure: bigint | string;
  palette: "gray" | "success" | "error" | "warning";
  /** The whole pill in the figure's tone, pale — what went wrong is told by its colour. */
  tinted?: boolean;
  /** A rack's code is bold — it is what is painted on the aisle; a count's name is not. */
  bold?: boolean;
  testId: string;
  labelTestId?: string;
  figureTestId: string;
}) {
  return (
    <Badge
      colorPalette={tinted ? palette : "gray"}
      variant="subtle"
      rounded="full"
      gap="1.5"
      ps="2.5"
      pe="0.5"
      fontWeight={bold ? "bold" : "normal"}
      data-testid={testId}
    >
      <Span data-testid={labelTestId}>{label}</Span>
      {/* Not drawn between two flex items, but read: "Rusak 2", never "Rusak2". */}{" "}
      <Badge
        colorPalette={palette}
        variant="solid"
        size="sm"
        rounded="full"
        minW="5"
        justifyContent="center"
        fontWeight="bold"
        data-testid={figureTestId}
      >
        {figure.toString()}
      </Badge>
    </Badge>
  );
}

// ONE PROBLEM OF A LINE, AS A NOTE (a-lines-problems-are-a-note-row-under-it) — the photo on its left, or where the
// document keeps no photos (a transfer) its kind's icon in its tone (a broken box red, a short one amber, as the summary's
// Rusak and Kurang cards draw them) — never both; then the warehouse's note whole (*Tidak ada catatan*, muted, when there is none), and under it what it is and how many —
// *Rusak (2)* red, *Kurang (1)* amber (a-problems-count-is-a-pill) — and what it cost, where the reader may know.
export function ProblemNoteCard({
  kind,
  figure,
  note,
  photo,
  worth,
  phone = false,
  testId,
}: {
  kind: "broken" | "missing";
  figure: bigint | string;
  note: string;
  /** The photo kept of it; null — none was kept, an icon stands in; omitted — this document keeps no photos, no slot. */
  photo?: ReactNode;
  /** What it cost, beside the pill. */
  worth?: ReactNode;
  /** A phone's block: the note a step smaller, under the product's name (a-phones-text-is-a-size-up). */
  phone?: boolean;
  testId: string;
}) {
  const { t } = useTranslation();
  const words = phone ? "xs" : "sm";
  const broken = kind === "broken";

  return (
    <HStack
      align="flex-start"
      gap="3"
      bg="bg.muted"
      rounded="l2"
      px="3"
      py="2"
      flex="1 1 16rem"
      minW="0"
      data-testid={`${testId}-detail`}
    >
      {/* The kind at a glance, before anything is read — on the note's first line; a photo's slot leads instead. */}
      {photo === undefined && (
        <Icon
          as={broken ? PackageX : PackageMinus}
          boxSize="4.5"
          flexShrink={0}
          mt="0.5"
          color={broken ? "error.fg" : "warning.fg"}
          aria-hidden
          data-testid={`${testId}-icon`}
        />
      )}
      {photo !== undefined && (
        <Box flexShrink={0} minW="max-content">
          {photo || (
            <Flex
              boxSize="42px"
              align="center"
              justify="center"
              rounded="md"
              borderWidth="1px"
              bg="bg"
              color="fg.subtle"
              role="img"
              aria-label={t("restock.detail.problemNoPhoto")}
              data-testid={`${testId}-no-photo`}
            >
              <Icon as={ImageOff} boxSize="4" />
            </Flex>
          )}
        </Box>
      )}
      <Stack gap="2" minW="0" flex="1">
        {note ? (
          <Text fontSize={words} whiteSpace="pre-wrap" wordBreak="break-word" data-testid={`${testId}-note`}>
            {note}
          </Text>
        ) : (
          <Text fontSize={words} color="fg.muted" data-testid={`${testId}-no-note`}>
            {t("restock.detail.problemNoNote")}
          </Text>
        )}
        <HStack gap="1.5" wrap="wrap">
          <CountPill
            label={broken ? t("restock.problem.broken") : t("restock.problem.missing")}
            figure={figure}
            palette={broken ? "error" : "warning"}
            tinted
            testId={`${testId}-kind`}
            figureTestId={`${testId}-kind-count`}
          />
          {worth}
        </HStack>
      </Stack>
    </HStack>
  );
}
