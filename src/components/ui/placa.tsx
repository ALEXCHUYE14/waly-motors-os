import { cn } from "@/lib/utils";

/** Placa del vehículo dibujada como una placa: es el dato con el que el
 *  equipo reconoce cada mototaxi, así se encuentra de un vistazo. */
export function Placa({ children, grande }: { children: React.ReactNode; grande?: boolean }) {
  return (
    <span
      className={cn(
        "inline-block shrink-0 whitespace-nowrap border-grafito bg-white font-extrabold leading-none tracking-wide text-grafito",
        grande
          ? "rounded-md border-2 px-2.5 py-1.5 text-lg [font-stretch:110%]"
          : "rounded border-[1.5px] px-1.5 py-[3px] text-xs",
      )}
    >
      {children}
    </span>
  );
}
