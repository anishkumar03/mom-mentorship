-- ROI Lifecycle Tracking - Jan 1, 2027
-- Extends evaluation tracking with full lifecycle: purchase → passed → funded → payouts → closed
-- Backward compatible with existing roi_entries data

-- Extend prop_accounts table with evaluation lifecycle fields
ALTER TABLE prop_accounts
  ADD COLUMN IF NOT EXISTS purchase_date DATE,
  ADD COLUMN IF NOT EXISTS purchase_price NUMERIC(10,2),
  ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'eval_active',
  ADD COLUMN IF NOT EXISTS passed_date DATE,
  ADD COLUMN IF NOT EXISTS funded_date DATE,
  ADD COLUMN IF NOT EXISTS funded_account_id TEXT,
  ADD COLUMN IF NOT EXISTS activation_fee NUMERIC(10,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS closed_date DATE,
  ADD COLUMN IF NOT EXISTS closed_reason TEXT,
  ADD COLUMN IF NOT EXISTS is_carried_over BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS notes TEXT;

-- Add constraint for valid status values
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.constraint_column_usage
    WHERE table_name = 'prop_accounts' AND constraint_name = 'prop_accounts_status_check'
  ) THEN
    ALTER TABLE prop_accounts
      ADD CONSTRAINT prop_accounts_status_check
      CHECK (status IN ('eval_active', 'eval_failed', 'passed', 'funded', 'closed'))
      NOT VALID;

    ALTER TABLE prop_accounts VALIDATE CONSTRAINT prop_accounts_status_check;
  END IF;
END
$$;

-- Create account_resets table for tracking reset attempts
CREATE TABLE IF NOT EXISTS account_resets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES prop_accounts(id) ON DELETE CASCADE,
  reset_date DATE NOT NULL,
  reset_fee NUMERIC(10,2),
  new_account_id TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS account_resets_account_id_idx ON account_resets(account_id);
CREATE INDEX IF NOT EXISTS account_resets_reset_date_idx ON account_resets(reset_date);

-- Create account_payouts table for tracking payouts
CREATE TABLE IF NOT EXISTS account_payouts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES prop_accounts(id) ON DELETE CASCADE,
  payout_date DATE NOT NULL,
  amount NUMERIC(10,2) NOT NULL,
  status TEXT NOT NULL DEFAULT 'paid',
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.constraint_column_usage
    WHERE table_name = 'account_payouts' AND constraint_name = 'account_payouts_status_check'
  ) THEN
    ALTER TABLE account_payouts
      ADD CONSTRAINT account_payouts_status_check
      CHECK (status IN ('requested', 'paid', 'denied'))
      NOT VALID;

    ALTER TABLE account_payouts VALIDATE CONSTRAINT account_payouts_status_check;
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS account_payouts_account_id_idx ON account_payouts(account_id);
CREATE INDEX IF NOT EXISTS account_payouts_payout_date_idx ON account_payouts(payout_date);
CREATE INDEX IF NOT EXISTS account_payouts_status_idx ON account_payouts(status);

-- Create account_status_history table for tracking status changes over time
CREATE TABLE IF NOT EXISTS account_status_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES prop_accounts(id) ON DELETE CASCADE,
  status TEXT NOT NULL,
  changed_date DATE NOT NULL,
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.constraint_column_usage
    WHERE table_name = 'account_status_history' AND constraint_name = 'account_status_history_status_check'
  ) THEN
    ALTER TABLE account_status_history
      ADD CONSTRAINT account_status_history_status_check
      CHECK (status IN ('eval_active', 'eval_failed', 'passed', 'funded', 'closed'))
      NOT VALID;

    ALTER TABLE account_status_history VALIDATE CONSTRAINT account_status_history_status_check;
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS account_status_history_account_id_idx ON account_status_history(account_id);
CREATE INDEX IF NOT EXISTS account_status_history_changed_date_idx ON account_status_history(changed_date);

-- Enable RLS on new tables
ALTER TABLE account_resets ENABLE ROW LEVEL SECURITY;
ALTER TABLE account_payouts ENABLE ROW LEVEL SECURITY;
ALTER TABLE account_status_history ENABLE ROW LEVEL SECURITY;

-- RLS Policies - Allow all for now (same pattern as existing tables)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'account_resets' AND policyname = 'account_resets_select_all'
  ) THEN
    CREATE POLICY "account_resets_select_all"
      ON account_resets
      FOR SELECT
      TO anon, authenticated
      USING (true);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'account_resets' AND policyname = 'account_resets_insert_all'
  ) THEN
    CREATE POLICY "account_resets_insert_all"
      ON account_resets
      FOR INSERT
      TO anon, authenticated
      WITH CHECK (true);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'account_resets' AND policyname = 'account_resets_update_all'
  ) THEN
    CREATE POLICY "account_resets_update_all"
      ON account_resets
      FOR UPDATE
      TO anon, authenticated
      USING (true)
      WITH CHECK (true);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'account_resets' AND policyname = 'account_resets_delete_all'
  ) THEN
    CREATE POLICY "account_resets_delete_all"
      ON account_resets
      FOR DELETE
      TO anon, authenticated
      USING (true);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'account_payouts' AND policyname = 'account_payouts_select_all'
  ) THEN
    CREATE POLICY "account_payouts_select_all"
      ON account_payouts
      FOR SELECT
      TO anon, authenticated
      USING (true);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'account_payouts' AND policyname = 'account_payouts_insert_all'
  ) THEN
    CREATE POLICY "account_payouts_insert_all"
      ON account_payouts
      FOR INSERT
      TO anon, authenticated
      WITH CHECK (true);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'account_payouts' AND policyname = 'account_payouts_update_all'
  ) THEN
    CREATE POLICY "account_payouts_update_all"
      ON account_payouts
      FOR UPDATE
      TO anon, authenticated
      USING (true)
      WITH CHECK (true);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'account_payouts' AND policyname = 'account_payouts_delete_all'
  ) THEN
    CREATE POLICY "account_payouts_delete_all"
      ON account_payouts
      FOR DELETE
      TO anon, authenticated
      USING (true);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'account_status_history' AND policyname = 'account_status_history_select_all'
  ) THEN
    CREATE POLICY "account_status_history_select_all"
      ON account_status_history
      FOR SELECT
      TO anon, authenticated
      USING (true);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'account_status_history' AND policyname = 'account_status_history_insert_all'
  ) THEN
    CREATE POLICY "account_status_history_insert_all"
      ON account_status_history
      FOR INSERT
      TO anon, authenticated
      WITH CHECK (true);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'account_status_history' AND policyname = 'account_status_history_update_all'
  ) THEN
    CREATE POLICY "account_status_history_update_all"
      ON account_status_history
      FOR UPDATE
      TO anon, authenticated
      USING (true)
      WITH CHECK (true);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'account_status_history' AND policyname = 'account_status_history_delete_all'
  ) THEN
    CREATE POLICY "account_status_history_delete_all"
      ON account_status_history
      FOR DELETE
      TO anon, authenticated
      USING (true);
  END IF;
END
$$;
