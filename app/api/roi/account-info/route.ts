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
  const firm = url.searchParams.get("firm");
  const type = url.searchParams.get("type"); // "last_reset_fee" or "account_size"

  if (!firm || !type) {
    return NextResponse.json(
      { error: "Missing firm or type parameter" },
      { status: 400 }
    );
  }

  if (type === "last_reset_fee") {
    // Find the most recent reset fee for this firm
    const { data: accounts } = await supabase
      .from("prop_accounts")
      .select("id")
      .eq("firm", firm);

    if (!accounts || accounts.length === 0) {
      return NextResponse.json({ value: null });
    }

    const accountIds = accounts.map((a: any) => a.id);

    const { data: resets } = await supabase
      .from("account_resets")
      .select("reset_fee")
      .in("account_id", accountIds)
      .order("reset_date", { ascending: false })
      .limit(1);

    const lastResetFee = resets && resets.length > 0 ? resets[0].reset_fee : null;
    return NextResponse.json({ value: lastResetFee });
  }

  if (type === "account_size") {
    // Find account size from firm
    const { data: firmData } = await supabase
      .from("prop_accounts")
      .select("account_size")
      .eq("firm", firm)
      .limit(1);

    const accountSize = firmData && firmData.length > 0 ? firmData[0].account_size : null;
    return NextResponse.json({ value: accountSize });
  }

  return NextResponse.json({ error: "Unknown type" }, { status: 400 });
}
