import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["var(--font-archivo)", "system-ui", "sans-serif"],
      },
      colors: {
        // "Los tres toldos": la paleta sale de la foto real de la flota
        // (mototaxi amarilla, roja y azul) más el negro del logo.
        // Sistema claro único (sin modo oscuro).
        fondo: "#F1F3F6", // fondo de página, gris cromo claro
        tarjeta: "#FFFFFF", // superficie de tarjetas / inputs
        borde: "#DBE0E8", // bordes de tarjetas / inputs
        grafito: "#16181D", // negro del logo: texto, sidebar y tablero
        azul: "#1F3F9E", // toldo azul: navegación activa y acciones secundarias
        amarillo: "#FFC400", // toldo amarillo: reservado a "Cobrar" y confirmaciones clave
        oxido: "#C3231C", // toldo rojo: alerta / mora / peligro
        whatsapp: {
          DEFAULT: "#25D366", // verde oficial de marca (ícono y botón lleno)
          oscuro: "#0B6B35", // mismo verde, legible como texto sobre blanco
        },
      },
      boxShadow: {
        card: "0 1px 2px 0 rgb(22 24 29 / 0.05)",
      },
    },
  },
  plugins: [],
};

export default config;
