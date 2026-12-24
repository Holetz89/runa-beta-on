import type { Metadata } from "next";
import { Geist, Geist_Mono, Cinzel, Nunito } from "next/font/google";
import "./globals.css";
import "@/components/game/runas/runas.css";
import { Toaster } from "@/components/ui/toaster";
import { AuthProvider } from "@/lib/auth-context";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const cinzel = Cinzel({
  variable: "--font-cinzel",
  subsets: ["latin"],
  weight: ["400", "700", "900"],
});

const nunito = Nunito({
  variable: "--font-nunito",
  subsets: ["latin"],
  weight: ["300", "400", "600", "700"],
});

export const metadata: Metadata = {
  title: "Runa Rancher",
  description: "Desenhe sua runa. Invoque seu monstro. Crie, funda e lute neste rancho magico.",
  keywords: ["Runa Rancher", "jogo", "monstros", "runas", "fusao"],
  authors: [{ name: "Runa Rancher" }],
  icons: {
    icon: [
      { url: "/favicon.svg", type: "image/svg+xml" },  // SVG primeiro (navegadores modernos)
      { url: "/favicon.ico", sizes: "any" },            // fallback para mobile/antigos
    ],
    apple: "/favicon.ico",
  },
  openGraph: {
    title: "Runa Rancher",
    description: "Desenhe sua runa. Invoque seu monstro. Crie, funda e lute neste rancho magico.",
    type: "website",
    locale: "pt_BR",
    siteName: "Runa Rancher",
    images: [
      {
        url: "/og-image.png",
        width: 1344,
        height: 768,
        alt: "Runa Rancher — Desenhe sua runa. Invoque seu monstro.",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Runa Rancher",
    description: "Desenhe sua runa. Invoque seu monstro. Crie, funda e lute neste rancho magico.",
    images: ["/og-image.png"],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <head>
        <link
          rel="stylesheet"
          href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.0/css/all.min.css"
        />
      </head>
      <body
        suppressHydrationWarning
        className={`${geistSans.variable} ${geistMono.variable} ${cinzel.variable} ${nunito.variable} antialiased bg-background text-foreground`}
      >
        <AuthProvider>
          {children}
        </AuthProvider>
        <Toaster />
      </body>
    </html>
  );
}
