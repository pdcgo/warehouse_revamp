import type { Meta, StoryObj } from "@storybook/react-vite";
import { Button, HStack } from "@chakra-ui/react";
import { Code, ConnectError, createClient, createRouterTransport } from "@connectrpc/connect";
import { createConnectTransport } from "@connectrpc/connect-web";
import { expect, screen, waitFor, within } from "storybook/test";

import { rpcError } from "../../api/rpcError";
import { traceInterceptor } from "../../api/trace";
import { OrderService } from "../../gen/warehouse/selling/v1/order_pb";

import { userEvent } from "../../lib/userEventStory";
import { toaster } from "./Toaster";
import { toastSays } from "./toastStory";

const meta = {
  title: "Components/Feedback/Toaster",
  parameters: {
    docs: {
      description: {
        component:
          "The app's ONE toast host, mounted once beside the router in main.tsx. Anything that needs to say something calls the exported `toaster` singleton — there is no per-screen toaster and no provider to thread. Bottom-end, pausing while the page is idle so a message is not spent while nobody is looking. An UNEXPECTED error of a call — the server failed or could not be reached — also shows *Kode: <first 8 of the trace id>* under its message, with a copy button giving the full id; a refusal explained in words shows none (a-trace-runs-from-the-click-to-the-listener).",
      },
    },
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// ⚠ These stories do NOT render <Toaster/> themselves. The preview decorator already mounts exactly
// one, the same way main.tsx does — and that is the point worth documenting: a second host would
// render every toast twice.
export const Kinds: Story = {
  render: () => (
    <HStack gap="3">
      <Button
        size="sm"
        onClick={() => toaster.create({ title: "Order confirmed", type: "success" })}
      >
        Success
      </Button>
      <Button
        size="sm"
        colorPalette="error"
        onClick={() =>
          toaster.create({
            title: "Could not cancel order",
            description: "The order has already shipped.",
            type: "error",
          })
        }
      >
        Error
      </Button>
      <Button size="sm" variant="outline" onClick={() => toaster.create({ title: "Saving…", type: "loading" })}>
        Loading
      </Button>
    </HStack>
  ),
};

export const ShowsAToast: Story = {
  render: () => (
    <Button
      data-testid="fire"
      onClick={() => toaster.create({ title: "Order confirmed", type: "success" })}
    >
      Confirm order
    </Button>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(canvas.getByTestId("fire"));

    // Portalled, so it lands on document.body rather than in the story canvas — and it slides in,
    // so it is briefly present-but-invisible.
    await toastSays("Order confirmed");
  },
};

/** EVERY TOAST CAN BE CLOSED (a-toast-can-be-closed) — its × takes it away at once; a loading one has none. */
export const ClosesOnItsCross: Story = {
  render: () => (
    <HStack gap="3">
      <Button data-testid="fire" onClick={() => toaster.create({ title: "Nothing to do here", type: "info", duration: 60_000 })}>
        Say it
      </Button>
      <Button data-testid="fire-loading" onClick={() => toaster.create({ title: "Saving the file…", type: "loading" })}>
        Load
      </Button>
    </HStack>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const rootOf = (text: string) => screen.getByText(text).closest<HTMLElement>('[data-scope="toast"][data-part="root"]')!;
    const crossOf = (root: HTMLElement) => root.querySelector<HTMLElement>('[data-part="close-trigger"]');
    toaster.remove();

    await userEvent.click(canvas.getByTestId("fire"));
    await toastSays("Nothing to do here");
    await userEvent.click(crossOf(rootOf("Nothing to do here"))!);
    await waitFor(() => expect(screen.queryByText("Nothing to do here")).toBeNull(), { timeout: 5000 });

    await userEvent.click(canvas.getByTestId("fire-loading"));
    await toastSays("Saving the file…");
    await expect(crossOf(rootOf("Saving the file…"))).toBeNull();
    toaster.remove();
  },
};

/** ON A PHONE THE × IS A THUMB'S — 44px, in the toast's right, level with its middle however tall its words make it. */
export const TheCrossOnAPhone: Story = {
  globals: { viewport: { value: "mobile1" } },
  render: () => (
    <Button
      data-testid="fire"
      onClick={() =>
        toaster.create({
          title: "Could not ship the transfer",
          description: "Transfer #602 is no longer waiting to ship, so it cannot be shipped again.",
          type: "error",
          duration: 60_000,
        })
      }
    >
      Say it
    </Button>
  ),
  play: async ({ canvasElement }) => {
    toaster.remove();
    await userEvent.click(within(canvasElement).getByTestId("fire"));
    await toastSays("Could not ship the transfer");

    const root = screen.getByText("Could not ship the transfer").closest<HTMLElement>('[data-scope="toast"][data-part="root"]')!;
    const cross = root.querySelector<HTMLElement>('[data-part="close-trigger"]')!;
    await waitFor(async () => {
      const [box, x] = [root.getBoundingClientRect(), cross.getBoundingClientRect()];
      await expect(Math.round(x.width)).toBeGreaterThanOrEqual(44);
      await expect(Math.round(x.height)).toBeGreaterThanOrEqual(44);
      await expect(Math.abs(x.top + x.height / 2 - (box.top + box.height / 2))).toBeLessThan(2);
      await expect(box.right - x.right).toBeLessThan(16);
    });
    await userEvent.click(cross);
    await waitFor(() => expect(screen.queryByText("Could not ship the transfer")).toBeNull(), { timeout: 5000 });
  },
};

// An error carries a DESCRIPTION as well as a title: "Could not cancel order" alone leaves the
// operator with nothing to do next, and the reason is the actionable half.
export const ErrorCarriesTheReason: Story = {
  render: () => (
    <Button
      data-testid="fire"
      colorPalette="error"
      onClick={() =>
        toaster.create({
          title: "Could not cancel order",
          description: "The order has already shipped.",
          type: "error",
        })
      }
    >
      Cancel order
    </Button>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(canvas.getByTestId("fire"));

    await toastSays("Could not cancel order");
    await toastSays("The order has already shipped.");
  },
};

// ── AN UNEXPECTED ERROR CARRIES ITS CODE (a-trace-runs-from-the-click-to-the-listener) ───────────────────────────────
//
// Each story makes a REAL call through the browser's trace interceptor (api/trace.ts) and says its failure the way every
// screen does — `toaster.create({ title, description: rpcError(err), type: "error" })` — so the code under the message
// is the toast host's doing, not the story's. The fake server notes the trace id its `traceparent` named, and the code
// shown must be that trace's first 8 characters, the copy the whole id.

const TRACEPARENT = /^00-([0-9a-f]{32})-[0-9a-f]{16}-01$/;

/** The trace id the fake server received on the last call. */
let receivedTrace = "";

const noteTrace = (header: string | null) => {
  receivedTrace = TRACEPARENT.exec(header ?? "")?.[1] ?? "";
};

type Answer = "unavailable" | "refused" | "no-answer";

function clientFor(answer: Answer) {
  if (answer === "no-answer") {
    // Nothing answered: `fetch` rejects, as it does when the server is down or the network is gone.
    return createClient(
      OrderService,
      createConnectTransport({
        baseUrl: "http://api.test",
        interceptors: [traceInterceptor],
        fetch: (_input, init) => {
          noteTrace(new Headers(init?.headers).get("traceparent"));

          return Promise.reject(new TypeError("Failed to fetch"));
        },
      }),
    );
  }

  return createClient(
    OrderService,
    createRouterTransport(
      ({ service }) => {
        service(OrderService, {
          orderCreate: (_req, ctx) => {
            noteTrace(ctx.requestHeader.get("traceparent"));

            throw answer === "refused"
              ? new ConnectError("the order has already shipped", Code.FailedPrecondition)
              : new ConnectError("order_service: dial tcp 127.0.0.1:5433: connect: connection refused", Code.Unavailable);
          },
        });
      },
      { transport: { interceptors: [traceInterceptor] } },
    ),
  );
}

function SaveThatFails({ answer, title }: { answer: Answer; title: string }) {
  return (
    <Button
      data-testid="fire"
      colorPalette="error"
      onClick={() => {
        clientFor(answer)
          .orderCreate({ teamId: 1n })
          .catch((err: unknown) => {
            toaster.create({ title, description: rpcError(err), type: "error" });
          });
      }}
    >
      Save
    </Button>
  );
}

/** Clicks Save and waits until the toast titled `title` is on screen, saying `sentence`. */
async function fireAndSee(canvasElement: HTMLElement, title: string, sentence: string) {
  toaster.remove();
  receivedTrace = "";

  await userEvent.click(within(canvasElement).getByTestId("fire"));

  await toastSays(title);
  await toastSays(sentence);
}

/** The code under the message is THIS call's trace: its first 8 characters shown, the whole id copied. */
async function codeIsTheCallsTrace(word: "Code" | "Kode") {
  const code = await screen.findByTestId("toast-trace-code");
  await waitFor(() => expect(code).toBeVisible());

  await expect(receivedTrace).toMatch(/^[0-9a-f]{32}$/);
  await expect(code).toHaveTextContent(new RegExp(`^${word}: ${receivedTrace.slice(0, 8)}$`));

  await userEvent.click(code);
  await waitFor(() => expect((window as unknown as { __copiedText?: string }).__copiedText).toBe(receivedTrace));
}

/** The server could not be reached: the sentence for it, and under it the code of this call's trace. */
export const AnUnexpectedErrorShowsItsCode: Story = {
  render: () => <SaveThatFails answer="unavailable" title="Could not save the order" />,
  play: async ({ canvasElement }) => {
    await fireAndSee(
      canvasElement,
      "Could not save the order",
      "The server cannot be reached right now. Try again in a moment.",
    );

    await codeIsTheCallsTrace("Code");
  },
};

/** No answer at all (the fetch failed) is unexpected too: the code is the trace the call was sent with. */
export const NoAnswerShowsItsCode: Story = {
  render: () => <SaveThatFails answer="no-answer" title="Could not save the order" />,
  play: async ({ canvasElement }) => {
    await fireAndSee(canvasElement, "Could not save the order", "Something went wrong. Try again.");

    await codeIsTheCallsTrace("Code");
  },
};

/** In Bahasa Indonesia the code reads *Kode*. */
export const KodeInIndonesian: Story = {
  globals: { locale: "id" },
  render: () => <SaveThatFails answer="unavailable" title="Gagal menyimpan pesanan" />,
  play: async ({ canvasElement }) => {
    await fireAndSee(
      canvasElement,
      "Gagal menyimpan pesanan",
      "Server tidak dapat dihubungi saat ini. Coba lagi sebentar lagi.",
    );

    await codeIsTheCallsTrace("Kode");
  },
};

/**
 * A REFUSAL EXPLAINED IN WORDS SHOWS NO CODE. The call was traced like every call — the server's span is there — but the
 * person already knows what to do, and a code under it would read as a fault.
 */
export const ARefusalShowsNoCode: Story = {
  render: () => <SaveThatFails answer="refused" title="Could not save the order" />,
  play: async ({ canvasElement }) => {
    await fireAndSee(canvasElement, "Could not save the order", "the order has already shipped");

    await expect(receivedTrace).toMatch(/^[0-9a-f]{32}$/);
    await new Promise((r) => setTimeout(r, 300));
    await expect(screen.queryByTestId("toast-trace-code")).toBeNull();
  },
};

/** On a phone the code sits under the message, inside the screen, and still copies the whole id. */
export const OnAPhone: Story = {
  globals: { locale: "id", viewport: { value: "mobile1" } },
  render: () => <SaveThatFails answer="unavailable" title="Gagal menyimpan pesanan" />,
  play: async ({ canvasElement }) => {
    await fireAndSee(
      canvasElement,
      "Gagal menyimpan pesanan",
      "Server tidak dapat dihubungi saat ini. Coba lagi sebentar lagi.",
    );

    const line = await screen.findByTestId("toast-trace-code-line");
    await waitFor(() => expect(line.getBoundingClientRect().right).toBeLessThanOrEqual(window.innerWidth));
    await codeIsTheCallsTrace("Kode");
  },
};
