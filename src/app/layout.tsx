import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

import { BookingProvider } from "@/context/BookingContext";
import { Navbar } from "@/components/Navbar";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Railink - Sistem Pemesanan Tiket Kereta Api | Kelompok 14",
  description:
    "Layanan reservasi tiket kereta api antarkota, cek jadwal perjalanan, pilih kursi langsung, dan boarding digital cepat dan terpercaya.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="id"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col bg-slate-950 pb-16 font-sans text-slate-100 lg:pb-0 print:pb-0">
        <BookingProvider>
          <Navbar />

          <main className="w-full flex-1">
            {children}
          </main>

          <footer className="border-t border-slate-800 bg-slate-900 py-6 text-center text-xs text-slate-400 print:hidden">
            <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-2 px-4 sm:flex-row">
              <p>{'\u00A9'} 2026 Railink KAI. Projek UAS Pemrograman Web - Kelompok 14.</p>
              <p className="text-slate-500">Layanan Reservasi &amp; Informasi Perjalanan Kereta Api</p>
            </div>
          </footer>
        </BookingProvider>
      </body>
    </html>
  );
}