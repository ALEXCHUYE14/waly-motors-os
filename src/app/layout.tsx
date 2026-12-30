import type { Metadata, Viewport } from "next";
import { Archivo } from "next/font/google";
import { Providers } from "./providers";
import { AppShell } from "@/components/layout/app-shell";
import "./globals.css";

const archivo = Archivo({
  subsets: ["latin"],
  variable: "--font-archivo",
  // Eje de ancho de Archivo: permite la versión expandida (font-stretch)
  // que usan los titulares del login, sin cargar otra familia.
  axes: ["wdth"],
});

export const metadata: Metadata = {
  title: "Wally Motors OS",
  description: "Gestión de alquiler y venta de mototaxis — Waldir Yarlequé",
  manifest: "/manifest.json",
  icons: {
    icon: [{ url: "/favicon-32x32.png", sizes: "32x32" }, { url: "/icons/icon-192.png", sizes: "192x192" }],
    apple: "/icons/apple-touch-icon.png",
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Wally Motors",
  },
};

export const viewport: Viewport = {
  themeColor: "#16181D",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="es-PE">
      <body className={`${archivo.variable} bg-fondo font-sans text-grafito antialiased`}>
        <Providers>
          <AppShell>{children}</AppShell>
        </Providers>
      </body>
    </html>
  );
}
