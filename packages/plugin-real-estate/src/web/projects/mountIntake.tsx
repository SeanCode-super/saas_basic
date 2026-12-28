import { createRoot } from "react-dom/client";
import { InventoryIntake, type IntakeProps } from "./InventoryIntake";

export function mountIntake(host: HTMLDivElement, props: IntakeProps) {
  const root = createRoot(host);
  root.render(<InventoryIntake {...props} />);
  return () => root.unmount();
}
