// Adds the shop's products from data/nityayon-products.json to the database in DATABASE_URL.
// Safe to run again: a product that is already there is left as it is.
//   node scripts/import-products.mjs          shows what would be added
//   node scripts/import-products.mjs --yes    adds it
import { PrismaClient } from '@prisma/client';
import { readFileSync } from 'node:fs';
import { toHtml } from './rich-text.mjs';

// The old page did not count stock: check and correct it in the admin panel.
const STOCK = 20;
const products = JSON.parse(readFileSync(new URL('../data/nityayon-products.json', import.meta.url)));
const SPEC = /^[^\p{L}\p{N}]*(ব্যাটারি|চার্জিং|পোর্ট|ইনপুট|সাইজ|ওজন|বডি|পাওয়ার|ফুল চার্জ|ফুল চার্জ হতে সময়|ব্যাকআপ)\s*:\s*(.{2,60})$/u;
export function specifications(text) {
  const found = new Map();
  for (const line of text.split('\n')) {
    const match = line.trim().match(SPEC);
    if (match && !found.has(match[1])) found.set(match[1], match[2].replace(/।$/, ''));
  }
  return [...found].map(([key, value]) => ({ key, value }));
}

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
      description: toHtml(product.description),
      specifications: specifications(product.description),
      // One good point per card: some were written as one long paragraph.
      features: product.features.flatMap((f) => f.split(/(?<=।)\s+/)),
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
