export type RolStaff = "admin" | "scanner" | "oficina";

/**
 * A dónde se puede volver después del login (?next=). Solo rutas internas del staff:
 * evita redirecciones a otros sitios ("//evil.com", "/\evil.com", "https://…").
 */
export function destinoPermitido(next: string | null, rol: RolStaff): string | null {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return null;
  if (next === "/admin" || next.startsWith("/admin/") || next.startsWith("/admin?")) return rol === "admin" ? next : null;
  if (next === "/oficina" || next.startsWith("/oficina?")) return rol === "scanner" ? null : next;
  if (next === "/scanner" || next.startsWith("/scanner/") || next.startsWith("/scanner?")) return rol === "oficina" ? null : next;
  return null;
}
