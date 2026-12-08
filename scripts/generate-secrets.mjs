// Prints fresh secrets to paste into Netlify (Project configuration > Environment variables).
// Nothing is written to disk. Run: npm run secrets
import { randomBytes } from "node:crypto";

const b64 = (n) => randomBytes(n).toString("base64url");

const values = {
  BETTER_AUTH_SECRET: b64(32),
  INSTANCE_SETUP_TOKEN: b64(24),
  // 32 bytes, base64, used for AES-256-GCM. Use a DIFFERENT value for previews and branch deploys.
  TRUEZEHN_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
};

console.log("Paste each value into Netlify as a SECRET variable (scope: Functions/Runtime).");
console.log("Do not commit these. Keep INSTANCE_SETUP_TOKEN: you need it once at /setup.\n");
for (const [k, v] of Object.entries(values)) console.log(`${k}=${v}`);
