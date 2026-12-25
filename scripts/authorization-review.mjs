import assert from "node:assert/strict";
import { once } from "node:events";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import storage from "../backend/src/database/storage.js";
import { seedAcceptance } from "./dashboard-acceptance-fixtures.mjs";
import {
  createVerificationDirectory,
  removeVerificationDirectory,
  startVerificationServer,
  verificationServerURL,
} from "./verification-browser.mjs";

const [output] = process.argv.slice(2);
if (!output) throw Error("Supply an authorization evidence path.");
const directory = createVerificationDirectory("auth-review-household");
const separate = createVerificationDirectory("auth-review-separate");
const today = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Toronto",
}).format(new Date());
const { avery, morgan } = seedAcceptance(directory, today);
const otherStore = new storage.Store(separate);
try {
  const household = otherStore.load();
  household.users.push({ id: "separate-demo", name: "Separate Demo" });
  otherStore.save(household);
} finally {
  otherStore.close();
}

// Observe the route stack assembled by the real server, including CRUD factories.
const preload = join(directory, "inventory.cjs");
await writeFile(
  preload,
  `
const { writeFileSync } = require("node:fs");
const { join } = require("node:path");
const { application } = require(${JSON.stringify(fileURLToPath(import.meta.resolve("express")))});
const listen = application.listen;
application.listen = function (...args) {
  const routes = this._router.stack.flatMap(({ route }) => {
    if (!route) return [];
    return [route.path].flat().filter(path => typeof path === "string" && path.startsWith("/api/"))
      .flatMap(path => Object.keys(route.methods).map(method => ({
        path, method: method.toUpperCase(),
        requireAuth: route.stack.some(layer => layer.handle.name === "requireAuth"),
      })));
  });
  writeFileSync(join(process.env.HF_DATA_DIR, "routes.json"), JSON.stringify(routes), { mode: 0o600 });
  return listen.apply(this, args);
};
`,
);
const servers = [];
const request = (origin, path, { cookie, method = "GET", data, body } = {}) =>
  fetch(origin + path, {
    method,
    cache: "no-store",
    headers: {
      ...(cookie && { Cookie: cookie }),
      "Content-Type": "application/json",
    },
    body: body ?? (data === undefined ? undefined : JSON.stringify(data)),
  });
try {
  const household = startVerificationServer(
    directory,
    ["avery-demo", "morgan-demo"],
    ["--require", preload],
  );
  servers.push(household);
  const origin = await verificationServerURL(household);
  const other = startVerificationServer(separate, ["separate-demo"]);
  servers.push(other);
  const otherOrigin = await verificationServerURL(other);
  const recorded = JSON.parse(
    await readFile(join(directory, "routes.json"), "utf8"),
  );
  const inventory = new Map();
  for (const route of recorded) {
    const key = `${route.method} ${route.path}`;
    const existing = inventory.get(key);
    inventory.set(key, {
      ...route,
      requireAuth: route.requireAuth || Boolean(existing?.requireAuth),
      registrations: (existing?.registrations ?? 0) + 1,
      fixtureOnly: route.path === "/api/sample-data",
    });
  }
  const publicPolicies = {
    "GET /api/auth/status": "Reports credential mode",
    "GET /api/profiles": "Minimal sign-in directory",
    "POST /api/login": "Password and attempt limit",
    "POST /api/profiles/select": "Private picker or credential/PIN gate",
    "POST /api/register": "First profile only",
    "POST /api/profiles":
      "First profile or configured household; credentials mode requires session",
    "GET /api/auth/invitation": "Valid outstanding invitation",
    "POST /api/auth/invitation": "Valid invitation and new credentials",
    "POST /api/logout": "Clears only the presented session",
  };
  const routes = [...inventory.values()].sort((a, b) =>
    `${a.path} ${a.method}`.localeCompare(`${b.path} ${b.method}`),
  );
  for (const route of routes) {
    if (!route.requireAuth) {
      route.policy =
        publicPolicies[`${route.method} ${route.path}`] ??
        "Inspect conditional guard";
      continue;
    }
    route.policy = "Household session";
    const response = await request(
      origin,
      route.path.replace(/:\w+\??/g, "synthetic-absent"),
      { method: route.method, ...(route.method !== "GET" && { data: {} }) },
    );
    route.anonymousStatus = response.status;
    route.cacheControl = response.headers.get("Cache-Control");
    await response.arrayBuffer();
  }

  const signIn = async (server, userId) => {
    const response = await request(server, "/api/profiles/select", {
      method: "POST",
      data: { userId },
    });
    assert.equal(response.status, 200);
    const setCookie = response.headers.get("Set-Cookie");
    assert.match(setCookie, /HttpOnly/i);
    assert.match(setCookie, /SameSite=Lax/i);
    return setCookie.split(";")[0];
  };
  const first = await signIn(origin, "avery-demo");
  const second = await signIn(origin, "morgan-demo");
  const unrelated = await signIn(otherOrigin, "separate-demo");
  const observations = [];
  const check = async (method, path, expected, options = {}) => {
    const response = await request(options.origin ?? origin, path, {
      ...options,
      method,
    });
    observations.push({
      case: options.label ?? path.split("?")[0],
      method,
      expected,
      status: response.status,
    });
    assert.equal(response.status, expected, options.label ?? path);
    return response;
  };
  await check("GET", "/api/me", 401, {
    origin: otherOrigin,
    cookie: first,
    label: "Session is local to issuing instance",
  });
  const independent = await (
    await check("GET", "/api/me", 200, {
      origin: otherOrigin,
      cookie: unrelated,
      label: "Separate instance has its own profile registry",
    })
  ).json();
  assert.deepEqual(
    independent.householdUsers.map(({ name }) => name),
    ["Separate Demo"],
  );

  const queries = (owner) => new URLSearchParams({ scopeOwner: owner });
  for (const session of [first, second]) {
    await check("GET", `/api/transactions/groceries-0?${queries(avery)}`, 200, {
      cookie: session,
      label: "Both members can select Avery’s reporting view",
    });
    await check(
      "GET",
      `/api/transactions/groceries-0?${queries(morgan)}`,
      404,
      {
        cookie: session,
        label: "Ledger record is absent from Morgan’s reporting view",
      },
    );
  }
  await check("GET", "/api/transactions/groceries-0", 404, {
    origin: otherOrigin,
    cookie: unrelated,
    label: "Ledger record is absent from separate household",
  });

  const view = await (
    await check("POST", "/api/report-views", 200, {
      cookie: first,
      data: {
        name: "Synthetic private report",
        config: { from: today, to: today },
      },
    })
  ).json();
  const reportViews = async (cookie) =>
    (await (await request(origin, "/api/report-views", { cookie })).json())
      .items;
  assert.equal((await reportViews(second)).length, 0);
  await check("DELETE", `/api/report-views/${view.item.id}`, 200, {
    cookie: second,
    label: "Deleting another profile’s saved view is a no-op",
  });
  assert.equal((await reportViews(first)).length, 1);
  await check("DELETE", `/api/report-views/${view.item.id}`, 200, {
    cookie: first,
    label: "Owner removes their saved view",
  });
  assert.equal((await reportViews(first)).length, 0);

  const sessionStatus = await check("GET", "/api/profiles", 200, {
    label: "Public profile list fields",
  });
  const { profiles } = await sessionStatus.json();
  assert.ok(
    profiles.every(
      (profile) => Object.keys(profile).sort().join() === "id,name,pinEnabled",
    ),
  );
  await check("POST", "/api/register", 403, {
    data: {},
    label: "Registration is closed after setup",
  });
  await check("POST", "/api/import-mapping-preview", 400, {
    cookie: first,
    body: "{",
    label: "Unreadable request JSON is rejected as invalid input",
  });
  await check("GET", "/api/tax-documents", 400, {
    cookie: first,
    label: "Tax document list requires a valid year",
  });
  await check("GET", "/api/tax-documents/2025/synthetic-absent", 404, {
    cookie: first,
    label: "Missing tax source is unavailable",
  });
  await check("GET", "/api/attachments/synthetic-absent", 404, {
    cookie: first,
    label: "Missing receipt source is unavailable",
  });
  const pdf = Buffer.from(
    "%PDF-1.4\n% Synthetic authorization fixture\n%%EOF\n",
  );
  const { item: document } = await (
    await check("POST", `/api/tax-documents?${queries(avery)}`, 200, {
      cookie: first,
      data: {
        year: today.slice(0, 4),
        person: avery,
        type: "Tax return",
        filename: "synthetic.pdf",
        data: pdf.toString("base64"),
      },
    })
  ).json();
  const source = `/api/tax-documents/${document.year}/${document.id}`;
  const opened = await check("GET", `${source}?${queries(avery)}`, 200, {
    cookie: second,
    label: "Shared household document is available in its selected owner scope",
  });
  assert.deepEqual(Buffer.from(await opened.arrayBuffer()), pdf);
  assert.match(opened.headers.get("Cache-Control"), /no-store/);
  await check("GET", `${source}?${queries(morgan)}`, 404, {
    cookie: first,
    label: "Protected document is absent from the other reporting view",
  });
  await check("GET", source, 404, {
    origin: otherOrigin,
    cookie: unrelated,
    label: "Protected document is absent from a separate household",
  });
  await check("GET", source, 401, {
    label: "Protected document requires a session",
  });
  const exported = await (
    await check("GET", `/api/export?${queries(avery)}`, 200, {
      cookie: first,
      label: "Financial export excludes credentials and sessions",
    })
  ).json();
  assert.ok(
    !Object.hasOwn(exported, "users") && !Object.hasOwn(exported, "sessions"),
  );
  assert.ok(exported.transactions.some((row) => row.id === "groceries-0"));
  assert.ok(!exported.transactions.some((row) => row.id === "pay-b"));
  await check("GET", "/api/ibkr/connections", 200, {
    cookie: first,
    label: "IBKR configuration list with no provider connection",
  });
  await check("GET", "/api/import-ai/status", 200, {
    cookie: first,
    label: "AI availability with no provider credentials",
  });
  await check("POST", "/api/logout", 200, { cookie: second });
  await check("GET", "/api/me", 401, {
    cookie: second,
    label: "Logout invalidates the session",
  });

  await writeFile(output, JSON.stringify({ routes, observations }, null, 2));
  const failed = routes.filter(
    (route) =>
      route.requireAuth &&
      (route.anonymousStatus !== 401 || route.cacheControl !== "no-store"),
  );
  assert.deepEqual(failed, []);
  assert.ok(
    routes.every((route) => route.policy !== "Inspect conditional guard"),
  );
  console.log(
    `Recorded ${routes.length} distinct API routes and ${observations.length} scoped case observations.`,
  );
} finally {
  for (const server of servers) {
    if (server.exitCode === null) {
      server.kill();
      await once(server, "exit");
    }
  }
  removeVerificationDirectory(directory);
  removeVerificationDirectory(separate);
}
