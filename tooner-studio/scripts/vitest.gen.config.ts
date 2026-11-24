import { defineConfig } from "vitest/config";
// runs scripts/gen-kit.test.ts (rebuilds src/facekit/kitTemplate.ts)
export default defineConfig({ test: { environment: "node", include: ["scripts/gen-kit.test.ts"] } });
