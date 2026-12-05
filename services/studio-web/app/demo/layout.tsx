import { StoreProvider } from "@/lib/store";
import { DemoPanel } from "@/components/DemoPanel";

/** Mock Studio for the pitch: agents, intake and certificates the backend does not serve yet. */
export default function DemoLayout({ children }: { children: React.ReactNode }) {
  return (
    <StoreProvider>
      {children}
      <DemoPanel />
    </StoreProvider>
  );
}
