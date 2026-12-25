"use strict";

const { assertFixtureProfiles, configuredVerificationDirectory } = require("../backend/src/database/verification-storage");
assertFixtureProfiles(configuredVerificationDirectory(), ["avery-demo", "morgan-demo"]);
const net = require("node:net");
const model = require("../backend/src/modules/investments/ibkr-flex");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const providerXml = readFileSync(join(__dirname, "mandatory-completion-flex.xml"), "utf8");

// Route only the exact synthetic Flex request in memory. All outbound providers are denied.
model.report = connection => {
  if (connection.accountId !== "completion-flex" || connection.queryId !== "77" || connection.token !== "1000000000")
    throw Error("The review host only supports the preconfigured synthetic Flex connection.");
  return Promise.resolve(providerXml);
};
net.Socket.prototype.connect = () => { throw Error("Outbound connections are disabled in the review server."); };
globalThis.fetch = async () => { throw Error("External providers are disabled in the review server."); };
