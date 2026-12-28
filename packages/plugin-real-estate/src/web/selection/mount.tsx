import { createRoot } from "react-dom/client";
import { SelectionBoard } from "./SelectionBoard";
import type { Props } from "./Panels";
export function mountSelection(host: HTMLDivElement, props: Props) {
  const root = createRoot(host);
  root.render(<SelectionBoard {...props} />);
  return () => root.unmount();
}
