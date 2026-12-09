export interface ProviderContract {
  id: string;
  symbol: string;
  type: "Call" | "Put";
  expiration: string;
  strike: number;
  bid: number;
  ask: number;
  iv: number | null;
  delta: number | null;
  gamma: number | null;
  theta: number | null;
  vega: number | null;
  volume: number | null;
  openInterest: number | null;
  quotedAt: number;
  provider: string;
}
export function usableContracts(contracts: ProviderContract[], symbol: string, now: number) {
  return contracts.filter(
    (c) =>
      c.symbol === symbol &&
      c.provider.trim().length > 0 &&
      Number.isFinite(c.quotedAt) &&
      c.quotedAt <= now &&
      now - c.quotedAt <= 15 * 60000 &&
      [c.bid, c.ask, c.strike].every(Number.isFinite) &&
      c.bid >= 0 &&
      c.ask > 0 &&
      c.ask >= c.bid &&
      c.strike > 0 &&
      Date.parse(c.expiration + "T23:59:59Z") >= now,
  );
}
export function contractMetrics(c: ProviderContract) {
  return {
    midpoint: (c.bid + c.ask) / 2,
    spread: c.ask - c.bid,
    breakeven: c.type === "Call" ? c.strike + c.ask : c.strike - c.ask,
    maxLoss: c.ask * 100,
  };
}
export function toggleContract(selected: string[], id: string) {
  return selected.includes(id)
    ? selected.filter((x) => x !== id)
    : selected.length < 3
      ? [...selected, id]
      : selected;
}
