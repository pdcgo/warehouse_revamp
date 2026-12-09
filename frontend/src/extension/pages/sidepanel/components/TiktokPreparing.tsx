import { Hourglass } from "lucide-react";
import { useTranslation } from "react-i18next";

import { EmptyHint } from "../../../../components/feedback/EmptyHint";

/**
 * WHAT A TIKTOK SHOP TAB SHOWS FOR NOW (the-panel-also-reads-tiktok-shop, its 🔄 *The skeleton first — no TikTok
 * account yet*): on both Pesanan and Penyelesaian, that TikTok Shop support is being prepared — and nothing is read.
 * The steps after the probe (#307 the shop, then the orders, Kirim, the status and Penyelesaian) replace it, part by
 * part.
 */
export function TiktokPreparing({ testId }: { testId: string }) {
  const { t } = useTranslation();

  return (
    <EmptyHint
      icon={Hourglass}
      title={t("swx:panel.tiktok.preparing.title")}
      description={t("swx:panel.tiktok.preparing.description")}
      testId={testId}
    />
  );
}
