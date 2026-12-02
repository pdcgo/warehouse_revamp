import type { SVGProps } from "react";

// THE WARNING BOX'S TWO SIGNS, FILLED (owner: *"iconnya gelas pecah tidak ada yang lebih bagus? 2 iconnya kalau bisa yang
// fill"*, the-warning-box-prints-at-the-labels-foot) — the warning triangle and the broken glass, the parcel trade's
// "fragile", solid in the box's ink, as on the label the owner sent.
//
// ⚠ NOT LUCIDE, on purpose: lucide draws outlines only, and these are printed on a parcel, not shown in the app's UI — the
// one place the app draws its own signs. Each fills with `currentColor`, so the box's ink (white on black, or black on
// white when inverted) is theirs; what is cut out of them — the "!" and the crack — is the box's ground showing through.

type Props = SVGProps<SVGSVGElement>;

/** A solid warning triangle, rounded at its corners, its "!" cut out. */
export function WarningFilled(props: Props) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden {...props}>
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M10.27 3.02a2 2 0 0 1 3.46 0l8.66 15a2 2 0 0 1-1.73 3H3.34a2 2 0 0 1-1.73-3l8.66-15ZM10.9 8.9a1.1 1.1 0 0 1 2.2 0v5a1.1 1.1 0 0 1-2.2 0v-5Zm1.1 7.25a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6Z"
      />
    </svg>
  );
}

/** A solid wine glass split by a zigzag crack down its bowl — the "fragile" sign. */
export function FragileGlassFilled(props: Props) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden {...props}>
      {/* The bowl, in two pieces either side of the crack. */}
      <path d="M5.6 2h6.3l-1.45 3.2 2.1 2.7-1.5 2.75.45 2.4c-2.75-.25-4.85-2.35-5.55-5.25C5.35 5.6 5.6 2 5.6 2Z" />
      <path d="M12.85 2h5.55s.25 3.6-.35 5.8c-.7 2.9-2.8 5-5.55 5.25l-.45-2.4 1.5-2.75-2.1-2.7L12.85 2Z" />
      {/* The stem and the foot. */}
      <path d="M11.1 13.4h1.8v5.6h-1.8z" />
      <path d="M7.3 19.4h9.4a1.1 1.1 0 0 1 0 2.2H7.3a1.1 1.1 0 0 1 0-2.2Z" />
    </svg>
  );
}
