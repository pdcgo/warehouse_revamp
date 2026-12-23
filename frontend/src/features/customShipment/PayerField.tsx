import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Field } from "@chakra-ui/react";
import { CircleSlash, Wallet, Warehouse } from "lucide-react";

import { RadioPills } from "../../components/inputs/RadioPills";
import type { CustomShipmentPayer } from "./customShipments";

const HINT: Record<CustomShipmentPayer, string> = {
  NONE: "customShipment.form.noFreightHint",
  WAREHOUSE: "customShipment.form.warehousePaysHint",
  TEAM: "customShipment.form.teamPaysHint",
};

/**
 * PEMBAYARAN ONGKIR — who pays the parcel's courier, as the selling team picks it: on Paket Baru, and on Ubah Ongkir until
 * the handover. What the pick means is said under the pills.
 */
export function PayerField({
  value,
  onChange,
  mark,
  noFreightMark,
  testId,
}: {
  value: CustomShipmentPayer;
  onChange: (payer: CustomShipmentPayer) => void;
  /** The ⚠ of the field itself — a change the screen cannot save yet. */
  mark?: ReactNode;
  /** The ⚠ of *Tanpa ongkir* alone. */
  noFreightMark?: ReactNode;
  testId: string;
}) {
  const { t } = useTranslation();

  return (
    <Field.Root required>
      <Field.Label>
        {t("customShipment.form.payer")}
        <Field.RequiredIndicator />
        {mark}
      </Field.Label>
      <RadioPills
        value={value}
        onChange={onChange}
        ariaLabel={t("customShipment.form.payer")}
        testId={testId}
        options={[
          { value: "NONE", label: t("customShipment.payer.none"), icon: CircleSlash, mark: noFreightMark, testId: `${testId}-none` },
          { value: "WAREHOUSE", label: t("customShipment.payer.warehouse"), icon: Warehouse, testId: `${testId}-warehouse` },
          { value: "TEAM", label: t("customShipment.payer.team"), icon: Wallet, testId: `${testId}-team` },
        ]}
      />
      <Field.HelperText data-testid={`${testId}-hint`}>{t(HINT[value])}</Field.HelperText>
    </Field.Root>
  );
}
