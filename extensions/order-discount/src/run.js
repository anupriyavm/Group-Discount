// @ts-check
import { DiscountApplicationStrategy } from "../generated/api";

/**
 * @typedef {import("../generated/api").RunInput} RunInput
 * @typedef {import("../generated/api").FunctionRunResult} FunctionRunResult
 */

/**
 * @type {FunctionRunResult}
 */
const EMPTY_DISCOUNT = {
  discountApplicationStrategy: DiscountApplicationStrategy.First,
  discounts: [],
};

/**
 * @param {RunInput} input
 * @returns {FunctionRunResult}
 */
export function run(input) {
  const metafieldValue = input.shop?.metafield?.value ?? "{}";
  const final = JSON.parse(metafieldValue);
  console.error("----------metafield-------", metafieldValue);

  const customerValue = input.cart?.buyerIdentity?.customer?.metafield?.value;

  const lines = input.cart?.lines || [];
  let findis = 0;
  const excludedVariantIds = [];
  for (const j of final.groups || []) {
    if (
      j.name.toLowerCase().replace(/\s+/g, "").trim() ==
      customerValue.toLowerCase().replace(/\s+/g, "").trim()
    ) {
      findis = j.discount;
      break;
    }
  }
  if (!findis || findis <= 0) {
    return EMPTY_DISCOUNT;
  }
  for (const i of lines) {
    if (i.merchandise.__typename === "ProductVariant") {
      const productId = i.merchandise.product.id;
      for (const k of final.productIds) {
        if (k == productId) {
          excludedVariantIds.push(i.merchandise.id);
        }
      }
    }
  }
  console.error("excluded products", excludedVariantIds);
  console.error("discount", findis);

  return {
    discountApplicationStrategy: DiscountApplicationStrategy.First,
    discounts: [
      {
        value: {
          percentage: {
            value: Number(findis),
          },
        },
        targets: [
          {
            orderSubtotal: {
              excludedVariantIds,
            },
          },
        ],
        message: `${findis}% off your order!`,
      },
    ],
  };
}

// mutation {
//   discountAutomaticAppCreate(
//     automaticAppDiscount: {
//       title: "Customer Group Automatic Discount"
//       functionHandle: "order-discount"
//       startsAt: "2026-01-01T00:00:00Z"
//       discountClasses: [ORDER]
//       combinesWith: {
//         orderDiscounts: true
//         productDiscounts: true
//         shippingDiscounts: true
//       }
//     }
//   ) {
//     automaticAppDiscount {
//       discountId
//       title
//       status
//     }
//     userErrors {
//       field
//       message
//     }
//   }
// }
