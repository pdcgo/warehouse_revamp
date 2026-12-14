// San Warehouse Extension's mark: the owner's storefront — a white awning and shop front with a door on a rose rounded
// square. The same geometry as the toolbar icon (frontend/extension/icon-source/icon-toolbar.svg, whose PNGs are
// extension/public/icon-*.png), so the settings page and the side panel carry the icon the person clicked — keep the
// two in sync. Its own colours, not currentColor: it is the extension's icon, drawn the same wherever it sits — also in
// front of each order's mark in OUR system (SystemMark), so it never reads as Shopee's status; there it carries its own
// test id.
export function StorefrontMark({ size = 24, testId = "swx-mark" }: { size?: number; testId?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 96 96"
      aria-hidden="true"
      focusable="false"
      data-testid={testId}
    >
      <rect width="96" height="96" rx="22" fill="#E11D48" />
      <path d="M24 18H72L78 36a10 10 0 0 1-20 0a10 10 0 0 1-20 0a10 10 0 0 1-20 0Z" fill="#FFFFFF" />
      <rect x="24" y="50" width="48" height="28" rx="3" fill="#FFFFFF" />
      <rect x="41" y="60" width="14" height="18" rx="2" fill="#E11D48" />
    </svg>
  );
}
