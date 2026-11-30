"use client";

import { useEffect, useState, type FormEvent, type KeyboardEvent } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { motion, useReducedMotion } from "framer-motion";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { abrirWhatsApp } from "@/lib/utils";
import { WhatsAppIcon } from "@/components/ui/whatsapp-icon";

// Número de soporte — se pasa a abrirWhatsApp, que ya limpia el formato.
const WHATSAPP_SOPORTE = "+51924996961";

const DIAS_SEMANA = ["D", "L", "M", "M", "J", "V", "S"];
const MESES = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
];

// Clases compartidas de los dos campos — mismo alto (48 px) que un
// botón táctil cómodo, borde que se vuelve cobre al enfocar. La letra es
// de 16 px a propósito: con menos, Safari en iPhone hace zoom automático
// al tocar el campo y descuadra la pantalla.
const CAMPO =
  "h-12 w-full rounded-xl border border-borde bg-tarjeta px-4 text-base text-grafito outline-none transition-colors placeholder:text-grafito/30 focus:border-cobre focus:ring-4 focus:ring-cobre/10 disabled:opacity-60";

/**
 * Calendario ilustrativo del panel de escritorio: el mes actual con los
 * días hasta hoy pintados como pagados, en los mismos colores que
 * `CalendarioPagos` (verde para pagado, anillo amarillo en hoy).
 * Es decorativo (`aria-hidden`), no lee datos de nadie.
 *
 * Se arma recién al montar en el cliente: la página se prerenderiza en
 * el build, y calcular "hoy" en el servidor daría un mes distinto al
 * del navegador (error de hidratación).
 */
function CalendarioIlustrativo() {
  const reducirMovimiento = useReducedMotion();
  const [hoy, setHoy] = useState<Date | null>(null);

  useEffect(() => {
    setHoy(new Date());
  }, []);

  if (!hoy) return <div className="aspect-[7/7.2] w-full" />;

  const anio = hoy.getFullYear();
  const mes = hoy.getMonth();
  const diaHoy = hoy.getDate();
  const primerDia = new Date(anio, mes, 1).getDay();
  const diasEnMes = new Date(anio, mes + 1, 0).getDate();
  const celdas: (number | null)[] = [
    ...Array.from({ length: primerDia }, () => null),
    ...Array.from({ length: diasEnMes }, (_, i) => i + 1),
  ];

  return (
    <div aria-hidden="true" className="w-full">
      <div className="mb-3 flex items-baseline justify-between">
        <p className="text-sm font-extrabold text-grafito">
          {MESES[mes]} <span className="font-medium text-grafito/40">{anio}</span>
        </p>
        <div className="flex items-center gap-3 text-[11px] text-grafito/50">
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-emerald-500" /> Pagado
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-amarillo" /> Hoy
          </span>
        </div>
      </div>

      <div className="grid grid-cols-7 gap-1 text-center">
        {DIAS_SEMANA.map((d, i) => (
          <span key={i} className="pb-0.5 text-[10px] font-semibold text-grafito/30">
            {d}
          </span>
        ))}
        {celdas.map((dia, i) => {
          if (dia === null) return <span key={`v-${i}`} />;
          const pagado = dia < diaHoy;
          const esHoy = dia === diaHoy;
          return (
            <motion.span
              key={dia}
              initial={pagado && !reducirMovimiento ? { backgroundColor: "rgba(0,0,0,0)" } : false}
              animate={pagado ? { backgroundColor: "rgba(16,185,129,0.15)" } : undefined}
              transition={{ delay: 0.25 + dia * 0.035, duration: 0.25, ease: "easeOut" }}
              className={
                "grid aspect-square place-items-center rounded-lg text-xs tabular-nums " +
                (pagado
                  ? "font-bold text-emerald-600"
                  : esHoy
                    ? "font-bold text-grafito ring-2 ring-inset ring-amarillo"
                    : "text-grafito/35")
              }
            >
              {dia}
            </motion.span>
          );
        })}
      </div>
    </div>
  );
}

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mostrarPassword, setMostrarPassword] = useState(false);
  const [mayusculasActivas, setMayusculasActivas] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setCargando(true);

    const { error } = await supabase.auth.signInWithPassword({ email, password });

    if (error) {
      setCargando(false);
      setError("Correo o contraseña incorrectos. Revísalos e intenta de nuevo.");
      return;
    }

    router.replace("/dashboard");
    router.refresh();
  }

  function contactarSoporte() {
    abrirWhatsApp(
      WHATSAPP_SOPORTE,
      "Hola, necesito ayuda para ingresar a Wally Motors OS.",
    );
  }

  // Aviso de Bloq Mayús: la causa más común de "contraseña incorrecta"
  // cuando la contraseña sí es la correcta.
  function revisarMayusculas(e: KeyboardEvent<HTMLInputElement>) {
    setMayusculasActivas(e.getModifierState?.("CapsLock") ?? false);
  }

  return (
    <div className="flex min-h-dvh bg-fondo">
      {/* ── Formulario ── */}
      {/* Márgenes con `env(safe-area-inset-*)`: el layout usa
          `viewport-fit=cover` y barra de estado translúcida en iPhone, así
          que sin esto el logo quedaría bajo el notch / Dynamic Island y el
          pie bajo la barra de gestos (iPhone y Android con navegación por
          gestos). En tablet la columna se centra; desde `lg` se alinea a
          la izquierda junto al panel del calendario. */}
      <main className="flex w-full flex-col pb-[max(1.5rem,env(safe-area-inset-bottom))] pl-[max(1.25rem,env(safe-area-inset-left))] pr-[max(1.25rem,env(safe-area-inset-right))] pt-[max(1.75rem,env(safe-area-inset-top))] sm:px-10 sm:pt-10 lg:w-[46%] lg:px-16 xl:px-24">
        <div className="mx-auto flex w-full max-w-[400px] flex-1 flex-col lg:mx-0">
          {/* Logo arriba a la izquierda — solo en escritorio (`lg`), donde
              acompaña al panel de la foto. El recuadro respeta la proporción
              real del archivo (3:2) y el zoom recorta el marco negro del
              logo por igual en los 4 lados. */}
          <div className="relative hidden aspect-[3/2] w-28 shrink-0 overflow-hidden rounded-xl bg-white shadow-card lg:block">
            <Image
              src="/img/logo.png"
              alt="Wally Motors"
              fill
              sizes="112px"
              className="scale-110 object-cover"
              priority
            />
          </div>

          <div className="flex flex-1 flex-col justify-center py-8 sm:py-12">
            {/* Celular y tablet (pedido del cliente): el logo va centrado,
                justo encima del titular, en vez de quedar suelto en la
                esquina. Mismo archivo y mismo `sizes` que el de escritorio,
                así el navegador lo descarga una sola vez. */}
            <div className="relative mx-auto mb-6 aspect-[3/2] w-32 shrink-0 overflow-hidden rounded-xl bg-white shadow-card lg:hidden">
              <Image
                src="/img/logo.png"
                alt="Wally Motors"
                fill
                sizes="112px"
                className="scale-110 object-cover"
                priority
              />
            </div>

            {/* Tamaño contenido (pedido del cliente: el titular grande no se
                veía bien): 26 px en celular, 30 px desde tablet. Centrado en
                celular para alinearse con el logo de arriba. */}
            <h1 className="text-center text-[1.625rem] font-extrabold leading-tight tracking-tight text-grafito [font-stretch:115%] sm:text-[1.875rem] lg:text-left">
              Ingresa a tu panel
            </h1>
            <p className="mt-2 text-center text-[15px] leading-relaxed text-grafito/55 lg:text-left">
              Usa tu cuenta de administrador para gestionar cobros, contratos y la flota de Wally Motors.
            </p>

            <form onSubmit={handleSubmit} className="mt-9 space-y-5">
              <div>
                <label htmlFor="email" className="mb-1.5 block text-sm font-semibold text-grafito">
                  Correo
                </label>
                <input
                  id="email"
                  name="email"
                  type="email"
                  enterKeyHint="next"
                  required
                  autoComplete="email"
                  inputMode="email"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  disabled={cargando}
                  placeholder="tu@correo.com"
                  className={CAMPO}
                />
              </div>

              <div>
                <label htmlFor="password" className="mb-1.5 block text-sm font-semibold text-grafito">
                  Contraseña
                </label>
                <div className="relative">
                  <input
                    id="password"
                    name="password"
                    type={mostrarPassword ? "text" : "password"}
                    enterKeyHint="go"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    onKeyUp={revisarMayusculas}
                    onKeyDown={revisarMayusculas}
                    onBlur={() => setMayusculasActivas(false)}
                    disabled={cargando}
                    aria-describedby={mayusculasActivas ? "aviso-mayusculas" : undefined}
                    className={`${CAMPO} pr-12`}
                  />
                  <button
                    type="button"
                    onClick={() => setMostrarPassword((v) => !v)}
                    aria-label={mostrarPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
                    aria-pressed={mostrarPassword}
                    className="absolute right-1 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-lg text-grafito/40 transition-colors hover:text-grafito focus-visible:outline-2 focus-visible:outline-cobre"
                  >
                    {mostrarPassword ? <EyeOff className="h-[18px] w-[18px]" /> : <Eye className="h-[18px] w-[18px]" />}
                  </button>
                </div>
                {mayusculasActivas && (
                  <p id="aviso-mayusculas" className="mt-1.5 text-xs font-medium text-cobre">
                    Bloq Mayús está activado.
                  </p>
                )}
              </div>

              {error && (
                <p
                  role="alert"
                  className="rounded-xl border border-oxido/20 bg-oxido/5 px-4 py-3 text-sm text-oxido"
                >
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={cargando}
                className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-amarillo text-base font-bold text-grafito transition-[transform,opacity] hover:brightness-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-grafito active:scale-[0.98] disabled:opacity-70"
              >
                {cargando ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" /> Ingresando…
                  </>
                ) : (
                  "Ingresar"
                )}
              </button>
            </form>

            {/* `flex-wrap`: en pantallas angostas el enlace baja a su propia
                línea en vez de partirse; `min-h-11` (44 px) es el área
                táctil mínima recomendada por Apple y Google. */}
            <div className="mt-6 flex flex-wrap items-center justify-center gap-x-1.5 text-sm text-grafito/55 lg:justify-start">
              <span>¿No puedes entrar?</span>
              <button
                type="button"
                onClick={contactarSoporte}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-md font-semibold text-grafito underline decoration-grafito/25 underline-offset-4 transition-colors hover:decoration-grafito focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobre"
              >
                <WhatsAppIcon className="h-4 w-4 shrink-0 text-whatsapp" />
                Escríbenos por WhatsApp
              </button>
            </div>
          </div>

          <p className="text-center text-xs text-grafito/35 lg:text-left">
            © {new Date().getFullYear()} Wally Motors
          </p>
        </div>
      </main>

      {/* ── Panel de escritorio ──
          Foto real de la flota de fondo (pedido del cliente). La capa
          oscura existe solo para que el titular blanco se lea sobre la
          foto; el calendario va en una tarjeta compacta abajo a la derecha
          para no tapar los mototaxis.
          Solo se muestra desde `lg`: en celular el panel está oculto y
          `next/image` (carga diferida por defecto) no descarga la foto,
          así el login sigue liviano con datos móviles. */}
      <aside className="relative hidden flex-1 overflow-hidden bg-grafito lg:block">
        <Image
          src="/img/mototaxis-login.jpg"
          alt=""
          fill
          sizes="54vw"
          className="object-cover"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-b from-grafito/80 via-grafito/15 to-grafito/40"
        />

        <div className="relative flex h-full flex-col justify-between p-12 xl:p-16">
          <div>
            <p className="max-w-[24ch] text-[1.75rem] font-extrabold leading-tight tracking-tight text-white [font-stretch:115%]">
              Cada cuota, en su día.
            </p>
            <p className="mt-3 max-w-[42ch] text-[15px] leading-relaxed text-white/80">
              El calendario de cada contrato muestra quién está al día y quién se atrasó, sin cuadernos
              ni capturas.
            </p>
          </div>

          <div className="ml-auto w-full max-w-[300px] rounded-2xl bg-white/95 p-5 shadow-2xl backdrop-blur-sm">
            <CalendarioIlustrativo />
          </div>
        </div>
      </aside>
    </div>
  );
}
