"use client";

import { useMemo, useState } from "react";
import { ResumenTotales } from "@/components/oficina/CerrarCaja";
import {
  detalleEntrega,
  diaAr,
  numeroTalonario,
  totalesOficina,
  type EntregaOficina,
  type HistorialOficina,
} from "@/lib/entradas/oficina";
import { sinTildes } from "@/lib/puerta";
import { diaCorto, formatPrecio, horaCorta } from "@/lib/utils";
import type { Caja } from "@/types";

/** Mediodía de ese día en Argentina: para mostrarlo sin que cambie por el huso horario. */
const mediodia = (dia: string) => `${dia}T12:00:00-03:00`;

export function Historial({
  historial,
  cajaActiva,
  onVerQr,
  onCambio,
  onCerrarCaja,
}: {
  historial: HistorialOficina;
  /** La caja de este dispositivo: de ahí se resta la plata que se devuelve. */
  cajaActiva: Caja | null;
  onVerQr: (e: EntregaOficina) => void;
  onCambio: () => Promise<void>;
  onCerrarCaja: (id: string) => void;
}) {
  const hoy = diaAr(new Date());
  const [dia, setDia] = useState(hoy);
  const [cajaId, setCajaId] = useState("");
  const [busqueda, setBusqueda] = useState("");
  const { cajas, entregas } = historial;

  const dias = useMemo(() => {
    const s = new Set([hoy]);
    for (const e of entregas) {
      s.add(diaAr(e.createdAt));
      for (const g of e.grupos) for (const t of g.tickets) if (t.reembolsado && t.canceladoAt) s.add(diaAr(t.canceladoAt));
    }
    for (const c of cajas) s.add(diaAr(c.abiertaAt));
    return Array.from(s).sort().reverse();
  }, [entregas, cajas, hoy]);

  const cajasDelDia = cajas.filter((c) => diaAr(c.abiertaAt) === dia);
  const nombreCaja = (id: string) => cajas.find((c) => c.id === id)?.nombre ?? "";
  const q = sinTildes(busqueda);
  const buscando = q.length > 0;

  const visibles = useMemo(() => {
    if (!buscando) return entregas.filter((e) => diaAr(e.createdAt) === dia && (!cajaId || e.cajaId === cajaId));
    if (/^\d+$/.test(q)) {
      const n = Number(q);
      return entregas.filter((e) => e.grupos.some((g) => g.tickets.some((t) => t.talonario === n)));
    }
    return entregas.filter((e) => q.split(" ").every((p) => sinTildes(e.nombre).includes(p)));
  }, [entregas, buscando, q, dia, cajaId]);

  const caja = cajasDelDia.find((c) => c.id === cajaId);
  const totales = totalesOficina(entregas, caja ? { cajaId: caja.id } : { dia });

  return (
    <div className="flex flex-col gap-5">
      <div>
        <label htmlFor="of-buscar" className="mb-1.5 block text-sm text-white/75">
          Buscar por nombre o N° de talonario
        </label>
        <input id="of-buscar" type="search" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} autoComplete="off" className="campo" />
      </div>

      {!buscando && (
        <>
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label htmlFor="of-dia" className="mb-1.5 block text-sm text-white/75">
                Día
              </label>
              <input
                id="of-dia"
                type="date"
                value={dia}
                max={hoy}
                onChange={(e) => {
                  if (!e.target.value) return;
                  setDia(e.target.value);
                  setCajaId("");
                }}
                className="campo w-auto [color-scheme:dark]"
              />
            </div>
            <div className="scrollbar-none flex max-w-full gap-2 overflow-x-auto pb-1" aria-label="Días con movimientos">
              {dias.map((d) => (
                <button
                  key={d}
                  type="button"
                  aria-pressed={d === dia}
                  onClick={() => {
                    setDia(d);
                    setCajaId("");
                  }}
                  className={`h-10 shrink-0 rounded-full border px-4 text-[13px] font-semibold ${
                    d === dia ? "border-oro bg-oro/15 text-oro-claro" : "border-white/15 text-white/65"
                  }`}
                >
                  {d === hoy ? "Hoy" : diaCorto(mediodia(d))}
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <section className="tarjeta p-4">
              <h3 className="mb-2 font-semibold">{caja ? `Caja ${caja.nombre}` : dia === hoy ? "Total de hoy" : `Total del ${diaCorto(mediodia(dia))}`}</h3>
              <ResumenTotales t={totales} />
            </section>
            <section className="flex flex-col gap-2">
              <h3 className="font-semibold">Cajas del día</h3>
              {cajasDelDia.length === 0 && <p className="text-sm text-white/60">No se abrió ninguna caja ese día.</p>}
              {cajasDelDia.map((c) => {
                const t = totalesOficina(entregas, { cajaId: c.id });
                const sel = c.id === cajaId;
                return (
                  <div key={c.id} className={`flex items-center gap-2 rounded-2xl border px-4 py-3 ${sel ? "border-oro bg-oro/10" : "border-white/10 bg-white/[0.04]"}`}>
                    <button type="button" aria-pressed={sel} onClick={() => setCajaId(sel ? "" : c.id)} className="min-w-0 flex-1 text-left text-sm">
                      <strong className="block truncate">{c.nombre}</strong>
                      <span className="text-white/60">
                        {horaCorta(c.abiertaAt)} a {c.cerradaAt ? horaCorta(c.cerradaAt) : "ahora"} · {t.entradas} entradas
                      </span>
                    </button>
                    <span className="font-semibold tabular-nums">{formatPrecio(t.total)}</span>
                    {!c.cerradaAt && (
                      <button type="button" onClick={() => onCerrarCaja(c.id)} className="btn-borde h-9 shrink-0 px-3 text-xs">
                        Cerrar
                      </button>
                    )}
                  </div>
                );
              })}
            </section>
          </div>
        </>
      )}

      <section className="flex flex-col gap-2">
        <h3 className="font-semibold">
          {buscando ? `Resultados (${visibles.length})` : `Entregas y ventas${caja ? ` de ${caja.nombre}` : ""} (${visibles.length})`}
        </h3>
        {visibles.length === 0 && (
          <p className="text-sm text-white/60">{buscando ? "No hay entregas con ese nombre o número." : "Todavía no hay movimientos."}</p>
        )}
        {visibles.map((e) => (
          <FilaEntrega
            key={e.id}
            entrega={e}
            caja={nombreCaja(e.cajaId)}
            conDia={buscando}
            cajaActiva={cajaActiva}
            onVerQr={() => onVerQr(e)}
            onCambio={onCambio}
          />
        ))}
      </section>
    </div>
  );
}

function FilaEntrega({
  entrega,
  caja,
  conDia,
  cajaActiva,
  onVerQr,
  onCambio,
}: {
  entrega: EntregaOficina;
  caja: string;
  conDia: boolean;
  cajaActiva: Caja | null;
  onVerQr: () => void;
  onCambio: () => Promise<void>;
}) {
  const [abierta, setAbierta] = useState(false);
  const cobrado = entrega.grupos.reduce((s, g) => s + g.precio * g.tickets.length, 0);
  const devuelto = entrega.grupos.reduce((s, g) => s + g.precio * g.tickets.filter((t) => t.reembolsado).length, 0);
  const vigente = detalleEntrega(entrega);

  return (
    <article className="tarjeta">
      <button type="button" aria-expanded={abierta} onClick={() => setAbierta(!abierta)} className="flex w-full items-start justify-between gap-3 px-4 py-3 text-left">
        <span className="min-w-0">
          <strong className="block truncate text-[15px]">{entrega.nombre}</strong>
          <span className="block text-[13px] leading-snug text-white/70">{vigente || "Anulada"}</span>
          <span className="block text-xs text-white/55">
            {conDia ? `${diaCorto(entrega.createdAt)} ` : ""}
            {horaCorta(entrega.createdAt)} · {caja} · {entrega.origen === "contrato" ? "Entrega" : "Venta"}
          </span>
        </span>
        <span className={`shrink-0 text-right font-semibold tabular-nums ${vigente ? "" : "text-red-300"}`}>
          {cobrado > 0 ? formatPrecio(cobrado) : "Sin cargo"}
          {devuelto > 0 && <span className="block text-xs font-normal text-red-300">-{formatPrecio(devuelto)} devuelto</span>}
        </span>
      </button>
      {abierta && <Detalle entrega={entrega} cajaActiva={cajaActiva} onVerQr={onVerQr} onCambio={onCambio} hayVigentes={Boolean(vigente)} />}
    </article>
  );
}

function Detalle({
  entrega,
  cajaActiva,
  hayVigentes,
  onVerQr,
  onCambio,
}: {
  entrega: EntregaOficina;
  cajaActiva: Caja | null;
  hayVigentes: boolean;
  onVerQr: () => void;
  onCambio: () => Promise<void>;
}) {
  const [marcadas, setMarcadas] = useState<string[]>([]);
  const [devolver, setDevolver] = useState(false);
  const [corrigiendo, setCorrigiendo] = useState<{ id: string; numero: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");

  const todas = entrega.grupos.flatMap((g) => g.tickets.map((t) => ({ ...t, tipo: g.tipo, precio: g.precio })));
  const elegidas = todas.filter((t) => marcadas.includes(t.id) && !t.cancelado && !t.usado);
  const monto = elegidas.reduce((s, t) => s + t.precio, 0);

  async function enviar(url: string, body: unknown): Promise<boolean> {
    setOcupado(true);
    setError("");
    try {
      const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const d = await res.json();
      if (!res.ok) {
        setError(d.error ?? "No se pudo guardar. Probá de nuevo.");
        return false;
      }
      await onCambio();
      return true;
    } catch {
      setError("Sin conexión. Probá de nuevo.");
      return false;
    } finally {
      setOcupado(false);
    }
  }

  async function anular() {
    const n = elegidas.length;
    const plata = devolver && monto > 0 ? ` y restar ${formatPrecio(monto)} de la caja ${cajaActiva?.nombre}` : "";
    if (!confirm(`¿Anular ${n} ${n === 1 ? "entrada" : "entradas"} de ${entrega.nombre}${plata}? Ese QR deja de valer y no se puede deshacer.`)) return;
    const ok = await enviar(`/api/oficina/entregas/${entrega.id}/anular`, {
      ticketIds: elegidas.map((t) => t.id),
      devolverPlata: devolver && monto > 0,
      cajaId: cajaActiva?.id,
    });
    if (ok) {
      setMarcadas([]);
      setDevolver(false);
    }
  }

  async function corregir(e: React.FormEvent) {
    e.preventDefault();
    if (!corrigiendo) return;
    if (await enviar(`/api/oficina/tickets/${corrigiendo.id}/talonario`, { numero: Number(corrigiendo.numero) })) setCorrigiendo(null);
  }

  return (
    <div className="border-t border-white/10 px-4 py-4">
      {hayVigentes && (
        <div className="mb-4 flex flex-wrap gap-2">
          <button type="button" onClick={onVerQr} className="btn-oro h-10 px-4 text-[13px]">
            Mostrar QR
          </button>
          <a href={`/api/entregas/${entrega.id}/pdf`} className="btn-borde h-10 px-4 text-[13px]">
            Descargar PDF
          </a>
        </div>
      )}
      <ul className="flex flex-col gap-1.5">
        {todas.map((t) => (
          <li key={t.id} className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-white/[0.03] px-3 py-1.5 text-sm">
            {corrigiendo?.id === t.id ? (
              <form onSubmit={corregir} className="flex flex-1 flex-wrap items-center gap-2">
                <label htmlFor={`num-${t.id}`} className="text-white/70">
                  Número nuevo
                </label>
                <input
                  id={`num-${t.id}`}
                  autoFocus
                  inputMode="numeric"
                  value={corrigiendo.numero}
                  onChange={(e) => setCorrigiendo({ id: t.id, numero: e.target.value.replace(/\D/g, "").slice(0, 6) })}
                  className="h-10 w-24 rounded-lg border border-white/20 bg-black/40 px-3 tabular-nums outline-none focus:border-oro"
                />
                <button type="submit" disabled={ocupado || !corrigiendo.numero} className="h-10 px-2 font-semibold text-oro-claro disabled:opacity-50">
                  Guardar
                </button>
                <button type="button" onClick={() => setCorrigiendo(null)} className="h-10 px-2 text-white/65">
                  Cancelar
                </button>
              </form>
            ) : (
              <>
                <label className="flex min-h-9 flex-1 items-center gap-3">
                  <input
                    type="checkbox"
                    disabled={t.cancelado || t.usado}
                    checked={marcadas.includes(t.id)}
                    onChange={(e) => setMarcadas((m) => (e.target.checked ? [...m, t.id] : m.filter((x) => x !== t.id)))}
                    className="h-5 w-5 accent-[#d4a853] disabled:opacity-30"
                  />
                  <span className={t.cancelado ? "text-white/45 line-through" : ""}>
                    {t.tipo} <span className="whitespace-nowrap">{numeroTalonario(t.talonario)}</span>
                  </span>
                </label>
                {t.cancelado ? (
                  <span className="text-xs text-red-300">{t.reembolsado ? "Anulada, plata devuelta" : "Anulada"}</span>
                ) : t.usado ? (
                  <span className="text-xs text-green-300">Ya ingresó</span>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setError("");
                      setCorrigiendo({ id: t.id, numero: String(t.talonario) });
                    }}
                    className="h-9 text-xs text-white/65 underline"
                  >
                    Corregir número
                  </button>
                )}
              </>
            )}
          </li>
        ))}
      </ul>
      {corrigiendo && <p className="mt-2 text-xs text-white/60">El QR no cambia: la entrada que ya descargaron sigue sirviendo.</p>}

      {elegidas.length > 0 && (
        <div className="mt-4 rounded-xl border border-red-500/30 bg-red-500/[0.07] p-3">
          {monto > 0 && (
            <label className="mb-3 flex items-start gap-3 text-sm">
              <input
                type="checkbox"
                checked={devolver}
                disabled={!cajaActiva}
                onChange={(e) => setDevolver(e.target.checked)}
                className="mt-0.5 h-5 w-5 accent-[#d4a853] disabled:opacity-30"
              />
              <span>
                Ya devolví la plata ({formatPrecio(monto)})
                <span className="block text-xs text-white/65">
                  {cajaActiva ? `Se resta de la caja ${cajaActiva.nombre}.` : "Para devolver plata, primero abrí tu caja."}
                </span>
              </span>
            </label>
          )}
          <button type="button" onClick={anular} disabled={ocupado} className="h-11 w-full rounded-full border border-red-400/60 text-sm font-semibold text-red-200 disabled:opacity-50">
            {ocupado ? "Anulando…" : `Anular ${elegidas.length} ${elegidas.length === 1 ? "entrada" : "entradas"}`}
          </button>
        </div>
      )}
      {error && (
        <p role="alert" className="mt-3 text-sm font-semibold text-red-300">
          {error}
        </p>
      )}
    </div>
  );
}
