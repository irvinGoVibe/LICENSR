import type { Metadata } from "next";
import Link from "next/link";
import { Brand } from "@/components/Layout";
import { publicVerifyUrl } from "./programme";
import "./catalog.css";

export const metadata: Metadata = { title: "Certification programmes | Licensr" };

export default function ProgrammesLayout({ children }: { children: React.ReactNode }) {
  return <div className="programme-shell">
    <header className="programme-header">
      <div className="programme-container">
        <Link className="programme-logo" href="/" aria-label="Licensr by EvalLens">
          <Brand name="licensr-by-evallens-color" />
        </Link>
        <nav aria-label="Programmes navigation">
          <Link href="/methodologies">Programmes</Link>
          <a href={publicVerifyUrl}>Verify</a>
        </nav>
      </div>
    </header>
    {children}
    <footer className="programme-footer">
      <div className="programme-container"><span>Licensr</span><a href={publicVerifyUrl}>Verify a certificate ↗</a></div>
    </footer>
  </div>;
}
