// Wallet math ported 1:1 from the VibeShort app
// (lib/models/vibe_wallet.dart). The ledger
// (vibeshort_transactions) is the source of truth for every
// balance; the wallet doc (vibeshort_wallets/{uid}) only holds a
// cached copy that must be refreshed in the same batch as any
// ledger change — exactly what the app's admin flow does.

export interface VibeTx {
  id: string;
  userId: string;
  type: string;
  amount: number;
  currency: string;
  status: string;
  idempotencyKey: string;
  reference: string;
}

export interface WalletBalances {
  pending: number;
  available: number;
  paid: number;
}

/** Port of WalletBalances.fromTransactions (Dart). */
export function balancesFromTransactions(
  txs: VibeTx[],
  statusOverrides: Record<string, string> = {},
): WalletBalances {
  let pending = 0;
  let available = 0;
  let paid = 0;
  for (const raw of txs) {
    const t = statusOverrides[raw.id]
      ? { ...raw, status: statusOverrides[raw.id] }
      : raw;
    switch (t.status) {
      case "pending":
        if (t.type === "withdrawal") {
          // A pending withdrawal HOLDS funds: its (negative)
          // amount reduces what is available.
          available += t.amount;
        } else {
          pending += t.amount;
        }
        break;
      case "available":
        available += t.amount;
        break;
      case "paid":
        if (t.type === "withdrawal") paid += -t.amount;
        break;
      default:
        // 'reversed' / 'rejected' count towards nothing.
        break;
    }
  }
  return { pending, available, paid };
}

/** 1,000 coins = Rs 100, i.e. 10 coins = Rs 1 (CoinRules). */
export const COINS_PER_RUPEE = 10;

export function formatPkr(amount: number): string {
  const whole = Math.round(amount);
  const sign = whole < 0 ? "-" : "";
  const digits = Math.abs(whole).toString();
  let grouped = "";
  for (let i = 0; i < digits.length; i++) {
    if (i > 0 && (digits.length - i) % 3 === 0) grouped += ",";
    grouped += digits[i];
  }
  return `${sign}Rs ${grouped}`;
}

export function formatCoins(coins: number): string {
  const whole = Math.round(coins);
  const sign = whole < 0 ? "-" : "";
  const digits = Math.abs(whole).toString();
  let grouped = "";
  for (let i = 0; i < digits.length; i++) {
    if (i > 0 && (digits.length - i) % 3 === 0) grouped += ",";
    grouped += digits[i];
  }
  return `${sign}${grouped}`;
}

export function pkrToCoins(pkr: number): number {
  return Math.round(pkr * COINS_PER_RUPEE);
}
