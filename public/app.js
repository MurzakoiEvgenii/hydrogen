const statusEl = document.getElementById('status');
const metaEl = document.getElementById('meta');
const gridEl = document.getElementById('grid');

function formatPrice(amount, currencyCode) {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: currencyCode,
  }).format(Number(amount));
}

function createCard(product) {
  const item = document.createElement('li');
  item.className = 'card';

  const imageWrap = document.createElement('div');
  imageWrap.className = 'card__image-wrap';

  if (product.imageUrl) {
    const img = document.createElement('img');
    img.className = 'card__image';
    img.src = product.imageUrl;
    img.alt = product.imageAlt;
    img.loading = 'lazy';
    imageWrap.appendChild(img);
  } else {
    const placeholder = document.createElement('span');
    placeholder.className = 'card__placeholder';
    placeholder.textContent = 'Нет фото';
    imageWrap.appendChild(placeholder);
  }

  const body = document.createElement('div');
  body.className = 'card__body';

  const title = document.createElement('h2');
  title.className = 'card__title';
  title.textContent = product.title;

  const price = document.createElement('p');
  price.className = 'card__price';
  price.textContent = formatPrice(product.amount, product.currencyCode);

  body.append(title, price);
  item.append(imageWrap, body);

  return item;
}

async function loadProducts() {
  const response = await fetch('/api/products');
  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.error || 'Не удалось загрузить продукты');
  }

  metaEl.textContent = `${data.storeDomain} · ${data.count} продуктов · режим ${data.authMode}`;

  statusEl.hidden = true;
  gridEl.hidden = false;
  gridEl.replaceChildren(...data.products.map(createCard));
}

loadProducts().catch((error) => {
  statusEl.textContent = error.message;
  statusEl.classList.add('status--error');
});
