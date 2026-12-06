import { supabase } from "@/lib/supabase";

export type FarmSummary = { id: string; name: string; currency_code: string; timezone: string };

export async function getMyFarm(): Promise<FarmSummary | null> {
  if (!supabase) return null;
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return null;
  const { data: membership, error: membershipError } = await supabase
    .from("josdor_farm_members")
    .select("farm_id")
    .eq("user_id", auth.user.id)
    .eq("is_active", true)
    .limit(1)
    .maybeSingle();
  if (membershipError) throw membershipError;
  if (!membership) return null;
  const { data, error } = await supabase
    .from("josdor_farms")
    .select("id,name,currency_code,timezone")
    .eq("id", membership.farm_id)
    .single();
  if (error) throw error;
  return data as FarmSummary;
}
