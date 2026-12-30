"use client";

/**
 * WALY MOTORS OS — Dashboard Diario
 * ─────────────────────────────────
 * KPIs (RPC kpis_dashboard) + sección "Acción Urgente" con
 * clientes en mora (RPC obtener_clientes_en_mora) y botón de
 * notificación por WhatsApp con mensaje pre-redactado dinámico.
 */

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { motion, AnimatePresence } from "framer-motion";
import {
  TriangleAlert,
  Wrench,
  Package,
  HandCoins,
  ChevronRight,
  CalendarDays,
  X,
} from "lucide-react";
import {
  supabase,
  soles,
  type ClienteEnMora,
} from "@/lib/supabase";
import { cn, urlFirmadas, abrirWhatsApp, mensajeError } from "@/lib/utils";
import { compartirArchivo } from "@/lib/comprobante";
import { cargarDatosCalendario, generarImagenCalendario, mensajeCalendario } from "@/lib/calendario-imagen";
import { Placa } from "@/components/ui/placa";
import { Tacometro } from "@/components/ui/tacometro";
import { WhatsAppIcon } from "@/components/ui/whatsapp-icon";
import { useKpis } from "@/features/dashboard/hooks/use-kpis";

// ── Data hooks ───────────────────────────────────────────────
function useClientesEnMora() {
  return useQuery({
    queryKey: ["clientes-en-mora"],
    queryFn: async (): Promise<ClienteEnMora[]> => {
      const { data, error } = await supabase.rpc("obtener_clientes_en_mora");
      if (error) throw error;

      const clientes = (data ?? []) as ClienteEnMora[];

      // Bucket `clientes` es privado — firmar antes de exponer al UI.
      const rutas = clientes.map((c) => c.foto_perfil).filter(Boolean) as string[];
      const urlPorRuta = await urlFirmadas("clientes", rutas);

      return clientes.map((c) => ({
        ...c,
        foto_perfil: c.foto_perfil ? urlPorRuta.get(c.foto_perfil) ?? null : null,
      }));
    },
    refetchInterval: 60_000,
  });
}

// ── Mensaje dinámico de cobranza ─────────────────────────────
// Deliberadamente dice "lleva N días de atraso" y NO la fecha de
// vencimiento: un cliente moroso que lee una fecha pasada se hace el
// desentendido ("se webea") — el número de días acumulados es más
// difícil de discutir y transmite mejor la urgencia real del atraso.
function construirMensajeWhatsApp(c: ClienteEnMora): string {
  const primerNombre = c.nombre_completo.split(" ")[0];
  const dias = `${c.dias_retraso} ${c.dias_retraso === 1 ? "día" : "días"}`;
  return (
    `Hola ${primerNombre}, te saludamos de Wally Motors. ` +
    `Tu cuota de ${soles.format(c.monto_cuota)} ` +
    `del vehículo de placa ${c.placa} lleva ${dias} de atraso. ` +
    `Puedes realizar tu pago vía Yape, Plin o en efectivo con nuestro recaudador. ` +
    `¡Gracias por tu preferencia! 🛺`
  );
}

// ── Luz testigo del tablero ──────────────────────────────────
// Como en el tablero de un vehículo: apagada si no hay nada que atender,
// encendida en rojo cuando sí.
function Testigo({
  titulo,
  valor,
  icono,
  alerta,
}: {
  titulo: string;
  valor: string;
  icono: React.ReactNode;
  alerta: boolean;
}) {
  return (
    <div
      className={cn(
        "flex items-center gap-3 rounded-xl px-3 py-2.5 sm:px-4 sm:py-3",
        alerta ? "bg-oxido text-white" : "bg-white/[0.07] text-white/80",
      )}
    >
      {icono}
      <p className="min-w-0 leading-tight">
        <span className="block text-2xl font-extrabold tabular-nums text-white">{valor}</span>
        <span className="block text-[13px] font-medium">{titulo}</span>
      </p>
    </div>
  );
}

// ── Modal de notificación WhatsApp ───────────────────────────
function ModalWhatsApp({
  cliente,
  onCerrar,
}: {
  cliente: ClienteEnMora;
  onCerrar: () => void;
}) {
  const [mensaje, setMensaje] = useState(() => construirMensajeWhatsApp(cliente));
  const [enviandoCalendario, setEnviandoCalendario] = useState(false);
  const [avisoCalendario, setAvisoCalendario] = useState<string | null>(null);

  // Alternativa al texto: la imagen del calendario con "pagado hasta el
  // día X" — reemplaza la captura de pantalla que se mandaba a mano.
  async function enviarCalendario() {
    setEnviandoCalendario(true);
    setAvisoCalendario(null);
    try {
      const datos = await cargarDatosCalendario(cliente.contrato_id);
      const blob = await generarImagenCalendario(datos);
      const archivo = new File([blob], `calendario-${cliente.placa}.png`, { type: "image/png" });
      const resultado = await compartirArchivo(archivo, "Calendario de pagos", cliente.telefono, mensajeCalendario(datos));
      if (resultado === "cancelado") setAvisoCalendario("Envío cancelado.");
      else onCerrar();
    } catch (err) {
      setAvisoCalendario(mensajeError(err, "No se pudo generar el calendario. Intenta de nuevo."));
    } finally {
      setEnviandoCalendario(false);
    }
  }

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-[60] !mt-0 grid place-items-end bg-grafito/40 backdrop-blur-sm sm:place-items-center"
      onClick={onCerrar}
      role="dialog"
      aria-modal="true"
      aria-label={`Notificar a ${cliente.nombre_completo}`}
    >
      <motion.div
        initial={{ y: 48 }}
        animate={{ y: 0 }}
        exit={{ y: 48 }}
        transition={{ type: "spring", stiffness: 320, damping: 30 }}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-t-3xl bg-tarjeta p-5 shadow-2xl sm:rounded-3xl"
      >
        <div className="flex items-start justify-between">
          <div>
            <h2 className="font-bold text-grafito">
              Notificar por WhatsApp
            </h2>
            <p className="text-sm text-grafito/65">
              {cliente.nombre_completo} · Placa {cliente.placa}
            </p>
          </div>
          <button
            type="button"
            onClick={onCerrar}
            aria-label="Cerrar"
            className="rounded-lg p-1.5 text-grafito/60 hover:bg-fondo"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <textarea
          value={mensaje}
          onChange={(e) => setMensaje(e.target.value)}
          rows={5}
          className={cn(
            "mt-4 w-full resize-none rounded-xl border border-borde bg-fondo p-3 text-sm text-grafito",
            "focus-visible:outline-2 focus-visible:outline-azul",
          )}
          aria-label="Mensaje a enviar"
        />

        <div className="mt-4 flex gap-2">
          <button
            type="button"
            onClick={onCerrar}
            className="flex-1 rounded-xl border border-borde py-3 text-sm font-semibold text-grafito"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={!cliente.telefono}
            onClick={() => {
              if (cliente.telefono) abrirWhatsApp(cliente.telefono, mensaje);
              onCerrar();
            }}
            className={cn(
              "flex flex-[2] items-center justify-center gap-2 rounded-xl py-3 text-sm font-bold",
              // Verde oficial de marca WhatsApp (token `whatsapp`): excepción
              // deliberada a la paleta interna — el botón de contacto debe
              // reconocerse como WhatsApp de un vistazo.
              "bg-whatsapp text-grafito active:scale-[0.98]",
              "disabled:cursor-not-allowed disabled:opacity-40",
            )}
          >
            <WhatsAppIcon className="h-4 w-4" />
            {cliente.telefono ? "Abrir WhatsApp" : "Sin teléfono registrado"}
          </button>
        </div>

        <button
          type="button"
          disabled={!cliente.telefono || enviandoCalendario}
          onClick={() => void enviarCalendario()}
          className={cn(
            "mt-2 flex w-full items-center justify-center gap-2 rounded-xl border border-whatsapp/30 bg-whatsapp/5 py-3 text-sm font-bold text-whatsapp-oscuro",
            "active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40",
          )}
        >
          <CalendarDays className="h-4 w-4" />
          {enviandoCalendario ? "Generando…" : "Enviar calendario de pagos (imagen)"}
        </button>
        {avisoCalendario && <p className="mt-2 text-xs text-oxido">{avisoCalendario}</p>}
      </motion.div>
    </motion.div>
  );
}

// ── Tarjeta de cliente en mora ───────────────────────────────
function TarjetaMora({
  cliente,
  onNotificar,
}: {
  cliente: ClienteEnMora;
  onNotificar: () => void;
}) {
  return (
    <li className="flex items-center gap-3 rounded-2xl border border-borde bg-tarjeta p-3 sm:gap-4 sm:p-4">
      <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-fondo">
        {cliente.foto_perfil ? (
          <Image
            src={cliente.foto_perfil}
            alt={cliente.nombre_completo}
            fill
            className="object-cover"
            sizes="56px"
          />
        ) : (
          <span className="grid h-full w-full place-items-center text-xl font-extrabold text-grafito/50">
            {cliente.nombre_completo.charAt(0)}
          </span>
        )}
      </div>

      <div className="min-w-0 flex-1">
        <p className="line-clamp-2 font-semibold leading-snug text-grafito">{cliente.nombre_completo}</p>
        <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-grafito/70">
          <Placa>{cliente.placa}</Placa>
          <span className="whitespace-nowrap tabular-nums">{soles.format(cliente.monto_cuota)}</span>
        </p>
      </div>

      <p className="shrink-0 text-right leading-none text-oxido">
        <span className="block text-2xl font-extrabold tabular-nums">{cliente.dias_retraso}</span>
        <span className="mt-1 block text-xs font-medium">
          {cliente.dias_retraso === 1 ? "día" : "días"}
          <span className="sr-only sm:not-sr-only"> de retraso</span>
        </span>
      </p>

      <button
        type="button"
        onClick={onNotificar}
        aria-label={`Notificar a ${cliente.nombre_completo} por WhatsApp`}
        className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-whatsapp text-grafito transition-transform active:scale-95"
      >
        <WhatsAppIcon className="h-6 w-6" />
      </button>
    </li>
  );
}

// ═════════════════════════════════════════════════════════════
// DASHBOARD
// ═════════════════════════════════════════════════════════════
export default function Dashboard() {
  const kpis = useKpis();
  const mora = useClientesEnMora();
  const [clienteActivo, setClienteActivo] = useState<ClienteEnMora | null>(null);

  const hoy = new Intl.DateTimeFormat("es-PE", {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(new Date());

  const enMantenimiento = kpis.data?.vehiculos_en_alerta_mantenimiento ?? 0;

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
      <header>
        <h1 className="text-[1.75rem] font-extrabold leading-tight tracking-tight text-grafito [font-stretch:112%]">
          Control diario
        </h1>
        <p className="mt-0.5 text-[15px] text-grafito/70 first-letter:uppercase">{hoy}</p>
      </header>

      {/* KPIs: tablero de instrumentos */}
      <section
        aria-label="Indicadores del día"
        className="grid grid-cols-2 items-center gap-x-4 gap-y-6 rounded-3xl bg-grafito p-5 text-white sm:p-7 lg:grid-cols-[1.5fr_1fr_1fr] lg:gap-x-10 lg:p-8"
      >
        <div className="col-span-2 lg:col-span-1">
          <p className="text-[15px] font-medium text-white/70">Caja hoy</p>
          <p className="mt-1 whitespace-nowrap text-[clamp(2.5rem,11vw,3.75rem)] font-extrabold leading-none tracking-tight tabular-nums lg:text-[clamp(2.5rem,4.2vw,3.75rem)]">
            {kpis.isLoading ? "···" : soles.format(kpis.data?.balance_hoy ?? 0)}
          </p>
          {/* Registro independiente de "Caja hoy": dinero de adjudicación
              (cuotas iniciales), no de cobranza diaria en calle — separado
              a propósito para no descuadrar la lectura de "Caja hoy". */}
          <p className="mt-4 flex items-center gap-2 text-[15px] text-white/70">
            <HandCoins className="h-5 w-5 shrink-0" />
            Iniciales hoy
            <span className="font-bold tabular-nums text-white">
              {kpis.isLoading ? "···" : soles.format(kpis.data?.cuotas_iniciales_hoy ?? 0)}
            </span>
          </p>
        </div>

        <Tacometro
          pct={kpis.data?.pct_flota_activa ?? 0}
          valor={kpis.isLoading ? "···" : `${kpis.data?.pct_flota_activa ?? 0}%`}
          etiqueta="Flota activa"
        />

        <div className="space-y-2">
          <Testigo
            titulo="En mora"
            valor={kpis.isLoading ? "···" : String(kpis.data?.clientes_en_mora ?? 0)}
            icono={<TriangleAlert className="h-6 w-6 shrink-0" />}
            alerta={(kpis.data?.clientes_en_mora ?? 0) > 0}
          />
          <Testigo
            titulo="Mantenim."
            valor={kpis.isLoading ? "···" : String(enMantenimiento)}
            icono={<Wrench className="h-6 w-6 shrink-0" />}
            alerta={enMantenimiento > 0}
          />
        </div>
      </section>

      {/* Acción Urgente */}
      <section aria-label="Acción urgente">
        <h2 className="mb-3 text-xl font-extrabold tracking-tight text-grafito">Acción urgente</h2>

        {mora.isLoading ? (
          <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-[90px] animate-pulse rounded-2xl bg-borde/60" />
            ))}
          </div>
        ) : mora.isError ? (
          <p className="rounded-2xl border border-oxido/30 bg-oxido/5 p-4 text-sm text-oxido">
            No se pudo cargar la lista de mora. Revisa tu conexión e intenta de nuevo.
          </p>
        ) : mora.data && mora.data.length > 0 ? (
          <ul className="grid grid-cols-1 gap-3 xl:grid-cols-2">
            {mora.data.map((c) => (
              <TarjetaMora
                key={c.contrato_id}
                cliente={c}
                onNotificar={() => setClienteActivo(c)}
              />
            ))}
          </ul>
        ) : (
          <p className="rounded-2xl border border-emerald-500/20 bg-emerald-500/5 p-4 text-sm font-medium text-emerald-700">
            Todo al día. Ningún cliente tiene cuotas vencidas hoy. 🛺
          </p>
        )}
      </section>

      {/* Accesos secundarios (no viven en el bottom nav móvil) */}
      <section aria-label="Otros módulos">
        <Link
          href="/repuestos"
          className="flex items-center gap-3 rounded-2xl border border-borde bg-tarjeta p-4 shadow-card active:scale-[0.99]"
        >
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-azul/10 text-azul">
            <Package className="h-5 w-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold text-grafito">Inventario de repuestos</span>
            <span className="block text-xs text-grafito/65">Stock, entradas y salidas del taller</span>
          </span>
          <ChevronRight className="h-4 w-4 shrink-0 text-grafito/50" />
        </Link>
      </section>

      <AnimatePresence>
        {clienteActivo && (
          <ModalWhatsApp
            cliente={clienteActivo}
            onCerrar={() => setClienteActivo(null)}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
