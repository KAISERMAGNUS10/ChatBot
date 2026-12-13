import { Montserrat, Source_Sans_3 } from "next/font/google";
import "./globals.css";

// Montserrat: títulos, nombres y botones (misma familia que el logotipo de Laureate).
const montserrat = Montserrat({
  variable: "--font-montserrat",
  subsets: ["latin"],
  weight: ["600", "700"],
});

// Source Sans 3: texto de la conversación.
const sourceSans = Source_Sans_3({
  variable: "--font-source-sans",
  subsets: ["latin"],
});

export const metadata = {
  title: "Asistente para estudiantes | Prototipo Laureate",
  description:
    "Prototipo no oficial de asistente para postulantes y estudiantes de UPC, UPN y Cibertec. No es un canal oficial de las instituciones.",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }) {
  return (
    <html
      lang="es"
      className={`${montserrat.variable} ${sourceSans.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
