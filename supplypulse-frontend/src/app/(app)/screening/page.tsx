import { createClient } from "@/lib/supabase/server";
import ScreeningQueue from "@/components/screening/ScreeningQueue";

export const metadata = {
  title: "Watchlist screening — SupplyPulse",
};

export default async function ScreeningPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  return <ScreeningQueue defaultActor={user?.email ?? ""} />;
}
