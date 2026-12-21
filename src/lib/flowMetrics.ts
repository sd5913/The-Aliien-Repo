import { supabase } from "./supabase/client";

export function recordFlow(event: "login" | "publish" | "vote", success: boolean) {
  // Metrics must never delay navigation or change a submission's outcome.
  void supabase.rpc("record_flow", { p_event: event, p_success: success }).then(
    ({ error }) => { if (error) console.warn("Flow metric unavailable"); },
    () => console.warn("Flow metric unavailable"),
  );
}
