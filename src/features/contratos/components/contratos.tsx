"use client";

/**
 * WALY MOTORS OS — Módulo Contratos (listado)
 * Filtro por estado + tarjeta por contrato con cliente, vehículo
 * y cuota. Tap → detalle del contrato. "+" → wizard de alta.
 */

import { useState } from "react";
import { useRouter } from "next/navigation";
import { FileSignature, KeyRound, Plus } from "lucide-react";
import { soles, type FrecuenciaPago } from "@/lib/supabase";
import {
  useContratos,
  type ContratoResumen,
  type EstadoContrato,
} from "@/features/contratos/hooks/use-contratos";
import { Placa } from "@/components/ui/placa";
import { cn } from "@/lib/utils";

const ESTADOS: { id: EstadoContrato | "todos"; label: string }[] = [
  { id: "todos", label: "Todos" },
  { id: "activo", label: "Activos" },
  { id: "vencido", label: "Vencidos" },
  { id: "finalizado", label: "Finalizados" },
];

const COLOR_ESTADO: Record<EstadoContrato, string> = {
  activo: "bg-emerald-500/15 text-emerald-700",
  vencido: "bg-oxido/15 text-oxido",
  finalizado: "bg-grafito/10 text-grafito/60",
};

const LABEL_ESTADO: Record<EstadoContrato, string> = {
  activo: "Activo",
  vencido: "Vencido",
  finalizado: "Finalizado",
};

const LABEL_FRECUENCIA: Record<FrecuenciaPago, string> = {
  diario: "diario",
  semanal: "semanal",
  quincenal: "quincenal",
  mensual: "mensual",
};

export function ListaContratos() {
  const router = useRouter();
  const [filtro, setFiltro] = useState<EstadoContrato | "todos">("activo");
  const contratos = useContratos(filtro);

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4 sm:p-6">
      <header className="flex items-center justify-between">
        <h1 className="text-[1.75rem] leading-tight font-extrabold tracking-tight [font-stretch:112%] text-grafito">Contratos</h1>
        <button
          type="button"
          onClick={() => router.push("/contratos/nuevo")}
          className="flex items-center gap-1.5 rounded-xl bg-azul px-4 py-2.5 text-sm font-bold text-white active:scale-[0.98]"
        >
          <Plus className="h-4 w-4" strokeWidth={3} /> Nuevo
        </button>
      </header>

      {/* Filtros */}
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
        {ESTADOS.map((e) => (
          <button
            key={e.id}
            type="button"
            aria-pressed={filtro === e.id}
            onClick={() => setFiltro(e.id)}
            className={cn(
              "shrink-0 rounded-full border px-4 py-2.5 text-[13px] font-semibold transition-colors",
              filtro === e.id ? "border-azul bg-azul/10 text-azul" : "border-borde bg-tarjeta text-grafito/70",
            )}
          >
            {e.label}
          </button>
        ))}
      </div>

      {contratos.isLoading ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="aspect-square animate-pulse rounded-2xl bg-borde/60" />
          ))}
        </div>
      ) : contratos.data && contratos.data.length > 0 ? (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
          {contratos.data.map((c) => (
            <TarjetaContrato key={c.id} contrato={c} onAbrir={() => router.push(`/contratos/${c.id}`)} />
          ))}
        </ul>
      ) : (
        <p className="rounded-2xl border border-dashed border-borde p-6 text-center text-sm text-grafito/65">
          No hay contratos en este filtro.
        </p>
      )}
    </div>
  );
}

/** Tarjeta de contrato (antes era una fila de lista): mismos datos y mismo
 *  destino al tocarla (`onAbrir`), solo cambia la disposición visual —
 *  ningún dato nuevo, ninguna lógica de negocio tocada. `min-h` + `h-full`
 *  igualan el alto de toda la fila; `line-clamp-2`
 *  (nativo de Tailwind 3.4, sin plugin) evita que un nombre largo rompa
 *  la tarjeta en vez de recortarlo con puntos suspensivos. */
function TarjetaContrato({ contrato: c, onAbrir }: { contrato: ContratoResumen; onAbrir: () => void }) {
  return (
    <li>
      <button
        type="button"
        onClick={onAbrir}
        className="flex h-full min-h-[196px] w-full flex-col rounded-2xl border border-borde bg-tarjeta p-4 text-left shadow-card active:scale-[0.97]"
      >
        <div className="flex w-full items-start justify-between gap-2">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-azul/10 text-azul">
            {c.tipo === "alquiler" ? <KeyRound className="h-5 w-5" /> : <FileSignature className="h-5 w-5" />}
          </span>
          <span className={cn("shrink-0 rounded-lg px-2 py-1 text-[10px] font-bold", COLOR_ESTADO[c.estado])}>
            {LABEL_ESTADO[c.estado]}
          </span>
        </div>

        <div className="mt-auto w-full min-w-0 space-y-2 pt-4">
          <p className="line-clamp-2 font-semibold leading-tight text-grafito">
            {c.clientes?.nombre_completo ?? "Cliente eliminado"}
          </p>
          <p className="flex min-w-0 items-center gap-2 text-xs text-grafito/65">
            <Placa>{c.vehiculos?.placa ?? "—"}</Placa>
            <span className="truncate">{c.vehiculos?.modelo}</span>
          </p>
          <p className="truncate text-[15px] font-bold tabular-nums text-grafito">
            {soles.format(c.monto_cuota)}{" "}
            <span className="text-xs font-normal text-grafito/65">{LABEL_FRECUENCIA[c.frecuencia_pago]}</span>
          </p>
        </div>
      </button>
    </li>
  );
}
