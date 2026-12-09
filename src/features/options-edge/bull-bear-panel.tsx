import { useEffect, useMemo, useState } from "react";
import { BookOpen, Scale, Settings2, TrendingDown, TrendingUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { useDashboard } from "./dashboard-context";
import { useBars, useIntradayBars } from "./use-bars";
import { useCompanyNews, useEarningsInfo } from "./use-finnhub";
import { Panel, DataState, Why } from "./ui";
import { OptionsScenarioComparison } from "./options-scenario-comparison";
import {
  compareScenarios,
  defaultScenarioConfig,
  type Criterion,
  type Evidence,
  type ScenarioComparison,
} from "./analysis/scenario-engine";

export function BullBearPanel() {
  const { selectedSymbol } = useDashboard();
  const { bars, state } = useBars(selectedSymbol);
  const { bars: intraday } = useIntradayBars(selectedSymbol);
  const { items } = useCompanyNews(selectedSymbol);
  const { earnings } = useEarningsInfo(selectedSymbol);
  const [now, setNow] = useState(0);
  const [config, setConfig] = useState(defaultScenarioConfig);
  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(id);
  }, []);
  const rec = useMemo(
    () => compareScenarios({ daily: bars, intraday, news: items, earnings, now }, config),
    [bars, intraday, items, earnings, now, config],
  );
  const [teaching, setTeaching] = useState(false);
  const max = Object.values(config.weights).reduce((s, n) => s + n, 0);
  return (
    <Panel
      title="Bull vs Bear Intelligence Engine"
      eyebrow={`${selectedSymbol} · evidence comparison`}
      action={
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="sm"
            className="h-7 gap-1 px-2 text-[10px]"
            onClick={() => setTeaching(true)}
          >
            <BookOpen className="size-3" />
            Teach Me
          </Button>
          <Dialog>
            <DialogTrigger asChild>
              <Button variant="ghost" size="icon" className="size-7" aria-label="Scoring criteria">
                <Settings2 className="size-3.5" />
              </Button>
            </DialogTrigger>
            <DialogContent className="max-h-[85vh] overflow-y-auto">
              <DialogHeader>
                <DialogTitle>Scoring criteria</DialogTitle>
                <DialogDescription>
                  Points measure observed evidence, never probability. Neutral, missing and stale
                  checks earn zero. Correlated checks are grouped.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-3">
                {(Object.keys(config.weights) as Criterion[]).map((key) => (
                  <label key={key} className="flex items-center justify-between gap-3 text-xs">
                    <span className="capitalize">{key} maximum points</span>
                    <Input
                      aria-label={`${key} maximum points`}
                      type="number"
                      min="0"
                      max="5"
                      step="0.5"
                      value={config.weights[key]}
                      className="h-8 w-20"
                      onChange={(e) => {
                        const value = Number(e.target.value);
                        if (Number.isFinite(value))
                          setConfig((c) => ({
                            ...c,
                            weights: { ...c.weights, [key]: Math.min(5, Math.max(0, value)) },
                          }));
                      }}
                    />
                  </label>
                ))}
                <label className="flex items-center justify-between gap-3 text-xs">
                  Minimum evidence difference
                  <Input
                    aria-label="Minimum evidence difference"
                    type="number"
                    min="0.5"
                    max="20"
                    step="0.5"
                    className="h-8 w-20"
                    value={config.minimumDifference}
                    onChange={(e) => {
                      const value = Number(e.target.value);
                      if (Number.isFinite(value))
                        setConfig((c) => ({
                          ...c,
                          minimumDifference: Math.max(0.5, Math.min(20, value)),
                        }));
                    }}
                  />
                </label>
                <p className="text-[11px] leading-relaxed text-muted-foreground">
                  A bias requires 50 valid recent daily bars, at least two directional checks, and a
                  difference of {config.minimumDifference} points. Otherwise: Mixed conditions, or
                  No setup when there is no usable directional evidence. Daily bars expire after{" "}
                  {config.dailyMaxHours} hours (weekend allowance), intraday after{" "}
                  {config.intradayMaxHours} hours, headlines after {config.newsMaxHours} hours. Bar
                  times are interval start times, not a real-time quote guarantee.
                </p>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setConfig(defaultScenarioConfig)}
                >
                  Restore defaults
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        </div>
      }
    >
      {state !== "ok" ? (
        <DataState state={state} compact />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-3">
            <Scale className="size-4 text-primary" />
            <b
              className={cn(
                "text-xs",
                rec.outcome === "Bullish bias"
                  ? "text-positive"
                  : rec.outcome === "Bearish bias"
                    ? "text-negative"
                    : "text-warning",
              )}
            >
              {rec.outcome}
            </b>
            <span className="text-[10px] text-warning">
              {rec.sufficient
                ? rec.available < rec.total
                  ? "Partial data · insufficient evidence for a complete assessment"
                  : "Timestamped provider evidence"
                : "Insufficient evidence · missing or stale history"}
            </span>
            {rec.price != null && (
              <span className="ml-auto font-mono text-xs">${rec.price.toFixed(2)}</span>
            )}
          </div>
          <div className="grid grid-cols-2 gap-px border-b border-border bg-border md:grid-cols-4">
            <Metric
              label="Bullish evidence score"
              value={`${rec.bull.toFixed(1)} / ${max.toFixed(1)} pts`}
              tone="bull"
            />
            <Metric
              label="Bearish evidence score"
              value={`${rec.bear.toFixed(1)} / ${max.toFixed(1)} pts`}
              tone="bear"
            />
            <Metric
              label="Evidence difference"
              value={`${rec.difference > 0 ? "+" : ""}${rec.difference.toFixed(1)} pts`}
            />
            <Metric label="Data completeness" value={`${rec.available} / ${rec.total} checks`} />
          </div>
          <div className="grid divide-y divide-border lg:grid-cols-2 lg:divide-x lg:divide-y-0">
            <ScenarioSide side="bull" rec={rec} />
            <ScenarioSide side="bear" rec={rec} />
          </div>
          <div className="border-t border-border bg-secondary/20 p-4">
            <h3 className="text-xs font-semibold">
              Neutral scenario · when waiting is preferable
              <Why title="Why wait?">
                Missing or stale data, conflicting daily and intraday signals, weak participation,
                or an earnings gap can make either thesis unreliable. No setup is a valid
                conclusion; a higher evidence score does not oblige you to trade.
              </Why>
            </h3>
            <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
              {!rec.sufficient
                ? "Wait for recent timestamped daily history before using either scenario."
                : rec.outcome === "Mixed conditions" || rec.outcome === "No setup"
                  ? "Neither side clears the evidence rules. Wait for a sustained range break with volume and aligned timeframes."
                  : "Even with a directional bias, wait if the trigger has not held, price is extended, or contract costs and event risk are unverified."}
            </p>
          </div>
          <div className="border-t border-border p-4">
            <h3 className="text-[10px] font-semibold uppercase">Confidence limitations</h3>
            <ul className="mt-2 space-y-1 text-[10px] leading-relaxed text-muted-foreground">
              {rec.limitations.map((text) => (
                <li key={text}>• {text}</li>
              ))}
            </ul>
            <p className="mt-3 break-words font-mono text-[9px] text-muted-foreground">
              Alpaca IEX · latest daily bar:{" "}
              {rec.dailyTime ? new Date(rec.dailyTime).toISOString() : "Unavailable"} · intraday:{" "}
              {rec.intradayTime ? new Date(rec.intradayTime).toISOString() : "Unavailable"}
            </p>
          </div>
        </>
      )}
      <OptionsScenarioComparison key={selectedSymbol} symbol={selectedSymbol} now={now} />
      <Dialog open={teaching} onOpenChange={setTeaching}>
        <DialogContent className="max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Teach Me · {selectedSymbol}</DialogTitle>
            <DialogDescription>
              Evidence is a framework for asking better questions, not a prediction.
            </DialogDescription>
          </DialogHeader>
          {state !== "ok" ? (
            <p className="text-sm text-muted-foreground">
              There is no available market history to explain yet. Neither thesis is supported
              without actual data.
            </p>
          ) : (
            <div className="space-y-4 text-xs leading-relaxed">
              <Teach
                title="Why bullish evidence exists"
                evidence={rec.evidence.filter((e) => e.direction === "bull")}
              />
              <Teach
                title="Why bearish evidence exists"
                evidence={rec.evidence.filter((e) => e.direction === "bear")}
              />
              <div>
                <b>Which side is stronger?</b>
                <p className="mt-1 text-muted-foreground">
                  {!rec.sufficient
                    ? "Neither can be assessed reliably with stale or incomplete daily history."
                    : rec.bull === rec.bear
                      ? "The evidence is tied."
                      : `${rec.bull > rec.bear ? "Bullish" : "Bearish"} checks earn more points, but the conclusion is ${rec.outcome.toLowerCase()}.`}{" "}
                  Scores are not odds of success.
                </p>
              </div>
              <div>
                <b>What could change the conclusion?</b>
                <p className="mt-1 text-muted-foreground">
                  {rec.bullTrigger} Alternatively: {rec.bearTrigger} New headlines, earnings, or
                  daily/VWAP disagreement can change the balance.
                </p>
              </div>
              <div>
                <b>Why waiting might be appropriate</b>
                <p className="mt-1 text-muted-foreground">
                  Triggers need confirmation, options data is missing, and time decay or falling IV
                  can outweigh a correct stock thesis. A Call needs enough upside to cover its cost;
                  a Put needs enough downside. Neither is guaranteed to profit.
                </p>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </Panel>
  );
}
function Metric({ label, value, tone }: { label: string; value: string; tone?: "bull" | "bear" }) {
  return (
    <div className="min-w-0 bg-card p-3">
      <p className="text-[9px] uppercase text-muted-foreground">{label}</p>
      <p
        className={cn(
          "mt-2 font-mono text-sm font-semibold",
          tone === "bull" ? "text-positive" : tone === "bear" ? "text-negative" : "text-foreground",
        )}
      >
        {value}
      </p>
    </div>
  );
}
function ScenarioSide({ side, rec }: { side: "bull" | "bear"; rec: ScenarioComparison }) {
  const bullish = side === "bull";
  const support = rec.evidence.filter((e) => e.direction === side);
  const conflict = rec.evidence.filter((e) => e.direction === (bullish ? "bear" : "bull"));
  const missing = rec.evidence.filter(
    (e) => e.direction === "neutral" || e.direction === "missing",
  );
  const Icon = bullish ? TrendingUp : TrendingDown;
  return (
    <div className="min-w-0 p-4">
      <h3
        className={cn(
          "flex items-center gap-2 text-sm font-semibold",
          bullish ? "text-positive" : "text-negative",
        )}
      >
        <Icon className="size-4" />
        {bullish ? "Bullish" : "Bearish"} Scenario
      </h3>
      <p className="mt-1 text-[10px] text-muted-foreground">
        What would support a {bullish ? "Call" : "Put"} thesis?
      </p>
      <EvidenceGroup
        title="Supporting evidence"
        evidence={support}
        empty="No supporting directional evidence."
      />
      <EvidenceGroup
        title="Conflicting evidence"
        evidence={conflict}
        empty="No opposing directional evidence observed; this is not confirmation."
      />
      <EvidenceGroup
        title="Missing confirmation / neutral checks"
        evidence={missing}
        empty="No missing checks."
      />
      <div className="mt-4 space-y-3 border-t border-border pt-3 text-[11px] leading-relaxed">
        <Detail
          label="Key price levels"
          text={`Support ${rec.support == null ? "unverified" : `$${rec.support.toFixed(2)}`} · Resistance ${rec.resistance == null ? "unverified" : `$${rec.resistance.toFixed(2)}`}`}
        />
        <Detail label="Potential trigger" text={bullish ? rec.bullTrigger : rec.bearTrigger} />
        <Detail label="Invalidation" text={bullish ? rec.bullInvalidation : rec.bearInvalidation} />
        <Detail
          label="Catalyst risks"
          text={
            rec.evidence.find((e) => e.key === "earnings")?.detail ?? "Earnings timing unconfirmed."
          }
        />
      </div>
    </div>
  );
}
function EvidenceGroup({
  title,
  evidence,
  empty,
}: {
  title: string;
  evidence: Evidence[];
  empty: string;
}) {
  return (
    <div className="mt-4">
      <h4 className="text-[9px] font-semibold uppercase text-muted-foreground">{title}</h4>
      {evidence.length ? (
        <ul className="mt-2 space-y-3">
          {evidence.map((e) => (
            <li key={e.key}>
              <div className="flex flex-wrap items-center gap-1">
                <b className="text-[11px]">{e.label}</b>
                <Why title={`Why: ${e.label}`}>{e.why}</Why>
                <span className="ml-auto font-mono text-[9px] text-muted-foreground">
                  {e.direction === "missing" ? "Unavailable" : `${e.points.toFixed(1)} pts`}
                </span>
              </div>
              <p className="mt-1 text-[10px] leading-relaxed text-muted-foreground">{e.detail}</p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-[10px] text-muted-foreground">{empty}</p>
      )}
    </div>
  );
}
function Detail({ label, text }: { label: string; text: string }) {
  return (
    <div>
      <h4 className="text-[9px] font-semibold uppercase text-muted-foreground">{label}</h4>
      <p className="mt-1 text-muted-foreground">{text}</p>
    </div>
  );
}
function Teach({ title, evidence }: { title: string; evidence: Evidence[] }) {
  return (
    <div>
      <b>{title}</b>
      <p className="mt-1 text-muted-foreground">
        {evidence.length
          ? evidence.map((e) => `${e.label}: ${e.detail}`).join(" ")
          : "No directional checks currently support this side."}
      </p>
    </div>
  );
}
