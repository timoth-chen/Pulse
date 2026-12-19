const reportConfigKeys = [
  "from",
  "to",
  "account",
  "category",
  "period",
  "grouping",
  "visual",
  "mode",
  "preset",
] as const;

function reportViewInput(body: { name?: unknown; config?: unknown }) {
  const name = String(body.name || "").trim();
  if (!name || name.length > 80)
    throw new Error("Name the report (80 characters or fewer).");
  const source = body.config;
  const config: Partial<Record<(typeof reportConfigKeys)[number], string>> = {};
  if (source && typeof source === "object") {
    for (const key of reportConfigKeys) {
      const value = (source as Record<string, unknown>)[key];
      if (typeof value === "string") config[key] = value.slice(0, 500);
    }
  }
  return { name, config };
}

module.exports = { reportViewInput };
