import { describe, expect, it } from "vitest";

import { AppKind } from "../../gen/warehouse/app/v1/app_pb";
import { Role } from "../../gen/warehouse/role_base/v1/role_pb";
import { mcpUrl } from "../agents/connect";
import { MCP_APP_HREF, MCP_APP_KEY, MCP_GLYPH, connectUrlFor, connectorKeyOf, glyphOf, isConnector } from "./connector";

// THE BUILT-IN CONNECTORS' RULES (the-mcp-is-a-built-in-app): told by the contract's kind, the MCP app found by its key.

describe("the built-in connectors", () => {
  it("a connector is told by its kind — an uploaded app is not one", () => {
    expect(isConnector({ kind: AppKind.CONNECTOR })).toBe(true);
    expect(isConnector({ kind: AppKind.DOWNLOAD })).toBe(false);
    expect(isConnector({ kind: AppKind.UNSPECIFIED })).toBe(false);
  });

  it("the Bot glyph is the MCP app's, by its key — any other app keeps its letter", () => {
    expect(glyphOf({ key: MCP_APP_KEY })).toBe(MCP_GLYPH);
    expect(glyphOf({ key: "" })).toBeUndefined();
    expect(glyphOf({ key: "other" })).toBeUndefined();
    expect(glyphOf(undefined)).toBeUndefined();
    expect(glyphOf(null)).toBeUndefined();
  });

  it("an app page's address holds a connector's key only as a plain lowercase word — an id is not a key", () => {
    expect(MCP_APP_HREF).toBe("/apps/mcp");
    expect(connectorKeyOf("mcp")).toBe("mcp");
    expect(connectorKeyOf("12")).toBeNull();
    expect(connectorKeyOf("mcp2")).toBeNull();
    expect(connectorKeyOf("MCP")).toBeNull();
    expect(connectorKeyOf("")).toBeNull();
    expect(connectorKeyOf(undefined)).toBeNull();
  });

  it("CS and staff see the URL only once the owner's switch is on; the rest always", () => {
    for (const role of [Role.SELLING_CS, Role.WAREHOUSE_STAFF]) {
      expect(connectUrlFor(role, false)).toBeNull();
      expect(connectUrlFor(role, undefined)).toBeNull();
      expect(connectUrlFor(role, true)).toBe(mcpUrl());
    }
    for (const role of [Role.ROOT, Role.ADMINISTRATOR, Role.SELLING_OWNER, Role.SELLING_ADMIN, Role.WAREHOUSE_OWNER, Role.WAREHOUSE_ADMIN]) {
      expect(connectUrlFor(role, false)).toBe(mcpUrl());
    }
  });
});
