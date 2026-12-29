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

  let query = supabase
    .from("account_resets")
    .select("*")
    .order("reset_date", { ascending: false });

  if (accountId) {
    query = query.eq("account_id", accountId);
  }

  const { data, error } = await query;

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ resets: data ?? [] });
}

export async function POST(req: Request) {
  const supabase = getSupabase();
  const body = await req.json();

  const { account_id, reset_date, reset_fee, new_account_id, notes } = body;

  if (!account_id || !reset_date) {
    return NextResponse.json(
      { error: "Missing required fields: account_id, reset_date" },
      { status: 400 }
    );
  }

  // Record reset in history - mark previous attempt as failed
  const { data: account } = await supabase
    .from("prop_accounts")
    .select("status")
    .eq("id", account_id)
    .single();

  if (account) {
    // Mark as failed if not already
    if (account.status !== "eval_failed") {
      await supabase
        .from("account_status_history")
        .insert({
          account_id,
          status: "eval_failed",
          changed_date: reset_date,
          notes: "Failed, reset initiated"
        });
    }

    // Reset status back to eval_active
    await supabase
      .from("prop_accounts")
      .update({ status: "eval_active" })
      .eq("id", account_id);

    await supabase
      .from("account_status_history")
      .insert({
        account_id,
        status: "eval_active",
        changed_date: reset_date,
        notes: "Reset initiated"
      });
  }

  const { data, error } = await supabase
    .from("account_resets")
    .insert({
      account_id,
      reset_date,
      reset_fee: reset_fee ? Number(reset_fee) : null,
      new_account_id,
      notes
    })
    .select()
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ reset: data }, { status: 201 });
}

export async function PUT(req: Request) {
  const supabase = getSupabase();
  const body = await req.json();
  const { id, ...updates } = body;

  if (!id) {
    return NextResponse.json({ error: "Missing reset id" }, { status: 400 });
  }

  const { data, error } = await supabase
    .from("account_resets")
    .update(updates)
    .eq("id", id)
    .select()
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ reset: data });
}

export async function DELETE(req: Request) {
  const supabase = getSupabase();
  const url = new URL(req.url);
  const id = url.searchParams.get("id");

  if (!id) {
    return NextResponse.json({ error: "Missing reset id" }, { status: 400 });
  }

  const { error } = await supabase
    .from("account_resets")
    .delete()
    .eq("id", id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ success: true });
}
