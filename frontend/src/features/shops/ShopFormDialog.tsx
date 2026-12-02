import { useState } from "react";
import type { FormEvent } from "react";
import { useTranslation } from "react-i18next";
import {
  Button,
  CloseButton,
  Dialog,
  Field,
  Icon,
  IconButton,
  Input,
  Portal,
  Stack,
  Text,
  Textarea,
} from "@chakra-ui/react";
import { Plus } from "lucide-react";
import { rpcError } from "../../api/clients";
import { Marketplace } from "../../gen/warehouse/marketplace/v1/marketplace_pb";
import type { Shop } from "../../gen/warehouse/selling/v1/selling_pb";
import { useTeam } from "../team/TeamContext";
import { MarketplaceSelect } from "../../components/pickers/MarketplaceSelect";
import { toaster } from "../../components/feedback/Toaster";
import { useSaveShop } from "./queries";
import { shopUrlProblem } from "./storeLink";

// ShopFormDialog creates OR edits a shop in the CURRENT (selling) team. The team is the scope: it
// travels in the message body (the backend's use_scope reads it there, never a header).
//
// Two modes, one form:
//  - create — `shop` undefined; the dialog renders its own "New Shop" trigger.
//  - edit — `shop` set; the dialog is controlled (open/onOpenChange), pre-filled, calls ShopUpdate.
export function ShopFormDialog({
  shop,
  open: openProp,
  onOpenChange,
  compact = false,
  triggerTestId = "open-create-shop",
}: {
  shop?: Shop;
  open?: boolean;
  /** A phone's header: the create trigger is the ＋ alone, named by its label (a-phone-header-action-is-an-icon). */
  compact?: boolean;
  /**
   * The trigger's test id. The page header's button keeps the default; a second trigger on the same screen (the empty
   * list's hint) takes its own, so the header's is the one `open-create-shop` names.
   */
  triggerTestId?: string;
  /**
   * The dialog's open state changed — including its closing itself after a successful save.
   *
   * Lifecycle only. It used to be joined by an `onDone` that existed purely so the caller could
   * refetch (#177); the write invalidates the cache itself now, so both callers are told the dialog
   * is gone and nothing more. That is what clears their `editing` state.
   */
  onOpenChange?: (open: boolean) => void;
}) {
  const { current } = useTeam();
  const { t } = useTranslation();

  const editing = shop !== undefined;
  const isControlled = openProp !== undefined;
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const open = isControlled ? openProp : uncontrolledOpen;

  function setOpen(next: boolean) {
    if (isControlled) {
      onOpenChange?.(next);
    } else {
      setUncontrolledOpen(next);
    }
  }

  const [error, setError] = useState("");

  // The write, and what it invalidates, declared together in queries.ts (#177). `busy` is the
  // mutation's own state: a second flag beside it is a second answer to the same question, free to
  // disagree with the first.
  const save = useSaveShop();
  const busy = save.isPending;

  const [name, setName] = useState(shop?.name ?? "");
  const [shopCode, setShopCode] = useState(shop?.shopCode ?? "");
  const [marketplace, setMarketplace] = useState<Marketplace>(shop?.marketplace ?? Marketplace.UNSPECIFIED);
  const [description, setDescription] = useState(shop?.description ?? "");
  // The storefront's link (a-shop-has-an-optional-url) — optional; checked by the server's rule before it is sent, its
  // problem shown under the field until the field is typed in again.
  const [url, setUrl] = useState(shop?.url ?? "");
  const [urlError, setUrlError] = useState("");

  const canSave = name.trim() !== "" && shopCode.trim() !== "" && marketplace !== Marketplace.UNSPECIFIED;

  function submit(event: FormEvent) {
    event.preventDefault();

    if (!current) {
      return;
    }

    setError("");

    const urlProblem = shopUrlProblem(url);
    if (urlProblem !== null) {
      setUrlError(t(urlProblem === "tooLong" ? "shops.form.urlTooLong" : "shops.form.urlInvalid"));
      return;
    }

    // An edit sends the link only when it changed (absent = leave alone, "" = clear it); a create always sends it.
    const link = url.trim();
    const sendUrl = !editing || link !== (shop?.url ?? "");

    save.mutate(
      {
        teamId: current.teamId,
        shopId: shop?.id,
        name,
        shopCode,
        marketplace,
        description,
        url: sendUrl ? link : undefined,
      },
      {
        onSuccess: () => {
          if (editing) {
            toaster.create({ type: "success", title: t("shops.form.saved") });
          } else {
            toaster.create({ type: "success", title: t("shops.form.created", { name }) });

            // Only the create form empties itself: it is reopened from the same trigger to add a
            // SECOND shop, while the edit form is thrown away and rebuilt from the next row.
            setName("");
            setShopCode("");
            setMarketplace(Marketplace.UNSPECIFIED);
            setDescription("");
            setUrl("");
          }

          // The dialog is gone — in edit mode this reaches onOpenChange, which is what clears the
          // caller's `editing`. It is NOT a refetch signal: the hook already invalidated before this
          // ran.
          setOpen(false);
        },
        onError: (err) => setError(rpcError(err)),
      },
    );
  }

  return (
    <Dialog.Root open={open} onOpenChange={(e) => setOpen(e.open)}>
      {!isControlled && (
        <Dialog.Trigger asChild>
          {/* With its ＋ (an-action-button-carries-its-icon); on a phone the ＋ alone (a-phone-header-action-is-an-icon). */}
          {compact ? (
            <IconButton
              size="sm"
              colorPalette="brand"
              aria-label={t("shops.form.newShop")}
              title={t("shops.form.newShop")}
              flexShrink={0}
              data-testid={triggerTestId}
            >
              <Icon as={Plus} boxSize="4" />
            </IconButton>
          ) : (
            <Button size="xs" colorPalette="brand" flexShrink={0} data-testid={triggerTestId}>
              <Icon as={Plus} boxSize="4" />
              {t("shops.form.newShop")}
            </Button>
          )}
        </Dialog.Trigger>
      )}

      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner>
          <Dialog.Content>
            <form onSubmit={submit}>
              <Dialog.Header>
                <Dialog.Title>{editing ? t("shops.form.editTitle") : t("shops.form.createTitle")}</Dialog.Title>
              </Dialog.Header>

              <Dialog.Body>
                <Stack gap="card">
                  {error && (
                    <Text color="error.fg" data-testid="shop-form-error">
                      {error}
                    </Text>
                  )}

                  <Field.Root required>
                    <Field.Label>{t("shops.form.name")}</Field.Label>
                    <Input
                      value={name}
                      placeholder={t("shops.form.namePlaceholder")}
                      data-testid="shop-name"
                      onChange={(e) => setName(e.target.value)}
                    />
                  </Field.Root>

                  <Field.Root required>
                    <Field.Label>{t("shops.form.shopCode")}</Field.Label>
                    <Input
                      value={shopCode}
                      placeholder={t("shops.form.shopCodePlaceholder")}
                      data-testid="shop-code"
                      onChange={(e) => setShopCode(e.target.value)}
                    />
                    <Field.HelperText>{t("shops.form.shopCodeHelp")}</Field.HelperText>
                  </Field.Root>

                  <Field.Root required>
                    <Field.Label>{t("shops.form.marketplace")}</Field.Label>
                    <MarketplaceSelect value={marketplace} onChange={setMarketplace} />
                  </Field.Root>

                  {/* URL TOKO — the storefront's link, optional, after the marketplace it lives on
                      (a-shop-has-an-optional-url). Its problem shows under it, as a field's error does. */}
                  <Field.Root invalid={urlError !== ""}>
                    <Field.Label>{t("shops.form.url")}</Field.Label>
                    <Input
                      value={url}
                      // Not `type="url"`: the browser's own check would stop the submit before ours could say what
                      // is wrong under the field. The phone still offers its link keyboard.
                      inputMode="url"
                      placeholder={t("shops.form.urlPlaceholder")}
                      data-testid="shop-form-url"
                      onChange={(e) => {
                        setUrl(e.target.value);
                        setUrlError("");
                      }}
                    />
                    {urlError !== "" && <Field.ErrorText data-testid="shop-form-url-error">{urlError}</Field.ErrorText>}
                  </Field.Root>

                  {/* A sentence of text is a Textarea (chakra-first-whenever-it-has-the-component). */}
                  <Field.Root>
                    <Field.Label>{t("shops.form.description")}</Field.Label>
                    <Textarea
                      value={description}
                      rows={3}
                      resize="vertical"
                      placeholder={t("shops.form.descriptionPlaceholder")}
                      data-testid="shop-description"
                      onChange={(e) => setDescription(e.target.value)}
                    />
                  </Field.Root>
                </Stack>
              </Dialog.Body>

              <Dialog.Footer>
                <Dialog.ActionTrigger asChild>
                  <Button variant="outline">{t("shops.form.cancel")}</Button>
                </Dialog.ActionTrigger>

                <Button type="submit" colorPalette="brand" loading={busy} disabled={!canSave} data-testid="submit-shop">
                  {!editing && <Icon as={Plus} boxSize="4" />}
                  {editing ? t("shops.form.save") : t("shops.form.create")}
                </Button>
              </Dialog.Footer>

              <Dialog.CloseTrigger asChild>
                <CloseButton size="sm" />
              </Dialog.CloseTrigger>
            </form>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
}
