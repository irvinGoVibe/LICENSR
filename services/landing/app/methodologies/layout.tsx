import type { Metadata } from "next";
import { publicVerifyUrl } from "./programme";
import "./catalog.css";

export const metadata: Metadata = { title: "Certification programmes | Licensr" };

export default function ProgrammesLayout({ children }: { children: React.ReactNode }) {
  return <div className="programme-shell">
    {children}
    <footer className="programme-footer">
      <div className="programme-container"><span>Licensr</span><a href={publicVerifyUrl}>Verify a certificate ↗</a></div>
    </footer>
  </div>;
}
