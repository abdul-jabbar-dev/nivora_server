# Nivora server

## Deploying this version

1. Keep a copy of the server's `.env`: it is no longer in git, and pulling can delete it.
2. Set a new `ADMIN_SECRET` (`openssl rand -hex 32`) here and in the web app. Without one, admin access is off.
3. Add the new database column and table: `npx prisma db push` (it only adds; it should not ask to drop anything).
4. Replace every key that was ever committed: database password, Supabase secret key, S3 keys, WhatsApp token and app secret.

## Tests

    npm test
    TEST_DATABASE_URL=postgresql://postgres@127.0.0.1:5432/nivora_test npm run test:e2e   # local database only, it is wiped

