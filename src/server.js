const path = require('path');
const express = require('express');
const { fetchAllProducts, getConfig } = require('./lib/storefront');

const app = express();
const port = process.env.PORT || 3000;

app.use(express.static(path.join(__dirname, '../public')));

app.get('/api/products', async (_req, res) => {
  try {
    const { storeDomain, authMode } = getConfig();
    const products = await fetchAllProducts();

    res.json({
      storeDomain,
      authMode,
      count: products.length,
      products,
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.listen(port, () => {
  console.log(`Витрина: http://localhost:${port}`);
});
