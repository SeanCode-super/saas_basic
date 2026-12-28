import { createRoot } from "react-dom/client";
import { AdvisorMemoPanel, type AdvisorMemoProps } from "./AdvisorMemoPanel";

export function mountAdvisorMemo(host: HTMLDivElement, props: AdvisorMemoProps) {
  const root = createRoot(host);
  root.render(<AdvisorMemoPanel {...props} />);
  return () => root.unmount();
}
