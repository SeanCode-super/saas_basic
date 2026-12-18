import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { toast } from "sonner";
import { extractApiErrorMessage, http } from "@saas-basics/core-sdk";
import { Button, ConfirmDialog, InlineAlert, Input, Select, Textarea } from "@saas-basics/ui";
import { getReOpportunityDetail, listReVisitRecordings } from "../../api";

// 1:1 复刻原 @/utils/re-audio.ts
export interface CaptureVisit {
  id: number;
  projectCode?: string;
  scheduledStartAt: string;
  unitLabels: string[];
  participants: string[];
}

export interface RecordingSegment {
  startSec: number;
  endSec: number;
  speakerLabel: string;
  linkedMemberId?: number;
  unitLabel?: string;
  content: string;
}

export interface VisitRecording {
  id: number;
  visitAppointmentId: number;
  durationSeconds: number;
  transcriptionStatus: string;
  audioFileRef?: string;
  consentWithdrawn: boolean;
  failureNote?: string;
  segments: RecordingSegment[];
}

export const recordingStatus: Record<string, string> = {
  AWAITING_AUDIO: "待上传原声",
  QUEUED: "等待转写",
  TRANSCRIBING: "正在转写",
  AWAITING_REVIEW: "待顾问核对",
  FAILED: "转写失败",
  CONFIRMED: "已确认入档",
  CONSENT_WITHDRAWN: "已撤回",
  LEGACY_REVIEW: "旧记录，来源待核"
};

async function captureCapability(id: number) {
  return (
    await http.get<{ data: { enabled: boolean; reason?: string; visits: CaptureVisit[] } }>(
      `/real-estate/opportunities/${id}/recording-capability`
    )
  ).data.data;
}

async function startCapture(
  opportunityId: number,
  visitAppointmentId: number,
  consentParticipants: string[],
  captureKey: string
) {
  return (
    await http.post<{ data: VisitRecording }>("/real-estate/visit-recordings", {
      opportunityId,
      visitAppointmentId,
      consentConfirmed: true,
      consentParticipants,
      captureKey
    })
  ).data.data;
}

async function uploadVisitClip(id: number, clip: Blob, duration: number) {
  const form = new FormData();
  form.append("file", clip, "visit-audio");
  form.append("durationSeconds", String(duration));
  await http.post(`/real-estate/visit-recordings/${id}/audio`, form, { timeout: 120000 });
}

async function playVisitClip(id: number) {
  return (await http.get<Blob>(`/real-estate/visit-recordings/${id}/audio`, { responseType: "blob" })).data;
}

async function reviewClip(id: number, action: "confirm" | "retry" | "withdraw-consent", body?: unknown) {
  await http.post(`/real-estate/visit-recordings/${id}/${action}`, body);
}

type Choice = {
  selected: boolean;
  sourceIndex: number;
  role: string;
  unitLabel: string;
  useAs: string;
  confirmedValue: string;
};

const ACTIONS: ReadonlyArray<readonly [string, string]> = [
  ["NOTE", "仅保留原句"],
  ["PREFERRED", "记录偏好"],
  ["LAYOUT", "必要户型"],
  ["PRODUCT_TYPE", "必要产品类型"],
  ["AREA_MIN", "最小面积（㎡）"],
  ["AREA_MAX", "最大面积（㎡）"],
  ["BUDGET_MAX", "预算上限（元）"],
  ["EXCLUDED_UNIT_ID", "排除本房号"]
];

export interface ReVisitRecordingPanelProps {
  opportunityId: number;
  onConfirmed?: () => void;
}

export function ReVisitRecordingPanel({ opportunityId, onConfirmed }: ReVisitRecordingPanelProps) {
  const location = useLocation();
  const [capability, setCapability] = useState<{ enabled: boolean; reason?: string; visits: CaptureVisit[] }>();
  const [records, setRecords] = useState<VisitRecording[]>([]);
  const [members, setMembers] = useState<{ id: number; salutation: string }[]>([]);
  const [version, setVersion] = useState<number>();
  const [visitId, setVisitId] = useState<number | undefined>();
  const [names, setNames] = useState("");
  const [approved, setApproved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [phase, setPhase] = useState<"idle" | "recording" | "paused" | "ready">("idle");
  const [seconds, setSeconds] = useState(0);
  const [pendingFile, setPendingFile] = useState<Blob | undefined>();
  const [playingId, setPlayingId] = useState<number | undefined>();
  const [reviewingId, setReviewingId] = useState<number | undefined>();
  const [sharedSummary, setSharedSummary] = useState("");
  const [selections, setSelections] = useState<Choice[]>([]);
  const [withdrawTarget, setWithdrawTarget] = useState<VisitRecording | null>(null);

  const playerRef = useRef<HTMLAudioElement | null>(null);
  const captureKeyRef = useRef("");
  const captureIdRef = useRef<number | undefined>(undefined);
  const recorderRef = useRef<MediaRecorder | undefined>(undefined);
  const meterRef = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
  const captureGenerationRef = useRef(0);
  const playbackGenerationRef = useRef(0);
  const elapsedRef = useRef(0);
  const activeSinceRef = useRef(0);
  const disposedRef = useRef(false);
  const initialEvidenceOpenedRef = useRef(false);
  const playingUrlRef = useRef("");
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const playingIdRef = useRef(playingId);
  playingIdRef.current = playingId;
  const recordsRef = useRef(records);
  recordsRef.current = records;

  const visit = useMemo(() => capability?.visits.find((item) => item.id === visitId), [capability, visitId]);
  const canStart = Boolean(capability?.enabled && visitId && approved && names.trim());

  const resetPlayer = () => {
    playbackGenerationRef.current++;
    playerRef.current?.pause();
    playerRef.current?.removeAttribute("src");
    if (playingUrlRef.current) {
      URL.revokeObjectURL(playingUrlRef.current);
      playingUrlRef.current = "";
    }
    setPlayingId(undefined);
  };

  const discardLocal = () => {
    captureGenerationRef.current++;
    if (recorderRef.current?.state && recorderRef.current.state !== "inactive") {
      recorderRef.current.stop();
    }
    recorderRef.current?.stream.getTracks().forEach((t) => t.stop());
    if (meterRef.current) clearInterval(meterRef.current);
    captureIdRef.current = undefined;
    captureKeyRef.current = "";
    setApproved(false);
    setPendingFile(undefined);
    setPhase("idle");
  };

  const refresh = async () => {
    const rows = (await listReVisitRecordings(opportunityId)) as VisitRecording[];
    if (disposedRef.current) return;
    setRecords(rows);
    if (captureIdRef.current && rows.some((r) => r.id === captureIdRef.current && r.consentWithdrawn)) {
      discardLocal();
    }
    if (playingIdRef.current && !rows.some((r) => r.id === playingIdRef.current && !r.consentWithdrawn)) {
      resetPlayer();
    }
  };

  const listen = async (id: number, second = 0) => {
    try {
      resetPlayer();
      const generation = playbackGenerationRef.current;
      const blob = await playVisitClip(id);
      if (disposedRef.current || generation !== playbackGenerationRef.current) return;
      playingUrlRef.current = URL.createObjectURL(blob);
      setPlayingId(id);
      const audio = playerRef.current;
      if (audio) {
        audio.onloadedmetadata = () => {
          audio.currentTime = second;
          void audio.play().catch((e) => setError(extractApiErrorMessage(e, "播放失败")));
        };
        audio.src = playingUrlRef.current;
      }
    } catch (e) {
      setError(extractApiErrorMessage(e, "处理失败，请重试"));
    }
  };

  const init = async () => {
    try {
      const [config, detail] = await Promise.all([
        captureCapability(opportunityId),
        getReOpportunityDetail(opportunityId)
      ]);
      if (disposedRef.current) return;
      setCapability(config);
      setMembers(detail.familyMembers || []);
      setVersion(detail.version);
      const query = new URLSearchParams(location.search);
      const fromRoute = Number(query.get("visitId"));
      const resolvedVisitId = config.visits.some((v) => v.id === fromRoute)
        ? fromRoute
        : config.visits.length === 1
          ? config.visits[0].id
          : undefined;
      setVisitId(resolvedVisitId);
      const chosenVisit = config.visits.find((v) => v.id === resolvedVisitId);
      setNames(chosenVisit?.participants.join("、") || "");
      setApproved(false);
      captureKeyRef.current = "";

      const rows = (await listReVisitRecordings(opportunityId)) as VisitRecording[];
      if (disposedRef.current) return;
      setRecords(rows);
      const requestedRecording = Number(query.get("recordingId"));
      if (!initialEvidenceOpenedRef.current && rows.some((r) => r.id === requestedRecording && r.audioFileRef)) {
        initialEvidenceOpenedRef.current = true;
        await listen(requestedRecording, Math.max(0, Number(query.get("second")) || 0));
      }
    } catch (e) {
      setError(extractApiErrorMessage(e, "读取录音能力失败"));
    }
  };

  useEffect(() => {
    disposedRef.current = false;
    initialEvidenceOpenedRef.current = false;
    void init();
    const poll = setInterval(() => {
      if (
        !document.hidden &&
        (captureIdRef.current ||
          playingIdRef.current ||
          recordsRef.current.some((r) => ["QUEUED", "TRANSCRIBING"].includes(r.transcriptionStatus)))
      ) {
        void refresh().catch((e) => setError(extractApiErrorMessage(e, "刷新录音状态失败")));
      }
    }, 4000);
    return () => {
      disposedRef.current = true;
      if (meterRef.current) clearInterval(meterRef.current);
      clearInterval(poll);
      if (recorderRef.current?.state && recorderRef.current.state !== "inactive") {
        recorderRef.current.stop();
      }
      recorderRef.current?.stream.getTracks().forEach((t) => t.stop());
      resetPlayer();
    };
  }, [opportunityId]);

  const register = async () => {
    if (!visitId || !canStart) throw new Error("请选定带看、登记在场人并确认同意");
    if (!captureKeyRef.current) {
      captureKeyRef.current = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    }
    const participants = names
      .split(/[,，、\n]/)
      .map((n) => n.trim())
      .filter(Boolean);
    const created = await startCapture(opportunityId, visitId, participants, captureKeyRef.current);
    captureIdRef.current = created.id;
    await refresh();
  };

  const start = async () => {
    setBusy(true);
    setError("");
    let stream: MediaStream | undefined;
    try {
      await register();
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
        throw new Error("此设备无法录音，请导入已有音频或记手记");
      }
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (disposedRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const generation = ++captureGenerationRef.current;
      const mic = new MediaRecorder(stream);
      recorderRef.current = mic;
      const parts: Blob[] = [];
      mic.ondataavailable = (event) => {
        if (event.data.size) parts.push(event.data);
      };
      mic.onstop = () => {
        mic.stream.getTracks().forEach((t) => t.stop());
        if (!disposedRef.current && generation === captureGenerationRef.current) {
          setPendingFile(new Blob(parts, { type: mic.mimeType }));
          setPhase("ready");
        }
      };
      mic.start();
      setPhase("recording");
      elapsedRef.current = 0;
      activeSinceRef.current = Date.now();
      setSeconds(0);
      meterRef.current = setInterval(() => {
        setSeconds(
          Math.max(
            1,
            Math.ceil((elapsedRef.current + (phaseRef.current === "recording" ? Date.now() - activeSinceRef.current : 0)) / 1000)
          )
        );
      }, 250);
    } catch (e) {
      stream?.getTracks().forEach((t) => t.stop());
      setError(extractApiErrorMessage(e, "启动录音失败"));
    } finally {
      setBusy(false);
    }
  };

  const pause = () => {
    const mic = recorderRef.current;
    if (!mic) return;
    if (phase === "recording") {
      mic.pause();
      elapsedRef.current += Date.now() - activeSinceRef.current;
      setPhase("paused");
    } else {
      mic.resume();
      activeSinceRef.current = Date.now();
      setPhase("recording");
    }
  };

  const stop = () => {
    const mic = recorderRef.current;
    if (!mic || mic.state === "inactive") return;
    if (phase === "recording") elapsedRef.current += Date.now() - activeSinceRef.current;
    setSeconds(Math.max(1, Math.ceil(elapsedRef.current / 1000)));
    if (meterRef.current) clearInterval(meterRef.current);
    mic.stop();
  };

  const chooseFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = "";
    setError("");
    setBusy(true);
    try {
      if (file.size > 24 * 1024 * 1024) throw new Error("每段音频最大 24 MB");
      await register();
      setPendingFile(file);
      setPhase("ready");
      setSeconds(0);
      const audio = new Audio();
      const url = URL.createObjectURL(file);
      audio.onloadedmetadata = () => {
        if (Number.isFinite(audio.duration)) {
          setSeconds(Math.ceil(audio.duration));
        }
        URL.revokeObjectURL(url);
      };
      audio.onerror = () => URL.revokeObjectURL(url);
      audio.src = url;
    } catch (err) {
      setError(extractApiErrorMessage(err, "导入音频失败"));
    } finally {
      setBusy(false);
    }
  };

  const upload = async () => {
    if (!captureIdRef.current || !pendingFile || !seconds) return;
    setBusy(true);
    setError("");
    try {
      await uploadVisitClip(captureIdRef.current, pendingFile, seconds);
      captureIdRef.current = undefined;
      captureKeyRef.current = "";
      setPendingFile(undefined);
      setPhase("idle");
      setApproved(false);
      await refresh();
      toast.success("音频已进入转写队列");
    } catch (e) {
      setError(extractApiErrorMessage(e, "上传失败"));
    } finally {
      setBusy(false);
    }
  };

  const discardConsent = async () => {
    const id = captureIdRef.current;
    discardLocal();
    if (id) {
      try {
        await reviewClip(id, "withdraw-consent");
        await refresh();
      } catch (e) {
        setError(extractApiErrorMessage(e, "撤回同意失败"));
      }
    }
  };

  const startReview = (r: VisitRecording) => {
    setSharedSummary("");
    setReviewingId(r.id);
    setSelections(
      r.segments.map((s, index) => ({
        selected: false,
        sourceIndex: index,
        role: "UNKNOWN",
        unitLabel: s.unitLabel || "",
        useAs: "NOTE",
        confirmedValue: ""
      }))
    );
  };

  const updateChoice = (index: number, patch: Partial<Choice>) => {
    setSelections((prev) => {
      const next = [...prev];
      const merged = { ...next[index], ...patch };
      if (patch.role && !patch.role.startsWith("MEMBER-") && merged.useAs !== "NOTE") {
        merged.useAs = "NOTE";
      }
      next[index] = merged;
      return next;
    });
  };

  const submitReview = async (r: VisitRecording) => {
    const selected = selections
      .filter((s) => s.selected)
      .map((s) => ({
        ...s,
        speakerRole: s.role.startsWith("MEMBER-") ? "CUSTOMER" : s.role,
        linkedMemberId: s.role.startsWith("MEMBER-") ? Number(s.role.slice(7)) : undefined
      }));
    if (!selected.length) {
      setError("请勾选已核对的语句");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await reviewClip(r.id, "confirm", {
        expectedNeedVersion: version,
        selections: selected,
        sharedSummary: sharedSummary.trim() || undefined
      });
      setReviewingId(undefined);
      await init();
      onConfirmed?.();
      toast.success("已归档到本次带看");
    } catch (e) {
      setError(extractApiErrorMessage(e, "归档确认失败"));
    } finally {
      setBusy(false);
    }
  };

  const act = async (r: VisitRecording, action: "retry" | "withdraw-consent") => {
    try {
      await reviewClip(r.id, action);
      if (playingId === r.id) resetPlayer();
      if (r.id === captureIdRef.current && action === "withdraw-consent") discardLocal();
      await refresh();
    } catch (e) {
      setError(extractApiErrorMessage(e, "操作失败"));
    }
  };

  return (
    <section className="grid gap-2.5 text-xs text-fg">
      <h3 className="m-0 text-sm font-semibold text-fg">现场录音与复盘</h3>
      {error && <InlineAlert tone="danger" title={error} />}
      {capability && !capability.enabled && (
        <p className="m-0 text-fg-secondary">{capability.reason}</p>
      )}

      {capability?.enabled && (
        <div className="flex flex-col gap-2.5 rounded-lg border border-line bg-surface-subtle p-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-fg-secondary">本次带看</span>
            <div className="w-[240px]">
              <Select
                size="sm"
                disabled={phase !== "idle"}
                value={visitId ? String(visitId) : "__NONE__"}
                onValueChange={(v) => {
                  const nextId = v === "__NONE__" ? undefined : Number(v);
                  setVisitId(nextId);
                  const found = capability.visits.find((item) => item.id === nextId);
                  setNames(found?.participants.join("、") || "");
                  setApproved(false);
                  captureKeyRef.current = "";
                }}
                placeholder="请选择带看"
                options={[
                  { value: "__NONE__", label: "请选择带看" },
                  ...capability.visits.map((v) => ({
                    value: String(v.id),
                    label: `${v.scheduledStartAt.replace("T", " ")} · ${v.projectCode || ""}`
                  }))
                ]}
              />
            </div>
          </div>

          {!capability.visits.length && (
            <p className="m-0 text-fg-muted">先在工作台登记这位客户的带看，再开始录音。</p>
          )}

          <label className="inline-flex flex-wrap items-center gap-2">
            <span className="font-medium text-fg-secondary">在场人员</span>
            <Input
              className="h-8 max-w-[260px]"
              disabled={phase !== "idle"}
              value={names}
              onChange={(e) => {
                setNames(e.target.value);
                setApproved(false);
                captureKeyRef.current = "";
              }}
              placeholder="各人称谓用顿号隔开"
            />
          </label>

          <label className="inline-flex cursor-pointer items-center gap-2 select-none">
            <input
              type="checkbox"
              checked={approved}
              disabled={phase !== "idle"}
              onChange={(e) => setApproved(e.target.checked)}
            />
            <span>已逐一告知并取得在场所有人同意</span>
          </label>

          {phase === "idle" && (
            <div className="flex flex-wrap items-center gap-2">
              <Button size="xs" variant="primary" disabled={!canStart || busy} onClick={() => void start()}>
                开始录音
              </Button>
              <label
                className={`inline-flex h-7 items-center rounded-md border border-line bg-surface px-2.5 text-xs font-medium text-fg transition-colors ${
                  !canStart || busy ? "pointer-events-none opacity-50" : "cursor-pointer hover:bg-surface-hover"
                }`}
              >
                导入现有音频
                <input
                  type="file"
                  accept="audio/*,.m4a,.webm"
                  disabled={!canStart || busy}
                  className="hidden"
                  onChange={(e) => void chooseFile(e)}
                />
              </label>
            </div>
          )}

          {(phase === "recording" || phase === "paused") && (
            <div className="flex flex-wrap items-center gap-2">
              <strong className="tabular-nums text-danger">
                {phase === "paused" ? "已暂停" : "录音中"} · {seconds} 秒
              </strong>
              <Button size="xs" variant="outline" onClick={pause}>
                {phase === "paused" ? "继续" : "暂停"}
              </Button>
              <Button size="xs" variant="primary" onClick={stop}>
                结束本段
              </Button>
              <small className="text-fg-muted">有新成员加入时结束本段，重新登记同意。</small>
            </div>
          )}

          {phase !== "idle" && (
            <div>
              <Button size="xs" variant="link" className="text-danger" onClick={() => void discardConsent()}>
                撤回同意，舍弃本段
              </Button>
            </div>
          )}

          {phase === "ready" && (
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-1.5">
                <span>本段秒数</span>
                <Input
                  type="number"
                  min={1}
                  max={7200}
                  value={seconds}
                  onChange={(e) => setSeconds(Number(e.target.value) || 0)}
                  className="h-8 w-24 tabular-nums"
                />
              </label>
              <Button size="xs" variant="primary" loading={busy} disabled={seconds <= 0} onClick={() => void upload()}>
                上传并转写
              </Button>
            </div>
          )}
        </div>
      )}

      <audio
        ref={playerRef}
        controls
        controlsList="nodownload"
        className={playingId ? "h-9 w-full max-w-[360px]" : "hidden"}
      />

      {records.map((r) => {
        const visitUnits = capability?.visits.find((v) => v.id === r.visitAppointmentId)?.unitLabels ?? [];
        return (
          <article key={r.id} className="border-t border-line pt-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <strong className="text-fg">
                带看录音 · {recordingStatus[r.transcriptionStatus] || r.transcriptionStatus} · {r.durationSeconds} 秒
              </strong>
              {r.audioFileRef && (
                <Button size="xs" variant="outline" onClick={() => void listen(r.id)}>
                  回听
                </Button>
              )}
              {r.transcriptionStatus === "FAILED" && (
                <Button size="xs" variant="outline" onClick={() => void act(r, "retry")}>
                  重试转写
                </Button>
              )}
              {r.transcriptionStatus === "AWAITING_REVIEW" && (
                <Button size="xs" variant="primary" onClick={() => startReview(r)}>
                  核对语句
                </Button>
              )}
              {!r.consentWithdrawn && (
                <Button size="xs" variant="link" className="text-danger" onClick={() => setWithdrawTarget(r)}>
                  撤回录音同意
                </Button>
              )}
            </div>

            {r.failureNote && <p className="mt-1 text-danger">{r.failureNote}</p>}

            <div className="mt-1.5 flex flex-col gap-1.5">
              {(r.segments || []).map((s, index) => {
                const choice = selections[index];
                return (
                  <div key={index} className="flex flex-wrap items-center gap-2 py-1">
                    {r.audioFileRef && (
                      <Button size="xs" variant="link" onClick={() => void listen(r.id, s.startSec)}>
                        {s.startSec}–{s.endSec} 秒
                      </Button>
                    )}
                    <span className="text-fg-secondary">
                      {s.speakerLabel} · {s.content}
                    </span>

                    {reviewingId === r.id && choice && (
                      <>
                        <label className="inline-flex cursor-pointer items-center gap-1">
                          <input
                            type="checkbox"
                            checked={choice.selected}
                            onChange={(e) => updateChoice(index, { selected: e.target.checked })}
                          />
                          <span>归档此句</span>
                        </label>

                        {choice.selected && (
                          <div className="flex flex-wrap items-center gap-2">
                            <label className="inline-flex items-center gap-1">
                              <span>说话人</span>
                              <div className="w-[116px]">
                                <Select
                                  size="sm"
                                  value={choice.role}
                                  onValueChange={(v) => updateChoice(index, { role: v })}
                                  options={[
                                    { value: "UNKNOWN", label: "待辨认" },
                                    { value: "ADVISOR", label: "顾问" },
                                    ...members.map((m) => ({ value: `MEMBER-${m.id}`, label: m.salutation }))
                                  ]}
                                />
                              </div>
                            </label>

                            <label className="inline-flex items-center gap-1">
                              <span>所指房号</span>
                              <div className="w-[120px]">
                                <Select
                                  size="sm"
                                  value={choice.unitLabel || "__NONE__"}
                                  onValueChange={(v) => updateChoice(index, { unitLabel: v === "__NONE__" ? "" : v })}
                                  placeholder="未确定"
                                  options={[
                                    { value: "__NONE__", label: "未确定" },
                                    ...visitUnits.map((u) => ({ value: u, label: u }))
                                  ]}
                                />
                              </div>
                            </label>

                            <label className="inline-flex items-center gap-1">
                              <span>处理</span>
                              <div className="w-[136px]">
                                <Select
                                  size="sm"
                                  value={choice.useAs}
                                  onValueChange={(v) => updateChoice(index, { useAs: v })}
                                  options={ACTIONS.map(([val, label]) => ({
                                    value: val,
                                    label,
                                    disabled: val !== "NOTE" && !choice.role.startsWith("MEMBER-")
                                  }))}
                                />
                              </div>
                            </label>

                            {!["NOTE", "EXCLUDED_UNIT_ID"].includes(choice.useAs) && (
                              <Input
                                className="h-8 w-[180px]"
                                aria-label="确认后的需求值"
                                value={choice.confirmedValue}
                                onChange={(e) => updateChoice(index, { confirmedValue: e.target.value })}
                                placeholder="输入客户已确认的内容或数值"
                              />
                            )}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                );
              })}
            </div>

            {reviewingId === r.id && (
              <div className="mt-2 flex flex-col gap-2">
                <Textarea
                  rows={2}
                  maxLength={800}
                  value={sharedSummary}
                  onChange={(e) => setSharedSummary(e.target.value)}
                  placeholder="允许同步到客户动态的摘要（选填）"
                  aria-label="允许同步到客户动态的摘要"
                />
                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-fg-muted">{sharedSummary.length} / 800</span>
                  <Button size="xs" variant="primary" loading={busy} onClick={() => void submitReview(r)}>
                    确认所选语句
                  </Button>
                </div>
              </div>
            )}
          </article>
        );
      })}

      <ConfirmDialog
        open={Boolean(withdrawTarget)}
        onOpenChange={(o) => !o && setWithdrawTarget(null)}
        title="确认撤回录音同意"
        description="撤回后停止转写并关闭回放，确认撤回？"
        danger
        onConfirm={async () => {
          if (!withdrawTarget) return;
          const target = withdrawTarget;
          setWithdrawTarget(null);
          await act(target, "withdraw-consent");
        }}
      />
    </section>
  );
}

export default ReVisitRecordingPanel;
