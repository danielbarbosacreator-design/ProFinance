import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "ProFinance", template: "%s · ProFinance" },
  description:
    "Seu dinheiro num olhar: quanto entra, quanto sai e o que falta pagar.",
  applicationName: "ProFinance",
  appleWebApp: { capable: true, title: "ProFinance", statusBarStyle: "black" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: "#070708",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

// Aplica o tema e o "esconder valores" salvos antes de pintar a tela (sem "piscar" ao abrir).
const THEME_SCRIPT = `try{if(localStorage.getItem("pf-hide")==="1")document.documentElement.dataset.hideValues="";var t=localStorage.getItem("pf-theme");if(t==="light"){document.documentElement.dataset.theme="light";var m=document.querySelector('meta[name="theme-color"]');if(m)m.setAttribute("content","#f2f2f0")}}catch(e){}`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="pt-BR"
      className={`${GeistSans.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="min-h-full bg-paper text-ink">{children}</body>
    </html>
  );
}
