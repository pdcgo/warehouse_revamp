import type { Meta, StoryObj } from "@storybook/react-vite";
import { Code, ConnectError } from "@connectrpc/connect";
import { Table } from "@chakra-ui/react";
import { expect, within } from "storybook/test";

import { rpcError } from "../rpcError";
import { appRefusal, teamRefusal, userRefusal } from "../../../.storybook/refusalStub";
import { TeamServiceErrorSchema } from "../../gen/warehouse/team/v1/team_error_pb";
import { UserServiceErrorSchema } from "../../gen/warehouse/user/v1/user_error_pb";

// WHAT user_service, team_service AND app_service's TYPED REFUSALS READ (each-service-declares-its-refusals-as-one-error-oneof)
// — rpcError asks api/serviceError/{user,team,app}.ts, and the case is said from serviceError.<service>.<case>, never the
// server's English. A team create whose Owner user_service refused carries BOTH wrappers: team's owner_refused says the
// user case as its reason (or user_service's own sentence when that refusal was not typed).

// user_service's typed refusal of a suspended newcomer, passed on inside team_service's owner_refused.
function ownerRefusedTyped(): ConnectError {
  return new ConnectError(
    "the team was not created — its Owner was refused: a suspended user cannot be added to a team (a-suspended-user-is-never-picked)",
    Code.FailedPrecondition,
    undefined,
    [
      {
        desc: TeamServiceErrorSchema,
        value: { err: { case: "ownerRefused", value: { reason: "a suspended user cannot be added to a team (a-suspended-user-is-never-picked)" } } },
      },
      { desc: UserServiceErrorSchema, value: { err: { case: "suspendedNotAdded", value: {} } } },
    ],
  );
}

const CASES: { id: string; err: unknown }[] = [
  {
    id: "user-phone-taken",
    err: userRefusal(
      "that phone number is already another account's — add that person instead (a-phone-or-email-belongs-to-one-account)",
      Code.AlreadyExists,
      { case: "phoneTaken", value: {} },
    ),
  },
  {
    id: "user-erased-username",
    err: userRefusal("another account already holds the username erased57 — rename it, then erase again", Code.AlreadyExists, {
      case: "erasedUsernameTaken",
      value: { username: "erased57" },
    }),
  },
  {
    id: "team-code-taken",
    err: teamRefusal("team_code already exists — SL-01 is Toko Melati's code", Code.AlreadyExists, {
      case: "codeTaken",
      value: { teamCode: "SL-01", teamName: "Toko Melati", former: false },
    }),
  },
  {
    id: "team-code-former",
    err: teamRefusal("team_code already exists — KNG was Toko Lama's code, and a team code once used is never given to another team", Code.AlreadyExists, {
      case: "codeTaken",
      value: { teamCode: "KNG", teamName: "Toko Lama", former: true },
    }),
  },
  {
    id: "team-product-clash",
    err: teamRefusal("a product of the team would take a code another product already carries — …", Code.AlreadyExists, {
      case: "productCodeClash",
      value: { productCode: "SL-03-1", newCode: "AB-C-1" },
    }),
  },
  { id: "team-owner-refused-typed", err: ownerRefusedTyped() },
  {
    id: "team-owner-refused-untyped",
    err: teamRefusal("the team was not created — its Owner was refused: only a role below your own (change-role-only-below-your-own)", Code.PermissionDenied, {
      case: "ownerRefused",
      value: { reason: "only a role below your own (change-role-only-below-your-own)" },
    }),
  },
  {
    id: "app-connector-kept",
    err: appRefusal("a built-in app is never deleted", Code.FailedPrecondition, { case: "connectorKept", value: {} }),
  },
  // Not typed by decision: sign-in's Unauthenticated sentence, as written.
  { id: "sign-in", err: new ConnectError("invalid username or password", Code.Unauthenticated) },
];

function Cases() {
  return (
    <Table.Root size="sm" data-testid="service-error-cases">
      <Table.Header>
        <Table.Row>
          <Table.ColumnHeader>The error</Table.ColumnHeader>
          <Table.ColumnHeader>What the person reads</Table.ColumnHeader>
        </Table.Row>
      </Table.Header>
      <Table.Body>
        {CASES.map(({ id, err }) => (
          <Table.Row key={id}>
            <Table.Cell color="fg.muted">{err instanceof Error ? err.message : String(err)}</Table.Cell>
            <Table.Cell data-testid={`service-error-${id}`}>{rpcError(err)}</Table.Cell>
          </Table.Row>
        ))}
      </Table.Body>
    </Table.Root>
  );
}

const meta = {
  title: "Api/serviceError — user, team, app",
  component: Cases,
  parameters: { layout: "padded" },
} satisfies Meta<typeof Cases>;

export default meta;
type Story = StoryObj<typeof meta>;

export const EveryReader: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const said = (id: string) => canvas.getByTestId(`service-error-${id}`);

    await expect(said("user-phone-taken")).toHaveTextContent(/^This phone number is already another account's — add that person instead\.$/);
    await expect(said("user-erased-username")).toHaveTextContent(
      /^Another account already holds the username erased57 — rename it, then erase again\.$/,
    );

    // The team code's refusal reads as Settings' Kode tim says it.
    await expect(said("team-code-taken")).toHaveTextContent(/^SL-01 already exists — Toko Melati uses it\.$/);
    await expect(said("team-code-former")).toHaveTextContent(/^KNG already exists — another team used it before/);
    await expect(said("team-product-clash")).toHaveTextContent(
      /^SL-03-1 would become AB-C-1, which another product already carries — change that product's code first\.$/,
    );

    // The Owner refused: user_service's case as the reason; its own sentence when that refusal was not typed.
    await expect(said("team-owner-refused-typed")).toHaveTextContent(
      /^The team was not created — its Owner was refused: A suspended account cannot be added to a team\.$/,
    );
    await expect(said("team-owner-refused-untyped")).toHaveTextContent(
      /^The team was not created — its Owner was refused: only a role below your own \(change-role-only-below-your-own\)$/,
    );

    await expect(said("app-connector-kept")).toHaveTextContent(/^A built-in app is never deleted\.$/);
    await expect(said("sign-in")).toHaveTextContent(/^invalid username or password$/);
  },
};
