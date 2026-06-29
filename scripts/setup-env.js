const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const examplePath = path.join(root, '.env.example');
const envPath = path.join(root, '.env');

if (fs.existsSync(envPath)) {
  console.log('.env уже существует — не перезаписываю.');
  console.log('Отредактируй SHOPIFY_STORE_DOMAIN вручную.');
  process.exit(0);
}

fs.copyFileSync(examplePath, envPath);
console.log('Создан .env из .env.example');
console.log('Открой .env и укажи SHOPIFY_STORE_DOMAIN (и токен, если нужен).');
