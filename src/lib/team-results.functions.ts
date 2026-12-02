import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { fetchAll } from "@/lib/db-utils";
import { can } from "@/lib/team";

// Leitura dos resultados pelo funcionário com "Ver resultados". É só leitura: o banco (RLS) já entrega
// apenas o que a pessoa pode ver (a fazenda dela, se houver limite).
export const getTeamResultsData = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const sb = context.supabase;
    const { data: m } = await sb.from("team_members").select("permissions, property_ids").eq("member_id", context.userId).maybeSingle();
    if (!m) throw new Error("Você não faz parte de nenhuma equipe.");
    if (!can(m.permissions as string[], "ver_resultados")) throw new Error("Você não tem permissão para ver os resultados. Fale com o dono da conta.");
    const all = (t: string, cols = "*") => fetchAll<any>((f, to) => sb.from(t).select(cols).order("id").range(f, to));
    const [fields, costs, prices, cropSales, lots, cattleCosts, cattleSales, cattleLosses] = await Promise.all([
      all("fields"), all("costs", "id, field_id, category, amount"), all("prices"), all("crop_sales", "id, field_id, bags, amount"),
      all("cattle_lots"), all("cattle_costs", "id, lot_id, category, description, amount, date"),
      all("cattle_sales", "id, lot_id, date, head_count, arrobas, amount, created_at"),
      all("cattle_losses", "id, lot_id, date, head_count, cause, created_at"),
    ]);
    const scoped = Array.isArray(m.property_ids) && m.property_ids.length > 0;
    return { scoped, fields, costs, prices, cropSales, lots, cattleCosts, cattleSales, cattleLosses, today: new Date().toISOString().slice(0, 10) };
  });
