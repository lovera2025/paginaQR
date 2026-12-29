import { PinGate } from "@/components/auth/PinGate";
import { AdminDashboard } from "@/components/admin/AdminDashboard";
import { getPausa } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const pausa = await getPausa();
  return (
    <PinGate role="admin">
      <AdminDashboard paginaPausada={pausa.activa} />
    </PinGate>
  );
}
