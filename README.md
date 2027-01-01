# Nivora server

## Deploying this version

1. Keep a copy of the server's `.env`: it is no longer in git, and pulling can delete it.
2. Set a new `ADMIN_SECRET` (`openssl rand -hex 32`) here and in the web app. Without one, admin access is off.
3. Add the new database column and table: `npx prisma db push` (it only adds; it should not ask to drop anything).
4. Replace every key that was ever committed: database password, Supabase secret key, S3 keys, WhatsApp token and app secret.

## Tests

    npm test
    TEST_DATABASE_URL=postgresql://postgres@127.0.0.1:5432/nivora_test npm run test:e2e   # local database only, it is wiped


## Nityayon shop
- WhatsApp: nothing in `.env`. The API keys, and the switch to send by hand instead, are set in the admin dashboard under Settings. Orders go to the shop's WhatsApp number given there.
- `WEB_ORIGIN`: the web shop's address, or the browser cannot order.
- After `npx prisma db push`, add the products once: `node scripts/import-products.mjs` (look), then with `--yes`. Then correct the stock in the admin panel (it starts at 20).

Products may have several photos and one video (`videoUrl`: a YouTube link, or a file sent by the admin to `POST /upload/video`, MP4/WEBM, 50MB). After pulling, run `npx prisma db push` before starting the API.
