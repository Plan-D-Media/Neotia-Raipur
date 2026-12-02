/*
 * Entry point. The application lives in backend/server.js; this shim keeps
 * `npm start`, `node server.js`, the test harness and the Vercel deploy working
 * from the project root after the frontend / backend / crm / reports restructure.
 */
require('./backend/server');
