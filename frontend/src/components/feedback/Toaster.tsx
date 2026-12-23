import {
  Box,
  Toaster as ChakraToaster,
  Portal,
  Spinner,
  Stack,
  Toast,
  createToaster,
} from "@chakra-ui/react";
import { useTranslation } from "react-i18next";

import { claimShown, shortCode } from "../../api/trace";
import { CopyText } from "../chrome/CopyText";

export const toaster = createToaster({
  placement: "bottom-end",
  pauseOnPageIdle: true,
});

// AN UNEXPECTED ERROR CARRIES ITS CODE (a-trace-runs-from-the-click-to-the-listener). When a toast is created with the
// sentence `rpcError` just returned for an unexpected error of a traced call (the server failed or could not be
// reached), the toast keeps that call's trace id in its meta, and the host draws *Kode: <first 8>* under the message,
// with a copy button giving the full id. Here, once — not at the 270-odd `toaster.create` sites, which pass
// `rpcError(err)` as they always did. A refusal explained in words, and any toast that is not a call's error, carry none.
// (`update` is not wrapped: no screen updates a toast into an error.)
const plainCreate = toaster.create;

//
// EVERY TOAST CAN BE CLOSED (a-toast-can-be-closed) — an ×, set here once too: a toast lies over the
// screen's lower corner, on a phone over the list's last card, and nobody should wait it out. A call site that names
// `closable` itself keeps its word; a loading toast has no × — it ends when its work does.
toaster.create = (options) => {
  const traceId = claimShown(options.title, options.description);
  const closable = options.closable ?? options.type !== "loading";

  return plainCreate({ ...options, closable, ...(traceId === undefined ? {} : { meta: { ...options.meta, traceId } }) });
};

/** The code under an unexpected error's message: the trace id's first 8 characters; the copy is the whole id. */
function TraceCode({ traceId }: { traceId: string }) {
  const { t } = useTranslation();

  // Not a second Toast.Description: the toast is described by its message, and a part repeated would repeat its id.
  return (
    <Box textStyle="sm" color="fg.muted" data-testid="toast-trace-code-line">
      <CopyText
        value={traceId}
        display={t("serverError.traceCode", { code: shortCode(traceId) })}
        mono
        testId="toast-trace-code"
      />
    </Box>
  );
}

export function Toaster() {
  return (
    <Portal>
      {/* `--phone-foot` — the buttons at the foot of a phone's page (PhoneFoot): a toast stands over them. */}
      <ChakraToaster toaster={toaster} insetInline={{ mdDown: "4" }} mb="var(--phone-foot, 0px)">
        {(toast) => (
          <Toast.Root width={{ md: "sm" }}>
            {toast.type === "loading" ? (
              <Spinner size="sm" color="info.solid" />
            ) : (
              <Toast.Indicator />
            )}
            <Stack gap="1" flex="1" maxWidth="100%">
              {toast.title && <Toast.Title>{toast.title}</Toast.Title>}
              {toast.description && (
                <Toast.Description>{toast.description}</Toast.Description>
              )}
              {typeof toast.meta?.traceId === "string" && <TraceCode traceId={toast.meta.traceId} />}
            </Stack>
            {/* ON A PHONE the × is a thumb's size, in the middle of the toast's right side — the corner's small one is a
                pointer's. The negative margins keep its 44px from making a one-line toast taller. */}
            {toast.closable && (
              <Toast.CloseTrigger
                position={{ mdDown: "static" }}
                alignSelf={{ mdDown: "center" }}
                flexShrink="0"
                boxSize={{ mdDown: "11" }}
                my={{ mdDown: "-3" }}
                me={{ mdDown: "-4" }}
                fontSize={{ mdDown: "2xl" }}
              />
            )}
          </Toast.Root>
        )}
      </ChakraToaster>
    </Portal>
  );
}
