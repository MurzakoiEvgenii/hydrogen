const PRODUCTS_QUERY = `
  query GetProducts($first: Int!, $after: String, $sortKey: ProductSortKeys, $reverse: Boolean) {
    products(first: $first, after: $after, sortKey: $sortKey, reverse: $reverse) {
      pageInfo {
        hasNextPage
        endCursor
      }
      edges {
        node {
          title
          handle
          featuredImage {
            url
            altText
          }
          priceRange {
            minVariantPrice {
              amount
              currencyCode
            }
          }
        }
      }
    }
  }
`;

const SORT_VARIANTS = [
  { sortKey: 'BEST_SELLING', reverse: false, label: 'Best selling' },
  { sortKey: 'CREATED_AT', reverse: true, label: 'Newest' },
  { sortKey: 'CREATED_AT', reverse: false, label: 'Oldest' },
  { sortKey: 'PRICE', reverse: false, label: 'Price: low to high' },
  { sortKey: 'PRICE', reverse: true, label: 'Price: high to low' },
  { sortKey: 'TITLE', reverse: false, label: 'Title A–Z' },
  { sortKey: 'TITLE', reverse: true, label: 'Title Z–A' },
  { sortKey: 'UPDATED_AT', reverse: true, label: 'Recently updated' },
];

class StorefrontProductsSection {
  #root;
  #config;
  #statusEl;
  #metaEl;
  #gridEl;
  #refreshButton;
  #loadMoreButton;
  #sortIndex = 0;
  #endCursor = null;
  #hasNextPage = false;
  #loadedProducts = [];
  #isLoading = false;

  constructor(root) {
    this.#root = root;
    this.#config = this.#readConfig();
    this.#statusEl = root.querySelector('[data-storefront-products-status]');
    this.#metaEl = root.querySelector('[data-storefront-products-meta]');
    this.#gridEl = root.querySelector('[data-storefront-products-grid]');
    this.#refreshButton = root.querySelector('[data-storefront-products-refresh]');
    this.#loadMoreButton = root.querySelector('[data-storefront-products-load-more]');

    this.#refreshButton?.addEventListener('click', () => this.#handleRefresh());
    this.#loadMoreButton?.addEventListener('click', () => this.#handleLoadMore());
    this.#loadInitial({ advanceSort: false });
  }

  #readConfig() {
    const script = this.#root.querySelector('[data-storefront-products-config]');

    if (!script?.textContent) {
      throw new Error('Missing section config');
    }

    return JSON.parse(script.textContent);
  }

  #getSortVariant() {
    return SORT_VARIANTS[this.#sortIndex % SORT_VARIANTS.length];
  }

  async #requestGraphql(variables) {
    const headers = { 'Content-Type': 'application/json' };

    if (this.#config.storefrontAccessToken) {
      headers['X-Shopify-Storefront-Access-Token'] = this.#config.storefrontAccessToken;
    }

    const response = await fetch(`/api/${this.#config.apiVersion}/graphql.json`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ query: PRODUCTS_QUERY, variables }),
    });

    const payload = await response.json();

    if (!response.ok || payload.errors?.length) {
      const message = payload.errors?.[0]?.message || 'Storefront API error';
      throw new Error(message);
    }

    return payload.data;
  }

  async #fetchPage({ after, sortVariant }) {
    const data = await this.#requestGraphql({
      first: this.#config.productsPerPage,
      after,
      sortKey: sortVariant.sortKey,
      reverse: sortVariant.reverse,
    });

    const connection = data.products;

    return {
      products: (connection?.edges ?? []).map((edge) => edge.node),
      pageInfo: connection?.pageInfo ?? { hasNextPage: false, endCursor: null },
    };
  }

  #formatPrice(amount, currencyCode) {
    return new Intl.NumberFormat(document.documentElement.lang || 'en', {
      style: 'currency',
      currency: currencyCode,
    }).format(Number(amount));
  }

  #createCard(product) {
    const item = document.createElement('li');
    item.className = 'storefront-products__card';

    const media = document.createElement('div');
    media.className = 'storefront-products__media';

    if (product.featuredImage?.url) {
      const image = document.createElement('img');
      image.className = 'storefront-products__image';
      image.src = product.featuredImage.url;
      image.alt = product.featuredImage.altText || product.title;
      image.loading = 'lazy';
      media.appendChild(image);
    } else {
      const placeholder = document.createElement('span');
      placeholder.className = 'storefront-products__placeholder';
      placeholder.textContent = this.#config.noImageLabel;
      media.appendChild(placeholder);
    }

    const body = document.createElement('div');
    body.className = 'storefront-products__body';

    const title = document.createElement('h3');
    title.className = 'storefront-products__title';

    const link = document.createElement('a');
    link.className = 'storefront-products__title-link';
    link.href = `/products/${product.handle}`;
    link.textContent = product.title;
    title.appendChild(link);

    const price = document.createElement('p');
    price.className = 'storefront-products__price';
    const minPrice = product.priceRange.minVariantPrice;
    price.textContent = this.#formatPrice(minPrice.amount, minPrice.currencyCode);

    body.append(title, price);
    item.append(media, body);

    return item;
  }

  #setLoading(isLoading, { append = false } = {}) {
    this.#isLoading = isLoading;
    this.#root.classList.toggle('storefront-products--loading', isLoading && !append);
    this.#root.classList.toggle('storefront-products--loading-more', isLoading && append);

    if (this.#refreshButton) {
      this.#refreshButton.disabled = isLoading;
      this.#refreshButton.setAttribute('aria-busy', String(isLoading && !append));
    }

    if (this.#loadMoreButton) {
      this.#loadMoreButton.disabled = isLoading;
      this.#loadMoreButton.setAttribute('aria-busy', String(isLoading && append));
    }
  }

  #updateMeta(sortVariant) {
    const authMode = this.#config.storefrontAccessToken ? 'token' : 'tokenless';
    const paginationLabel = this.#hasNextPage
      ? this.#config.moreAvailableLabel
      : this.#config.allLoadedLabel;

    if (this.#metaEl) {
      this.#metaEl.textContent = `${this.#loadedProducts.length} loaded · ${sortVariant.label} · ${paginationLabel} · ${authMode}`;
      this.#metaEl.hidden = false;
    }
  }

  #updateLoadMoreButton() {
    if (!this.#loadMoreButton) return;

    this.#loadMoreButton.hidden = !this.#hasNextPage;
  }

  #renderGrid() {
    this.#gridEl.replaceChildren(...this.#loadedProducts.map((product) => this.#createCard(product)));
    this.#statusEl.hidden = true;
    this.#gridEl.hidden = false;
  }

  #showError(message) {
    this.#statusEl.textContent = message;
    this.#statusEl.hidden = false;
    this.#statusEl.classList.add('storefront-products__status--error');
    this.#gridEl.hidden = true;
    this.#loadMoreButton.hidden = true;
  }

  async #loadInitial({ advanceSort }) {
    if (this.#isLoading) return;

    if (advanceSort) {
      this.#sortIndex = (this.#sortIndex + 1) % SORT_VARIANTS.length;
    }

    const sortVariant = this.#getSortVariant();

    this.#endCursor = null;
    this.#hasNextPage = false;
    this.#loadedProducts = [];

    this.#setLoading(true);
    this.#statusEl.classList.remove('storefront-products__status--error');
    this.#statusEl.textContent = this.#config.loadingLabel;
    this.#statusEl.hidden = false;
    this.#gridEl.hidden = true;
    this.#loadMoreButton.hidden = true;

    try {
      const { products, pageInfo } = await this.#fetchPage({ after: null, sortVariant });

      if (!products.length) {
        this.#showError(this.#config.emptyLabel);
        return;
      }

      this.#loadedProducts = products;
      this.#endCursor = pageInfo.endCursor;
      this.#hasNextPage = pageInfo.hasNextPage;

      this.#renderGrid();
      this.#updateMeta(sortVariant);
      this.#updateLoadMoreButton();
    } catch (error) {
      this.#showError(error.message);
    } finally {
      this.#setLoading(false);
    }
  }

  async #handleLoadMore() {
    if (this.#isLoading || !this.#hasNextPage) return;

    const sortVariant = this.#getSortVariant();

    this.#setLoading(true, { append: true });

    try {
      const { products, pageInfo } = await this.#fetchPage({
        after: this.#endCursor,
        sortVariant,
      });

      if (!products.length) {
        this.#hasNextPage = false;
        this.#updateLoadMoreButton();
        return;
      }

      this.#loadedProducts.push(...products);
      this.#endCursor = pageInfo.endCursor;
      this.#hasNextPage = pageInfo.hasNextPage;

      this.#gridEl.append(...products.map((product) => this.#createCard(product)));
      this.#updateMeta(sortVariant);
      this.#updateLoadMoreButton();
    } catch (error) {
      this.#showError(error.message);
    } finally {
      this.#setLoading(false, { append: true });
    }
  }

  #handleRefresh() {
    this.#loadInitial({ advanceSort: true });
  }
}

for (const root of document.querySelectorAll('[data-storefront-products]')) {
  new StorefrontProductsSection(root);
}
