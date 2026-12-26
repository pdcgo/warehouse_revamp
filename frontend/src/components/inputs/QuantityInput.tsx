import type { FocusEvent } from "react";
import { Flex, Group, Icon, IconButton, NumberInput } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { Minus, Plus } from "lucide-react";

export const description =
  "The shared whole-number field — a quantity, a count. Chakra's NumberInput for the behaviour (parsing, clamping, keyboard arrows, no scroll-wheel edits) with its cramped default steppers replaced by a − and a + FLANKING the box, which are reachable with a thumb and render the same in every browser. Holds a STRING, like every other field in a form draft, so a cleared box stays empty instead of collapsing to 0 — and an empty box SHOWS its minimum, 0 or 1, in the quiet placeholder ink. In an invalid field the whole control — the box and both buttons — takes the error edge. `boxed` draws it as ONE box instead — the −, the figure and the + inside one edge, the box as wide as they are; `fill` stretches that box across its field, the three together in its middle. Either at `size=\"sm\"` is a size down: the box 36px, a field's height at sm. `typeOver` is for a box that opens at a real figure: entering it selects its minimum, so the first key replaces it.";

export interface QuantityInputProps {
  /** Kept as a STRING while editing: an empty input is not 0, and a form draft holds what was typed. */
  value: string;
  onChange: (value: string) => void;
  min?: number;
  max?: number;
  disabled?: boolean;
  /** The BOX's width — the two buttons sit outside it. Defaults to a table cell's narrow field. */
  width?: string;
  size?: "xs" | "sm" | "md";
  /**
   * Shown while the box is empty — never its value. Defaults to the MINIMUM, `0` or `1` (owner, on Terima,
   * a-quantity-field-shows-its-minimum-until-typed), as a money field shows its 0.
   */
  placeholder?: string;
  "aria-label"?: string;
  /**
   * ACROSS THE FORM — one box the width of its field, the − the figure and the + together in its middle, the figure a
   * size up (owner, on Terima, with a picture, a-count-at-the-door-is-a-box-across-the-form). `width` is not read;
   * `size` only as `"sm"` — the box a size down (36px).
   */
  fill?: boolean;
  /**
   * ONE BOX, AS WIDE AS WHAT IT HOLDS — `fill`'s look without the stretch, for a quantity in a ROW (owner, on Terima's
   * put-away row, a-count-at-the-door-is-a-box-across-the-form). `width` is not read; `size` only as `"sm"` — the box a
   * size down (36px).
   */
  boxed?: boolean;
  /**
   * For a box that OPENS at a real figure (a rack's count at 0): entering it while it still holds its minimum selects that
   * figure, so the first key typed takes its place — 4, never 04 or 40.
   */
  typeOver?: boolean;
  testId?: string;
}

// A QUANTITY, AND NOTHING ELSE (owner: the native control is not good enough).
//
// What `<Input type="number">` was doing wrong, and why this is worth a component:
//
//   • ITS SPINNERS ARE THE BROWSER'S. Two 8px arrows in Chrome, a different pair in Safari, none at
//     all on a phone — on a table row of quantities they were unusable, so every count was typed
//     even when ±1 was the whole edit.
//   • IT CHANGES ON SCROLL. A wheel over a focused number input edits it: on a long order that is a
//     silent change to a line somebody was only scrolling past. Chakra binds the wheel only when
//     asked (`allowMouseWheel`), and this never asks.
//   • IT ACCEPTS "e", "+" AND "-". `type="number"` calls 1e3 a number; a warehouse does not.
//
// ⚠ THE STEPPERS ARE FLANKING BUTTONS, NOT CHAKRA'S DEFAULT PAIR. Its stock control stacks two 15px
// chevrons inside the right edge of the box — the same too-small target the native one had, and the
// reason for the complaint in the first place. A − and a + either side are thumb-sized, obvious, and
// identical on a phone and a desktop; this app is used at a shelf with a scanner in the other hand.
//
// ⚠ THE VALUE STAYS A STRING. Every caller holds a draft of what was typed (`LineDraft.quantity`),
// where "" is a box somebody cleared and 0 is a quantity they chose. Emitting numbers here would
// erase that difference at the one point where it matters.
//
// ⚠ SO THE 0 AN EMPTY BOX SHOWS IS A PLACEHOLDER, NOT A VALUE (a-quantity-field-shows-its-minimum-until-typed). A
// restock's "received" left at a real 0 would read as "nothing came" — every unit missing — and Terima would press on a
// box nobody counted. The grey 0 says what the field holds; the empty value says nobody has answered.
export function QuantityInput({
  value,
  onChange,
  min = 0,
  max,
  disabled,
  width = "12",
  size: sizeProp,
  placeholder,
  fill = false,
  boxed = false,
  typeOver = false,
  testId,
  ...rest
}: QuantityInputProps) {
  const size = sizeProp ?? "xs";
  const { t } = useTranslation();
  const onFocus = typeOver
    ? (e: FocusEvent<HTMLInputElement>) => {
        if (e.currentTarget.value === String(min)) e.currentTarget.select();
      }
    : undefined;

  if (fill || boxed) {
    // A SIZE DOWN WHEN ASKED (owner, on Koreksi Jumlah Terima, 2026-12-16) — the box a field's height at `sm` (36px),
    // its circles 32px, the glyph 12px and the figure 14px; `md` (40px) otherwise.
    const sm = sizeProp === "sm";

    //   Diterima *                                     a put-away row
    //   ┌──────────────────────────────────────────┐   [rack ▾        ] ┌───────────┐ 🗑
    //   │                 −  12  +                 │                    │  −  9  +  │
    //   └──────────────────────────────────────────┘                    └───────────┘
    //   `fill`: the field's width                       `boxed`: as wide as what it holds
    // The box carries the field's edge — hover and focus in the main tone (FIELD_OUTLINE's tokens), red when the field is
    // invalid — and the figure inside it has none of its own.
    return (
      <NumberInput.Root
        value={value}
        min={min}
        max={max}
        disabled={disabled}
        w={fill ? "full" : "auto"}
        flexShrink={0}
        clampValueOnBlur
        allowMouseWheel={false}
        inputMode="numeric"
        onValueChange={(e) => onChange(e.value)}
        data-fill={fill ? "" : undefined}
        data-boxed={boxed && !fill ? "" : undefined}
        data-size={sm ? "sm" : "md"}
        css={{
          "&[data-invalid] [data-qty-box]": { borderColor: "border.error" },
          "&[data-disabled] [data-qty-box]": { bg: "bg.muted", cursor: "not-allowed" },
        }}
      >
        <Flex
          data-qty-box=""
          align="center"
          justify="center"
          // A LITTLE OFF THE FIGURE (owner, 2026-12-16) — the figure's box exactly as wide as its digits (below), the
          // md button's own padding and a 4px gap either side of it, so the three together grow with n. `fill` keeps
          // the field's width (the owner's pick over a box sized to n); `boxed` is the three alone.
          gap="1"
          w={fill ? "full" : "auto"}
          h={sm ? "9" : "10"}
          px="1"
          bg="bg"
          borderWidth="1px"
          borderColor="border"
          rounded="l2"
          _hover={{ borderColor: "border.fieldHover" }}
          _focusWithin={{ borderColor: "brand.focusRing" }}
        >
          <NumberInput.DecrementTrigger asChild>
            {/* md (owner) — the button the box's inside height as a circle, its glyph the put-away row's 14px. */}
            <IconButton
              type="button"
              size={sm ? "sm" : "md"}
              // A ROUND HOVER (owner, 2026-12-16): a 36px circle inside the 40px box.
              boxSize={sm ? "8" : "9"}
              minW={sm ? "8" : "9"}
              rounded="full"
              // NOT STRETCHED: Chakra's NumberInput gives its triggers `flex: 1` (made for its stacked chevrons), which drew each
              // ghost button across half the box and its glyph in the middle of that — far from the figure however tight
              // the figure was.
              flex="none"
              variant="ghost"
              disabled={disabled}
              aria-label={t("quantityInput.decrease")}
              data-testid={testId ? `${testId}-minus` : undefined}
            >
              <Icon as={Minus} boxSize={sm ? "3" : "3.5"} />
            </IconButton>
          </NumberInput.DecrementTrigger>
          <NumberInput.Input
            // Exactly as wide as what it shows, and a hair for the caret — a fixed width left a wide blank either side of a 0.
            style={{ width: `calc(${Math.max((value || placeholder || String(min)).length, 1)}ch + 2px)` }}
            minW="0"
            // ON A PHONE THE − AND + OF A FULL-WIDTH BOX SIT AT ITS TWO ENDS: the figure takes the room between them, in the
            // middle — so the buttons stay under the thumb in one place however long the number grows, and a tap anywhere
            // between them types. From `md` they hug the figure again.
            flex={fill ? { base: "1", md: "0 1 auto" } : undefined}
            h={sm ? "7" : "8"}
            px="0"
            textAlign="center"
            fontSize={sm ? "sm" : "md"}
            fontWeight="bold"
            bg="transparent"
            borderWidth="0"
            _focusVisible={{ borderWidth: "0", outline: "none" }}
            placeholder={placeholder ?? String(min)}
            onFocus={onFocus}
            data-testid={testId}
            aria-label={rest["aria-label"]}
          />
          <NumberInput.IncrementTrigger asChild>
            <IconButton
              type="button"
              size={sm ? "sm" : "md"}
              // A ROUND HOVER (owner, 2026-12-16): a 36px circle inside the 40px box.
              boxSize={sm ? "8" : "9"}
              minW={sm ? "8" : "9"}
              rounded="full"
              // NOT STRETCHED: Chakra's NumberInput gives its triggers `flex: 1` (made for its stacked chevrons), which drew each
              // ghost button across half the box and its glyph in the middle of that — far from the figure however tight
              // the figure was.
              flex="none"
              variant="ghost"
              disabled={disabled}
              aria-label={t("quantityInput.increase")}
              data-testid={testId ? `${testId}-plus` : undefined}
            >
              <Icon as={Plus} boxSize={sm ? "3" : "3.5"} />
            </IconButton>
          </NumberInput.IncrementTrigger>
        </Flex>
      </NumberInput.Root>
    );
  }

  return (
    <NumberInput.Root
      value={value}
      min={min}
      max={max}
      disabled={disabled}
      size={size}
      // Typed past the ceiling it settles back on blur rather than fighting the keystroke — a field
      // that refuses the second digit of "12" while you are typing it is unusable.
      clampValueOnBlur
      // No wheel. See above: this is the bug the native control has.
      allowMouseWheel={false}
      inputMode="numeric"
      onValueChange={(e) => onChange(e.value)}
      // INVALID IS THE WHOLE CONTROL, not the middle of it (owner, on the product form's minimum). A field marks the box
      // red; left alone, the − and + kept their grey edges and the red box read as a second box set inside the first.
      css={{ "&[data-invalid] button": { borderColor: "border.error" } }}
    >
      {/* `attached` joins the three into one control, so it reads as a single field with two ends
          rather than as a button, a box and another button that happen to be adjacent. */}
      <Group attached>
        <NumberInput.DecrementTrigger asChild>
          <IconButton
            type="button"
            size={size}
            variant="outline"
            disabled={disabled}
            aria-label={t("quantityInput.decrease")}
            data-testid={testId ? `${testId}-minus` : undefined}
          >
            <Icon as={Minus} boxSize="3.5" />
          </IconButton>
        </NumberInput.DecrementTrigger>

        {/* Square ends: it is the middle of a joined control, so `Group attached` rounds the
            OUTSIDE of the two buttons and this stays flat on both sides. */}
        <NumberInput.Input
          w={width}
          textAlign="center"
          px="1"
          placeholder={placeholder ?? String(min)}
          onFocus={onFocus}
          data-testid={testId}
          aria-label={rest["aria-label"]}
        />

        <NumberInput.IncrementTrigger asChild>
          <IconButton
            type="button"
            size={size}
            variant="outline"
            disabled={disabled}
            aria-label={t("quantityInput.increase")}
            data-testid={testId ? `${testId}-plus` : undefined}
          >
            <Icon as={Plus} boxSize="3.5" />
          </IconButton>
        </NumberInput.IncrementTrigger>
      </Group>
    </NumberInput.Root>
  );
}
