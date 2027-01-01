// Adds the shop's products from data/nityayon-products.json to the database in DATABASE_URL.
// Safe to run again: a product that is already there is left as it is.
//   node scripts/import-products.mjs          shows what would be added
//   node scripts/import-products.mjs --yes    adds it
import { PrismaClient } from '@prisma/client';
import { readFileSync } from 'node:fs';

// The old page did not count stock: check and correct it in the admin panel.
const STOCK = 20;
const products = JSON.parse(readFileSync(new URL('../data/nityayon-products.json', import.meta.url)));
const write = process.argv.includes('--yes');
const prisma = new PrismaClient();

const categoryId = async (name) => {
  const slug = name.trim().replace(/\s+/g, '-');
  const found = await prisma.category.findFirst({ where: { OR: [{ name }, { slug }] } });
  return (found ?? (await prisma.category.create({ data: { name, slug } }))).id;
};

let added = 0;
for (const { category, colors, images, ...product } of products) {
  if (await prisma.product.findUnique({ where: { slug: product.slug } })) continue;
  added++;
  console.log(`${write ? 'Adding' : 'Would add'}: ${product.name} (৳${product.price}, ${category})`);
  if (!write) continue;
  await prisma.product.create({
    data: {
      ...product,
      categoryId: await categoryId(category),
      imageUrl: images[0],
      images,
      stock: STOCK,
      isNew: true,
      variants: colors.length ? [{ type: 'রঙ', options: colors.map((name) => ({ name })) }] : [],
    },
  });
}
console.log(`${added} of ${products.length} ${write ? 'added' : 'are missing; run with --yes to add them'}.`);
await prisma.$disconnect();
