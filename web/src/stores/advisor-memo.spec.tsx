import { cleanup, render, fireEvent, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AdvisorMemoPanel } from "../../../packages/plugin-real-estate/src/web/workbench/AdvisorMemoPanel";
import { encodeMemo } from "../../../packages/plugin-real-estate/src/web/workbench/advisorAudio";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("手记不打开麦克风，批量采纳排除关键与冲突，勿扰不产生回访", async () => {
  const saved = vi.fn();
  const draft = {
    state: "REVIEW", id: 2, kind: "NOTE", created: "", text: "喜欢朝南，预算 300 万", version: "v1",
    quotes: [
      { id: 0, text: "喜欢朝南", reason: "NEW", hint: "新增需求" },
      { id: 1, text: "预算 300 万", reason: "CONFLICT", hint: "与档案冲突" }
    ]
  };
  let confirmed = false;
  const call = async <T,>(url: string, data?: unknown) => {
    const row = confirmed ? { ...draft, state: "CONFIRMED", followUp: 32 } : draft;
    if (!data) return { allowAudio: false, dnd: true, recent: [row] } as T;
    expect(url).toBe("/advisor-memos/9/2/confirm");
    expect(data).toMatchObject({ accepted: [0], checkedSeparately: [], action: null, due: null, reviewed: true });
    confirmed = true;
    return { ...draft, state: "CONFIRMED", followUp: 32 } as T;
  };
  render(<AdvisorMemoPanel opportunity={9} onSaved={saved} call={call} />);
  fireEvent.click(await screen.findByText("待核对"));
  fireEvent.click(await screen.findByText(/采纳无冲突项/));
  expect(screen.queryByText("录本人复盘")).toBeNull();
  expect(screen.queryByText("回访时间")).toBeNull();
  expect(screen.getByText("确认写入跟进").hasAttribute("disabled")).toBe(true);
  fireEvent.click(screen.getByText(/已核对摘要/));
  fireEvent.click(screen.getByText("确认写入跟进"));
  await screen.findByText("已保存跟进");
  expect(saved).toHaveBeenCalledTimes(1);
});

it("标准 PCM 头和上下限与服务端约定一致", () => {
  expect(() => encodeMemo(new Float32Array(15999))).toThrow(/一秒/);
  const clip = new Float32Array(16000);
  clip.set([-1, 1.3]);
  const bytes = Uint8Array.from(atob(encodeMemo(clip)), c => c.charCodeAt(0));
  expect(bytes.length).toBe(32044);
  const wav = new DataView(bytes.buffer);
  expect(wav.getUint32(24, true)).toBe(16000);
  expect(wav.getInt16(44, true)).toBe(-32768);
  expect(wav.getInt16(46, true)).toBe(32767);
  expect(atob(encodeMemo(new Float32Array(121 * 16000))).length).toBe(3840044);
});
