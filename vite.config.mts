import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

export default defineConfig({
  base: "/dashboard-assets/",
  plugins: [tailwindcss()],
  publicDir: "frontend/public",
  experimental: {
    renderBuiltUrl: (filename, { type }) =>
      type === "public" ? `/${filename}` : undefined,
  },
  build: {
    outDir: "public/dashboard-assets",
    manifest: "precache-manifest.json",
    cssCodeSplit: false,
    copyPublicDir: false,
    rolldownOptions: {
      input: {
        bootstrap: "frontend/src/app/bootstrap.ts",
        dashboard: "frontend/src/features/dashboard/main.tsx",
        session: "frontend/src/app/shell/browser-session.ts",
        shell: "frontend/src/app/shell/workspace-runtime.ts",
        forecast: "frontend/src/features/cash-forecast/workspace.tsx",
        bills: "frontend/src/features/bills/main.tsx",
        calendar: "frontend/src/features/calendar/workspace.tsx",
        accounts: "frontend/src/features/accounts/overview.tsx",
        budget: "frontend/src/features/budget/workspace.tsx",
        "import-review": "frontend/src/features/imports/review.tsx",
        "transaction-summary": "frontend/src/features/transactions/summary.tsx",
        "transaction-ledger": "frontend/src/features/transactions/ledger.tsx",
        "transaction-host": "frontend/src/features/transactions/ledger-host.ts",
        "expense-entry": "frontend/src/features/transactions/expense-entry.tsx",
      },
      preserveEntrySignatures: "strict",
      output: {
        entryFileNames: "[name].js",
        assetFileNames: (asset) =>
          asset.names.some((name) => name.endsWith(".css"))
            ? "dashboard.css"
            : "assets/[name]-[hash][extname]",
      },
    },
  },
});
