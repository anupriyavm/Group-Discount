import { useEffect, useState } from "react";
import { useFetcher, useLoaderData } from "react-router";
import { useAppBridge } from "@shopify/app-bridge-react";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { authenticate } from "../shopify.server";

export const loader = async ({ request }) => {
  const { admin } = await authenticate.admin(request);
  const response = await admin.graphql(`
    query {
      products(first: 50) {
        nodes {
          id
          title
          totalInventory
          priceRange {
            minVariantPrice {
              amount
            }
          }
          featuredMedia {
            preview {
              image {
                url
              }
            }
          }
        }
      }
    }
  `);

  const data = await response.json();

  const response2 = await admin.graphql(`
    query {
      shop {
        metafield(namespace: "custom", key: "group_discount") {
          value
        }
      }
    }
  `);

  const json = await response2.json();

  return {
    products: data?.data?.products?.nodes || [],
    settings: JSON.parse(json.data.shop.metafield.value),
  };
};

export const action = async ({ request }) => {
  const { admin } = await authenticate.admin(request);
  const body = await request.json();

  const shopResponse = await admin.graphql(`
    query {
      shop {
        id
      }
    }
  `);

  const shopData = await shopResponse.json();
  const shopId = shopData.data.shop.id;

  const checkCustomerMetafield = await admin.graphql(`
    query {
      metafieldDefinitions(first: 20, ownerType: CUSTOMER) {
        nodes {
          id
          namespace
          key
        }
      }
    }
  `);

  const customerData = await checkCustomerMetafield.json();

  const existingCustomerMetafield =
    customerData.data.metafieldDefinitions.nodes.find(
      (def) =>
        def.namespace === "custom" && def.key === "customer_group_discount",
    );

  if (!existingCustomerMetafield) {
    await admin.graphql(`
      mutation {
        metafieldDefinitionCreate(
          definition: {
            name: "Customer Group Discount"
            namespace: "custom"
            key: "customer_group_discount"
            type: "single_line_text_field"
            ownerType: CUSTOMER
          }
        ) {
          createdDefinition {
            id
          }
          userErrors {
            field
            message
          }
        }
      }
    `);
  }

  const checkShopMetafield = await admin.graphql(`
    query {
      metafieldDefinitions(first: 20, ownerType: SHOP) {
        nodes {
          id
          namespace
          key
        }
      }
    }
  `);

  const shopMetaData = await checkShopMetafield.json();

  const existingShopMetafield =
    shopMetaData.data.metafieldDefinitions.nodes.find(
      (def) => def.namespace === "custom" && def.key === "group_discount",
    );

  if (!existingShopMetafield) {
    await admin.graphql(`
      mutation {
        metafieldDefinitionCreate(
          definition: {
            name: "Group Discount"
            namespace: "custom"
            key: "group_discount"
            type: "json"
            ownerType: SHOP
          }
        ) {
          createdDefinition {
            id
          }
          userErrors {
            field
            message
          }
        }
      }
    `);
  }

  await admin.graphql(
    `
    mutation SetMetafield($ownerId: ID!, $value: String!) {
      metafieldsSet(
        metafields: [
          {
            ownerId: $ownerId
            namespace: "custom"
            key: "group_discount"
            type: "json"
            value: $value
          }
        ]
      ) {
        metafields {
          id
          key
          value
        }
        userErrors {
          field
          message
        }
      }
    }
    `,
    {
      variables: {
        ownerId: shopId,
        value: JSON.stringify(body),
      },
    },
  );

  return new Response(JSON.stringify({ message: "Success" }), { status: 200 });
};

export default function Index() {
  const fetcher = useFetcher();
  const shopify = useAppBridge();
  const { products, settings } = useLoaderData();
  // const isLoading =
  //   ["loading", "submitting"].includes(fetcher.state) &&
  //   fetcher.formMethod === "POST";

  const defaultGroups = [
    { name: "", discount: 0 },
    { name: "", discount: 0 },
    { name: "", discount: 0 },
    { name: "", discount: 0 },
  ];

  let initialGroups = defaultGroups;

  if (settings && settings.groups && settings.groups.length > 0) {
    initialGroups = settings.groups;
  }

  const [groups, setGroups] = useState(initialGroups);

  const add = () => {
    if (groups.length < 10) {
      const newGroups = [...groups];
      newGroups.push({ name: "", discount: 0 });
      setGroups(newGroups);
    } else {
      shopify.toast.show("Maximum 10 groups allowed");
    }
  };

  const remove = () => {
    if (groups.length > 1) {
      const newGroups = groups.slice(0, groups.length - 1);
      setGroups(newGroups);
    } else {
      shopify.toast.show("At least 1 group is required");
    }
  };

  const groupUI = [];
  for (let i = 0; i < groups.length; i++) {
    const group = groups[i];

    groupUI.push(
      <s-grid
        key={i}
        gridTemplateColumns="2fr 1fr"
        gap="base"
        alignItems="center"
        padding="base"
      >
        <s-grid-item>
          <s-text-field
            size="small"
            value={group.name}
            onInput={(e) => {
              const newGroups = [...groups];
              newGroups[i].name = e.target.value;
              setGroups(newGroups);
            }}
          />
        </s-grid-item>

        <s-grid-item>
          <s-number-field
            size="small"
            min="0"
            max="100"
            value={group.discount}
            onInput={(e) => {
              const newGroups = [...groups];
              newGroups[i].discount = Number(e.target.value);
              setGroups(newGroups);
            }}
          />
        </s-grid-item>
      </s-grid>,
    );
  }

  const [aTab, setaTab] = useState("add");
  const [tempSelected, setTempSelected] = useState([]);
  const [selectedProducts, setSelectedProduct] = useState(() => {
    if (!settings?.productIds?.length) return [];
    return products.filter((product) =>
      settings.productIds.includes(product.id),
    );
  });
  const [searchQuery, setSearchQuery] = useState("");

  const toggleTempProduct = (product) => {
    setTempSelected((prev) =>
      prev.some((p) => p.id === product.id)
        ? prev.filter((p) => p.id !== product.id)
        : [...prev, product],
    );
  };

  const handleSave = () => {
    if (tempSelected.length === 0) return;

    setSelectedProduct((prev) => [
      ...prev,
      ...tempSelected.filter(
        (p) => !prev.some((existing) => existing.id === p.id),
      ),
    ]);

    setTempSelected([]);
    setaTab("added");
  };

  const handleCancel = () => {
    setTempSelected([]);
    setaTab("add");
  };

  const removeProduct = (id) => {
    setSelectedProduct((prev) => prev.filter((product) => product.id !== id));
  };
  const state = {
    groups,
    productIds: selectedProducts.map((product) => product.id),
  };
  const handleSubmit = () => {
    console.log(state);

    fetcher.submit(JSON.stringify(state), {
      method: "post",
      encType: "application/json",
    });

    shopify.toast.show("Saved");
  };

  return (
    <s-page>
      <s-section>
        <s-heading>Group & Discount Configuration</s-heading>
        <s-text>
          Group indicate the label for the cart page discount name you provide
          below
        </s-text>

        <s-grid gridTemplateColumns="2fr 1fr" gap="base" alignItems="center">
          <s-text>Group Name</s-text>
          <s-text>Discount (%)</s-text>
        </s-grid>
        {groupUI}
        <div>
          <s-button onClick={add}>+</s-button>
          <s-button onClick={remove}>-</s-button>
        </div>
        <s-button commandFor="product-modal" variant="primary" padding="base">
          Excluded Products
        </s-button>
        <s-modal id="product-modal" heading="Select Product">
          <s-box padding="base">
            <s-inline gap="small" padding="base">
              <s-button
                variant={aTab === "add" ? "primary" : "secondary"}
                onClick={() => setaTab("add")}
              >
                Add Product
              </s-button>

              <s-button
                variant={aTab === "added" ? "primary" : "secondary"}
                onClick={() => setaTab("added")}
              >
                Added Products ({selectedProducts.length})
              </s-button>
            </s-inline>
            <s-text-field
              placeholder="Search products..."
              value={searchQuery}
              onInput={(e) => setSearchQuery(e.target.value)}
            />

            {aTab === "add" && (
              <s-stack
                direction="block"
                gap="small"
                style={{
                  maxHeight: "300px",
                  overflowY: "auto",
                  marginTop: "12px",
                }}
              >
                {products
                  ?.filter((product) => {
                    const notAlreadyAdded = !selectedProducts.some(
                      (p) => p.id === product.id,
                    );

                    const matchesSearch = product.title
                      .toLowerCase()
                      .includes(searchQuery.toLowerCase());

                    return notAlreadyAdded && matchesSearch;
                  })
                  .map((product) => {
                    const image =
                      product.featuredMedia?.preview?.image?.url ||
                      "https://via.placeholder.com/40";

                    const price = (
                      Number(product.priceRange.minVariantPrice.amount) / 100
                    ).toFixed(2);

                    const isChecked = tempSelected.some(
                      (p) => p.id === product.id,
                    );

                    return (
                      <s-box key={product.id} border="base" padding="small">
                        <s-grid
                          gridTemplateColumns="auto auto 1fr auto"
                          alignItems="center"
                          gap="small"
                        >
                          <s-checkbox
                            checked={isChecked}
                            onChange={() => toggleTempProduct(product)}
                          />

                          <img
                            src={image}
                            width="40"
                            height="40"
                            style={{
                              borderRadius: "6px",
                              objectFit: "cover",
                            }}
                          />

                          <s-stack direction="block" gap="none">
                            <span
                              style={{
                                fontSize: "14px",
                                fontWeight: "500",
                              }}
                            >
                              {product.title}
                            </span>

                            <span
                              style={{
                                fontSize: "11px",
                                color: "gray",
                              }}
                            >
                              {product.totalInventory} available
                            </span>
                          </s-stack>

                          <div
                            style={{
                              fontSize: "14px",
                              fontWeight: "600",
                            }}
                          >
                            ${price}
                          </div>
                        </s-grid>
                      </s-box>
                    );
                  })}
              </s-stack>
            )}

            {aTab === "added" && (
              <s-stack
                direction="block"
                gap="small"
                style={{
                  maxHeight: "300px",
                  overflowY: "auto",
                  marginTop: "12px",
                }}
              >
                {selectedProducts.length === 0 && (
                  <s-box padding="small">No products added.</s-box>
                )}

                {selectedProducts.map((product) => {
                  const image =
                    product.featuredMedia?.preview?.image?.url ||
                    "https://via.placeholder.com/40";

                  const price = (
                    Number(product.priceRange.minVariantPrice.amount) / 100
                  ).toFixed(2);

                  return (
                    <s-box key={product.id} border="base" padding="small">
                      <s-grid
                        gridTemplateColumns="auto 1fr auto auto"
                        alignItems="center"
                        gap="small"
                      >
                        <img
                          src={image}
                          width="40"
                          height="40"
                          style={{
                            borderRadius: "6px",
                            objectFit: "cover",
                          }}
                        />

                        <span style={{ fontSize: "14px" }}>
                          {product.title}
                        </span>

                        <div
                          style={{
                            fontSize: "14px",
                            fontWeight: "600",
                          }}
                        >
                          ${price}
                        </div>

                        <s-button
                          variant="critical"
                          size="small"
                          onClick={() => removeProduct(product.id)}
                        >
                          Remove
                        </s-button>
                      </s-grid>
                    </s-box>
                  );
                })}
              </s-stack>
            )}
          </s-box>

          <s-button slot="secondary-actions" onClick={handleCancel}>
            Cancel
          </s-button>

          <s-button
            slot="primary-action"
            variant="primary"
            onClick={handleSave}
            disabled={tempSelected.length === 0}
          >
            Save
          </s-button>
        </s-modal>
        <div>
          <s-text>Selected products will be excluded from discount</s-text>
        </div>
        <s-button onClick={handleSubmit}>Submit</s-button>
      </s-section>
    </s-page>
  );
}

export const headers = (headersArgs) => {
  return boundary.headers(headersArgs);
};
