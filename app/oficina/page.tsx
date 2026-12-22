import { PinGate } from "@/components/auth/PinGate";
import { OficinaPanel } from "@/components/oficina/OficinaPanel";

export default function OficinaPage() {
  return (
    <PinGate role="oficina">
      <OficinaPanel />
    </PinGate>
  );
}
