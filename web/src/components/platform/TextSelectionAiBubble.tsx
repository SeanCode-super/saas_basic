import { useEffect, useState } from "react";
import { Sparkles } from "lucide-react";
import { dispatchOpenAiCopilot } from "./DailyAiBriefingCard";

interface SelectionAnchor {
  text: string;
  top: number;
  left: number;
}

/**
 * 页面划词浮动「问 AI」气泡：
 * 在任意业务页面划选 4~240 字文本后，自动在选区上方浮现极简「问 AI」按钮，
 * 点击即可带着选中内容直接呼出 AI 助手解释、分析或提炼行动建议。
 */
export function TextSelectionAiBubble() {
  const [anchor, setAnchor] = useState<SelectionAnchor | null>(null);

  useEffect(() => {
    const isEditableOrDrawer = (node: Node | null): boolean => {
      if (!node) return false;
      const el = node.nodeType === Node.ELEMENT_NODE ? (node as HTMLElement) : node.parentElement;
      if (!el) return false;
      if (el.closest("input, textarea, [contenteditable='true'], [role='dialog']")) {
        return true;
      }
      return false;
    };

    const handleMouseUp = () => {
      window.setTimeout(() => {
        const sel = window.getSelection();
        if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
          setAnchor(null);
          return;
        }
        if (isEditableOrDrawer(sel.anchorNode) || isEditableOrDrawer(sel.focusNode)) {
          setAnchor(null);
          return;
        }
        const text = sel.toString().trim().replace(/\s+/g, " ");
        if (text.length < 4 || text.length > 240) {
          setAnchor(null);
          return;
        }
        const rect = sel.getRangeAt(0).getBoundingClientRect();
        if (!rect || (rect.width === 0 && rect.height === 0)) {
          setAnchor(null);
          return;
        }
        const left = Math.min(Math.max(80, rect.left + rect.width / 2), window.innerWidth - 110);
        const top = Math.max(56, rect.top - 40);
        setAnchor({ text, top, left });
      }, 20);
    };

    const clear = () => setAnchor(null);

    document.addEventListener("mouseup", handleMouseUp);
    document.addEventListener("scroll", clear, true);
    document.addEventListener("keydown", clear);
    return () => {
      document.removeEventListener("mouseup", handleMouseUp);
      document.removeEventListener("scroll", clear, true);
      document.removeEventListener("keydown", clear);
    };
  }, []);

  if (!anchor) return null;

  return (
    <div
      style={{
        position: "fixed",
        top: `${anchor.top}px`,
        left: `${anchor.left}px`,
        transform: "translateX(-50%)",
        zIndex: 60
      }}
      onMouseDown={(e) => {
        // Preserve text selection until click fires
        e.preventDefault();
        e.stopPropagation();
      }}
      className="flex items-center gap-1 rounded-full border border-brand-border bg-surface/95 px-2.5 py-1 shadow-lg backdrop-blur-md"
    >
      <button
        type="button"
        onClick={() => {
          const snippet = anchor.text;
          setAnchor(null);
          window.getSelection()?.removeAllRanges();
          dispatchOpenAiCopilot(`请结合当前页面业务背景，帮我解读并分析这段内容：「${snippet}」`);
        }}
        className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-brand-text hover:opacity-85 cursor-pointer"
      >
        <Sparkles className="h-3 w-3 text-brand" />
        <span>问 AI</span>
      </button>
    </div>
  );
}
