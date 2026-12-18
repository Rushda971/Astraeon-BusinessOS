// Vercel's Express runtime loads the exported app as a serverless function.
// Local development and long-running hosts continue to use src/server.js.
import app from "./app.js";

export default app;
