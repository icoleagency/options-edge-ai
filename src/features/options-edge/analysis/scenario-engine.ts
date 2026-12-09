import { atr, computeVWAP, macd, rsi, sma, type Candle } from "./recommendation-engine";

export const scenarioWeights = {
  trend: 2,
  macd: 1.5,
  rsi: 1,
  volume: 1,
  vwap: 1.5,
  location: 1,
  news: 1,
};
export type Criterion = keyof typeof scenarioWeights;
export type ScenarioConfig = {
  weights: Record<Criterion, number>;
  minimumDifference: number;
  dailyMaxHours: number;
  intradayMaxHours: number;
  newsMaxHours: number;
};
export const defaultScenarioConfig: ScenarioConfig = {
  weights: scenarioWeights,
  minimumDifference: 2,
  dailyMaxHours: 96,
  intradayMaxHours: 18,
  newsMaxHours: 72,
};
export type Evidence = {
  key: string;
  label: string;
  direction: "bull" | "bear" | "neutral" | "missing";
  points: number;
  detail: string;
  why: string;
};
export type ScenarioInput = {
  daily: Candle[];
  intraday: Candle[];
  news: { publishedAt: number; sentiment: number }[];
  earnings: { days: number } | null;
  now: number;
};
export const timestamp = (t: Candle["t"]) => (typeof t === "number" ? t : Date.parse(t));
const valid = (c: Candle) =>
  [c.o, c.h, c.l, c.c, c.v].every(Number.isFinite) &&
  c.c > 0 &&
  c.v >= 0 &&
  c.h >= c.l &&
  Number.isFinite(timestamp(c.t));
const fresh = (time: number, now: number, hours: number) =>
  Number.isFinite(time) && time <= now && now - time <= hours * 3600000;
const money = (n: number) => `$${n.toFixed(2)}`;
const session = (c: Candle) =>
  new Date(timestamp(c.t)).toLocaleDateString("en-CA", { timeZone: "America/New_York" });

/** Points describe evidence, not probability. Neutral/missing evidence never earns points. */
export function scoreEvidence(evidence: Evidence[], minimumDifference = 2, sufficient = true) {
  const bull = evidence.filter((e) => e.direction === "bull").reduce((s, e) => s + e.points, 0);
  const bear = evidence.filter((e) => e.direction === "bear").reduce((s, e) => s + e.points, 0);
  const difference = bull - bear;
  const count = evidence.filter((e) => e.direction === "bull" || e.direction === "bear").length;
  const outcome =
    !sufficient || count === 0
      ? "No setup"
      : count < 2 || Math.abs(difference) < minimumDifference
        ? "Mixed conditions"
        : difference > 0
          ? "Bullish bias"
          : "Bearish bias";
  return { bull, bear, difference, outcome };
}

export function compareScenarios(
  input: ScenarioInput,
  config: ScenarioConfig = defaultScenarioConfig,
) {
  const daily = input.daily.filter(valid).sort((a, b) => timestamp(a.t) - timestamp(b.t));
  const last = daily.at(-1);
  const dailyTime = last ? timestamp(last.t) : NaN;
  const dailyFresh = fresh(dailyTime, input.now, config.dailyMaxHours);
  const sufficient = dailyFresh && daily.length >= 50;
  const evidence: Evidence[] = [];
  const add = (
    key: Criterion,
    label: string,
    available: boolean,
    direction: Evidence["direction"],
    detail: string,
    why: string,
  ) =>
    evidence.push({
      key,
      label,
      direction: available ? direction : "missing",
      points:
        available && (direction === "bull" || direction === "bear")
          ? Math.max(0, Math.min(5, config.weights[key]))
          : 0,
      detail: available
        ? detail
        : "Insufficient evidence — missing, stale, or incomplete provider data.",
      why,
    });
  const closes = daily.map((c) => c.c);
  const price = last?.c ?? null;
  const ma20 = sma(closes, 20),
    ma50 = sma(closes, 50);
  const alignedUp = price != null && ma20 != null && ma50 != null && price > ma20 && ma20 > ma50;
  const alignedDown = price != null && ma20 != null && ma50 != null && price < ma20 && ma20 < ma50;
  add(
    "trend",
    "Price trend / moving averages",
    sufficient,
    alignedUp ? "bull" : alignedDown ? "bear" : "neutral",
    `Price ${money(price ?? 0)} · MA20 ${money(ma20 ?? 0)} · MA50 ${money(ma50 ?? 0)}. ${alignedUp ? "Aligned upward." : alignedDown ? "Aligned downward." : "Not aligned."}`,
    "Moving averages smooth daily prices. Price above the 20-day average, above the 50-day average, supports an upward trend; the reverse supports deterioration. Trend and moving averages count once, not twice.",
  );
  const m = macd(closes),
    volatility = atr(daily);
  const deadZone = (volatility ?? (price ?? 0) * 0.01) * 0.05;
  add(
    "macd",
    "MACD / momentum",
    sufficient && m.hist != null,
    (m.hist ?? 0) > deadZone ? "bull" : (m.hist ?? 0) < -deadZone ? "bear" : "neutral",
    `MACD ${(m.macd ?? 0).toFixed(2)} · signal ${(m.signal ?? 0).toFixed(2)} · histogram ${(m.hist ?? 0).toFixed(2)}.`,
    "MACD compares faster and slower price averages. A positive histogram supports upward momentum; a negative histogram supports weakening momentum. Tiny differences below 5% of ATR count as neutral.",
  );
  const r = rsi(closes);
  add(
    "rsi",
    "RSI strength / weakness",
    sufficient && r != null,
    r != null && r >= 55 && r <= 70 ? "bull" : r != null && r >= 30 && r <= 45 ? "bear" : "neutral",
    `RSI ${(r ?? 0).toFixed(1)}. ${r != null && (r > 70 || r < 30) ? "Extreme readings require caution, not an automatic reversal." : "55–70 supports strength; 30–45 supports weakness."}`,
    "RSI measures the balance of recent gains and losses. The middle band is mixed; extreme readings may persist in strong trends and do not guarantee a reversal.",
  );
  const previous = daily.slice(-21, -1);
  const avgVol = previous.length === 20 ? previous.reduce((s, c) => s + c.v, 0) / 20 : 0;
  const relativeVolume = avgVol > 0 && last ? last.v / avgVol : null;
  add(
    "volume",
    "Volume confirmation / relative volume",
    sufficient && relativeVolume != null,
    relativeVolume != null && relativeVolume >= 1.3 && last
      ? last.c > last.o
        ? "bull"
        : last.c < last.o
          ? "bear"
          : "neutral"
      : "neutral",
    `${(relativeVolume ?? 0).toFixed(2)}× preceding 20-bar average. ${last && last.c > last.o ? "Up" : "Down or unchanged"} daily candle.`,
    "At least 1.3× normal volume supports participation in an up or down candle. Volume and relative volume count once. IEX covers one venue, not the entire US market; a partial daily candle can understate volume.",
  );
  const intraday = input.intraday.filter(valid).sort((a, b) => timestamp(a.t) - timestamp(b.t));
  const latestIntraday = intraday.at(-1);
  const intradayTime = latestIntraday ? timestamp(latestIntraday.t) : NaN;
  const currentSession = latestIntraday
    ? intraday.filter((c) => session(c) === session(latestIntraday))
    : [];
  const vwap = computeVWAP(currentSession);
  add(
    "vwap",
    "VWAP hold / rejection",
    !!latestIntraday &&
      currentSession.length >= 5 &&
      vwap != null &&
      fresh(intradayTime, input.now, config.intradayMaxHours),
    latestIntraday && vwap != null
      ? latestIntraday.c > vwap
        ? "bull"
        : latestIntraday.c < vwap
          ? "bear"
          : "neutral"
      : "neutral",
    `Last intraday price ${money(latestIntraday?.c ?? 0)} · session VWAP ${money(vwap ?? 0)}.`,
    "VWAP is the volume-weighted average for the latest New York session only. Above favors buyers, below favors sellers. Being below VWAP is not proof of a rejection pattern; follow-through is still needed.",
  );
  // Use observed prior-session extremes, never the recommendation engine's fallback percentage levels.
  const levelBars = daily.slice(-21, -1);
  const support =
    sufficient && levelBars.length === 20 ? Math.min(...levelBars.map((c) => c.l)) : null;
  const resistance =
    sufficient && levelBars.length === 20 ? Math.max(...levelBars.map((c) => c.h)) : null;
  add(
    "location",
    "Support / resistance break",
    sufficient && support != null && resistance != null,
    price != null && resistance != null && price > resistance
      ? "bull"
      : price != null && support != null && price < support
        ? "bear"
        : "neutral",
    `Prior 20-bar low ${money(support ?? 0)} · high ${money(resistance ?? 0)}. ${price != null && resistance != null && price > resistance ? "Above resistance." : price != null && support != null && price < support ? "Below support." : "Inside the observed range."}`,
    "These levels are the actual low and high of the preceding 20 daily bars, excluding the latest bar. Breaking above or below supports a thesis; holding inside the range is neutral. Levels are not guaranteed barriers.",
  );
  const news = input.news.filter(
    (n) => Number.isFinite(n.sentiment) && fresh(n.publishedAt, input.now, config.newsMaxHours),
  );
  const sentiment = news.length ? news.reduce((s, n) => s + n.sentiment, 0) / news.length : null;
  add(
    "news",
    "News catalysts",
    sentiment != null,
    (sentiment ?? 0) > 0.2 ? "bull" : (sentiment ?? 0) < -0.2 ? "bear" : "neutral",
    `${news.length} timestamped recent headlines · wording score ${(sentiment ?? 0).toFixed(2)}.`,
    "The existing headline keyword check counts positive and negative words. Above +0.2 or below −0.2 adds evidence. It can misread context or relevance; this is not an AI forecast or a success probability.",
  );
  evidence.push({
    key: "earnings",
    label: "Earnings catalysts / event risk",
    direction: input.earnings ? "neutral" : "missing",
    points: 0,
    detail: input.earnings
      ? `Next report in ${input.earnings.days} days. ${input.earnings.days <= 7 ? "Within earnings week — gaps can invalidate either thesis." : "Timing is context, not directional evidence."}`
      : "No upcoming report available; event timing is unconfirmed.",
    why: "Earnings can cause gaps in either direction. Timing never awards bullish or bearish points. Elevated IV and IV crush are possible event risks, not measured IV values.",
  });
  for (const [key, label] of [
    ["iv", "Options implied volatility"],
    ["calls", "Call-side liquidity"],
    ["puts", "Put-side liquidity"],
  ])
    evidence.push({
      key: key ?? "",
      label: label ?? "",
      direction: "missing",
      points: 0,
      detail: "Actual timestamped options data is not connected.",
      why: "A stock thesis is not a contract evaluation. IV, Greeks, bid/ask spreads and liquidity require an actual options quote; stock bars cannot supply them.",
    });
  const scores = scoreEvidence(evidence, config.minimumDifference, sufficient);
  const available = evidence.filter((e) => e.direction !== "missing").length;
  const limitations = [
    "Evidence points are not probabilities or promises of profit.",
    "Indicators are correlated; the scores are not independent votes.",
    "IEX is a partial-market feed; news uses a fallible keyword heuristic.",
    "Options IV, Greeks and liquidity are unavailable; no contract profitability conclusion is possible.",
  ];
  if (!sufficient)
    limitations.unshift(
      "Insufficient evidence: at least 50 valid, timestamped daily bars within the freshness limit are required.",
    );
  if (available < evidence.length)
    limitations.push(
      `${evidence.length - available} checks have missing or stale evidence. Waiting for confirmation may be preferable.`,
    );
  if (input.earnings && input.earnings.days <= 7)
    limitations.push("Earnings within seven days can cause gaps, time-value changes and IV crush.");
  return {
    ...scores,
    evidence,
    available,
    total: evidence.length,
    sufficient,
    price: dailyFresh ? price : null,
    support,
    resistance,
    dailyTime: Number.isFinite(dailyTime) ? dailyTime : null,
    intradayTime: Number.isFinite(intradayTime) ? intradayTime : null,
    limitations,
    bullTrigger:
      resistance != null
        ? `Hold above ${money(resistance)} with expanding volume and daily/intraday alignment.`
        : "Wait for a verified resistance level, a sustained breakout, and volume confirmation.",
    bearTrigger:
      support != null
        ? `Hold below ${money(support)} with selling volume and daily/intraday alignment.`
        : "Wait for a verified support level, a sustained breakdown, and selling-volume confirmation.",
    bullInvalidation:
      support != null
        ? `A sustained loss of ${money(support)} weakens the Call thesis; a failed breakout also conflicts.`
        : "No verified support level — invalidation is not defined.",
    bearInvalidation:
      resistance != null
        ? `A sustained reclaim of ${money(resistance)} weakens the Put thesis; a failed breakdown also conflicts.`
        : "No verified resistance level — invalidation is not defined.",
  };
}
export type ScenarioComparison = ReturnType<typeof compareScenarios>;
