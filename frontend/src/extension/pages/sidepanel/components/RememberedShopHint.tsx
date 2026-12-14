import { Field } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";

/** THE DIM LINE UNDER A SHOP PICKER THAT STARTED ON THE REMEMBERED SHOP (pages/sidepanel/shopMemory.ts): "Diingat untuk
 *  {username}" — the Seller Centre shop it is remembered for. Inside the picker's `Field.Root`; each picker its own test
 *  id (`swx-shop-remembered-hint-send` / `-sync`: both tabs stay mounted, so both can be in the page at once). */
export function RememberedShopHint({ username, testId }: { username: string; testId: string }) {
  const { t } = useTranslation();

  return (
    <Field.HelperText data-testid={testId} data-username={username}>
      {t("swx:panel.shopRemembered", { username })}
    </Field.HelperText>
  );
}
