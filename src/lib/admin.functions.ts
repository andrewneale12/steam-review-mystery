import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

// Every admin action checks the caller's role as the caller (never with the admin client)
// before the server-only helpers, which bypass row-level security, are loaded.
type CallerClient = {
  rpc: (fn: "has_role", args: { _user_id: string; _role: "admin" }) => PromiseLike<{ data: boolean | null }>;
};

async function assertAdmin(supabase: CallerClient, userId: string): Promise<void> {
  const { data } = await supabase.rpc("has_role", { _user_id: userId, _role: "admin" });
  if (data !== true) throw new Error("Forbidden: admin role required");
}

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const game = { appId: z.number().int().positive(), name: z.string().trim().min(1).max(200) };

/** Makes the first signed-in person the admin; afterwards only reports whether the caller is one. */
export const claimAdminAccess = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase.rpc("claim_first_admin");
    if (error) throw new Error(error.message);
    return { isAdmin: data === true, email: typeof context.claims["email"] === "string" ? context.claims["email"] : null };
  });

export const getAdminOverview = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { loadOverview } = await import("./admin.server");
    return loadOverview();
  });

export const previewAdminGame = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ ...game, date }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { previewGame } = await import("./admin.server");
    return previewGame(data.appId, data.name, data.date);
  });

export const scheduleAdminGame = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ ...game, date }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { scheduleGame } = await import("./admin.server");
    return scheduleGame(data.date, data.appId, data.name);
  });

export const unscheduleAdminGame = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ date }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { unscheduleGame } = await import("./admin.server");
    return unscheduleGame(data.date);
  });

export const savePoolGameFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ ...game, tier: z.enum(["popular", "hidden"]) }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { savePoolGame } = await import("./admin.server");
    return savePoolGame(data.appId, data.name, data.tier);
  });

export const setPoolGameActiveFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ appId: game.appId, active: z.boolean() }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { setPoolGameActive } = await import("./admin.server");
    return setPoolGameActive(data.appId, data.active);
  });
