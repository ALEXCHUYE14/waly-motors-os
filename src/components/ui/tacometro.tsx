/**
 * Tacómetro del logo de Wally Motors convertido en indicador: las marcas
 * engordan hacia el final, igual que en el arco del logo. Solo pinta el
 * porcentaje que recibe, no calcula nada.
 */

const MARCAS = 22;
const INICIO = -210; // grados
const RECORRIDO = 240;

// Redondeado a 2 decimales: servidor y navegador deben escribir el mismo
// texto en el SVG (si no, error de hidratación).
function punto(grados: number, radio: number): string {
  const rad = (grados * Math.PI) / 180;
  return `${(100 + radio * Math.cos(rad)).toFixed(2)},${(100 + radio * Math.sin(rad)).toFixed(2)}`;
}

function marca(i: number): string {
  const paso = RECORRIDO / MARCAS;
  const a = INICIO + i * paso;
  const b = a + paso * 0.74;
  const interior = 88 - (5 + (i / (MARCAS - 1)) * 17);
  return `M${punto(a, 88)} L${punto(b, 88)} L${punto(b, interior)} L${punto(a, interior)} Z`;
}

export function Tacometro({ pct, valor, etiqueta }: { pct: number; valor: string; etiqueta: string }) {
  const encendidas = Math.round((Math.min(100, Math.max(0, pct)) / 100) * MARCAS);
  return (
    <div className="relative mx-auto w-full max-w-[200px]">
      <svg viewBox="8 8 184 142" aria-hidden="true" className="block w-full">
        {Array.from({ length: MARCAS }, (_, i) => (
          <path
            key={i}
            d={marca(i)}
            className="marca-tacometro"
            style={
              {
                "--marca": i < encendidas ? "#FFC400" : "rgb(255 255 255 / 0.2)",
                animationDelay: `${i * 28}ms`,
              } as React.CSSProperties
            }
          />
        ))}
      </svg>
      <div className="absolute inset-x-0 bottom-0 text-center">
        <p className="text-3xl font-extrabold leading-none tabular-nums text-white">{valor}</p>
        <p className="mt-1.5 text-[13px] font-medium text-white/70">{etiqueta}</p>
      </div>
    </div>
  );
}
