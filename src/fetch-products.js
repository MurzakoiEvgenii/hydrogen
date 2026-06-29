const { fetchAllProducts, getConfig } = require('./lib/storefront');

fetchAllProducts()
  .then((products) => {
    const { authMode } = getConfig();
    console.log(`Режим: ${authMode}`);
    console.log(`Найдено продуктов: ${products.length}\n`);

    for (const product of products) {
      console.log(`${product.title} — ${product.price}`);
    }
  })
  .catch((error) => {
    console.error('Ошибка:', error.message);
    process.exit(1);
  });
