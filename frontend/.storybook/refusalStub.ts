import { Code, ConnectError } from "@connectrpc/connect";
import type { MessageInitShape } from "@bufbuild/protobuf";

import { CategoryServiceErrorSchema } from "../src/gen/warehouse/category/v1/category_error_pb";
import { ProductServiceErrorSchema } from "../src/gen/warehouse/product/v1/product_error_pb";

// A STUB REFUSES AS ITS SERVICE DOES (each-service-declares-its-refusals-as-one-error-oneof): the server's code and English
// sentence, and its `<Service>Error` as the error's detail — so a story reads what rpcError says on the live screen (the
// case, in id / en), and a screen that acts on a case (the product form's deleted category) sees the same detail.

type ProductCase = MessageInitShape<typeof ProductServiceErrorSchema>["err"];
type CategoryCase = MessageInitShape<typeof CategoryServiceErrorSchema>["err"];

/** product_service's refusal: `sentence` and `code` as the server sends them, `err` its ProductServiceError case. */
export function productRefusal(sentence: string, code: Code, err: ProductCase): ConnectError {
  return new ConnectError(sentence, code, undefined, [{ desc: ProductServiceErrorSchema, value: { err } }]);
}

/** CategoryService's refusal: `sentence` and `code` as the server sends them, `err` its CategoryServiceError case. */
export function categoryRefusal(sentence: string, code: Code, err: CategoryCase): ConnectError {
  return new ConnectError(sentence, code, undefined, [{ desc: CategoryServiceErrorSchema, value: { err } }]);
}
