import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import ReportView from "@/components/reports/ReportView";
import { MONTH_RE } from "@/lib/report";

export const metadata = {
  title: "Monthly report — SupplyPulse",
};

export default async function ReportPage({
  params,
}: {
  params: Promise<{ month: string }>;
}) {
  const { month } = await params;
  if (!MONTH_RE.test(month)) notFound();

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  return <ReportView month={month} account={user?.email ?? ""} />;
}
