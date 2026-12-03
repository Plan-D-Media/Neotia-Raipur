/*
 * Entry point. The application lives in backend/server.js; this shim keeps
 * `npm start`, `node server.js` and the test harness working from the project
 * root after the frontend / backend / crm / reports restructure.
 *
 * On Vercel, vercel.json builds this file with @vercel/node, which needs the
 * Express app exported from here (backend/server.js skips app.listen when
 * VERCEL is set and exports the app instead).
 */
module.exports = require('./backend/server');
