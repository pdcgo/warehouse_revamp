import { Hourglass } from "lucide-react";
import { useTranslation } from "react-i18next";

import { EmptyHint } from "../../../../components/feedback/EmptyHint";

/**
 * WHAT A TIKTOK SHOP TAB'S PENYELESAIAN SHOWS FOR NOW (the-panel-also-reads-tiktok-shop, its 🔄 *The skeleton first — no
 * TikTok account yet*): that TikTok Shop support is being prepared — and no income is read. The header names the TikTok
 * shop (step 1, #307) and Pesanan shows its orders (step 2, #308 — components/TiktokOrders.tsx); Penyelesaian is step 5,
 * which replaces this.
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
