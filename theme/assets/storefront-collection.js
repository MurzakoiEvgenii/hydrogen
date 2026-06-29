const COLLECTION_QUERY = `
  query GetCollectionByHandle($handle: String!, $first: Int!, $after: String) {
    collection(handle: $handle) {
      id
      title
      handle
      description
      image {
        url
        altText
      }
      products(first: $first, after: $after) {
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
  }
`;

class StorefrontCollectionSection {
  #root;
  #config;
  #statusEl;
  #heroEl;
  #metaEl;
  #gridEl;
  #loadMoreButton;
  #collection = null;
  #endCursor = null;
  #hasNextPage = false;
  #loadedProducts = [];
  #isLoading = false;

  constructor(root) {
    this.#root = root;
    this.#config = this.#readConfig();
    this.#statusEl = root.querySelector('[data-storefront-collection-status]');
    this.#heroEl = root.querySelector('[data-storefront-collection-hero]');
    this.#metaEl = root.querySelector('[data-storefront-collection-meta]');
    this.#gridEl = root.querySelector('[data-storefront-collection-grid]');
    this.#loadMoreButton = root.querySelector('[data-storefront-collection-load-more]');

    this.#loadMoreButton?.addEventListener('click', () => this.#handleLoadMore());
    this.#loadCollection({ append: false });
  }

  #readConfig() {
    const script = this.#root.querySelector('[data-storefront-collection-config]');

    if (!script?.textContent) {
      throw new Error('Missing section config');
    }

    return JSON.parse(script.textContent);
  }

  async #requestGraphql(variables) {
    const headers = { 'Content-Type': 'application/json' };

    if (this.#config.storefrontAccessToken) {
      headers['X-Shopify-Storefront-Access-Token'] = this.#config.storefrontAccessToken;
    }

    const response = await fetch(`/api/${this.#config.apiVersion}/graphql.json`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ query: COLLECTION_QUERY, variables }),
    });

    const payload = await response.json();

    if (!response.ok || payload.errors?.length) {
      const message = payload.errors?.[0]?.message || 'Storefront API error';
      throw new Error(message);
    }

    return payload.data;
  }

  async #fetchPage({ after }) {
    const data = await this.#requestGraphql({
      handle: this.#config.collectionHandle,
      first: this.#config.productsPerPage,
      after,
    });

    if (!data.collection) {
      throw new Error(this.#config.notFoundLabel.replace('{{ handle }}', this.#config.collectionHandle));
    }

    return {
      collection: data.collection,
      products: (data.collection.products?.edges ?? []).map((edge) => edge.node),
      pageInfo: data.collection.products?.pageInfo ?? { hasNextPage: false, endCursor: null },
    };
  }

  #formatPrice(amount, currencyCode) {
    return new Intl.NumberFormat(document.documentElement.lang || 'en', {
      style: 'currency',
      currency: currencyCode,
    }).format(Number(amount));
  }

  #renderHero(collection) {
    this.#heroEl.replaceChildren();

    if (collection.image?.url) {
      const imageWrap = document.createElement('div');
      imageWrap.className = 'storefront-collection__image-wrap';

      const image = document.createElement('img');
      image.className = 'storefront-collection__image';
      image.src = collection.image.url;
      image.alt = collection.image.altText || collection.title;
      image.loading = 'lazy';
      imageWrap.appendChild(image);
      this.#heroEl.appendChild(imageWrap);
    }

    const content = document.createElement('div');
    content.className = 'storefront-collection__content';

    const eyebrow = document.createElement('p');
    eyebrow.className = 'storefront-collection__eyebrow';
    eyebrow.textContent = this.#config.collectionLabel;

    const title = document.createElement('h2');
    title.className = 'storefront-collection__title';
    title.textContent = collection.title;

    const handle = document.createElement('p');
    handle.className = 'storefront-collection__handle';
    handle.textContent = `handle: ${collection.handle}`;

    content.append(eyebrow, title, handle);

    if (collection.description) {
      const description = document.createElement('p');
      description.className = 'storefront-collection__description';
      description.textContent = collection.description;
      content.appendChild(description);
    }

    this.#heroEl.appendChild(content);
    this.#heroEl.hidden = false;
  }

  #createCard(product) {
    const item = document.createElement('li');
    item.className = 'storefront-collection__card';

    const media = document.createElement('div');
    media.className = 'storefront-collection__media';

    if (product.featuredImage?.url) {
      const image = document.createElement('img');
      image.className = 'storefront-collection__product-image';
      image.src = product.featuredImage.url;
      image.alt = product.featuredImage.altText || product.title;
      image.loading = 'lazy';
      media.appendChild(image);
    } else {
      const placeholder = document.createElement('span');
      placeholder.className = 'storefront-collection__placeholder';
      placeholder.textContent = this.#config.noImageLabel;
      media.appendChild(placeholder);
    }

    const body = document.createElement('div');
    body.className = 'storefront-collection__body';

    const title = document.createElement('h3');
    title.className = 'storefront-collection__product-title';

    const link = document.createElement('a');
    link.className = 'storefront-collection__product-link';
    link.href = `/products/${product.handle}`;
    link.textContent = product.title;
    title.appendChild(link);

    const price = document.createElement('p');
    price.className = 'storefront-collection__price';
    const minPrice = product.priceRange.minVariantPrice;
    price.textContent = this.#formatPrice(minPrice.amount, minPrice.currencyCode);

    body.append(title, price);
    item.append(media, body);

    return item;
  }

  #setLoading(isLoading, { append = false } = {}) {
    this.#isLoading = isLoading;
    this.#root.classList.toggle('storefront-collection--loading', isLoading && !append);
    this.#root.classList.toggle('storefront-collection--loading-more', isLoading && append);

    if (this.#loadMoreButton) {
      this.#loadMoreButton.disabled = isLoading;
      this.#loadMoreButton.setAttribute('aria-busy', String(isLoading && append));
    }
  }

  #updateMeta() {
    const authMode = this.#config.storefrontAccessToken ? 'token' : 'tokenless';
    const paginationLabel = this.#hasNextPage
      ? this.#config.moreAvailableLabel
      : this.#config.allLoadedLabel;

    if (this.#metaEl) {
      this.#metaEl.textContent = `${this.#loadedProducts.length} products · handle: ${this.#collection.handle} · ${paginationLabel} · ${authMode}`;
      this.#metaEl.hidden = false;
    }
  }

  #updateLoadMoreButton() {
    if (!this.#loadMoreButton) return;
    this.#loadMoreButton.hidden = !this.#hasNextPage;
  }

  #renderGrid() {
    this.#gridEl.replaceChildren(...this.#loadedProducts.map((product) => this.#createCard(product)));
    this.#gridEl.hidden = false;
  }

  #showError(message) {
    this.#statusEl.textContent = message;
    this.#statusEl.hidden = false;
    this.#statusEl.classList.add('storefront-collection__status--error');
    this.#heroEl.hidden = true;
    this.#gridEl.hidden = true;
    this.#loadMoreButton.hidden = true;
  }

  async #loadCollection({ append }) {
    if (this.#isLoading) return;

    this.#setLoading(true, { append });

    if (!append) {
      this.#statusEl.classList.remove('storefront-collection__status--error');
      this.#statusEl.textContent = this.#config.loadingLabel;
      this.#statusEl.hidden = false;
      this.#heroEl.hidden = true;
      this.#gridEl.hidden = true;
      this.#loadMoreButton.hidden = true;
      this.#endCursor = null;
      this.#loadedProducts = [];
    }

    try {
      const { collection, products, pageInfo } = await this.#fetchPage({
        after: append ? this.#endCursor : null,
      });

      this.#collection = collection;
      this.#endCursor = pageInfo.endCursor;
      this.#hasNextPage = pageInfo.hasNextPage;

      if (!append) {
        this.#renderHero(collection);

        if (!products.length) {
          this.#showError(this.#config.emptyLabel);
          return;
        }

        this.#loadedProducts = products;
        this.#renderGrid();
      } else {
        if (!products.length) {
          this.#hasNextPage = false;
          this.#updateLoadMoreButton();
          return;
        }

        this.#loadedProducts.push(...products);
        this.#gridEl.append(...products.map((product) => this.#createCard(product)));
      }

      this.#statusEl.hidden = true;
      this.#updateMeta();
      this.#updateLoadMoreButton();
    } catch (error) {
      this.#showError(error.message);
    } finally {
      this.#setLoading(false, { append });
    }
  }

  #handleLoadMore() {
    this.#loadCollection({ append: true });
  }
}

for (const root of document.querySelectorAll('[data-storefront-collection]')) {
  new StorefrontCollectionSection(root);
}
