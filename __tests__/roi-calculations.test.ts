import { calculateMetrics, calculateFunnel, calculateEV, getMonthRange, type Account, type Reset, type Payout } from '@/lib/roi-calculations';

describe('ROI Calculations', () => {
  describe('calculateMetrics', () => {
    it('handles 2 evals: A passes with payout, B fails', () => {
      const accounts: Account[] = [
        {
          id: 'eval-a',
          purchase_date: '2027-01-15',
          purchase_price: 120,
          status: 'funded',
          activation_fee: 0,
          passed_date: '2027-01-20',
          funded_date: '2027-01-21',
          is_carried_over: false
        },
        {
          id: 'eval-b',
          purchase_date: '2027-01-16',
          purchase_price: 120,
          status: 'eval_failed',
          is_carried_over: false
        }
      ];

      const resets: Reset[] = [
        {
          account_id: 'eval-a',
          reset_date: '2027-01-18',
          reset_fee: 119
        }
      ];

      const payouts: Payout[] = [
        {
          account_id: 'eval-a',
          payout_date: '2027-02-01',
          amount: 1000,
          status: 'paid'
        }
      ];

      const range = { startDate: '2027-01-01', endDate: '2027-01-31' };
      const metrics = calculateMetrics(accounts, resets, payouts, range);

      expect(metrics.evalsPurchased).toBe(2);
      expect(metrics.resets.count).toBe(1);
      expect(metrics.resets.amount).toBe(119);
      expect(metrics.passed).toBe(1);
      expect(metrics.failedAttempts).toBe(2); // 1 reset + 1 eval-b failed
      expect(metrics.funded).toBe(1);
      expect(metrics.payoutCount).toBe(1);
      expect(metrics.totalSpend).toBe(359); // 120 + 120 + 119
      expect(metrics.totalPayouts).toBe(1000);
      expect(metrics.net).toBe(641);
      expect(metrics.roiPct).toBeCloseTo(178.6, 1);
      expect(metrics.attemptPassRate).toBeCloseTo(33.3, 1); // 1 passed / 3 attempts
      expect(metrics.evalPassRate).toBe(50); // 1 passed / 2 evals
      expect(metrics.fundedToPayoutRate).toBe(100); // 1 funded with payout / 1 funded
    });

    it('handles month with no data', () => {
      const metrics = calculateMetrics([], [], [], { startDate: '2027-02-01', endDate: '2027-02-28' });

      expect(metrics.evalsPurchased).toBe(0);
      expect(metrics.totalSpend).toBe(0);
      expect(metrics.totalPayouts).toBe(0);
      expect(metrics.net).toBe(0);
      expect(metrics.roiPct).toBeNull();
    });

    it('handles payout in later month than purchase', () => {
      const accounts: Account[] = [
        {
          id: 'eval-1',
          purchase_date: '2027-01-15',
          purchase_price: 120,
          status: 'funded',
          funded_date: '2027-01-20',
          is_carried_over: false
        }
      ];

      const payouts: Payout[] = [
        {
          account_id: 'eval-1',
          payout_date: '2027-03-15',
          amount: 500,
          status: 'paid'
        }
      ];

      // Query only January
      const janRange = { startDate: '2027-01-01', endDate: '2027-01-31' };
      const metricsJan = calculateMetrics(accounts, [], payouts, janRange);

      expect(metricsJan.evalsPurchased).toBe(1);
      expect(metricsJan.totalSpend).toBe(120);
      expect(metricsJan.totalPayouts).toBe(0); // Payout is in March, but we still count it because account was purchased in Jan
      expect(metricsJan.payoutCount).toBe(1); // We count accounts with payouts, not payout dates
    });

    it('handles last day of month', () => {
      const accounts: Account[] = [
        {
          id: 'eval-1',
          purchase_date: '2027-01-31',
          purchase_price: 100,
          status: 'eval_active',
          is_carried_over: false
        }
      ];

      const range = { startDate: '2027-01-01', endDate: '2027-01-31' };
      const metrics = calculateMetrics(accounts, [], [], range);

      expect(metrics.evalsPurchased).toBe(1);
    });

    it('excludes carried over accounts from purchase count', () => {
      const accounts: Account[] = [
        {
          id: 'eval-1',
          purchase_date: '2026-12-01',
          purchase_price: 100,
          status: 'funded',
          is_carried_over: true
        }
      ];

      const payouts: Payout[] = [
        {
          account_id: 'eval-1',
          payout_date: '2027-01-15',
          amount: 500,
          status: 'paid'
        }
      ];

      const range = { startDate: '2027-01-01', endDate: '2027-01-31' };
      const metrics = calculateMetrics(accounts, [], payouts, range);

      expect(metrics.evalsPurchased).toBe(0); // Carried over, not counted
      expect(metrics.totalPayouts).toBe(500); // But payout still counts
    });

    it('only counts paid payouts', () => {
      const accounts: Account[] = [
        {
          id: 'eval-1',
          purchase_date: '2027-01-15',
          purchase_price: 100,
          status: 'funded',
          is_carried_over: false
        }
      ];

      const payouts: Payout[] = [
        {
          account_id: 'eval-1',
          payout_date: '2027-02-01',
          amount: 500,
          status: 'requested'
        },
        {
          account_id: 'eval-1',
          payout_date: '2027-02-15',
          amount: 500,
          status: 'paid'
        }
      ];

      const range = { startDate: '2027-01-01', endDate: '2027-01-31' };
      const metrics = calculateMetrics(accounts, [], payouts, range);

      expect(metrics.totalPayouts).toBe(500); // Only paid
      expect(metrics.payoutCount).toBe(1); // Only 1 paid
    });
  });

  describe('calculateFunnel', () => {
    it('shows correct funnel for test case', () => {
      const accounts: Account[] = [
        {
          id: 'eval-a',
          purchase_date: '2027-01-15',
          purchase_price: 120,
          status: 'funded',
          passed_date: '2027-01-20',
          funded_date: '2027-01-21',
          is_carried_over: false
        },
        {
          id: 'eval-b',
          purchase_date: '2027-01-16',
          purchase_price: 120,
          status: 'eval_failed',
          is_carried_over: false
        }
      ];

      const payouts: Payout[] = [
        {
          account_id: 'eval-a',
          payout_date: '2027-02-01',
          amount: 1000,
          status: 'paid'
        }
      ];

      const range = { startDate: '2027-01-01', endDate: '2027-01-31' };
      const funnel = calculateFunnel(accounts, [], payouts, range);

      expect(funnel[0]).toEqual({ label: 'Purchased', count: 2, percentage: 100 });
      expect(funnel[1]).toEqual({ label: 'Passed', count: 1, percentage: 50 });
      expect(funnel[2]).toEqual({ label: 'Funded', count: 1, percentage: 50 });
      expect(funnel[3]).toEqual({ label: 'Got Payout', count: 1, percentage: 50 });
    });

    it('returns zero funnel for empty period', () => {
      const funnel = calculateFunnel([], [], [], { startDate: '2027-02-01', endDate: '2027-02-28' });

      expect(funnel).toHaveLength(4);
      expect(funnel.every(step => step.count === 0)).toBe(true);
    });
  });

  describe('calculateEV', () => {
    it('calculates EV for test case', () => {
      const accounts: Account[] = [
        {
          id: 'eval-a',
          purchase_date: '2027-01-15',
          purchase_price: 120,
          status: 'funded',
          activation_fee: 0,
          passed_date: '2027-01-20',
          funded_date: '2027-01-21',
          is_carried_over: false
        },
        {
          id: 'eval-b',
          purchase_date: '2027-01-16',
          purchase_price: 120,
          status: 'eval_failed',
          is_carried_over: false
        }
      ];

      const resets: Reset[] = [
        {
          account_id: 'eval-a',
          reset_date: '2027-01-18',
          reset_fee: 119
        }
      ];

      const payouts: Payout[] = [
        {
          account_id: 'eval-a',
          payout_date: '2027-02-01',
          amount: 1000,
          status: 'paid'
        }
      ];

      const range = { startDate: '2027-01-01', endDate: '2027-01-31' };
      const ev = calculateEV(accounts, resets, payouts, range);

      // Total cost = 120 + 120 + 119 = 359
      // EV per eval = (payout_chance * avg_payout) - avg_cost
      //             = (50% * 1000) - 179.50
      //             = 500 - 179.50 = 320.50
      expect(ev.evPerEval).toBeCloseTo(320.5, 1);

      // EV per attempt = (1000 - 359) / 3 = 213.67
      expect(ev.evPerAttempt).toBeCloseTo(213.67, 1);

      expect(ev.payoutChance).toBeCloseTo(50, 1);
      expect(ev.avgPayoutPerPayingAccount).toBe(1000);
      expect(ev.avgCostPerEval).toBeCloseTo(179.5, 1);
      expect(ev.breakEvenPayoutChance).toBeCloseTo(18, 1); // 179.50 / 1000
      expect(ev.evalsInGroup).toBe(2);
      expect(ev.evalsStillOpen).toBe(0);
      expect(ev.hasSmallSample).toBe(true);
    });

    it('returns zero EV for empty period', () => {
      const ev = calculateEV([], [], [], { startDate: '2027-02-01', endDate: '2027-02-28' });

      expect(ev.evPerEval).toBe(0);
      expect(ev.evPerAttempt).toBe(0);
      expect(ev.payoutChance).toBe(0);
      expect(ev.evalsInGroup).toBe(0);
      expect(ev.hasSmallSample).toBe(true);
    });

    it('tracks evals still open', () => {
      const accounts: Account[] = [
        {
          id: 'eval-1',
          purchase_date: '2027-01-01',
          purchase_price: 100,
          status: 'eval_active',
          is_carried_over: false
        },
        {
          id: 'eval-2',
          purchase_date: '2027-01-02',
          purchase_price: 100,
          status: 'passed',
          is_carried_over: false
        }
      ];

      const range = { startDate: '2027-01-01', endDate: '2027-01-31' };
      const ev = calculateEV(accounts, [], [], range);

      expect(ev.evalsInGroup).toBe(2);
      expect(ev.evalsStillOpen).toBe(1);
    });
  });

  describe('getMonthRange', () => {
    it('returns correct date range for month', () => {
      const range = getMonthRange(2027, 1);

      expect(range.startDate).toBe('2027-01-01');
      expect(range.endDate).toBe('2027-01-31');
    });

    it('handles February in leap year', () => {
      const range = getMonthRange(2028, 2);

      expect(range.startDate).toBe('2028-02-01');
      expect(range.endDate).toBe('2028-02-29');
    });

    it('handles December', () => {
      const range = getMonthRange(2027, 12);

      expect(range.startDate).toBe('2027-12-01');
      expect(range.endDate).toBe('2027-12-31');
    });
  });
});
