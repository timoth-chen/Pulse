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
        calendar: "frontend/src/features/calendar/workspace.tsx",
        accounts: "frontend/src/features/accounts/overview.tsx",
        loans: "frontend/src/features/loans/workspace.tsx",
        savings: "frontend/src/features/savings/workspace.tsx",
        settings: "frontend/src/features/settings/workspace.tsx",
        "auth-entry": "frontend/src/features/settings/auth-entry.tsx",
        "tax-documents":
          "frontend/src/features/financial-tools/tax-documents.tsx",
        "financial-analysis":
          "frontend/src/features/financial-tools/analysis-snapshot.tsx",
        "financial-calculators":
          "frontend/src/features/financial-tools/workspace-calculators.tsx",
        "purchase-savings":
          "frontend/src/features/financial-tools/purchase-savings.tsx",
        "savings-forecast":
          "frontend/src/features/financial-tools/savings-forecast.tsx",
        "investments-data":
          "frontend/src/features/investments/portfolio-reader.ts",
        investments: "frontend/src/features/investments/history-chart.tsx",
        payroll: "frontend/src/features/payroll/insights.tsx",
        budget: "frontend/src/features/budget/workspace.tsx",
        "import-history": "frontend/src/features/imports/history.tsx",
        "import-review": "frontend/src/features/imports/review.tsx",
        "transaction-summary": "frontend/src/features/transactions/summary.tsx",
        "transaction-ledger": "frontend/src/features/transactions/ledger.tsx",
        "transaction-host": "frontend/src/features/transactions/ledger-host.ts",
        "expense-entry": "frontend/src/features/transactions/expense-entry.tsx",
        reporting: "frontend/src/features/reporting/workspace.tsx",
        "entity-insight": "frontend/src/features/reporting/entity-insight.tsx",
        "category-glyphs":
          "frontend/src/components/financial/category-glyph-host.tsx",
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
