import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

function getSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  );
}

export async function GET(req: Request) {
  const supabase = getSupabase();
  const url = new URL(req.url);
  const firmId = url.searchParams.get("firm_id");
  const status = url.searchParams.get("status");
  const month = url.searchParams.get("month");

  let query = supabase
    .from("prop_accounts")
    .select("*")
    .order("purchase_date", { ascending: false });

  if (firmId && firmId !== "all") {
    query = query.eq("firm_id", firmId);
  }

  if (status && status !== "all") {
    query = query.eq("status", status);
  }

  // Filter by month for table display (but not for metrics calculation)
  if (month) {
    const [year, monthNum] = month.split("-").map(Number);
    const start = new Date(year, monthNum - 1, 1);
    const end = new Date(year, monthNum, 0);
    const startStr = start.toISOString().split("T")[0];
    const endStr = end.toISOString().split("T")[0];
    query = query
      .gte("purchase_date", startStr)
      .lte("purchase_date", endStr);
  }
  // Month filtering only applies to KPI metrics calculations

  const { data, error } = await query;

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  // Get firm names
  const { data: firmsData } = await supabase
    .from("prop_firms")
    .select("id, name");
  const firmMap: Record<string, string> = {};
  (firmsData ?? []).forEach((f: any) => {
    firmMap[f.id] = f.name;
  });

  // Enrich with totals
  const enriched = await Promise.all(
    (data ?? []).map(async (account: any) => {
      const [resetsRes, payoutsRes] = await Promise.all([
        supabase
          .from("account_resets")
          .select("reset_fee")
          .eq("account_id", account.id),
        supabase
          .from("account_payouts")
          .select("amount")
          .eq("account_id", account.id)
          .eq("status", "paid")
      ]);

      const resetTotal = (resetsRes.data ?? []).reduce(
        (sum: number, r: any) => sum + (r.reset_fee || 0),
        0
      );
      const payoutTotal = (payoutsRes.data ?? []).reduce(
        (sum: number, p: any) => sum + (p.amount || 0),
        0
      );
      const totalCost =
        (account.purchase_price || 0) + (account.activation_fee || 0) + resetTotal;

      return {
        ...account,
        firm_name: firmMap[account.firm_id] || "Unknown",
        total_cost: totalCost,
        total_payouts: payoutTotal,
        reset_total: resetTotal,
        net: payoutTotal - totalCost
      };
    })
  );

  return NextResponse.json({ accounts: enriched });
}

export async function POST(req: Request) {
  const supabase = getSupabase();
  const body = await req.json();

  const {
    firm_id,
    account_name,
    purchase_date,
    purchase_price,
    quantity = 1,
    activation_fee = 0,
    notes
  } = body;

  if (!firm_id || !purchase_date || purchase_price === undefined) {
    return NextResponse.json(
      { error: "Missing required fields: firm_id, purchase_date, purchase_price" },
      { status: 400 }
    );
  }

  const accounts = [];
  for (let i = 0; i < quantity; i++) {
    const accountName = quantity > 1 ? `${account_name} #${i + 1}` : account_name;
    accounts.push({
      name: accountName,
      firm_id,
      purchase_date,
      purchase_price: Number(purchase_price),
      status: "eval_active",
      activation_fee: Number(activation_fee),
      notes
    });
  }

  const { data, error } = await supabase
    .from("prop_accounts")
    .insert(accounts)
    .select();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ accounts: data }, { status: 201 });
}

export async function PUT(req: Request) {
  const supabase = getSupabase();
  const body = await req.json();
  const { id, ...updates } = body;

  if (!id) {
    return NextResponse.json({ error: "Missing account id" }, { status: 400 });
  }

  // If status is changing, record it in history
  if (updates.status) {
    const { data: current } = await supabase
      .from("prop_accounts")
      .select("status")
      .eq("id", id)
      .single();

    if (current?.status !== updates.status) {
      await supabase.from("account_status_history").insert({
        account_id: id,
        status: updates.status,
        changed_date: new Date().toISOString().split("T")[0],
        notes: updates.status_notes || null
      });

      // Set corresponding date fields
      const dateFieldMap: Record<string, string> = {
        eval_failed: "closed_date",
        passed: "passed_date",
        funded: "funded_date",
        closed: "closed_date"
      };
      const dateField = dateFieldMap[updates.status];

      if (dateField) {
        updates[dateField] = new Date().toISOString().split("T")[0];
      }
    }
  }

  const { data, error } = await supabase
    .from("prop_accounts")
    .update(updates)
    .eq("id", id)
    .select()
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ account: data });
}

export async function DELETE(req: Request) {
  const supabase = getSupabase();
  const url = new URL(req.url);
  const id = url.searchParams.get("id");

  if (!id) {
    return NextResponse.json({ error: "Missing account id" }, { status: 400 });
  }

  // Check if account has payouts
  const { data: payouts } = await supabase
    .from("account_payouts")
    .select("id")
    .eq("account_id", id)
    .limit(1);

  if (payouts && payouts.length > 0) {
    return NextResponse.json(
      { error: "Cannot delete account with payouts. Delete payouts first." },
      { status: 400 }
    );
  }

  const { error } = await supabase
    .from("prop_accounts")
    .delete()
    .eq("id", id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ success: true });
}
