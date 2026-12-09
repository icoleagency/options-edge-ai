import { test } from "node:test";
import assert from "node:assert/strict";
import {
  compareScenarios,
  defaultScenarioConfig,
  scoreEvidence,
  type Evidence,
  type ScenarioInput,
} from "./scenario-engine";
import {
  contractMetrics,
  toggleContract,
  usableContracts,
  type ProviderContract,
} from "./contract-comparison";

const now = Date.parse("2026-12-09T05:00:00Z");
// Synthetic fixtures exist only in tests, never in the application.
const input: ScenarioInput = {
  now,
  daily: Array.from({ length: 60 }, (_, i) => ({
    t: now - (60 - i) * 86400000,
    o: 100 + i,
    c: 101 + i,
    h: 102 + i,
    l: 99 + i,
    v: 1000,
  })),
  intraday: [],
  news: [],
  earnings: null,
};
const fact = (direction: Evidence["direction"], points: number): Evidence => ({
  key: direction,
  label: direction,
  direction,
  points,
  detail: "",
  why: "",
});

test("bullish and bearish evidence are separate point sums, not percentages", () => {
  const s = scoreEvidence([fact("bull", 2), fact("bear", 1.5), fact("neutral", 0)]);
  assert.equal(s.bull, 2);
  assert.equal(s.bear, 1.5);
  assert.equal(s.difference, 0.5);
  assert.equal(s.outcome, "Mixed conditions");
});
test("no directional evidence allows No setup", () =>
  assert.equal(scoreEvidence([fact("neutral", 0)]).outcome, "No setup"));
test("a bias needs two directional checks and the configured difference", () => {
  assert.equal(scoreEvidence([fact("bull", 5)]).outcome, "Mixed conditions");
  assert.equal(scoreEvidence([fact("bull", 2), fact("bull", 1)]).outcome, "Bullish bias");
  assert.equal(scoreEvidence([fact("bear", 2), fact("bear", 1)]).outcome, "Bearish bias");
  assert.equal(scoreEvidence([fact("bull", 2), fact("bull", 1)], 4).outcome, "Mixed conditions");
});
test("stale or fewer than 50 daily bars cannot generate a directional bias", () => {
  assert.equal(compareScenarios({ ...input, now: now + 5 * 86400000 }).outcome, "No setup");
  assert.equal(compareScenarios({ ...input, daily: input.daily.slice(-49) }).sufficient, false);
  assert.equal(
    compareScenarios({ ...input, daily: input.daily.map((c) => ({ ...c, t: "invalid" })) }).outcome,
    "No setup",
  );
});
test("missing options are unavailable and never fabricated", () => {
  const r = compareScenarios(input);
  for (const key of ["iv", "calls", "puts"]) {
    const e = r.evidence.find((e) => e.key === key);
    assert.equal(e?.direction, "missing");
    assert.equal(e?.points, 0);
  }
});
test("key price levels come from observed preceding 20 bars", () => {
  const r = compareScenarios(input);
  assert.equal(r.support, 138);
  assert.equal(r.resistance, 160);
  assert.equal(compareScenarios({ ...input, daily: [] }).support, null);
});
test("configurable weights contribute exactly their assigned points", () => {
  const r = compareScenarios(input, {
    ...defaultScenarioConfig,
    weights: { ...defaultScenarioConfig.weights, trend: 4 },
  });
  assert.equal(r.evidence.find((e) => e.key === "trend")?.points, 4);
});
test("stale headlines and intraday bars cannot add score", () => {
  const r = compareScenarios({
    ...input,
    news: [{ publishedAt: now - 73 * 3600000, sentiment: 1 }],
    intraday: input.daily.slice(-6),
  });
  assert.equal(r.evidence.find((e) => e.key === "news")?.direction, "missing");
  assert.equal(r.evidence.find((e) => e.key === "vwap")?.direction, "missing");
});
test("earnings within 7 days is nondirectional risk, not a measured IV claim", () => {
  const e = compareScenarios({ ...input, earnings: { days: 7 } }).evidence.find(
    (e) => e.key === "earnings",
  );
  assert.equal(e?.points, 0);
  assert.equal(e?.direction, "neutral");
  assert.ok(e?.detail.includes("Within earnings week"));
});
const contract: ProviderContract = {
  id: "c",
  symbol: "NVDA",
  type: "Call",
  expiration: "2026-12-18",
  strike: 100,
  bid: 2,
  ask: 3,
  iv: null,
  delta: null,
  gamma: null,
  theta: null,
  vega: null,
  volume: null,
  openInterest: null,
  quotedAt: now,
  provider: "Test fixture",
};
test("contract comparison permits at most three contracts per side", () => {
  const selected = toggleContract(toggleContract(toggleContract([], "a"), "b"), "c");
  assert.deepEqual(toggleContract(selected, "d"), ["a", "b", "c"]);
  assert.deepEqual(toggleContract(selected, "b"), ["a", "c"]);
});
test("options comparison requires timestamped fresh same-ticker provider quotes", () => {
  assert.equal(usableContracts([contract], "NVDA", now).length, 1);
  assert.equal(usableContracts([contract], "AAPL", now).length, 0);
  assert.equal(usableContracts([contract], "NVDA", now + 16 * 60000).length, 0);
  assert.equal(usableContracts([{ ...contract, quotedAt: NaN }], "NVDA", now).length, 0);
});
test("long contract calculations include midpoint spread expiration breakeven and maximum premium loss", () => {
  assert.deepEqual(contractMetrics(contract), {
    midpoint: 2.5,
    spread: 1,
    breakeven: 103,
    maxLoss: 300,
  });
  assert.equal(contractMetrics({ ...contract, type: "Put" }).breakeven, 97);
});
