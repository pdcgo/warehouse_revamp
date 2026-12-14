import i18next from "i18next";

const MB = 1024 * 1024;

/** A file's size in the app's language — `4,2 MB` / `4.2 MB`, `850 KB` under one MB. */
export function formatFileSize(bytes: number): string {
  const locale = i18next.language || undefined;
  if (bytes < MB) return `${Math.max(1, Math.round(bytes / 1024)).toLocaleString(locale)} KB`;

  return `${(bytes / MB).toLocaleString(locale, { maximumFractionDigits: 1 })} MB`;
}
