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
  const accountId = url.searchParams.get("account_id");
  const status = url.searchParams.get("status");

  let query = supabase
    .from("account_payouts")
    .select("*")
    .order("payout_date", { ascending: false });

  if (accountId) {
    query = query.eq("account_id", accountId);
  }

  if (status && status !== "all") {
    query = query.eq("status", status);
  }

  const { data, error } = await query;

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ payouts: data ?? [] });
}

export async function POST(req: Request) {
  const supabase = getSupabase();
  const body = await req.json();

  const { account_id, payout_date, amount, status = "paid", notes } = body;

  if (!account_id || !payout_date || amount === undefined) {
    return NextResponse.json(
      { error: "Missing required fields: account_id, payout_date, amount" },
      { status: 400 }
    );
  }

  const { data, error } = await supabase
    .from("account_payouts")
    .insert({
      account_id,
      payout_date,
      amount: Number(amount),
      status,
      notes
    })
    .select()
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ payout: data }, { status: 201 });
}

export async function PUT(req: Request) {
  const supabase = getSupabase();
  const body = await req.json();
  const { id, ...updates } = body;

  if (!id) {
    return NextResponse.json({ error: "Missing payout id" }, { status: 400 });
  }

  const { data, error } = await supabase
    .from("account_payouts")
    .update(updates)
    .eq("id", id)
    .select()
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ payout: data });
}

export async function DELETE(req: Request) {
  const supabase = getSupabase();
  const url = new URL(req.url);
  const id = url.searchParams.get("id");

  if (!id) {
    return NextResponse.json({ error: "Missing payout id" }, { status: 400 });
  }

  const { error } = await supabase
    .from("account_payouts")
    .delete()
    .eq("id", id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ success: true });
}
