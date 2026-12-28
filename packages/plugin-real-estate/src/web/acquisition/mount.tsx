import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { createRoot } from "react-dom/client";
import { StudioLauncher } from "./StudioLauncher";
import { studioTabs, type StudioUI, type StudioPanelProps } from "./studio-ui";
import type { StudioProps } from "./studio";

function MobilePanel({ tab, select, onClose, pending, children }: StudioPanelProps) {
  const sheet = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = sheet.current!;
    const old = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    node.showModal();
    return () => {
      node.close();
      document.body.style.overflow = old;
    };
  }, []);
  return createPortal(
    <dialog
      ref={sheet}
      className="re-studio rs-mobile mai-sheet"
      aria-label="顾问获客"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <div className="mai-top">
        <strong className="mai-title">顾问获客</strong>
        <button className="mai-close" onClick={onClose}>
          关闭
        </button>
      </div>
      <div className="mai-tabs" role="tablist">
        {studioTabs.map((value) => (
          <button
            key={value}
            role="tab"
            aria-selected={tab === value}
            className={tab === value ? "mtab on" : "mtab"}
            onClick={() => select(value)}
          >
            {value}
            {value === "咨询接待" && pending > 0 && <span className="rs-count">{pending}</span>}
          </button>
        ))}
      </div>
      {children}
    </dialog>,
    document.body
  );
}

const mobile: StudioUI = {
  card: "rs-block card",
  bodyClass: "mai-body",
  pairPosition: "topic",
  Entry: ({ count, open }) => (
    <div className="mdaily rs-entry">
      <div className="md-head">
        <div className="ds-section-title-wrap">
          <span className="ds-section-title">顾问获客</span>
        </div>
        <div className="md-top-ops">
          <button className="ds-link-btn" onClick={() => open("咨询接待")}>
            {count ? count + " 条待接手" : "咨询接待"}
          </button>
          <button className="ds-soft-pill" onClick={() => open("内容创作")}>
            去创作
          </button>
        </div>
      </div>
    </div>
  ),
  Panel: MobilePanel,
  Button: ({ variant, size, className = "", ...props }) => {
    const style =
      variant === "link"
        ? "ds-link-btn"
        : props["aria-pressed"] != null || size === "xs"
          ? props["aria-pressed"] || variant === "primary"
            ? "pill on"
            : "pill"
          : variant === "primary"
            ? "btn-pri"
            : "btn-soft";
    return <button {...props} className={style + " " + className} />;
  },
  Input: (props) => <input {...props} className="inp" />,
  Textarea: (props) => <textarea {...props} className="area" />
};

// The mobile shell uses a different React runtime. Keep the browser-only editor under its own root.
export function mountStudio(element: HTMLElement, props: StudioProps) {
  const root = createRoot(element);
  root.render(<StudioLauncher {...props} ui={mobile} />);
  return () => queueMicrotask(() => root.unmount());
}
