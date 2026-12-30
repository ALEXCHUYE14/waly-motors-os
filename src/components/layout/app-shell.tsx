"use client";

/**
 * WALY MOTORS OS — App Shell responsivo
 * ─────────────────────────────────────
 * Móvil   (<lg): Bottom Navigation persistente con botón flotante
 *                central "Cobrar" (Registro Express).
 * Desktop (≥lg): Sidebar colapsable con indicador en vivo de
 *                conexión Realtime a Supabase.
 *
 * Sistema visual "Los tres toldos" (tokens en tailwind.config.ts):
 * sidebar y barra móvil en grafito (negro del logo), azul para lo activo,
 * amarillo reservado a "Cobrar", rojo para mora.
 */

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { motion, MotionConfig } from "framer-motion";
import {
  LayoutDashboard,
  Users,
  Bike,
  FileSignature,
  Banknote,
  Package,
  ChevronsLeft,
  ChevronsRight,
  LogOut,
  Wifi,
  WifiOff,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { AlertaCobrosFallidos } from "@/components/layout/alerta-cobros-fallidos";
import { AlertaMora } from "@/components/layout/alerta-mora";
import { useKpis } from "@/features/dashboard/hooks/use-kpis";

// ── Rutas de navegación ──────────────────────────────────────
const NAV_ITEMS = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/clientes", label: "Clientes", icon: Users },
  { href: "/vehiculos", label: "Vehículos", icon: Bike },
  { href: "/contratos", label: "Contratos", icon: FileSignature },
] as const;

const ACCION_RAPIDA = { href: "/pagos/nuevo", label: "Cobrar", icon: Banknote };

/** Punto rojo con el número de clientes en mora, superpuesto al ícono
 *  de "Dashboard" en ambas navegaciones (bottom nav móvil y sidebar de
 *  escritorio) — así la mora se ve sin tener que entrar al Dashboard.
 *  `n` sale siempre de `useKpis` (mismo dato que el banner `AlertaMora`
 *  y la sección "Acción urgente" del Dashboard, ver migración 00023):
 *  nunca se recalcula aparte. */
function BadgeMora({ n, sobreOscuro }: { n: number; sobreOscuro?: boolean }) {
  if (n <= 0) return null;
  return (
    <span
      aria-label={`${n} ${n === 1 ? "cliente" : "clientes"} en mora`}
      className={cn(
        "absolute -right-2.5 -top-2 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-oxido px-1 text-[10px] font-bold leading-none text-white ring-2",
        sobreOscuro ? "ring-grafito" : "ring-tarjeta",
      )}
    >
      {n > 9 ? "9+" : n}
    </span>
  );
}

// ── Hook: estado de conexión Realtime ────────────────────────
// Solo se suscribe en desktop (el Sidebar donde se muestra está oculto
// en móvil): evita abrir un WebSocket innecesario en el celular del
// cobrador en calle, que es el uso real del sistema fuera de oficina.
function useConexionSupabase(): boolean {
  const [conectado, setConectado] = useState(true);

  useEffect(() => {
    if (!window.matchMedia("(min-width: 1024px)").matches) return;

    const canal = supabase
      .channel("estado-conexion")
      .subscribe((status) => setConectado(status === "SUBSCRIBED"));

    const onOnline = () => setConectado(true);
    const onOffline = () => setConectado(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);

    return () => {
      supabase.removeChannel(canal);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  return conectado;
}

// ── Hook: sincronización de datos en tiempo real ─────────────
// A diferencia del indicador de conexión (solo desktop), esto corre
// en todos los dispositivos: es lo que hace que, si un cobrador en
// calle registra un pago o cambia el estado de una mototaxi, el
// resto de pantallas abiertas (otro celular, la oficina) se
// actualicen solas sin recargar. Requiere que las tablas estén
// agregadas a la publicación `supabase_realtime` (migración 00008).
function useSincronizacionRealtime(): void {
  const queryClient = useQueryClient();

  useEffect(() => {
    const invalidar = (keys: string[]) => {
      for (const k of keys) void queryClient.invalidateQueries({ queryKey: [k] });
    };

    const canal = supabase
      .channel("sincronizacion-datos")
      .on("postgres_changes", { event: "*", schema: "public", table: "vehiculos" }, () =>
        invalidar(["vehiculos", "vehiculos-disponibles", "vehiculos-alerta-mantenimiento", "kpis-dashboard"]),
      )
      .on("postgres_changes", { event: "*", schema: "public", table: "contratos" }, () =>
        invalidar(["contratos", "vehiculos-disponibles", "kpis-dashboard"]),
      )
      .on("postgres_changes", { event: "*", schema: "public", table: "pagos" }, () =>
        // "cronograma-contrato" incluida a propósito: el calendario de
        // pagos lee la cobertura directo de `pagos` — sin esto, un pago
        // registrado o eliminado desde otra pantalla (ej. Registro
        // Express) no se reflejaba en el calendario de una pestaña ya
        // abierta hasta recargar a mano.
        invalidar(["kpis-dashboard", "clientes-en-mora", "pagos-contrato", "resumen-contrato", "cronograma-contrato"]),
      )
      .on("postgres_changes", { event: "*", schema: "public", table: "mantenimientos" }, () =>
        invalidar(["mantenimientos", "vehiculos-alerta-mantenimiento", "kpis-dashboard", "vehiculos"]),
      )
      .on("postgres_changes", { event: "*", schema: "public", table: "repuestos" }, () =>
        invalidar(["repuestos", "repuesto"]),
      )
      .on("postgres_changes", { event: "*", schema: "public", table: "movimientos_repuestos" }, () =>
        invalidar(["repuestos", "repuesto", "movimientos-repuesto"]),
      )
      .subscribe();

    return () => {
      supabase.removeChannel(canal);
    };
  }, [queryClient]);
}

// ── Cerrar sesión ─────────────────────────────────────────────
function useCerrarSesion() {
  const router = useRouter();

  return async () => {
    await supabase.auth.signOut();
    router.replace("/login");
    router.refresh();
  };
}

// Módulo secundario: solo visible en el Sidebar de escritorio. En móvil
// se llega desde el Dashboard o desde la pestaña "Mantenimiento" de un
// vehículo — el bottom nav de una mano ya está al límite con 4 tabs + FAB.
const REPUESTOS = { href: "/repuestos", label: "Repuestos", icon: Package };

// ═════════════════════════════════════════════════════════════
// BOTTOM NAV — Móvil
// ═════════════════════════════════════════════════════════════
function BottomNav({ pathname }: { pathname: string }) {
  const izquierda = NAV_ITEMS.slice(0, 2);
  const derecha = NAV_ITEMS.slice(2);
  const kpis = useKpis();
  const enMora = kpis.data?.clientes_en_mora ?? 0;

  const Item = ({ href, label, icon: Icon }: (typeof NAV_ITEMS)[number]) => {
    const activo = pathname.startsWith(href);
    return (
      <Link
        href={href}
        aria-current={activo ? "page" : undefined}
        className={cn(
          "relative flex min-h-[56px] min-w-[64px] flex-col items-center justify-center gap-1 text-[11px] font-semibold",
          "transition-colors focus-visible:outline-2 focus-visible:outline-azul",
          activo ? "text-azul" : "text-grafito/60",
        )}
      >
        <span className="relative">
          <Icon className="h-5 w-5" strokeWidth={activo ? 2.5 : 2} />
          {href === "/dashboard" && <BadgeMora n={enMora} />}
        </span>
        {label}
        {activo && (
          <motion.span
            layoutId="indicador-nav"
            className="absolute top-0 h-[3px] w-8 rounded-b-full bg-azul"
          />
        )}
      </Link>
    );
  };

  return (
    <nav
      aria-label="Navegación principal"
      className={cn(
        "fixed inset-x-0 bottom-0 z-50 lg:hidden",
        "border-t border-borde bg-tarjeta",
        "pb-[env(safe-area-inset-bottom)]",
      )}
    >
      <div className="mx-auto flex max-w-md items-center justify-between px-2">
        {izquierda.map((item) => (
          <Item key={item.href} {...item} />
        ))}

        {/* Botón flotante central: Registro Express */}
        <Link
          href={ACCION_RAPIDA.href}
          aria-label="Registrar pago"
          className="relative -mt-7 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-azul"
        >
          <motion.span
            whileTap={{ scale: 0.9 }}
            className={cn(
              "mx-auto flex h-16 w-16 items-center justify-center rounded-full",
              "border-4 border-grafito bg-amarillo ring-4 ring-tarjeta",
            )}
          >
            <Banknote className="h-7 w-7 text-grafito" strokeWidth={2.5} />
          </motion.span>
          <span className="mb-1 mt-1 block text-center text-[11px] font-bold text-grafito">
            {ACCION_RAPIDA.label}
          </span>
        </Link>

        {derecha.map((item) => (
          <Item key={item.href} {...item} />
        ))}
      </div>
    </nav>
  );
}

// ═════════════════════════════════════════════════════════════
// SIDEBAR — Escritorio
// ═════════════════════════════════════════════════════════════
function Sidebar({ pathname }: { pathname: string }) {
  const [colapsado, setColapsado] = useState(false);
  const conectado = useConexionSupabase();
  const cerrarSesion = useCerrarSesion();
  const kpis = useKpis();
  const enMora = kpis.data?.clientes_en_mora ?? 0;

  return (
    <motion.aside
      initial={false}
      animate={{ width: colapsado ? 80 : 256 }}
      transition={{ type: "spring", stiffness: 300, damping: 30 }}
      className="sticky top-0 hidden h-screen shrink-0 flex-col overflow-y-auto overflow-x-hidden bg-grafito text-white lg:flex"
    >
      {/* Marca — el logo es negro sobre blanco: va en su propia chapa. */}
      <div className="px-4 pb-6 pt-5">
        <span
          className={cn(
            "relative block overflow-hidden bg-white",
            colapsado ? "h-9 w-12 rounded-md" : "aspect-[3/2] w-32 rounded-xl",
          )}
        >
          <Image
            src="/img/logo.png"
            alt="Wally Motors"
            fill
            className="scale-110 object-cover"
            sizes="128px"
            priority
          />
        </span>
      </div>

      {/* Navegación */}
      <nav aria-label="Navegación principal" className="flex-1 space-y-1 px-4">
        <Link
          href={ACCION_RAPIDA.href}
          aria-current={pathname.startsWith(ACCION_RAPIDA.href) ? "page" : undefined}
          title={colapsado ? ACCION_RAPIDA.label : undefined}
          className="mb-5 flex h-12 items-center gap-3 rounded-xl bg-amarillo px-3.5 text-[15px] font-bold text-grafito transition-[filter] hover:brightness-95 focus-visible:outline-white"
        >
          <Banknote className="h-5 w-5 shrink-0" strokeWidth={2.5} />
          {!colapsado && ACCION_RAPIDA.label}
        </Link>

        {[...NAV_ITEMS, REPUESTOS].map(({ href, label, icon: Icon }) => {
          const activo = pathname.startsWith(href);
          return (
            <Link
              key={href}
              href={href}
              aria-current={activo ? "page" : undefined}
              title={colapsado ? label : undefined}
              className={cn(
                "flex h-11 items-center gap-3 rounded-xl px-3.5 text-[15px] font-medium",
                "transition-colors focus-visible:outline-amarillo",
                activo ? "bg-white/[0.14] text-white" : "text-white/70 hover:bg-white/[0.07] hover:text-white",
              )}
            >
              <span className="relative shrink-0">
                <Icon className="h-5 w-5" strokeWidth={activo ? 2.5 : 2} />
                {href === "/dashboard" && <BadgeMora n={enMora} sobreOscuro />}
              </span>
              {!colapsado && <span className="truncate">{label}</span>}
            </Link>
          );
        })}
      </nav>

      {/* Estado del sistema + colapso */}
      <div className="space-y-1 p-4">
        <div
          role="status"
          title={conectado ? "Conectado" : "Sin conexión — modo offline"}
          className="flex h-10 items-center gap-3 whitespace-nowrap px-3.5 text-[13px] font-medium text-white/80"
        >
          {conectado ? (
            <Wifi className="h-5 w-5 shrink-0 text-emerald-400" />
          ) : (
            <WifiOff className="h-5 w-5 shrink-0 text-amarillo" />
          )}
          {!colapsado && (conectado ? "Conectado" : "Sin conexión")}
        </div>

        <button
          type="button"
          onClick={cerrarSesion}
          title={colapsado ? "Cerrar sesión" : undefined}
          className="flex h-10 w-full items-center gap-3 whitespace-nowrap rounded-xl px-3.5 text-[13px] font-medium text-white/70 transition-colors hover:bg-white/[0.07] hover:text-white focus-visible:outline-amarillo"
        >
          <LogOut className="h-5 w-5 shrink-0" />
          {!colapsado && "Cerrar sesión"}
        </button>

        <button
          type="button"
          onClick={() => setColapsado((v) => !v)}
          aria-label={colapsado ? "Expandir menú" : "Colapsar menú"}
          className="flex h-10 w-full items-center gap-3 whitespace-nowrap rounded-xl px-3.5 text-[13px] font-medium text-white/70 transition-colors hover:bg-white/[0.07] hover:text-white focus-visible:outline-amarillo"
        >
          {colapsado ? (
            <ChevronsRight className="h-5 w-5 shrink-0" />
          ) : (
            <>
              <ChevronsLeft className="h-5 w-5 shrink-0" /> Colapsar menú
            </>
          )}
        </button>
      </div>
    </motion.aside>
  );
}

// ═════════════════════════════════════════════════════════════
// TOP BAR — Móvil (solo marca + cerrar sesión)
// ═════════════════════════════════════════════════════════════
function MobileTopBar() {
  const cerrarSesion = useCerrarSesion();

  return (
    <header
      className={cn(
        "sticky top-0 z-40 flex items-center justify-between px-4 pb-3 lg:hidden",
        // La barra vive dentro del área segura del notch/status bar del
        // teléfono (sobre todo en PWA instalada, `display: standalone`):
        // sin este padding el botón de cerrar sesión queda tapado por el
        // reloj/batería del sistema y no se puede presionar.
        "pt-[calc(env(safe-area-inset-top)+0.75rem)]",
        "bg-grafito text-white",
      )}
    >
      <span className="relative h-9 w-[54px] shrink-0 overflow-hidden rounded-md bg-white">
        <Image src="/img/logo.png" alt="Wally Motors" fill className="scale-110 object-cover" sizes="54px" />
      </span>
      <button
        type="button"
        onClick={cerrarSesion}
        aria-label="Cerrar sesión"
        className="-mr-2 grid h-11 w-11 place-items-center rounded-xl text-white/80 focus-visible:outline-amarillo"
      >
        <LogOut className="h-5 w-5" />
      </button>
    </header>
  );
}

// ═════════════════════════════════════════════════════════════
// SHELL
// ═════════════════════════════════════════════════════════════
export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  // Se suscribe siempre (AppShell no se desmonta entre navegaciones, ni
  // siquiera hacia /login): así el hook nunca se llama condicionalmente.
  useSincronizacionRealtime();

  // El login no lleva sidebar / bottom nav / barra superior.
  if (pathname === "/login") return <>{children}</>;

  return (
    <MotionConfig reducedMotion="user">
    <div className="flex min-h-dvh bg-fondo text-grafito">
      <Sidebar pathname={pathname} />
      <div className="flex w-full min-w-0 flex-1 flex-col">
        <MobileTopBar />
        <AlertaCobrosFallidos />
        <AlertaMora />
        <main className="w-full flex-1 pb-[calc(env(safe-area-inset-bottom)+7rem)] lg:pb-6">{children}</main>
      </div>
      <BottomNav pathname={pathname} />
    </div>
    </MotionConfig>
  );
}
