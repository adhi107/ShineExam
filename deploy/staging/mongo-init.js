// Runs only on a fresh staging Mongo volume. Never point at a live database.
const password = process.env.STAGING_MONGO_APP_PASSWORD;
if (!password || !/^[A-Za-z0-9_-]{32,}$/.test(password)) throw new Error('A new URL-safe staging password of at least 32 characters is required');
db.getSiblingDB('shine_staging').createUser({ user: 'staging_application', pwd: password,
  roles: [{ role: 'readWrite', db: 'shine_staging' }] });
