import { useState } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { Why } from "./ui";
import {
  contractMetrics,
  toggleContract,
  usableContracts,
  type ProviderContract,
} from "./analysis/contract-comparison";

export function OptionsScenarioComparison({
  symbol,
  now,
  contracts = [],
}: {
  symbol: string;
  now: number;
  contracts?: ProviderContract[];
}) {
  const available = usableContracts(contracts, symbol, now);
  const [calls, setCalls] = useState<string[]>([]),
    [puts, setPuts] = useState<string[]>([]);
  const selected = available.filter((c) => (c.type === "Call" ? calls : puts).includes(c.id));
  return (
    <div className="border-t border-border p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-xs font-semibold uppercase">Options contract comparison</h3>
        <Why title="Stock direction is not contract profit">
          A rising stock can still leave a Call losing money, and a falling stock can leave a Put
          losing money. The move must overcome the premium, time decay and possible IV decline. A
          stock thesis alone cannot establish that a contract is profitable.
        </Why>
      </div>
      {available.length === 0 ? (
        <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
          Unavailable — no fresh, timestamped options quotes are connected for {symbol}. IV, Greeks
          and Call/Put liquidity cannot be inferred from stock prices.
        </p>
      ) : (
        <>
          <div className="mt-3 grid gap-4 md:grid-cols-2">
            {(["Call", "Put"] as const).map((type) => (
              <div key={type}>
                <h4 className="text-xs font-medium">
                  {type}s · {(type === "Call" ? calls : puts).length} / 3 selected
                </h4>
                <div className="mt-2 max-h-40 space-y-2 overflow-y-auto">
                  {available
                    .filter((c) => c.type === type)
                    .map((c) => {
                      const ids = type === "Call" ? calls : puts;
                      return (
                        <label key={c.id} className="flex items-center gap-2 text-[11px]">
                          <Checkbox
                            checked={ids.includes(c.id)}
                            disabled={ids.length >= 3 && !ids.includes(c.id)}
                            onCheckedChange={() =>
                              type === "Call"
                                ? setCalls(toggleContract(calls, c.id))
                                : setPuts(toggleContract(puts, c.id))
                            }
                          />
                          {c.expiration} · ${c.strike.toFixed(2)} · {c.provider}
                        </label>
                      );
                    })}
                </div>
              </div>
            ))}
          </div>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full whitespace-nowrap text-left text-[10px]">
              <thead>
                <tr>
                  {[
                    "Contract",
                    "Expiration",
                    "Strike",
                    "Bid",
                    "Ask",
                    "Midpoint",
                    "IV",
                    "Delta",
                    "Gamma",
                    "Theta",
                    "Vega",
                    "Volume",
                    "Open interest",
                    "Spread",
                    "Breakeven",
                    "Max loss",
                  ].map((label) => (
                    <th key={label} className="border-b border-border p-2 font-medium">
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {selected.map((c) => {
                  const m = contractMetrics(c);
                  return (
                    <tr key={c.id}>
                      {[
                        c.type,
                        c.expiration,
                        `$${c.strike.toFixed(2)}`,
                        c.bid,
                        c.ask,
                        m.midpoint,
                        c.iv == null ? "—" : `${(c.iv * 100).toFixed(1)}%`,
                        c.delta,
                        c.gamma,
                        c.theta,
                        c.vega,
                        c.volume,
                        c.openInterest,
                        m.spread,
                        m.breakeven,
                        m.maxLoss,
                      ].map((v, i) => (
                        <td key={i} className="border-b border-border p-2 font-mono">
                          {v == null ? "—" : typeof v === "number" ? v.toFixed(2) : v}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-[10px] text-muted-foreground">
            Ask-based entry estimates · one standard 100-share long contract · excludes fees.
            Midpoint is not a guaranteed fill. Quotes:{" "}
            {selected
              .map((c) => `${c.provider} ${new Date(c.quotedAt).toISOString()}`)
              .join(" · ") || "None selected"}
            .
          </p>
        </>
      )}
      <div className="mt-3 flex flex-wrap gap-3">
        {[
          [
            "IV",
            "IV describes the volatility priced into the premium. A fall in IV can reduce both Call and Put values even if the stock moves your way.",
          ],
          [
            "Delta / Gamma",
            "Delta estimates option sensitivity to a small stock move. Gamma describes how Delta changes. Neither is a probability here.",
          ],
          [
            "Theta / Vega",
            "Theta estimates daily time decay; Vega estimates sensitivity to IV changes. These are changing model estimates, not guarantees.",
          ],
          [
            "Liquidity / spread",
            "Bid is what buyers offer; ask is what sellers request. A wide spread or little volume/open interest can make entry and exit costly.",
          ],
          [
            "Breakeven / max loss",
            "At expiration: Call breakeven = strike + entry premium; Put = strike − entry premium. A long option can lose its entire premium. Earlier profit depends on time value and IV too.",
          ],
        ].map(([label, why]) => (
          <span key={label} className="flex items-center text-[10px] text-muted-foreground">
            {label}
            <Why title={label ?? ""}>{why}</Why>
          </span>
        ))}
      </div>
    </div>
  );
}
