import { once } from "node:events";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { chromium, firefox, webkit } from "playwright";
import storage from "../backend/src/database/storage.js";
import payroll from "../backend/src/modules/payroll/payroll.js";
import { seedAcceptance } from "./dashboard-acceptance-fixtures.mjs";
import {
  createVerificationDirectory,
  removeVerificationDirectory,
  startVerificationServer,
  verificationServerURL,
} from "./verification-browser.mjs";

const [output, mode = "everyday", engine = "chromium"] = process.argv.slice(2);
if (!output) throw new Error("Supply a synthetic review output directory.");
const stress = ["stress", "mobile-stress", "profile-stress"].includes(mode);
const mobileMode = mode === "mobile" || mode === "mobile-stress";
const comparison = mode === "comparison";
const diagnostics = mode === "diagnostics";
const interactionMode = mode === "interactions";
const profileMode = ["profile", "profile-stress"].includes(mode);
const profileSamples = Number(process.env.PULSE_PROFILE_SAMPLES || 10);
const httpCacheDisabled =
  profileMode && process.env.PULSE_PROFILE_DISABLE_HTTP_CACHE === "1";
if (httpCacheDisabled && engine !== "chromium")
  throw new Error("Uncached profiling requires Chromium CDP.");
if (!Number.isInteger(profileSamples) || profileSamples < 1)
  throw new Error("Choose a positive number of profile samples.");
const routes = [
  ["dashboard", "/dashboard", "#view-dashboard", "[data-widget]"],
  ["cash-outlook", "/funds-check", "#view-funds", "#pulse-forecast button"],
  ["bills", "/recurring", "#view-bills", "#bills-root button"],
  ["calendar", "/calendar", "#view-calendar", "#cashCalendarDays button"],
  [
    "transactions",
    "/transactions",
    "#view-transactions",
    "[data-transaction-row]",
  ],
  [
    "transaction-detail",
    "/transactions/groceries-0",
    "#transactionDialog",
    "#editTxMerchant",
  ],
  [
    "categories",
    "/transactions/categories",
    "#view-transactions",
    "#transactionTools button",
  ],
  [
    "rules",
    "/transactions/rules",
    "#view-transactions",
    "#transactionTools button",
  ],
  [
    "shared-spending",
    "/transactions/shared",
    "#view-transactions",
    "#transactionTools button",
  ],
  [
    "transfers",
    "/transactions/transfers",
    "#view-transactions",
    "#transactionTools button",
  ],
  [
    "receipts",
    "/transactions/receipts",
    "#view-transactions",
    "#transactionTools",
  ],
  [
    "retail-orders",
    "/transactions/retail-orders",
    "#view-transactions",
    "#transactionTools",
  ],
  [
    "category-insight",
    "/transactions/categories/Groceries",
    "#view-transactions",
    "#entityInsightRoot > *",
  ],
  [
    "merchant-insight",
    "/transactions/merchants/North%20Market",
    "#view-transactions",
    "#entityInsightRoot > *",
  ],
  [
    "group-insight",
    "/transactions/groups/Food%20%26%20drink",
    "#view-transactions",
    "#entityInsightRoot > *",
  ],
  ["accounts", "/accounts", "#view-accounts", "#accountList button"],
  [
    "account-detail",
    "/accounts/visa",
    "#view-account-detail",
    "#detailBalanceChart",
  ],
  [
    "investment-account-detail",
    "/accounts/broker",
    "#view-account-detail",
    "[data-clean-investment] [data-evidence-summary] > *",
  ],
  [
    "loan-detail",
    "/accounts/loans/review-loan",
    "#view-account-detail",
    "#detailBalanceChart",
  ],
  ["budget", "/budget", "#view-budgets", "#budgetWorkspaceTable > *"],
  ["cash-flow", "/cash-flow", "#view-cashflow", "#reportingRoot > *"],
  ["reports", "/reports", "#view-reports", "#reportingRoot > *"],
  ["investments", "/investments", "#view-investments", "#invOverview > *"],
  ["payroll", "/payroll", "#view-payroll", "#payrollOverview > *"],
  ["imports", "/import", "#view-import", "#uploadSteps > *"],
  ["debt-payoff", "/payoff", "#view-payoff", "#payoffWorkspace > *"],
  ["savings-goals", "/savings", "#view-goals", "#savingsWorkspace > *"],
  [
    "financial-calculators",
    "/tools",
    "#view-tools",
    "#financialCalculatorRoot > *",
  ],
  [
    "savings-forecast",
    "/forecast",
    "#view-forecast",
    "#savingsForecastRoot > *",
  ],
  ["settings", "/settings", "#view-settings", "#settingsWorkspace > *"],
];
const modeRoutes = interactionMode
  ? []
  : diagnostics
    ? routes.filter(([name]) =>
        ["transactions", "transaction-detail", "budget", "payroll"].includes(
          name,
        ),
      )
    : comparison
      ? routes.filter(([name]) =>
          [
            "dashboard",
            "budget",
            "payroll",
            "transactions",
            "transaction-detail",
            "categories",
            "account-detail",
            "investment-account-detail",
            "category-insight",
          ].includes(name),
        )
      : routes;
const routeFilter = process.env.PULSE_REVIEW_ROUTES?.split(",");
const selectedRoutes = routeFilter
  ? modeRoutes.filter(([name]) => routeFilter.includes(name))
  : modeRoutes;
const browser = await { chromium, firefox, webkit }[engine].launch(
  engine === "chromium" ? { channel: "chrome" } : {},
);
const directory = createVerificationDirectory("product-review");
const today = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Toronto",
}).format(new Date());
const { avery, day } = seedAcceptance(directory, today, stress);
const store = new storage.Store(directory);
try {
  const db = store.load();
  const first = db.transactions.find((row) => row.id === "groceries-0");
  Object.assign(first, {
    originalStatement: "SYNTHETIC NORTH MARKET 001",
    tags: "Household staples",
    purchaseDetails: {
      kind: "receipt",
      reference: "DEMO-001",
      items: "Groceries",
    },
  });
  Object.assign(
    db.transactions.find((row) => row.id === "repair"),
    {
      purchaseDetails: {
        kind: "retail",
        reference: "DEMO-ORDER-001",
        items: "Device repair",
      },
    },
  );
  db.loans.push({
    id: "review-loan",
    name: "Synthetic car loan",
    lender: "Demo Auto Finance",
    type: "Auto",
    originalAmount: 24000,
    balance: 13800,
    apr: 5.9,
    monthlyPayment: 385,
    nextDueDate: day(12),
    balanceAsOf: today,
    payFromAccountId: "cash",
    person: avery,
  });
  for (const offset of [-23, -9]) {
    const payDate = day(offset);
    db.payrollRecords.push({
      ...payroll.validatePayroll(
        {
          person: avery,
          employer: "Synthetic Northwind Payroll",
          payDate,
          frequency: 26,
          current: {
            gross: 3200,
            net: 2400,
            deductionsTotal: 800,
            tax: 600,
            pension: 200,
          },
          ytd: { gross: 19200, net: 14400 },
        },
        db,
      ),
      id: `northwind-${offset}`,
      createdAt: payDate,
    });
  }
  const broker = db.accounts.find((row) => row.id === "broker");
  for (const [offset, change, contributions] of [
    [-90, -1800, 31000],
    [-30, -550, 31700],
    [0, 0, 31700],
  ])
    db.investmentSnapshots.push({
      id: `review-portfolio-${offset}`,
      kind: "account",
      accountId: broker.id,
      date: day(offset),
      valueCAD: broker.balance + change,
      contributions,
    });
  store.save(db);
} finally {
  store.close();
}
const server = startVerificationServer(directory, [
  "avery-demo",
  "morgan-demo",
]);
const results = [];
const failures = [];
const signIn = [];
try {
  await mkdir(output, { recursive: true });
  const context = await browser.newContext({
    baseURL: await verificationServerURL(server),
    viewport: { width: 1440, height: 950 },
    serviceWorkers: "block",
  });
  await context.addInitScript(() => {
    if (!localStorage.getItem("hf-theme"))
      localStorage.setItem("hf-theme", "light");
  });
  const page = await context.newPage();
  if (httpCacheDisabled) {
    const cdp = await context.newCDPSession(page);
    await cdp.send("Network.enable");
    await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
  }
  const signInErrors = [];
  const signInError = (error) => signInErrors.push(error.message);
  page.on("pageerror", signInError);
  await page.goto("/signin");
  await page.locator("#profileList .profile-avatar").first().waitFor();
  for (const theme of ["light", "dark"]) {
    await page.evaluate(
      (theme) => localStorage.setItem("hf-theme", theme),
      theme,
    );
    const widths =
      profileMode || comparison || engine !== "chromium"
        ? [1440, 390]
        : [1920, 1440, 1280, 1024, 768, 430, 390];
    for (const width of widths) {
      await page.setViewportSize({ width, height: width < 500 ? 844 : 950 });
      // A fresh paint at the target viewport avoids compositor artifacts when
      // a sticky header and independently animated avatar layers change size.
      await page.reload();
      await page.locator("#profileList .profile-avatar").first().waitFor();
      await page.evaluate(async () => {
        await document.fonts.ready;
        await new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve)),
        );
        window.scrollTo(0, 0);
      });
      const geometry = await page.evaluate(() => ({
        documentOverflow: Math.max(
          0,
          document.documentElement.scrollWidth - innerWidth,
        ),
        headerCount: document.querySelectorAll("body > header").length,
        theme: document.documentElement.dataset.theme,
        avatars: [
          ...document.querySelectorAll("#profileList .profile-avatar"),
        ].map((avatar) => {
          const bounds = avatar.getBoundingClientRect();
          const style = getComputedStyle(avatar);
          return {
            initial: avatar.textContent.trim(),
            width: bounds.width,
            height: bounds.height,
            visible:
              style.visibility === "visible" &&
              Number(style.opacity) === 1 &&
              bounds.left >= 0 &&
              bounds.right <= innerWidth + 1 &&
              bounds.top >= 0 &&
              bounds.bottom <= innerHeight + 1,
          };
        }),
      }));
      if (
        geometry.documentOverflow ||
        geometry.headerCount !== 1 ||
        geometry.theme !== theme ||
        geometry.avatars.some(
          (avatar) =>
            !avatar.visible || avatar.width < 44 || avatar.height < 44,
        )
      )
        throw Error(`Sign-in geometry or theme failed at ${theme} ${width}px.`);
      const entry = { width, ...geometry };
      if ([1440, 390].includes(width)) {
        await page.screenshot({
          path: join(output, `sign-in-${theme}-${width}.png`),
          animations: "disabled",
        });
        if (!profileMode && !comparison) {
          const result = await new AxeBuilder({ page }).analyze();
          entry.violations = result.violations.map(({ id, impact, nodes }) => ({
            id,
            impact,
            targets: nodes.map((node) => node.target),
          }));
          if (entry.violations.length)
            failures.push({
              name: "sign-in",
              theme,
              width,
              violations: entry.violations,
            });
        }
      }
      signIn.push(entry);
    }
  }
  page.off("pageerror", signInError);
  if (signInErrors.length)
    failures.push({ name: "sign-in", errors: signInErrors });
  await context.request.post("/api/profiles/select", {
    data: { userId: "avery-demo" },
  });
  page.setDefaultTimeout(7000);
  let requests = [];
  let errors = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.startsWith("/api/"))
      requests.push(`${request.method()} ${new URL(request.url()).pathname}`);
  });
  page.on("pageerror", (error) => errors.push(error.message));
  async function settle() {
    await page.waitForLoadState("networkidle", { timeout: 10000 });
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.allSettled(
        document
          .getAnimations()
          .filter((animation) =>
            Number.isFinite(animation.effect?.getComputedTiming().endTime),
          )
          .map((animation) => animation.finished),
      );
    });
  }
  async function resourceTiming() {
    return page.evaluate(() =>
      performance
        .getEntriesByType("resource")
        .filter((entry) => {
          const path = new URL(entry.name).pathname;
          return path.startsWith("/api/") || /\.(js|css)$/.test(path);
        })
        .map((entry) => ({
          path: new URL(entry.name).pathname,
          initiator: entry.initiatorType,
          ms: Math.round(entry.duration),
          transferred: entry.transferSize,
          decoded: entry.decodedBodySize,
          server: (entry.serverTiming ?? []).map(({ name, duration }) => ({
            name,
            duration,
          })),
        })),
    );
  }
  for (const [name, path, host, ready] of selectedRoutes) {
    const folder = join(output, name);
    await mkdir(folder, { recursive: true });
    requests = [];
    errors = [];
    const start = performance.now();
    try {
      await page.setViewportSize({ width: 1440, height: 950 });
      await page.goto(path, { waitUntil: "domcontentloaded" });
      await page.locator(host).waitFor();
      await page.locator(ready).first().waitFor();
      const useful = Math.round(performance.now() - start);
      await settle();
      const cold = {
        usefulMs: useful,
        settledMs: Math.round(performance.now() - start),
        requests: [...requests],
      };
      const coldSamples = [];
      if (profileMode) {
        coldSamples.push({ ...cold, resources: await resourceTiming() });
        for (let sample = 1; sample < profileSamples; sample++) {
          requests = [];
          const started = performance.now();
          await page.goto(path, { waitUntil: "domcontentloaded" });
          await page.locator(host).waitFor();
          await page.locator(ready).first().waitFor();
          const usefulMs = Math.round(performance.now() - started);
          await settle();
          coldSamples.push({
            usefulMs,
            settledMs: Math.round(performance.now() - started),
            requests: [...requests],
            resources: await resourceTiming(),
          });
        }
      }
      const measurements = [];
      const accessibility = [];
      for (const theme of profileMode
        ? []
        : diagnostics
          ? ["light"]
          : ["light", "dark"]) {
        await page.evaluate((theme) => {
          document.documentElement.dataset.theme = theme;
          localStorage.setItem("hf-theme", theme);
        }, theme);
        const widths = mobileMode
          ? [430, 390]
          : diagnostics
            ? [1440]
            : comparison || engine !== "chromium"
              ? [1440, 390]
              : [1920, 1440, 1280, 1024, 768, 430, 390];
        for (const width of widths) {
          await page.setViewportSize({
            width,
            height: width < 500 ? 844 : 950,
          });
          await page.evaluate(
            () =>
              new Promise((resolve) =>
                requestAnimationFrame(() => requestAnimationFrame(resolve)),
              ),
          );
          const geometry = await page.locator(host).evaluate((element) => ({
            documentOverflow: Math.max(
              0,
              document.documentElement.scrollWidth - innerWidth,
            ),
            hostWidth: Math.round(element.getBoundingClientRect().width),
            hostScrollWidth: element.scrollWidth,
            viewportHeight: innerHeight,
            documentHeight: document.documentElement.scrollHeight,
            budgetSectionBounds: [
              ...element.querySelectorAll("[data-expense-shell]"),
            ].map((section) => {
              const summary = section.querySelector(
                ":scope > details > summary",
              );
              const action = section
                .querySelector(":scope > button")
                .getBoundingClientRect();
              const intersects = (a, b) =>
                Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
                Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
              const summaryBounds = summary.getBoundingClientRect();
              const withinSummary = (bounds) =>
                bounds.left >= summaryBounds.left - 1 &&
                bounds.right <= summaryBounds.right + 1;
              const textBounds = (node, cell) => {
                const range = document.createRange();
                range.selectNodeContents(node);
                const text = range.getBoundingClientRect();
                const bounds = cell.getBoundingClientRect();
                return {
                  text: node.textContent.trim(),
                  lines: range.getClientRects().length,
                  fits:
                    text.left >= bounds.left - 1 &&
                    text.right <= bounds.right + 1 &&
                    withinSummary(text) &&
                    text.left >= -1 &&
                    text.right <= innerWidth + 1,
                  overlapsMenu: intersects(text, action),
                };
              };
              const title = textBounds(
                summary.firstElementChild,
                summary.firstElementChild,
              );
              const progress = summary
                .querySelector("progress")
                .getBoundingClientRect();
              const progressOverlapsMenu = intersects(progress, action);
              const progressFits = withinSummary(progress);
              const metrics = [
                ...summary.querySelectorAll(":scope > span > small"),
              ].map((label) => ({
                label: textBounds(label, label.parentElement),
                amount: textBounds(
                  label.parentElement.lastChild,
                  label.parentElement,
                ),
              }));
              return {
                section: title.text,
                title,
                progressOverlapsMenu,
                progressFits,
                metrics,
              };
            }),
            reportMetricBounds: [
              ...element.querySelectorAll("[data-report-metrics] dd"),
            ].map((value) => {
              const range = document.createRange();
              range.selectNodeContents(value);
              const rectangles = [...range.getClientRects()];
              const cell = value.getBoundingClientRect();
              const text = range.getBoundingClientRect();
              return {
                value: value.textContent.trim(),
                lines: rectangles.length,
                width: Math.round(text.width),
                available: Math.round(cell.width),
                fits:
                  rectangles.length === 1 &&
                  text.left >= cell.left - 1 &&
                  text.right <= cell.right + 1 &&
                  text.left >= -1 &&
                  text.right <= innerWidth + 1,
              };
            }),
          }));
          measurements.push({ theme, width, ...geometry });
          if (geometry.reportMetricBounds.some((value) => !value.fits))
            throw new Error(
              `Reporting metric text exceeded its cell at ${theme} ${width}px`,
            );
          if (
            geometry.budgetSectionBounds.some(
              ({ title, progressOverlapsMenu, progressFits, metrics }) =>
                !title.fits ||
                title.overlapsMenu ||
                progressOverlapsMenu ||
                !progressFits ||
                metrics.some(
                  ({ label, amount }) =>
                    !label.fits ||
                    label.overlapsMenu ||
                    !amount.fits ||
                    amount.lines !== 1 ||
                    amount.overlapsMenu,
                ),
            )
          )
            throw new Error(
              `Budget section text or progress overlaps its menu or exceeds its cell at ${theme} ${width}px: ${JSON.stringify(geometry.budgetSectionBounds)}`,
            );
          if ([1440, 390].includes(width)) {
            await page.screenshot({
              path: join(folder, `${theme}-${width}.png`),
              fullPage: true,
              animations: "disabled",
            });
            await page.screenshot({
              path: join(folder, `${theme}-${width}-viewport.png`),
              animations: "disabled",
            });
            if (!comparison) {
              const result = await new AxeBuilder({ page })
                .include(host)
                .analyze();
              accessibility.push({
                theme,
                width,
                violations: result.violations.map(({ id, impact, nodes }) => ({
                  id,
                  impact,
                  targets: nodes.map((node) => node.target),
                  elements: nodes.map((node) => ({
                    html: node.html,
                    summary: node.failureSummary,
                  })),
                })),
              });
            }
          }
        }
      }
      const warm = [];
      if (!diagnostics && !mobileMode && engine === "chromium") {
        await page.setViewportSize({ width: 1440, height: 950 });
        const link = page.locator(
          `#mainNavigation a[data-view][href=${JSON.stringify(path)}]`,
        );
        const startingView = name === "dashboard" ? "/accounts" : "/dashboard";
        const startLink = page.locator(
          `#shellNavLinks a[href=${JSON.stringify(startingView)}]`,
        );
        if ((await link.count()) && (await link.isVisible())) {
          for (
            let sample = 0;
            sample < (profileMode ? profileSamples : 2);
            sample++
          ) {
            await startLink.click();
            await page
              .locator(
                name === "dashboard"
                  ? "#view-accounts #accountList button"
                  : "#view-dashboard [data-widget]",
              )
              .first()
              .waitFor();
            await settle();
            requests = [];
            if (profileMode)
              await page.evaluate(() => performance.clearResourceTimings());
            const started = performance.now();
            await link.click();
            await page.locator(host).waitFor();
            await page.locator(ready).first().waitFor();
            const usefulMs = Math.round(performance.now() - started);
            await settle();
            warm.push({
              usefulMs,
              settledMs: Math.round(performance.now() - started),
              requests: [...requests],
              ...(profileMode ? { resources: await resourceTiming() } : {}),
            });
          }
        }
      }
      results.push({
        name,
        path,
        cold,
        ...(profileMode ? { coldSamples } : {}),
        warm,
        measurements,
        accessibility,
        errors: [...errors],
      });
      console.log(
        `${name}: ${cold.usefulMs}ms; ${cold.requests.length} API requests; ${accessibility.reduce((count, row) => count + row.violations.length, 0)} axe violations`,
      );
    } catch (error) {
      failures.push({
        name,
        path,
        message: String(error),
        errors: [...errors],
        requests: [...requests],
      });
      console.log(`${name}: ${error.message.split("\n")[0]}`);
      await page
        .screenshot({
          path: join(folder, "diagnostic.png"),
          fullPage: true,
          animations: "disabled",
        })
        .catch(() => {});
    }
    await writeFile(
      join(output, "results.json"),
      JSON.stringify(
        {
          mode,
          engine,
          today,
          ...(profileMode ? { profileSamples, httpCacheDisabled } : {}),
          results,
          signIn,
          failures,
        },
        null,
        2,
      ),
    );
  }
  if (interactionMode) {
    const actions = [
      [
        "report-filters",
        "/reports",
        async () => {
          const overview = page
            .locator("#reportingRoot summary")
            .filter({ hasText: "Report filters" });
          await overview.waitFor();
          if (
            !(await overview.evaluate((summary) => summary.parentElement.open))
          )
            await overview.click();
          await page
            .getByRole("combobox", { name: "Account", exact: true })
            .click();
          await page
            .getByRole("option", { name: "Harbour Visa", exact: true })
            .click();
          await overview.getByText(/Harbour Visa/).waitFor();
        },
      ],
      [
        "account-editor",
        "/accounts/visa",
        async () => {
          await page.locator("#editDetailAccount").click();
          await page.getByRole("dialog").waitFor();
        },
      ],
      [
        "holding-editor",
        "/investments",
        async () => {
          await page
            .getByRole("button", { name: /edit holding Broad Market ETF/i })
            .click();
          await page.getByRole("dialog", { name: "Edit holding" }).waitFor();
        },
      ],
      [
        "pay-statement-editor",
        "/payroll",
        async () => {
          await page.getByRole("button", { name: "Edit statement" }).click();
          await page
            .getByRole("dialog", { name: "Edit pay statement" })
            .waitFor();
        },
      ],
      [
        "bill-payment-confirmation",
        "/recurring",
        async () => {
          await page
            .getByRole("button", { name: /Mark paid for/ })
            .first()
            .click();
          await page
            .getByRole("dialog", { name: "Record bill payment" })
            .waitFor();
        },
      ],
      [
        "cpp-and-ei",
        "/tools",
        async () => {
          await page.locator('[data-financial-tool="cpp"]').click();
          await page
            .locator("#financialTool-cpp #financialCalculatorRoot > *")
            .first()
            .waitFor();
        },
      ],
      [
        "contribution-room",
        "/tools",
        async () => {
          await page.locator('[data-financial-tool="room"]').click();
          await page
            .locator("#financialTool-room #financialCalculatorRoot > *")
            .first()
            .waitFor();
        },
      ],
      [
        "purchase-savings",
        "/tools",
        async () => {
          await page.locator('[data-financial-tool="saving"]').click();
          await page.locator("#purchaseSavingsRoot > *").first().waitFor();
        },
      ],
      [
        "savings-projection-populated",
        "/forecast",
        async () => {
          await page.getByLabel("Starting savings · CAD").fill("5000");
          await page.getByLabel("Monthly contribution · CAD").fill("250");
          await page.getByLabel("Annual growth assumption (%)").fill("4");
        },
      ],
      [
        "tax-documents",
        "/reports",
        async () => {
          await page.getByRole("button", { name: "Tax documents" }).click();
          await page.getByRole("dialog").waitFor();
        },
      ],
      [
        "sidebar-customization",
        "/settings",
        async () => {
          await page
            .locator("#settingsWorkspace")
            .getByRole("button", { name: "Customize sidebar", exact: true })
            .click();
          await page.getByRole("dialog").waitFor();
        },
      ],
    ];
    for (const [name, path, perform] of actions.filter(
      ([name]) => !routeFilter || routeFilter.includes(name),
    )) {
      for (const [theme, width] of [
        ["light", 1440],
        ["light", 390],
        ["dark", 1440],
        ["dark", 390],
      ]) {
        try {
          await page.setViewportSize({
            width,
            height: width === 390 ? 844 : 950,
          });
          await page.goto(path);
          await page.locator("body.signed-in").waitFor();
          await page.evaluate((theme) => {
            document.documentElement.dataset.theme = theme;
            localStorage.setItem("hf-theme", theme);
          }, theme);
          await perform();
          await settle();
          await page.screenshot({
            path: join(output, `${name}-${theme}-${width}.png`),
            animations: "disabled",
          });
          results.push({ name, path, theme, width });
          console.log(`${name} ${theme} ${width}: captured`);
        } catch (error) {
          failures.push({ name, path, theme, width, message: String(error) });
          console.log(`${name}: ${String(error).split("\n")[0]}`);
        }
      }
      await writeFile(
        join(output, "results.json"),
        JSON.stringify({ mode, engine, today, results, failures }, null, 2),
      );
    }
  }
} finally {
  await browser.close();
  server.kill();
  if (server.exitCode === null) await once(server, "exit");
  removeVerificationDirectory(directory);
}
