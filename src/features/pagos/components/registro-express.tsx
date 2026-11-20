"use client";

/**
 * WALY MOTORS OS — Registro Express (PWA)
 * ───────────────────────────────────────
 * Cobro rápido en calle, 3 pasos, una mano:
 *   1. Buscar cliente / placa  (RPC buscar_contratos_activos, trgm)
 *   2. Monto + método de pago  (Yape · Plin · Efectivo · Transferencia)
 *   3. Foto del comprobante    (cámara nativa) + confirmar
 *
 * Si no hay señal, el cobro se encola y sincroniza solo
 * (ver useRegistrarPago). Tras confirmar, se puede generar y
 * compartir por WhatsApp un comprobante en PDF (ver lib/comprobante).
 */

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { motion, AnimatePresence } from "framer-motion";
import {
  Search,
  Camera,
  Check,
  ChevronLeft,
  CloudOff,
  Banknote,
  Smartphone,
  Landmark,
  BookOpen,
  RotateCcw,
  Share2,
} from "lucide-react";
import { supabase, soles, type MetodoPago } from "@/lib/supabase";
import { useRegistrarPago } from "@/features/pagos/hooks/use-registrar-pago";
import { generarComprobantePago, compartirComprobante, type ResultadoComprobante } from "@/lib/comprobante";
import { enviarCalendarioContrato } from "@/lib/calendario-imagen";
import { WhatsAppIcon } from "@/components/ui/whatsapp-icon";
import { cn, urlFirmadas, mensajeError, comprimirImagen } from "@/lib/utils";

// ── Tipos ────────────────────────────────────────────────────
interface ResultadoBusqueda {
  contrato_id: string;
  cliente_id: string;
  nombre_completo: string;
  numero_documento: string;
  foto_perfil: string | null;
  telefono: string | null;
  placa: string;
  modelo: string;
  monto_cuota: number;
  frecuencia_pago: string;
  dias_retraso: number;
  /** Fecha `YYYY-MM-DD` de la cuota más antigua vencida sin pagar, o
   *  `null` si el contrato está al día (ver migración 00026 — misma
   *  fórmula exacta que ya usan `obtener_clientes_en_mora` y
   *  `resumen_contrato`, nunca se recalcula aparte). Es el valor por
   *  defecto del selector de "fecha que cubre este pago" cuando el
   *  cliente tiene atraso: así un cobro amortiza el día más antiguo
   *  pendiente primero, no siempre "hoy". */
  proximo_vencimiento: string | null;
  /** Tarifas diferenciadas del contrato (migración 00022/00030) — `null`
   *  en contratos sin tarifa diaria diferenciada: ahí el monto es
   *  `monto_cuota` todos los días, como siempre. */
  monto_lunes_sabado: number | null;
  monto_domingo: number | null;
}

/** Fecha de hoy `YYYY-MM-DD` en hora LOCAL del dispositivo — a
 *  diferencia de `toISOString()` (UTC), que después de las 7 pm en Perú
 *  ya devuelve el día siguiente. */
function hoyLocalISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Monto que corresponde cobrar el día `fechaISO` (`YYYY-MM-DD`): la
 *  tarifa de domingo si el contrato la tiene y ese día es domingo; en
 *  cualquier otro caso `monto_cuota` (tarifa Lunes–Sábado). El día de la
 *  semana se lee al mediodía local para no arrastrar huso horario. */
function montoDelDia(
  r: Pick<ResultadoBusqueda, "monto_cuota" | "monto_domingo">,
  fechaISO: string,
): number {
  const d = new Date(`${fechaISO}T12:00:00`);
  if (r.monto_domingo !== null && !Number.isNaN(d.getTime()) && d.getDay() === 0) {
    return r.monto_domingo;
  }
  return r.monto_cuota;
}

/** Suma `dias` días a una fecha `YYYY-MM-DD` y devuelve el resultado en
 *  el mismo formato — al mediodía, mismo criterio anti-huso-horario que
 *  el resto del archivo. */
function sumarDias(fechaISO: string, dias: number): string {
  const d = new Date(`${fechaISO}T12:00:00`);
  d.setDate(d.getDate() + dias);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Cuántos días dura un período de la frecuencia del contrato — para
 *  sugerir por defecto el "hasta" de un pago semanal/quincenal/mensual
 *  a partir de su "desde" (el cobrador lo puede ajustar igual). */
function duracionPeriodo(frecuencia: string): number {
  switch (frecuencia) {
    case "semanal":
      return 7;
    case "quincenal":
      return 15;
    case "mensual":
      return 30;
    default:
      return 1;
  }
}

// Canales de cobro en vivo — se muestran en la grilla del paso 2.
// "Abono adicional" (más abajo) NO es un canal de cobro: es la forma de
// migrar un pago que Waly ya tiene anotado en su cuaderno, así que va
// aparte, con su propio botón y su propio campo de fecha.
const METODOS: { id: MetodoPago; label: string; icono: React.ReactNode }[] = [
  { id: "yape", label: "Yape", icono: <Smartphone className="h-5 w-5" /> },
  { id: "plin", label: "Plin", icono: <Smartphone className="h-5 w-5" /> },
  { id: "efectivo", label: "Efectivo", icono: <Banknote className="h-5 w-5" /> },
  { id: "transferencia", label: "Transf.", icono: <Landmark className="h-5 w-5" /> },
];

const LABEL_METODO: Record<MetodoPago, string> = {
  yape: "Yape",
  plin: "Plin",
  efectivo: "Efectivo",
  transferencia: "Transferencia",
  abono_adicional: "Abono adicional",
};

const MENSAJE_COMPROBANTE: Record<ResultadoComprobante, string> = {
  compartido: "Comprobante enviado.",
  descargado: "Comprobante descargado — ábrelo en WhatsApp para adjuntarlo.",
  cancelado: "Envío cancelado.",
};

const MENSAJE_CALENDARIO: Record<ResultadoComprobante, string> = {
  compartido: "Calendario enviado.",
  descargado: "Imagen del calendario descargada — adjúntala en el chat de WhatsApp que se abrió.",
  cancelado: "Envío cancelado.",
};

// ── Hook: búsqueda con debounce ──────────────────────────────
function useBusquedaContratos(termino: string) {
  const [debounced, setDebounced] = useState(termino);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(termino), 300);
    return () => clearTimeout(t);
  }, [termino]);

  return useQuery({
    queryKey: ["buscar-contratos", debounced],
    enabled: debounced.trim().length >= 2,
    staleTime: 30_000,
    queryFn: async (): Promise<ResultadoBusqueda[]> => {
      const { data, error } = await supabase.rpc("buscar_contratos_activos", {
        p_termino: debounced.trim(),
      });
      if (error) throw error;

      const resultados = (data ?? []) as ResultadoBusqueda[];

      // Bucket `clientes` es privado — firmar antes de exponer al UI.
      const rutas = resultados.map((r) => r.foto_perfil).filter(Boolean) as string[];
      const urlPorRuta = await urlFirmadas("clientes", rutas);

      return resultados.map((r) => ({
        ...r,
        foto_perfil: r.foto_perfil ? urlPorRuta.get(r.foto_perfil) ?? null : null,
      }));
    },
  });
}

// ── Indicador de progreso ────────────────────────────────────
function Progreso({ paso }: { paso: 1 | 2 | 3 }) {
  return (
    <div className="flex items-center gap-2" aria-label={`Paso ${paso} de 3`}>
      {[1, 2, 3].map((n) => (
        <span
          key={n}
          className={cn(
            "h-1.5 rounded-full transition-all",
            n === paso ? "w-8 bg-amarillo" : "w-4",
            n < paso ? "bg-amarillo/60" : n > paso ? "bg-borde" : "",
          )}
        />
      ))}
    </div>
  );
}

const slide = {
  initial: { opacity: 0, x: 32 },
  animate: { opacity: 1, x: 0 },
  exit: { opacity: 0, x: -32 },
  transition: { type: "spring", stiffness: 320, damping: 32 },
} as const;

// ═════════════════════════════════════════════════════════════
// COMPONENTE PRINCIPAL
// ═════════════════════════════════════════════════════════════
export default function RegistroExpress() {
  const router = useRouter();
  const [paso, setPaso] = useState<1 | 2 | 3>(1);

  // Estado del cobro
  const [termino, setTermino] = useState("");
  const [seleccion, setSeleccion] = useState<ResultadoBusqueda | null>(null);
  // Monto escrito a mano por el cobrador — `null` mientras no haya tocado
  // el campo: entonces el monto mostrado es el sugerido para el día que
  // cubre el pago (tarifa de domingo o de L–S, ver `montoDelDia`). Se
  // vuelve a `null` al cambiar la fecha, para que el monto siga al día.
  const [montoManual, setMontoManual] = useState<string | null>(null);
  const [metodo, setMetodo] = useState<MetodoPago>("yape");
  // Fecha que cubre este pago — nunca se asume "hoy" a ciegas en dos
  // casos: "Abono adicional" (fecha real del cuaderno) y cualquier cobro
  // en vivo a un cliente con días de atraso (para que amortice el día
  // más antiguo pendiente, no reinicie la mora completa con la fecha de
  // hoy sin importar cuántos días cubre el monto recibido). Se
  // reinicializa a `proximo_vencimiento` del contrato elegido — o a hoy
  // si está al día — en `seleccionarContrato`, más abajo.
  const [fechaCobertura, setFechaCobertura] = useState(hoyLocalISO);
  // "Hasta" del rango de cobertura (migración 00033) — solo se usa en
  // contratos semanales/quincenales/mensuales, donde CADA pago cubre un
  // período completo, no un solo día. Se recalcula a partir de
  // `fechaCobertura` ("desde") y la frecuencia del contrato (ver
  // `duracionPeriodo`) cada vez que el asesor cambia el "desde" — él
  // puede seguir ajustándola a mano después (una semana parcial, etc.).
  const [fechaCoberturaHasta, setFechaCoberturaHasta] = useState(hoyLocalISO);
  const [evidencia, setEvidencia] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  // Comprobante PDF
  const [enviandoComprobante, setEnviandoComprobante] = useState(false);
  const [estadoComprobante, setEstadoComprobante] = useState<ResultadoComprobante | null>(null);

  // Calendario de pagos en imagen (ver lib/calendario-imagen)
  const [enviandoCalendario, setEnviandoCalendario] = useState(false);
  const [avisoCalendario, setAvisoCalendario] = useState<string | null>(null);

  const inputCamara = useRef<HTMLInputElement>(null);
  const busqueda = useBusquedaContratos(termino);
  const registrar = useRegistrarPago();

  const esAbono = metodo === "abono_adicional";
  const hoyISO = hoyLocalISO();
  // Un contrato semanal/quincenal/mensual no tiene "cuotas de hoy": cada
  // pago cubre un período completo propio — así que SIEMPRE hay que
  // declarar qué rango de fechas cubre (nunca se puede asumir "hoy" ni
  // dejarlo en blanco, o el calendario le vuelve a quedar con huecos sin
  // marcar — pedido real: ver registro-express, contratos semanales).
  const esPeriodoPropio = (seleccion?.frecuencia_pago ?? "diario") !== "diario";
  // El selector de fecha se muestra para "Abono adicional" (siempre,
  // aunque el contrato esté al día: es justamente para migrar pagos
  // pasados), para cualquier cobro en vivo a un cliente con atraso (para
  // poder marcar qué día del cronograma cubre, en vez de asumir "hoy"
  // ciegamente — ver comentario en `fechaCobertura` arriba), y siempre
  // en un contrato de período propio.
  const mostrarSelectorFecha = esAbono || (seleccion?.dias_retraso ?? 0) > 0 || esPeriodoPropio;
  // El segundo campo ("hasta") se muestra junto con el selector de fecha
  // SIEMPRE que este aparece — también en un contrato diario. Bug real
  // corregido (migración 00034): un pago grande en un contrato diario
  // (atraso que se cubre de un salto, o un adelanto) necesita poder
  // declarar varios días, igual que uno semanal — si no, ese dinero
  // cubre solo su propio día y el resto queda en mora aunque ya se haya
  // cobrado. Por defecto "hasta" = "desde" (un solo día, cero cambio
  // para el caso simple); el asesor lo ensancha solo cuando el pago
  // realmente cubre más de un día.
  const mostrarRangoHasta = mostrarSelectorFecha;
  // Día que realmente cubre el cobro: la fecha elegida si hay selector,
  // o hoy si no (cobro puntual de un cliente al día). De ahí sale el
  // monto sugerido — un domingo con tarifa diferenciada sugiere la de
  // domingo, también cuando hoy mismo es domingo y no hay selector.
  const fechaEfectiva = mostrarSelectorFecha ? fechaCobertura : hoyISO;
  const montoSugerido = seleccion ? montoDelDia(seleccion, fechaEfectiva) : null;
  const monto = montoManual ?? (montoSugerido !== null ? String(montoSugerido) : "");
  const montoNum = Number.parseFloat(monto);
  const montoValido = Number.isFinite(montoNum) && montoNum > 0;
  // Pago ADELANTADO: pedido real del dueño del negocio — un cliente
  // puede pagar hoy para cubrir un día futuro del cronograma (p. ej.
  // adelantar el domingo que viene). Solo aplica a un cobro EN VIVO —
  // "Abono adicional" sigue limitado a hoy o antes, porque por
  // definición es un pago que YA ocurrió y está anotado en el
  // cuaderno; fecharlo a futuro no tiene sentido. El techo de 1 año
  // (en vez de sin límite) es solo para que un typo de fecha (año
  // equivocado) no le fije al contrato una "próxima cuota" a años de
  // distancia y esconda la mora real por mucho tiempo — la misma
  // `registrar_pago` (migración 00029) aplica el mismo tope del lado
  // del servidor, así que esto nunca depende solo del frontend.
  const fechaMaximaCobertura = esAbono
    ? hoyISO
    : new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const fechaCoberturaValida =
    !mostrarSelectorFecha || (fechaCobertura !== "" && fechaCobertura <= fechaMaximaCobertura);
  const fechaCoberturaHastaValida =
    !mostrarRangoHasta ||
    (fechaCoberturaHasta !== "" &&
      fechaCoberturaHasta >= fechaCobertura &&
      fechaCoberturaHasta <= fechaMaximaCobertura);

  // Limpieza del object URL del preview
  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  async function onFotoCapturada(e: React.ChangeEvent<HTMLInputElement>) {
    const seleccionado = e.target.files?.[0] ?? null;
    // Comprimida ANTES de guardarla en el estado: una foto pesada de la
    // cámara nunca choca con el límite de tamaño del bucket, y si el
    // cobro se encola sin señal (ver use-registrar-pago.ts), el base64
    // que se guarda en localStorage pesa una fracción — evita superar la
    // cuota del navegador y perder el cobro encolado.
    const file = seleccionado ? await comprimirImagen(seleccionado) : null;
    setEvidencia(file);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(file ? URL.createObjectURL(file) : null);
  }

  function confirmarCobro() {
    if (!seleccion || !montoValido || !fechaCoberturaValida || !fechaCoberturaHastaValida) return;
    // Fecha "oficial" del pago: el fin del período para un cobro con
    // rango (así el historial muestra la semana que se acaba de
    // cancelar), o la fecha elegida / ahora para cualquier otro caso —
    // mismo criterio de siempre.
    const fechaParaMostrar = mostrarRangoHasta ? fechaCoberturaHasta : fechaCobertura;
    registrar.mutate({
      contratoId: seleccion.contrato_id,
      monto: montoNum,
      metodo,
      evidencia,
      // El mediodía evita que, al convertir a UTC, la fecha elegida se
      // corra al día anterior/siguiente según la zona horaria del
      // dispositivo — mismo criterio que el resto del sistema.
      fechaPago: mostrarSelectorFecha ? `${fechaParaMostrar}T12:00:00` : undefined,
      // Rango explícito que cubre este pago (migración 00033) — el
      // calendario del contrato pinta exactamente estos días, nunca
      // "adivina" cobertura a partir del monto.
      coberturaDesde: mostrarRangoHasta ? fechaCobertura : undefined,
      coberturaHasta: mostrarRangoHasta ? fechaCoberturaHasta : undefined,
    });
  }

  async function enviarComprobante() {
    if (!seleccion) return;
    setEnviandoComprobante(true);
    setEstadoComprobante(null);
    try {
      const doc = await generarComprobantePago({
        folio: `RE-${Date.now().toString(36).toUpperCase()}`,
        fechaIso: mostrarSelectorFecha
          ? `${mostrarRangoHasta ? fechaCoberturaHasta : fechaCobertura}T12:00:00`
          : new Date().toISOString(),
        clienteNombre: seleccion.nombre_completo,
        clienteDocumento: seleccion.numero_documento,
        vehiculoPlaca: seleccion.placa,
        vehiculoModelo: seleccion.modelo,
        monto: montoNum,
        metodo,
      });
      const primerNombre = seleccion.nombre_completo.split(" ")[0];
      const mensaje = `Hola ${primerNombre}, aquí tu comprobante de pago de ${soles.format(montoNum)} — Wally Motors. ¡Gracias por tu preferencia!`;
      const resultado = await compartirComprobante(
        doc,
        `comprobante-${seleccion.placa}.pdf`,
        seleccion.telefono,
        mensaje,
      );
      setEstadoComprobante(resultado);
    } finally {
      setEnviandoComprobante(false);
    }
  }

  // Solo se ofrece DESPUÉS de confirmar el cobro (pantalla de éxito): así
  // la imagen sale del servidor con este pago ya pintado. Ofrecerla antes
  // de confirmar mandaría al cliente un calendario sin el pago que
  // acaba de hacer.
  async function enviarCalendario() {
    if (!seleccion) return;
    setEnviandoCalendario(true);
    setAvisoCalendario(null);
    try {
      const resultado = await enviarCalendarioContrato(seleccion.contrato_id, seleccion.telefono);
      setAvisoCalendario(MENSAJE_CALENDARIO[resultado]);
    } catch (err) {
      setAvisoCalendario(mensajeError(err, "No se pudo generar el calendario. Intenta de nuevo."));
    } finally {
      setEnviandoCalendario(false);
    }
  }

  function reiniciar() {
    registrar.reset();
    setPaso(1);
    setTermino("");
    setSeleccion(null);
    setMontoManual(null);
    setMetodo("yape");
    setFechaCobertura(hoyLocalISO());
    setFechaCoberturaHasta(hoyLocalISO());
    setEvidencia(null);
    setPreviewUrl(null);
    setEstadoComprobante(null);
    setAvisoCalendario(null);
  }

  /** Al elegir un contrato en el paso 1: si está atrasado, la fecha que
   *  cubre el pago arranca en el día más antiguo pendiente
   *  (`proximo_vencimiento`) — no en hoy — para que el cronograma se
   *  amortice en orden cronológico por defecto. El asesor la puede
   *  cambiar igual (varios días atrasados, por ejemplo). Si el contrato
   *  está al día, queda en hoy (comportamiento de siempre). */
  function seleccionarContrato(r: ResultadoBusqueda) {
    setSeleccion(r);
    setMontoManual(null); // el monto sugerido sale de la fecha (ver `montoSugerido`)
    const desde = r.dias_retraso > 0 && r.proximo_vencimiento ? r.proximo_vencimiento : hoyISO;
    setFechaCobertura(desde);
    // Período propio (semanal/quincenal/mensual): sugiere el rango
    // completo del período a partir de "desde" — el asesor lo ajusta si
    // el pago cubre solo parte de un período.
    setFechaCoberturaHasta(
      r.frecuencia_pago !== "diario" ? sumarDias(desde, duracionPeriodo(r.frecuencia_pago) - 1) : desde,
    );
    setPaso(2);
  }

  // ── Pantalla de éxito / encolado offline ───────────────────
  if (registrar.isSuccess || registrar.encoladoOffline) {
    const offline = registrar.encoladoOffline;
    return (
      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        className="mx-auto flex min-h-[70dvh] max-w-md flex-col items-center justify-center gap-4 p-6 text-center"
      >
        <span
          className={cn(
            "grid h-20 w-20 place-items-center rounded-3xl",
            offline ? "bg-amarillo/20 text-grafito" : "bg-emerald-500/15 text-emerald-500",
          )}
        >
          {offline ? <CloudOff className="h-10 w-10" /> : <Check className="h-10 w-10" strokeWidth={3} />}
        </span>

        <h1 className="text-xl font-black uppercase tracking-tight text-grafito">
          {offline ? "Cobro guardado sin señal" : "Pago registrado"}
        </h1>
        <p className="text-sm text-grafito/50">
          {offline
            ? `Se enviará automáticamente cuando vuelva la conexión. Pendientes en cola: ${registrar.pendientesEnCola}.`
            : `${soles.format(montoNum)} de ${seleccion?.nombre_completo} vía ${LABEL_METODO[metodo]}.`}
        </p>

        {seleccion && (
          <div className="w-full space-y-2">
            <button
              type="button"
              onClick={() => void enviarComprobante()}
              disabled={enviandoComprobante}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-cobre bg-cobre/10 py-3 text-sm font-bold text-cobre active:scale-[0.98] disabled:opacity-50"
            >
              <Share2 className="h-4 w-4" />
              {enviandoComprobante ? "Generando comprobante…" : "Enviar comprobante"}
            </button>
            {estadoComprobante && (
              <p className="text-xs text-grafito/50">{MENSAJE_COMPROBANTE[estadoComprobante]}</p>
            )}

            {/* Sin señal el cobro aún no está en el servidor: la imagen
                saldría sin este pago, así que no se ofrece hasta que se
                sincronice (se puede enviar luego desde el contrato). */}
            {offline ? (
              <p className="text-xs text-grafito/50">
                El calendario en imagen se podrá enviar desde el contrato cuando el cobro se sincronice.
              </p>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => void enviarCalendario()}
                  disabled={enviandoCalendario}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-whatsapp/30 bg-whatsapp/5 py-3 text-sm font-bold text-whatsapp active:scale-[0.98] disabled:opacity-50"
                >
                  <WhatsAppIcon className="h-4 w-4" />
                  {enviandoCalendario ? "Generando calendario…" : "Enviar calendario por WhatsApp"}
                </button>
                {avisoCalendario && <p className="text-xs text-grafito/50">{avisoCalendario}</p>}
              </>
            )}
          </div>
        )}

        <div className="mt-2 flex w-full gap-2">
          <button
            type="button"
            onClick={reiniciar}
            className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-amarillo py-3.5 font-bold text-grafito active:scale-[0.98]"
          >
            <RotateCcw className="h-4 w-4" /> Nuevo cobro
          </button>
          <button
            type="button"
            onClick={() => router.push("/dashboard")}
            className="flex-1 rounded-xl border border-borde py-3.5 text-sm font-semibold text-grafito"
          >
            Ir al Dashboard
          </button>
        </div>
      </motion.div>
    );
  }

  return (
    <div className="mx-auto max-w-md space-y-5 p-4 sm:p-6">
      {/* Encabezado */}
      <header className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          {paso > 1 && (
            <button
              type="button"
              onClick={() => setPaso((p) => (p - 1) as 1 | 2)}
              aria-label="Volver al paso anterior"
              className="rounded-lg p-1.5 text-grafito/40 hover:bg-fondo"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
          )}
          <h1 className="text-lg font-black uppercase tracking-tight text-grafito">
            Registro Express
          </h1>
        </div>
        <Progreso paso={paso} />
      </header>

      <AnimatePresence mode="wait">
        {/* ══════════ PASO 1: BÚSQUEDA ══════════ */}
        {paso === 1 && (
          <motion.section key="p1" {...slide} aria-label="Buscar cliente o placa">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-grafito/30" />
              <input
                autoFocus
                type="search"
                inputMode="search"
                value={termino}
                onChange={(e) => setTermino(e.target.value)}
                placeholder="Nombre, DNI o placa…"
                aria-label="Buscar cliente o placa"
                className="w-full rounded-2xl border border-borde bg-tarjeta py-3.5 pl-11 pr-4 text-base text-grafito focus-visible:outline-2 focus-visible:outline-amarillo"
              />
            </div>

            <ul className="mt-3 space-y-2" aria-live="polite">
              {busqueda.isFetching && (
                <li className="h-[68px] animate-pulse rounded-2xl bg-borde/60" />
              )}

              {busqueda.data?.map((r) => (
                <li key={r.contrato_id}>
                  <button
                    type="button"
                    onClick={() => seleccionarContrato(r)}
                    className="flex w-full items-center gap-3 rounded-2xl border border-borde bg-tarjeta p-3 text-left shadow-card active:scale-[0.99]"
                  >
                    <span className="relative h-11 w-11 shrink-0 overflow-hidden rounded-xl bg-fondo">
                      {r.foto_perfil ? (
                        <Image src={r.foto_perfil} alt="" fill className="object-cover" sizes="44px" />
                      ) : (
                        <span className="grid h-full w-full place-items-center font-black text-grafito/30">
                          {r.nombre_completo.charAt(0)}
                        </span>
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold text-grafito">{r.nombre_completo}</span>
                      <span className="block text-xs text-grafito/50">
                        <span className="font-mono font-bold">{r.placa}</span> · {r.modelo} ·{" "}
                        {soles.format(r.monto_cuota)} {r.frecuencia_pago}
                      </span>
                    </span>
                    {r.dias_retraso > 0 && (
                      <span className="shrink-0 rounded-lg bg-oxido/10 px-2 py-1 text-xs font-bold text-oxido">
                        −{r.dias_retraso}d
                      </span>
                    )}
                  </button>
                </li>
              ))}

              {busqueda.isSuccess && busqueda.data.length === 0 && (
                <li className="rounded-2xl border border-dashed border-borde p-4 text-center text-sm text-grafito/50">
                  Sin resultados para «{termino}». Verifica la placa o el documento.
                </li>
              )}
            </ul>
          </motion.section>
        )}

        {/* ══════════ PASO 2: MONTO Y MÉTODO ══════════ */}
        {paso === 2 && seleccion && (
          <motion.section key="p2" {...slide} aria-label="Monto y método de pago" className="space-y-5">
            <div className="rounded-2xl bg-cobre/10 p-3 text-sm">
              <span className="font-semibold text-grafito">{seleccion.nombre_completo}</span>
              <span className="text-grafito/50"> · placa </span>
              <span className="font-mono font-bold text-grafito">{seleccion.placa}</span>
            </div>

            <div>
              <label htmlFor="monto" className="text-[11px] font-semibold uppercase tracking-widest text-grafito/40">
                Monto recibido (S/.)
              </label>
              <input
                id="monto"
                type="number"
                inputMode="decimal"
                step="0.10"
                min="0"
                value={monto}
                onChange={(e) => setMontoManual(e.target.value)}
                className="mt-1 w-full rounded-2xl border border-borde bg-tarjeta px-4 py-4 text-3xl font-black tabular-nums text-grafito focus-visible:outline-2 focus-visible:outline-amarillo"
              />
              <div className="mt-2 flex gap-2">
                {(montoSugerido !== null
                  ? [montoSugerido, montoSugerido * 2, montoSugerido / 2]
                  : []
                ).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMontoManual(m.toFixed(2))}
                    className="rounded-lg border border-borde px-3 py-1.5 text-xs font-bold text-grafito"
                  >
                    {soles.format(m)}
                  </button>
                ))}
              </div>
            </div>

            <fieldset>
              <legend className="text-[11px] font-semibold uppercase tracking-widest text-grafito/40">
                Método de pago
              </legend>
              <div className="mt-1 grid grid-cols-4 gap-2">
                {METODOS.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setMetodo(m.id)}
                    aria-pressed={metodo === m.id}
                    className={cn(
                      "flex flex-col items-center gap-1 rounded-2xl border py-3 text-xs font-semibold transition-colors",
                      metodo === m.id
                        ? "border-amarillo bg-amarillo/15 text-grafito"
                        : "border-borde text-grafito/50",
                    )}
                  >
                    {m.icono}
                    {m.label}
                  </button>
                ))}
              </div>

              {/* Aparte de los 4 canales de cobro en vivo: esto no es un
                  cobro de hoy, es un pago que Waly ya tiene anotado en su
                  cuaderno y quiere pasar al sistema. */}
              <button
                type="button"
                onClick={() => setMetodo(esAbono ? "yape" : "abono_adicional")}
                aria-pressed={esAbono}
                className={cn(
                  "mt-2 flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed py-3 text-sm font-semibold transition-colors",
                  esAbono
                    ? "border-amarillo bg-amarillo/15 text-grafito"
                    : "border-borde text-grafito/50",
                )}
              >
                <BookOpen className="h-4 w-4" /> Abono adicional (pago del cuaderno)
              </button>

              {/* Se muestra para "Abono adicional" (migración de cuaderno),
                  para cualquier cobro en vivo a un cliente atrasado, y
                  siempre en un contrato semanal/quincenal/mensual — ahí
                  CADA pago cubre un período propio, nunca "hoy" a secas
                  (ver `mostrarSelectorFecha` / `esPeriodoPropio`). */}
              {mostrarSelectorFecha && (
                <div className="mt-3 space-y-3">
                  <div>
                    <label
                      htmlFor="fecha-cobertura"
                      className="text-[11px] font-semibold uppercase tracking-widest text-grafito/40"
                    >
                      {esAbono
                        ? "Fecha en que se recibió el pago"
                        : mostrarRangoHasta
                          ? "Desde (inicio del período que cubre)"
                          : "Fecha que cubre este pago"}
                    </label>
                    <input
                      id="fecha-cobertura"
                      type="date"
                      max={fechaMaximaCobertura}
                      value={fechaCobertura}
                      onChange={(e) => {
                        const nuevaDesde = e.target.value;
                        setFechaCobertura(nuevaDesde);
                        // El monto sigue al día elegido (domingo ↔ L–S).
                        setMontoManual(null);
                        // El "hasta" se corre el mismo tramo — el asesor
                        // lo puede ajustar después si el pago cubre
                        // menos días de los que dura un período completo.
                        if (mostrarRangoHasta && seleccion) {
                          setFechaCoberturaHasta(
                            sumarDias(nuevaDesde, duracionPeriodo(seleccion.frecuencia_pago) - 1),
                          );
                        }
                      }}
                      className="mt-1 w-full rounded-2xl border border-borde bg-tarjeta px-4 py-3 text-grafito focus-visible:outline-2 focus-visible:outline-amarillo"
                    />
                  </div>

                  {mostrarRangoHasta && (
                    <div>
                      <label
                        htmlFor="fecha-cobertura-hasta"
                        className="text-[11px] font-semibold uppercase tracking-widest text-grafito/40"
                      >
                        Hasta (fin del período que cubre)
                      </label>
                      <input
                        id="fecha-cobertura-hasta"
                        type="date"
                        min={fechaCobertura}
                        max={fechaMaximaCobertura}
                        value={fechaCoberturaHasta}
                        onChange={(e) => setFechaCoberturaHasta(e.target.value)}
                        className="mt-1 w-full rounded-2xl border border-borde bg-tarjeta px-4 py-3 text-grafito focus-visible:outline-2 focus-visible:outline-amarillo"
                      />
                    </div>
                  )}

                  <p className="text-xs text-grafito/50">
                    {esAbono
                      ? "Usa la fecha real del cuaderno, no la de hoy — así la mora y el historial del contrato quedan correctos."
                      : mostrarRangoHasta
                        ? "El calendario del contrato va a marcar como pagados exactamente estos días — ajusta el rango si el pago cubre menos (o más) de un período completo."
                        : fechaCobertura > hoyISO
                          ? "Fecha futura: este pago adelanta el cronograma — la próxima cuota pendiente pasará a calcularse desde este día."
                          : `${seleccion.dias_retraso} ${seleccion.dias_retraso === 1 ? "día" : "días"} de atraso desde el ${
                              seleccion.proximo_vencimiento
                                ? new Date(`${seleccion.proximo_vencimiento}T12:00:00`).toLocaleDateString("es-PE")
                                : "—"
                            }. Marca qué día del cronograma cubre este pago — no siempre "hoy", si cubre solo parte de los días atrasados o si el cliente adelanta un pago futuro.`}
                  </p>
                </div>
              )}
            </fieldset>

            <button
              type="button"
              disabled={!montoValido || !fechaCoberturaValida || !fechaCoberturaHastaValida}
              onClick={() => setPaso(3)}
              className="w-full rounded-xl bg-amarillo py-4 font-bold text-grafito active:scale-[0.98] disabled:opacity-40"
            >
              Continuar
            </button>
          </motion.section>
        )}

        {/* ══════════ PASO 3: EVIDENCIA Y CONFIRMAR ══════════ */}
        {paso === 3 && seleccion && (
          <motion.section key="p3" {...slide} aria-label="Evidencia y confirmación" className="space-y-5">
            {/* Sin `capture`: el selector nativo ofrece cámara Y galería —
                el comprobante puede ser una captura de pantalla ya guardada
                (Yape/Plin), no siempre una foto tomada en el momento. */}
            <input
              ref={inputCamara}
              type="file"
              accept="image/*"
              onChange={(e) => void onFotoCapturada(e)}
              className="sr-only"
              aria-label="Adjuntar foto del comprobante"
            />
            <button
              type="button"
              onClick={() => inputCamara.current?.click()}
              className={cn(
                "relative grid w-full place-items-center overflow-hidden rounded-2xl border-2 border-dashed",
                previewUrl ? "aspect-[4/3] border-transparent" : "h-40 border-borde text-grafito/40",
              )}
            >
              {previewUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={previewUrl} alt="Comprobante capturado" className="h-full w-full object-cover" />
              ) : (
                <span className="flex flex-col items-center gap-2 text-sm font-semibold">
                  <Camera className="h-8 w-8" />
                  Tomar foto o elegir de galería
                  <span className="text-xs font-normal">
                    {metodo === "efectivo"
                      ? "Opcional para efectivo"
                      : esAbono
                        ? "Opcional — pago migrado del cuaderno"
                        : "Captura de Yape/Plin/voucher"}
                  </span>
                </span>
              )}
            </button>
            {previewUrl && (
              <button
                type="button"
                onClick={() => inputCamara.current?.click()}
                className="w-full rounded-xl border border-borde py-2.5 text-sm font-semibold text-grafito"
              >
                Cambiar foto
              </button>
            )}

            {/* Resumen */}
            <dl className="space-y-2 rounded-2xl border border-borde bg-tarjeta p-4 text-sm shadow-card">
              {[
                ["Cliente", seleccion.nombre_completo],
                ["Placa", seleccion.placa],
                ["Monto", soles.format(montoNum)],
                ["Método", LABEL_METODO[metodo]],
                ...(mostrarRangoHasta
                  ? ([
                      [
                        "Cubre",
                        `${new Date(`${fechaCobertura}T12:00:00`).toLocaleDateString("es-PE")} – ${new Date(
                          `${fechaCoberturaHasta}T12:00:00`,
                        ).toLocaleDateString("es-PE")}`,
                      ],
                    ] as [string, string][])
                  : mostrarSelectorFecha
                    ? ([["Fecha del pago", new Date(`${fechaCobertura}T12:00:00`).toLocaleDateString("es-PE")]] as [
                        string,
                        string,
                      ][])
                    : []),
              ].map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4">
                  <dt className="text-grafito/50">{k}</dt>
                  <dd className="font-bold text-grafito">{v}</dd>
                </div>
              ))}
            </dl>

            {registrar.isError && !registrar.encoladoOffline && (
              <p className="rounded-xl bg-oxido/10 p-3 text-sm font-medium text-oxido">
                {mensajeError(registrar.error, "No se pudo registrar el pago. Intenta de nuevo.")}
              </p>
            )}

            <button
              type="button"
              onClick={confirmarCobro}
              disabled={registrar.isPending || !fechaCoberturaValida || !fechaCoberturaHastaValida}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-amarillo py-4 font-bold text-grafito active:scale-[0.98] disabled:opacity-60"
            >
              {registrar.isPending ? (
                "Registrando…"
              ) : (
                <>
                  <Check className="h-5 w-5" strokeWidth={3} /> Confirmar cobro
                </>
              )}
            </button>
          </motion.section>
        )}
      </AnimatePresence>
    </div>
  );
}
