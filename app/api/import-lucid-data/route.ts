import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export async function POST(request: NextRequest) {
  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  );

  try {
    // 1. Create or get Lucid firm
    const { data: existingFirm, error: firmCheckError } = await supabase
      .from("prop_firms")
      .select("id")
      .eq("name", "Lucid")
      .single();

    if (firmCheckError && firmCheckError.code !== "PGRST116") {
      throw firmCheckError;
    }

    let firmId: string;
    if (existingFirm) {
      firmId = existingFirm.id;
      console.log("Using existing Lucid firm:", firmId);
    } else {
      const { data: newFirm, error: firmCreateError } = await supabase
        .from("prop_firms")
        .insert({ name: "Lucid", platform: "Lucid Spark" })
        .select()
        .single();

      if (firmCreateError) throw firmCreateError;
      firmId = newFirm.id;
      console.log("Created new Lucid firm:", firmId);
    }

    // 2. Add Payouts (November invoices)
    const payouts = [
      { amount: 2000.00, date: "2026-11-30", desc: "LFF050-IP1107JQ-PRO037" },
      { amount: 1309.00, date: "2026-11-30", desc: "LFF050-IP1107JQ-PRO037" },
      { amount: 1260.38, date: "2026-11-30", desc: "LFF050-LI11G02B-PRO036" }
    ];

    const payoutEntries = payouts.map((p) => ({
      firm_id: firmId,
      entry_date: p.date,
      entry_type: "payout" as const,
      amount: p.amount,
      category: "Lucid Revenue",
      description: p.desc,
      notes: "November payout"
    }));

    const { error: payoutError } = await supabase
      .from("roi_entries")
      .insert(payoutEntries);

    if (payoutError) throw payoutError;

    // 3. Add Expenses (December orders)
    const expenses = [
      { amount: 124.9, date: "2026-12-23", id: "#13894744", desc: "LucidFlex 50K TDV/NT" },
      { amount: 123.0, date: "2026-12-07", id: "#13409159", desc: "LucidFlex Reset 50K Rithmic" },
      { amount: 123.0, date: "2026-12-03", id: "#13302178", desc: "LucidFlex Reset 50K Rithmic" },
      { amount: 123.9, date: "2026-12-03", id: "#13301524", desc: "LucidFlex 50K Rithmic" },
      { amount: 123.0, date: "2026-12-03", id: "#13300486", desc: "LucidFlex Reset 50K Rithmic" },
      { amount: 123.0, date: "2026-12-01", id: "#13219291", desc: "LucidFlex Reset 50K Rithmic" },
      { amount: 123.0, date: "2026-12-01", id: "#13217273", desc: "LucidFlex Reset 50K Rithmic" },
      { amount: 123.0, date: "2026-12-01", id: "#13217228", desc: "LucidFlex Reset 50K Rithmic" },
      { amount: 123.9, date: "2026-12-01", id: "#13214562", desc: "LucidFlex 50K Rithmic" },
      { amount: 123.0, date: "2026-12-01", id: "#13214354", desc: "LucidFlex Reset 50K Rithmic" },
      { amount: 123.0, date: "2026-12-01", id: "#13214338", desc: "LucidFlex Reset 50K Rithmic" },
      { amount: 123.9, date: "2026-12-01", id: "#13213755", desc: "LucidFlex 50K Rithmic" },
      { amount: 123.0, date: "2026-12-01", id: "#13213389", desc: "LucidFlex Reset 50K Rithmic" }
    ];

    const expenseEntries = expenses.map((e) => ({
      firm_id: firmId,
      entry_date: e.date,
      entry_type: "expense" as const,
      amount: e.amount,
      category: "Product Cost",
      description: e.desc,
      notes: `Order ${e.id}`
    }));

    const { error: expenseError } = await supabase
      .from("roi_entries")
      .insert(expenseEntries);

    if (expenseError) throw expenseError;

    // 4. Calculate totals
    const totalPayouts = payouts.reduce((sum, p) => sum + p.amount, 0);
    const totalExpenses = expenses.reduce((sum, e) => sum + e.amount, 0);
    const profit = totalPayouts - totalExpenses;

    return NextResponse.json({
      success: true,
      message: "Lucid data imported successfully",
      firmId,
      stats: {
        payoutsAdded: payouts.length,
        expensesAdded: expenses.length,
        totalPayouts: parseFloat(totalPayouts.toFixed(2)),
        totalExpenses: parseFloat(totalExpenses.toFixed(2)),
        netProfit: parseFloat(profit.toFixed(2))
      }
    });
  } catch (error: any) {
    console.error("Error importing Lucid data:", error);
    return NextResponse.json(
      { error: error.message || "Failed to import Lucid data" },
      { status: 500 }
    );
  }
}
