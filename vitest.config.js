// [LAYER: PLUMBING]
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
const __dirname = path.dirname(fileURLToPath(import.meta.url));
export default defineConfig({
    test: {
        environment: "node",
        include: ["src/**/*.test.ts"],
    },
    resolve: {
        alias: {
            "@plumbing": path.resolve(__dirname, "src/plumbing"),
            "@domain": path.resolve(__dirname, "src/domain"),
            "@infrastructure": path.resolve(__dirname, "src/infrastructure"),
            "@core": path.resolve(__dirname, "src/core"),
            "@ui": path.resolve(__dirname, "src/ui"),
            "@testing": path.resolve(__dirname, "src/testing"),
            "@generated": path.resolve(__dirname, "src/generated"),
            "@shared": path.resolve(__dirname, "src/shared"),
        },
    },
});
//# sourceMappingURL=vitest.config.js.map