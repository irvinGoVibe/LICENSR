import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./tokens.css";
import "./base-from-wireframes.css";
import "./app.css";
import "./theme.css";
import "./studio.css";
import { AuthProvider } from "@/components/auth/AuthProvider";

const inter = Inter({ subsets: ["latin", "cyrillic"], variable: "--font-inter", display: "swap" });

export const metadata: Metadata = {
  title: "Licensr Studio",
  description: "Кабинет эмитента Licensr: методология, проверка на стенде, аккредитация, выпуск и приём заявок.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ru" className={inter.variable} suppressHydrationWarning>
      <head>
        {/* Apply the saved theme before paint; "system" leaves the attribute off */}
        <script dangerouslySetInnerHTML={{ __html: `try{var t=localStorage.getItem("licensr-theme");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}` }} />
      </head>
      <body>
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
