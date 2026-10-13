import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { supportTopic } from "@/lib/constants";

/**
 * Realtime nudges over Supabase Broadcast.
 *
 * Each customer has one private channel, `support:<userId>`, which only they
 * can join (RLS policy on realtime.messages, migration
 * support_realtime). A nudge carries NO data — just "something
 * changed" — and the open chat widget refetches through the authorised
 * server actions in lib/actions/support.ts. Postgres stays the only source of
 * truth and the server actions the only read path; realtime is a doorbell.
 *
 * Never throws: a missed nudge costs a stale chat until the next refetch,
 * which must not fail the write that triggered it.
 */
export async function nudgeSupport(userId: string): Promise<void> {
  const supabase = createSupabaseAdminClient();
  const channel = supabase.channel(supportTopic(userId), { config: { private: true } });
  try {
    const result = await channel.httpSend("changed", {});
    if (!result.success) console.warn("[realtime] nudge failed", result.status, result.error);
  } catch (error) {
    console.warn("[realtime] nudge failed", error);
  } finally {
    await supabase.removeChannel(channel);
  }
}
