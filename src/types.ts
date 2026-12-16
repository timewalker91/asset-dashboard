export type AccountType = "BROKERAGE" | "IRA";
export type TradeSide = "BUY" | "SELL" | "DEPOSIT" | "WITHDRAW";

export interface AccountDTO {
  id: string;
  name: string;
  type: AccountType;
  cash: string;
  tradeCount: number;
  positionsValue: string;
  marketValue: string;
  unrealized: string | null;
  realized: string;
}

export interface AssetDTO {
  id: string;
  symbol: string;
  name: string;
  price: string | null;
  priceAsOf: string | null;
  tradeCount: number;
  heldQuantity: string;
}

export interface TradeDTO {
  id: string;
  side: TradeSide;
  quantity: string;
  price: string;
  tradeDate: string;
  note: string | null;
  asset: { id: string; symbol: string; name: string } | null;
  account: { id: string; name: string };
  createdAt: string;
}

export interface HoldingRowDTO {
  assetId: string;
  symbol: string;
  assetName: string;
  quantity: string;
  avgCost: string;
  costBasis: string;
  price: string | null;
  value: string | null;
  unrealized: string | null;
  realized: string;
}

export interface AccountDetailDTO {
  account: AccountDTO;
  holdings: HoldingRowDTO[];
  trades: TradeDTO[];
}

export interface AccountHoldingDTO {
  accountId: string;
  accountName: string;
  quantity: string;
  avgCost: string;
  costBasis: string;
  value: string | null;
  unrealized: string | null;
  realized: string;
}

export interface AssetDetailDTO {
  asset: AssetDTO;
  holdings: AccountHoldingDTO[];
  totals: {
    quantity: string;
    costBasis: string;
    value: string | null;
    unrealized: string | null;
    realized: string;
  };
  trades: TradeDTO[];
}

export interface AllocationRowDTO {
  key: string;
  label: string;
  kind: "cash" | "asset";
  value: string | null;
  pct: string | null;
}

export interface DashboardDTO {
  totals: {
    cash: string;
    positionsValue: string;
    totalValue: string;
    costBasis: string;
    unrealized: string | null;
    realized: string;
    unknownPriceCount: number;
  };
  allocation: AllocationRowDTO[];
  recentTrades: TradeDTO[];
}

export interface PriceRefreshResult {
  updated: number;
  failed: { symbol: string; reason: string }[];
  message: string;
}
