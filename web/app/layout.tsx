import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "me.2026 | あなたのタイムカプセル",
  description: "2026年の思い出と価値観を記録し、未来のあなたに届けるタイムカプセル。",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="ja"><body>{children}</body></html>;
}
