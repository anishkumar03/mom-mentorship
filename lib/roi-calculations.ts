/**
 * ROI Lifecycle Calculations
 * Computes metrics, funnel, and expected value for evaluation tracking
 */

export type Account = {
  id: string;
  firm_id?: string;
  firm_name?: string;
  purchase_date: string; // YYYY-MM-DD
  purchase_price: number;
  status: 'eval_active' | 'eval_failed' | 'passed' | 'funded' | 'closed';
  passed_date?: string | null;
  funded_date?: string | null;
  activation_fee?: number;
  closed_date?: string | null;
  is_carried_over?: boolean;
};

export type Reset = {
  account_id: string;
  reset_date: string; // YYYY-MM-DD
  reset_fee: number;
};

export type Payout = {
  account_id: string;
  payout_date: string; // YYYY-MM-DD
  amount: number;
  status: 'requested' | 'paid' | 'denied';
};

export type DateRange = {
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
};

export type Metrics = {
  totalSpend: number;
  totalPayouts: number;
  net: number;
  roiPct: number | null;
  evalsPurchased: number;
  resets: { count: number; amount: number };
  passed: number;
  failedAttempts: number;
  funded: number;
  payoutCount: number;
  attemptPassRate: number | null;
  evalPassRate: number | null;
  fundedToPayoutRate: number | null;
  avgCostPerFunded: number | null;
  avgPayout: number | null;
};

export type FunnelStep = {
  label: string;
  count: number;
  percentage: number;
};

export type Funnel = FunnelStep[];

export type EVMetrics = {
  evPerEval: number;
  evPerAttempt: number;
  payoutChance: number; // 0-100
  avgPayoutPerPayingAccount: number;
  avgCostPerEval: number;
  breakEvenPayoutChance: number; // 0-100
  evalsInGroup: number;
  evalsStillOpen: number;
  hasSmallSample: boolean;
};

function parseDate(dateStr: string | null | undefined): Date {
  if (!dateStr) return new Date(0); // Return epoch for null/undefined dates
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function isInRange(dateStr: string | null | undefined, range: DateRange | null): boolean {
  if (!range || !dateStr) return true;
  const d = parseDate(dateStr);
  const start = parseDate(range.startDate);
  const end = parseDate(range.endDate);
  return d >= start && d <= end;
}

function getMonthRange(year: number, month: number): DateRange {
  const start = new Date(year, month - 1, 1);
  const end = new Date(year, month, 0);
  return {
    startDate: start.toISOString().split('T')[0],
    endDate: end.toISOString().split('T')[0]
  };
}

/**
 * Calculate core metrics for a date range
 * @param accounts Evaluation accounts
 * @param resets All resets
 * @param payouts All payouts
 * @param dateRange Optional date range (null = all time)
 * @param firmFilter Optional firm_id to filter by
 */
export function calculateMetrics(
  accounts: Account[],
  resets: Reset[],
  payouts: Payout[],
  dateRange: DateRange | null = null,
  firmFilter: string | null = null,
  minPurchaseDate: string = '2027-01-01' // Only count purchases from Jan 1, 2027 for lifecycle metrics
): Metrics {
  // Filter accounts
  const filtered = accounts.filter(a => {
    if (firmFilter && a.firm_id !== firmFilter) return false;
    if (a.is_carried_over) return false; // Exclude carried over for lifecycle counts
    if (dateRange && !isInRange(a.purchase_date, dateRange)) return false;
    if (a.purchase_date < minPurchaseDate) return false;
    return true;
  });

  const evalsPurchased = filtered.length;
  const passed = filtered.filter(a => a.status === 'passed' || a.passed_date).length;
  const funded = filtered.filter(a => a.status === 'funded' || a.funded_date).length;

  // Count resets for purchased evals only
  const purchasedIds = new Set(filtered.map(a => a.id));
  const relevantResets = resets.filter(r => purchasedIds.has(r.account_id));
  const resetCount = relevantResets.length;
  const resetAmount = relevantResets.reduce((sum, r) => sum + (r.reset_fee || 0), 0);

  // Failed attempts = resets + (purchased evals that failed without reset)
  const failedAttempts = resetCount + filtered.filter(a => a.status === 'eval_failed' && !relevantResets.some(r => r.account_id === a.id)).length;

  // Calculate spend: purchases + activation fees + resets
  let totalSpend = 0;
  for (const acc of filtered) {
    totalSpend += acc.purchase_price || 0;
    totalSpend += acc.activation_fee || 0;
  }
  totalSpend += resetAmount;

  // Count payouts: only "paid" status, for accounts in group regardless of payout date
  const paidPayouts = payouts.filter(p => {
    if (p.status !== 'paid') return false;
    if (firmFilter && !filtered.find(a => a.id === p.account_id)) return false;
    return purchasedIds.has(p.account_id);
  });

  const totalPayouts = paidPayouts.reduce((sum, p) => sum + (p.amount || 0), 0);
  const payoutCount = paidPayouts.length;

  // Accounts with at least one paid payout
  const accountsWithPayouts = new Set(paidPayouts.map(p => p.account_id));
  const fundedWithPayouts = funded > 0 ? Array.from(accountsWithPayouts).filter(id => filtered.find(a => a.id === id && (a.status === 'funded' || a.funded_date))).length : 0;

  const net = totalPayouts - totalSpend;
  const roiPct = totalSpend > 0 ? (net / totalSpend) * 100 : null;

  const attemptPassRate = evalsPurchased + resetCount > 0 ? (passed / (evalsPurchased + resetCount)) * 100 : null;
  const evalPassRate = evalsPurchased > 0 ? (passed / evalsPurchased) * 100 : null;
  const fundedToPayoutRate = funded > 0 ? (fundedWithPayouts / funded) * 100 : null;
  const avgCostPerFunded = funded > 0 ? totalSpend / funded : null;
  const avgPayout = payoutCount > 0 ? totalPayouts / payoutCount : null;

  return {
    totalSpend: Math.round(totalSpend * 100) / 100,
    totalPayouts: Math.round(totalPayouts * 100) / 100,
    net: Math.round(net * 100) / 100,
    roiPct: roiPct !== null ? Math.round(roiPct * 10) / 10 : null,
    evalsPurchased,
    resets: { count: resetCount, amount: Math.round(resetAmount * 100) / 100 },
    passed,
    failedAttempts,
    funded,
    payoutCount,
    attemptPassRate: attemptPassRate !== null ? Math.round(attemptPassRate * 10) / 10 : null,
    evalPassRate: evalPassRate !== null ? Math.round(evalPassRate * 10) / 10 : null,
    fundedToPayoutRate: fundedToPayoutRate !== null ? Math.round(fundedToPayoutRate * 10) / 10 : null,
    avgCostPerFunded: avgCostPerFunded !== null ? Math.round(avgCostPerFunded * 100) / 100 : null,
    avgPayout: avgPayout !== null ? Math.round(avgPayout * 100) / 100 : null
  };
}

/**
 * Calculate funnel for evaluations purchased in a date range
 */
export function calculateFunnel(
  accounts: Account[],
  resets: Reset[],
  payouts: Payout[],
  dateRange: DateRange,
  firmFilter: string | null = null,
  minPurchaseDate: string = '2027-01-01'
): Funnel {
  // Filter accounts purchased in range
  const purchased = accounts.filter(a => {
    if (a.is_carried_over) return false;
    if (a.purchase_date < minPurchaseDate) return false;
    if (firmFilter && a.firm_id !== firmFilter) return false;
    return isInRange(a.purchase_date, dateRange);
  });

  const purchasedCount = purchased.length;
  if (purchasedCount === 0) {
    return [
      { label: 'Purchased', count: 0, percentage: 0 },
      { label: 'Passed', count: 0, percentage: 0 },
      { label: 'Funded', count: 0, percentage: 0 },
      { label: 'Got Payout', count: 0, percentage: 0 }
    ];
  }

  const purchasedIds = new Set(purchased.map(a => a.id));
  const paidPayouts = payouts.filter(p => p.status === 'paid' && purchasedIds.has(p.account_id));
  const accountsWithPayouts = new Set(paidPayouts.map(p => p.account_id));

  const passed = purchased.filter(a => a.status === 'passed' || a.passed_date).length;
  const funded = purchased.filter(a => a.status === 'funded' || a.funded_date).length;
  const gotPayout = Array.from(accountsWithPayouts).length;

  return [
    { label: 'Purchased', count: purchasedCount, percentage: 100 },
    { label: 'Passed', count: passed, percentage: purchasedCount > 0 ? Math.round((passed / purchasedCount) * 100) : 0 },
    { label: 'Funded', count: funded, percentage: purchasedCount > 0 ? Math.round((funded / purchasedCount) * 100) : 0 },
    { label: 'Got Payout', count: gotPayout, percentage: purchasedCount > 0 ? Math.round((gotPayout / purchasedCount) * 100) : 0 }
  ];
}

/**
 * Calculate expected value metrics
 */
export function calculateEV(
  accounts: Account[],
  resets: Reset[],
  payouts: Payout[],
  dateRange: DateRange,
  firmFilter: string | null = null,
  minPurchaseDate: string = '2027-01-01'
): EVMetrics {
  // Filter accounts purchased in range (same as funnel)
  const purchased = accounts.filter(a => {
    if (a.is_carried_over) return false;
    if (a.purchase_date < minPurchaseDate) return false;
    if (firmFilter && a.firm_id !== firmFilter) return false;
    return isInRange(a.purchase_date, dateRange);
  });

  const evalsInGroup = purchased.length;
  if (evalsInGroup === 0) {
    return {
      evPerEval: 0,
      evPerAttempt: 0,
      payoutChance: 0,
      avgPayoutPerPayingAccount: 0,
      avgCostPerEval: 0,
      breakEvenPayoutChance: 0,
      evalsInGroup: 0,
      evalsStillOpen: 0,
      hasSmallSample: true
    };
  }

  const purchasedIds = new Set(purchased.map(a => a.id));

  // Total cost = purchase + activation + resets
  let totalCost = 0;
  for (const acc of purchased) {
    totalCost += acc.purchase_price || 0;
    totalCost += acc.activation_fee || 0;
  }
  const relevantResets = resets.filter(r => purchasedIds.has(r.account_id));
  totalCost += relevantResets.reduce((sum, r) => sum + (r.reset_fee || 0), 0);

  // Paid payouts
  const paidPayouts = payouts.filter(p => p.status === 'paid' && purchasedIds.has(p.account_id));
  const totalPayouts = paidPayouts.reduce((sum, p) => sum + (p.amount || 0), 0);

  // Accounts with at least one paid payout
  const accountsWithPayouts = new Set(paidPayouts.map(p => p.account_id));
  const payoutChance = evalsInGroup > 0 ? (Array.from(accountsWithPayouts).length / evalsInGroup) * 100 : 0;
  const avgPayoutPerPayingAccount = accountsWithPayouts.size > 0 ? totalPayouts / accountsWithPayouts.size : 0;
  const avgCostPerEval = evalsInGroup > 0 ? totalCost / evalsInGroup : 0;

  // EV calculations
  const evPerEval = avgPayoutPerPayingAccount * (payoutChance / 100) - avgCostPerEval;
  const totalAttempts = evalsInGroup + relevantResets.length;
  const evPerAttempt = totalAttempts > 0 ? (totalPayouts - totalCost) / totalAttempts : 0;

  // Break-even: cost where profit = 0
  // EV = payout_chance * avg_payout - avg_cost
  // 0 = payout_chance * avg_payout - break_even_cost
  // break_even_cost = payout_chance * avg_payout
  const breakEvenPayoutChance = avgPayoutPerPayingAccount > 0 ? (avgCostPerEval / avgPayoutPerPayingAccount) * 100 : 0;

  const evalsStillOpen = purchased.filter(a => a.status === 'eval_active' || a.status === 'eval_failed').length;
  const hasSmallSample = evalsInGroup < 20;

  return {
    evPerEval: Math.round(evPerEval * 100) / 100,
    evPerAttempt: Math.round(evPerAttempt * 100) / 100,
    payoutChance: Math.round(payoutChance * 10) / 10,
    avgPayoutPerPayingAccount: Math.round(avgPayoutPerPayingAccount * 100) / 100,
    avgCostPerEval: Math.round(avgCostPerEval * 100) / 100,
    breakEvenPayoutChance: Math.round(breakEvenPayoutChance * 10) / 10,
    evalsInGroup,
    evalsStillOpen,
    hasSmallSample
  };
}

export { getMonthRange };
