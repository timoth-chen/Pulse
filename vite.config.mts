import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

export default defineConfig({
  base: "/dashboard-assets/",
  plugins: [tailwindcss()],
  publicDir: false,
  build: {
    outDir: "public/dashboard-assets",
    manifest: false,
    rolldownOptions: {
      input: {
        dashboard: "frontend/src/features/dashboard/main.tsx",
        profile: "frontend/src/app/profile-selector.tsx",
        charts: "frontend/src/features/dashboard/charts/runtime.ts",
      },
      preserveEntrySignatures: "strict",
      output: {
        entryFileNames: "[name].js",
        minifyInternalExports: false,
        assetFileNames: (asset) =>
          asset.names.some((name) => name.endsWith(".css"))
            ? "dashboard.css"
            : "assets/[name]-[hash][extname]",
      },
    },
  },
});
