import { Code, ConnectError } from "@connectrpc/connect";
import type { MessageInitShape } from "@bufbuild/protobuf";

import { AppServiceErrorSchema } from "../src/gen/warehouse/app/v1/app_error_pb";
import { CategoryServiceErrorSchema } from "../src/gen/warehouse/category/v1/category_error_pb";
import { ProductServiceErrorSchema } from "../src/gen/warehouse/product/v1/product_error_pb";
import { SellingServiceErrorSchema } from "../src/gen/warehouse/selling/v1/selling_error_pb";
import { TeamServiceErrorSchema } from "../src/gen/warehouse/team/v1/team_error_pb";
import { UserServiceErrorSchema } from "../src/gen/warehouse/user/v1/user_error_pb";

// A STUB REFUSES AS ITS SERVICE DOES (each-service-declares-its-refusals-as-one-error-oneof): the server's code and English
// sentence, and its `<Service>Error` as the error's detail — so a story reads what rpcError says on the live screen (the
// case, in id / en), and a screen that acts on a case (the product form's deleted category) sees the same detail.

type ProductCase = MessageInitShape<typeof ProductServiceErrorSchema>["err"];
type CategoryCase = MessageInitShape<typeof CategoryServiceErrorSchema>["err"];
type SellingCase = MessageInitShape<typeof SellingServiceErrorSchema>["err"];

/** product_service's refusal: `sentence` and `code` as the server sends them, `err` its ProductServiceError case. */
export function productRefusal(sentence: string, code: Code, err: ProductCase): ConnectError {
  return new ConnectError(sentence, code, undefined, [{ desc: ProductServiceErrorSchema, value: { err } }]);
}

/** CategoryService's refusal: `sentence` and `code` as the server sends them, `err` its CategoryServiceError case. */
export function categoryRefusal(sentence: string, code: Code, err: CategoryCase): ConnectError {
  return new ConnectError(sentence, code, undefined, [{ desc: CategoryServiceErrorSchema, value: { err } }]);
}

type UserCase = MessageInitShape<typeof UserServiceErrorSchema>["err"];
type TeamCase = MessageInitShape<typeof TeamServiceErrorSchema>["err"];
type AppCase = MessageInitShape<typeof AppServiceErrorSchema>["err"];

/** user_service's refusal (UserService, AgentService): `sentence` and `code` as the server sends them, `err` its case. */
export function userRefusal(sentence: string, code: Code, err: UserCase): ConnectError {
  return new ConnectError(sentence, code, undefined, [{ desc: UserServiceErrorSchema, value: { err } }]);
}

/** team_service's refusal: `sentence` and `code` as the server sends them, `err` its TeamServiceError case. */
export function teamRefusal(sentence: string, code: Code, err: TeamCase): ConnectError {
  return new ConnectError(sentence, code, undefined, [{ desc: TeamServiceErrorSchema, value: { err } }]);
}

/** app_service's refusal: `sentence` and `code` as the server sends them, `err` its AppServiceError case. */
export function appRefusal(sentence: string, code: Code, err: AppCase): ConnectError {
  return new ConnectError(sentence, code, undefined, [{ desc: AppServiceErrorSchema, value: { err } }]);
}

/** selling_service's refusal: `sentence` and `code` as the server sends them, `err` its SellingServiceError case. */
export function sellingRefusal(sentence: string, code: Code, err: SellingCase): ConnectError {
  return new ConnectError(sentence, code, undefined, [{ desc: SellingServiceErrorSchema, value: { err } }]);
}
