import { defineConfig } from "vitest/config";

export default defineConfig({
	build: {
		lib: {
			entry: "src/json-viewer.ts",
			name: "JSONViewer",
			formats: ["es", "iife"],
			fileName: format => (format === "es" ? "json-viewer.js" : "json-viewer.iife.js"),
		},
	},
	test: {
		environment: "jsdom",
		include: ["test/**/*.test.ts"],
	},
});
