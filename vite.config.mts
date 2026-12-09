import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

export default defineConfig({
  base: "/dashboard-assets/",
  plugins: [tailwindcss()],
  publicDir: false,
  build: {
    outDir: "public/dashboard-assets",
    manifest: false,
    cssCodeSplit: false,
    rolldownOptions: {
      input: {
        dashboard: "frontend/src/features/dashboard/main.tsx",
        shell: "frontend/src/app/shell/application-shell.tsx",
        forecast: "frontend/src/features/cash-forecast/workspace.tsx",
        bills: "frontend/src/features/bills/main.tsx",
        "import-history": "frontend/src/features/imports/history.tsx",
        "transaction-summary": "frontend/src/features/transactions/summary.tsx",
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
