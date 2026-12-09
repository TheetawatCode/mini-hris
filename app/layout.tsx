import type { Metadata } from "next";
import { IBM_Plex_Mono, IBM_Plex_Sans_Thai, Noto_Sans_Thai } from "next/font/google";
import "./globals.css";

const plexThai = IBM_Plex_Sans_Thai({
  subsets: ["thai", "latin"],
  weight: ["400", "500", "600"],
  variable: "--font-plex-thai",
});

const notoThai = Noto_Sans_Thai({
  subsets: ["thai"],
  variable: "--font-noto-thai",
  preload: false,
});

const plexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-plex-mono",
});

export const metadata: Metadata = {
  metadataBase: new URL("https://mini-hris-th.vercel.app"),
  title: "Mini HRIS",
  description: "ระบบลา อนุมัติ และเงินเดือน (ระบบสาธิต ใช้ข้อมูลสมมติ)",
  openGraph: { title: "Mini HRIS", description: "ระบบลา อนุมัติ และเงินเดือน (ระบบสาธิต ใช้ข้อมูลสมมติ)", locale: "th_TH", type: "website" },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="th" className={`${plexThai.variable} ${notoThai.variable} ${plexMono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
