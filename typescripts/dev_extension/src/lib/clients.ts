import { createClient, type Interceptor } from "@connectrpc/connect";
import { createConnectTransport } from "@connectrpc/connect-web";
import { AuthService, UserService } from "@gen/warehouse/user/v1/user_pb";
import { TeamService } from "@gen/warehouse/team/v1/team_pb";
import { ShopService } from "@gen/warehouse/selling/v1/selling_pb";
import { OrderDraftService } from "@gen/warehouse/selling/v1/order_draft_pb";
import { ShipmentChannelService } from "@gen/warehouse/shipment/v1/shipment_pb";
import { RegionService } from "@gen/warehouse/region/v1/region_pb";

/**
 * One client per service, for ONE server address. Rebuilt when the address changes (Settings) — the transport is bound
 * to a base URL.
 *
 * As in the web app, the only header is the bearer token; the team is a field of each request (`team_id`, the
 * backend's use_scope), passed by every caller.
 */
export function makeClients(apiUrl: string, getToken: () => string | null) {
  const auth: Interceptor = (next) => async (req) => {
    const token = getToken();
    if (token) req.header.set("Authorization", `Bearer ${token}`);
    return next(req);
  };

  const transport = createConnectTransport({ baseUrl: apiUrl, interceptors: [auth] });

  return {
    auth: createClient(AuthService, transport),
    user: createClient(UserService, transport),
    team: createClient(TeamService, transport),
    shop: createClient(ShopService, transport),
    orderDraft: createClient(OrderDraftService, transport),
    shipmentChannel: createClient(ShipmentChannelService, transport),
    region: createClient(RegionService, transport),
  };
}

export type Clients = ReturnType<typeof makeClients>;
