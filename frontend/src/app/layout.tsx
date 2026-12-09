import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ClassTrack — Daily Progress & Mastery",
  description: "Track student daily work completion, exit quizzes, and individual progress records.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased">{children}</body>
    </html>
  );
}
