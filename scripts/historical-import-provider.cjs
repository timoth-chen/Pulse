"use strict";

const assert = require("node:assert/strict");
const { assertFixtureProfiles, configuredVerificationDirectory } = require("../backend/src/database/verification-storage");

assertFixtureProfiles(configuredVerificationDirectory(), ["avery-demo", "morgan-demo"]);
process.env.OPENAI_API_KEY = "synthetic-provider-fixture";
let screenshotAttempts = 0;
let cleanupAttempts = 0;

function output(value) {
  return Response.json({
    output: [{ content: [{ type: "output_text", text: JSON.stringify(value) }] }],
  });
}

globalThis.fetch = async (url, request) => {
  assert.equal(String(url), "https://api.openai.com/v1/responses");
  const input = JSON.parse(request.body);
  assert.equal(input.store, false);
  if (input.tools) {
    assert.deepEqual(Object.keys(JSON.parse(input.input)), ["merchantDescriptors"]);
    return Response.json({ output: [
      { type: "web_search_call" },
      { content: [{
        type: "output_text", text: "Synthetic source confirms the fixture merchant.",
        annotations: [{ type: "url_citation", url: "https://example.invalid/synthetic", title: "Synthetic source" }],
      }] },
    ] });
  }
  const shape = input.text.format;
  if (shape.name === "pulse_screenshot") {
    screenshotAttempts++;
    if (screenshotAttempts === 1) return new Response(null, { status: 503 });
    const image = input.input[0].content[0].image_url;
    const type = image.split(/[\/;]/)[1];
    const amount = { png: -12.13, jpeg: -23.24, webp: -34.35 }[type];
    assert.ok(amount);
    return output({ transactions: [{
      date: "2026-12-03", merchant: `Synthetic Screenshot ${type}`,
      magnitude: Math.abs(amount), directionText: "Debit", category: null, originalStatement: `SYNTHETIC SCREENSHOT ${type}`, confidence: 1,
    }] });
  }
  assert.equal(shape.name, "pulse_cleanup");
  cleanupAttempts++;
  const source = JSON.parse(input.input[0].content[0].text);
  const lookup = source.merchantWebEvidence !== null;
  assert.equal(Object.hasOwn(shape.schema.properties.proposals.items.properties, "mcc"), lookup);
  if (cleanupAttempts === 1) return new Response(null, { status: 503 });
  const proposal = {
    rowId: source.rows[0].rowId, merchant: "Synthetic Normalized Merchant", category: "Groceries",
    reason: "Synthetic supported label", confidence: 0.95,
  };
  if (cleanupAttempts === 2) return output({ proposals: [{ ...proposal, amount: 1 }] });
  return output({ proposals: [proposal] });
};
