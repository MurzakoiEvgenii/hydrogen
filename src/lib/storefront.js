require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { createStorefrontApiClient } = require('@shopify/storefront-api-client');

const storeDomain = process.env.SHOPIFY_STORE_DOMAIN;
const accessToken = process.env.SHOPIFY_STOREFRONT_ACCESS_TOKEN?.trim();
const apiVersion = process.env.SHOPIFY_API_VERSION || '2026-04';

const query = fs.readFileSync(
  path.join(__dirname, '../../queries/get-all-products.graphql'),
  'utf8'
);

function getConfig() {
  if (!storeDomain || storeDomain === 'your-store.myshopify.com') {
    throw new Error(
      'Укажи SHOPIFY_STORE_DOMAIN в .env (например fullaccessstore.myshopify.com)'
    );
  }

  return { storeDomain, accessToken, apiVersion, authMode: accessToken ? 'token' : 'tokenless' };
}

function createClient() {
  const { storeDomain, accessToken, apiVersion } = getConfig();

  if (!accessToken) {
    return null;
  }

  return createStorefrontApiClient({
    storeDomain,
    apiVersion,
    publicAccessToken: accessToken,
  });
}

async function requestGraphql(variables) {
  const { storeDomain, apiVersion } = getConfig();
  const client = createClient();

  if (client) {
    return client.request(query, { variables });
  }

  const url = `https://${storeDomain}/api/${apiVersion}/graphql.json`;
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables }),
  });

  const body = await response.json();

  if (!response.ok) {
    throw new Error(body.errors?.[0]?.message || `HTTP ${response.status}`);
  }

  if (body.errors?.length) {
    return { data: body.data, errors: { graphQLErrors: body.errors } };
  }

  return { data: body.data };
}

async function fetchAllProducts() {
  const products = [];
  let hasNextPage = true;
  let after = null;

  while (hasNextPage) {
    const { data, errors } = await requestGraphql({ first: 50, after });

    if (errors) {
      const message = errors.graphQLErrors?.map((e) => e.message).join('\n') || errors.message;
      throw new Error(message || 'GraphQL request failed');
    }

    const connection = data.products;

    for (const edge of connection.edges) {
      const { title, featuredImage, priceRange } = edge.node;
      const price = priceRange.minVariantPrice;

      products.push({
        title,
        price: `${price.amount} ${price.currencyCode}`,
        amount: price.amount,
        currencyCode: price.currencyCode,
        imageUrl: featuredImage?.url ?? null,
        imageAlt: featuredImage?.altText ?? title,
      });
    }

    hasNextPage = connection.pageInfo.hasNextPage;
    after = connection.pageInfo.endCursor;
  }

  return products;
}

module.exports = { fetchAllProducts, getConfig };
