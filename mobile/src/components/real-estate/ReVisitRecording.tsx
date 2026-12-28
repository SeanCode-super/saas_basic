import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import Taro, { useDidHide } from "@tarojs/taro";
import { Button, Input, Picker, Switch, Text, Textarea, View } from "@tarojs/components";
import { apiGetRealEstateOpportunityDetail, apiUploadReVisitAudio } from "@/services/real-estate";
import { requestFence, getMobileToken, request, resolveMobileFileUrl } from "@/services/request";
import { canCapture, recordingParticipants } from "./recording-consent";
import "./mobile-extra-c.scss";

export interface ReVisitRecordingProps {
  opportunityId: number;
  visitId?: number;
  onConfirmed?: () => void;
}

export interface ReVisitRecordingHandle {
  listen: (id: number, second: number) => Promise<void>;
}

const ROOT = "/api/real-estate";
const ACTIONS = ["NOTE", "PREFERRED", "LAYOUT", "PRODUCT_TYPE", "AREA_MIN", "AREA_MAX", "BUDGET_MAX", "EXCLUDED_UNIT_ID"];
const ACTION_NAMES = ["仅保存原句", "记录偏好", "必要户型", "产品类型", "最小面积（㎡）", "最大面积（㎡）", "预算上限（元）", "排除本房号"];
const LABELS: Record<string, string> = {
  AWAITING_AUDIO: "待上传原声",
  QUEUED: "待转写",
  TRANSCRIBING: "正在转写",
  AWAITING_REVIEW: "待核对",
  CONFIRMED: "已入档",
  CONSENT_WITHDRAWN: "已撤回",
  FAILED: "转写失败",
  LEGACY_REVIEW: "旧记录，来源待核"
};

function headers(): Record<string, string> {
  return {
    Authorization: "Bearer " + (getMobileToken() || ""),
  };
}

function removeTemp(path: string) {
  if (!path) return;
  if (process.env.TARO_ENV === "weapp") {
    try {
      Taro.getFileSystemManager?.().unlink({ filePath: path });
    } catch {
      // ignore
    }
  }
}

export const ReVisitRecording = forwardRef<ReVisitRecordingHandle, ReVisitRecordingProps>(
  function ReVisitRecording({ opportunityId, visitId, onConfirmed }, ref) {
    const [cap, setCap] = useState<any>(null);
    const [rows, setRows] = useState<any[]>([]);
    const [members, setMembers] = useState<any[]>([]);
    const [version, setVersion] = useState<number | undefined>(undefined);
    const [visitIndex, setVisitIndex] = useState(-1);
    const [names, setNames] = useState("");
    const [consent, setConsent] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [phase, setPhase] = useState<"idle" | "recording" | "paused" | "ready">("idle");
    const [seconds, setSeconds] = useState(0);
    const [playing, setPlaying] = useState<number | undefined>(undefined);
    const [reviewing, setReviewing] = useState<number | undefined>(undefined);
    const [sharedSummary, setSharedSummary] = useState("");
    const [edits, setEdits] = useState<
      Array<{ checked: boolean; person: number; room: number; action: number; value: string }>
    >([]);

    const disposedRef = useRef(false);
    const recordingIdRef = useRef<number | undefined>(undefined);
    const captureKeyRef = useRef("");
    const filePathRef = useRef("");
    const blobRef = useRef<Blob | undefined>(undefined);
    const recorderRef = useRef<any>(null);
    const browserRecorderRef = useRef<MediaRecorder | undefined>(undefined);
    const playerRef = useRef<Taro.InnerAudioContext | undefined>(undefined);
    const playerPathRef = useRef("");
    const playGenerationRef = useRef(0);
    const accumulatedRef = useRef(0);
    const startedRef = useRef(0);
    const pulseRef = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
    const phaseRef = useRef(phase);
    phaseRef.current = phase;
    const playingRef = useRef(playing);
    playingRef.current = playing;
    const rowsRef = useRef(rows);
    rowsRef.current = rows;

    const chosenVisit = useMemo(() => cap?.visits?.[visitIndex], [cap, visitIndex]);
    // The polling callback spans visit changes. Validate against the current selection.
    const visitIdRef = useRef<number>(0);
    visitIdRef.current = chosenVisit?.id || 0;
    const visitNames = useMemo(
      () => (cap?.visits || []).map((v: any) => v.scheduledStartAt.replace("T", " ") + " · " + (v.projectCode || "带看")),
      [cap]
    );
    const speakers = useMemo(() => ["待辨认", "顾问", ...members.map((m) => m.salutation)], [members]);
    const participants = recordingParticipants(names);
    const canStart = Boolean(cap?.enabled && chosenVisit && consent && participants.length);

    const fail = useCallback((e: any) => {
      setError(e?.message || e?.errMsg || "处理失败，请重试");
    }, []);

    const clearPlayer = useCallback(() => {
      playGenerationRef.current++;
      try {
        playerRef.current?.destroy();
      } catch {
        // ignore
      }
      playerRef.current = undefined;
      setPlaying(undefined);
      if (process.env.TARO_ENV === "h5" && playerPathRef.current) {
        URL.revokeObjectURL(playerPathRef.current);
      }
      removeTemp(playerPathRef.current);
      playerPathRef.current = "";
    }, []);

    const stop = useCallback(() => {
      if (!["recording", "paused"].includes(phaseRef.current)) return;
      if (phaseRef.current === "recording") accumulatedRef.current += Date.now() - startedRef.current;
      setSeconds(Math.max(1, Math.ceil(accumulatedRef.current / 1000)));
      setPhase("paused");
      if (pulseRef.current) clearInterval(pulseRef.current);
      (browserRecorderRef.current || recorderRef.current)?.stop();
    }, []);

    const discardLocal = useCallback(() => {
      stop();
      phaseRef.current = "idle";
      setPhase("idle");
      blobRef.current = undefined;
      removeTemp(filePathRef.current);
      filePathRef.current = "";
      recordingIdRef.current = undefined;
      captureKeyRef.current = "";
      setConsent(false);
    }, [stop]);

    const refresh = useCallback(async () => {
      const activeId = recordingIdRef.current;
      const list = await request<any[]>({ url: `${ROOT}/opportunities/${opportunityId}/visit-recordings`, silent: true });
      if (disposedRef.current) return;
      setRows(list || []);
      if (activeId && recordingIdRef.current === activeId &&
          !canCapture(list?.find((row) => row.id === activeId), activeId, opportunityId, visitIdRef.current)) {
        discardLocal();
      }
      if (playingRef.current && !list?.some((r) => r.id === playingRef.current && !r.consentWithdrawn)) {
        clearPlayer();
      }
    }, [opportunityId, discardLocal, clearPlayer]);

    const selectVisitByIndex = useCallback((idx: number, visitsList?: any[]) => {
      setVisitIndex(idx);
      const v = (visitsList || cap?.visits || [])[idx];
      setNames((v?.participants || []).join("、"));
      setConsent(false);
      captureKeyRef.current = "";
    }, [cap]);

    const init = useCallback(async () => {
      try {
        const [options, detail] = await Promise.all([
          request<any>({ url: `${ROOT}/opportunities/${opportunityId}/recording-capability`, silent: true }),
          apiGetRealEstateOpportunityDetail(opportunityId)
        ]);
        if (disposedRef.current) return;
        setCap(options);
        setMembers(detail?.familyMembers || []);
        setVersion(detail?.version);
        if (visitIndex < 0 && options?.visits?.length) {
          const idx = options.visits.findIndex((v: any) => v.id === visitId);
          if (idx >= 0) selectVisitByIndex(idx, options.visits);
          else if (options.visits.length === 1) selectVisitByIndex(0, options.visits);
        }
        await refresh();
      } catch (e) {
        fail(e);
      }
    }, [opportunityId, visitId, visitIndex, selectVisitByIndex, refresh, fail]);

    const listen = useCallback(
      async (id: number, second: number) => {
        clearPlayer();
        const generation = playGenerationRef.current;
        try {
          const check = requestFence();
          const url = resolveMobileFileUrl(`${ROOT}/visit-recordings/${id}/audio`);
          let path = "";
          if (process.env.TARO_ENV === "h5") {
            const reply = await fetch(url, { headers: headers(), cache: "no-store" });
            if (!reply.ok) throw new Error("暂时无法回听，请刷新录音状态");
            if (disposedRef.current || generation !== playGenerationRef.current) return;
            const blob = await reply.blob();
            check();
            path = URL.createObjectURL(blob);
          } else {
            path = await new Promise<string>((resolve, reject) =>
              Taro.downloadFile({
                url,
                header: headers(),
                success: (r) => (r.statusCode === 200 ? resolve(r.tempFilePath) : reject(new Error("回放授权已结束"))),
                fail: reject
              })
            );
          }
          if (disposedRef.current || generation !== playGenerationRef.current) {
            if (process.env.TARO_ENV === "h5") URL.revokeObjectURL(path);
            removeTemp(path);
            return;
          }
          playerPathRef.current = path;
          setPlaying(id);
          const player = Taro.createInnerAudioContext();
          player.startTime = second;
          player.onError(fail);
          player.onEnded(clearPlayer);
          player.src = path;
          player.play();
          playerRef.current = player;
        } catch (e) {
          fail(e);
        }
      },
      [clearPlayer, fail]
    );

    useImperativeHandle(ref, () => ({ listen }), [listen]);

    useEffect(() => {
      disposedRef.current = false;
      void init();
      const poll = setInterval(() => {
        if (
          recordingIdRef.current ||
          playingRef.current ||
          rowsRef.current.some((r) => ["QUEUED", "TRANSCRIBING"].includes(r.transcriptionStatus))
        ) {
          void refresh().catch(fail);
        }
      }, 4000);
      return () => {
        disposedRef.current = true;
        recordingIdRef.current = undefined;
        stop();
        if (pulseRef.current) clearInterval(pulseRef.current);
        clearInterval(poll);
        browserRecorderRef.current?.stream.getTracks().forEach((t) => t.stop());
        removeTemp(filePathRef.current);
        clearPlayer();
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [opportunityId]);

    const pause = () => {
      try {
        const engine = browserRecorderRef.current || recorderRef.current;
        if (!engine) return;
        if (phaseRef.current === "recording") {
          engine.pause();
          accumulatedRef.current += Date.now() - startedRef.current;
          setPhase("paused");
        } else {
          engine.resume();
          startedRef.current = Date.now();
          setPhase("recording");
        }
      } catch (e) {
        fail(e);
      }
    };

    useDidHide(() => {
      if (phaseRef.current === "recording") pause();
      clearPlayer();
    });

    const start = async () => {
      if (!canStart || busy) return;
      setBusy(true);
      setError("");
      try {
        captureKeyRef.current ||= "visit-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2);
        const rec = await request<any>({
          url: `${ROOT}/visit-recordings`,
          method: "POST",
          data: {
            opportunityId,
            visitAppointmentId: chosenVisit.id,
            captureKey: captureKeyRef.current,
            consentConfirmed: true,
            consentParticipants: participants
          }
        });
        if (disposedRef.current) return;
        if (!canCapture(rec, rec.id, opportunityId, chosenVisit.id)) throw new Error("请重新确认录音授权和带看状态");
        recordingIdRef.current = rec.id;
        await refresh();
        if (disposedRef.current || recordingIdRef.current !== rec.id) return;
        if (process.env.TARO_ENV === "h5") {
          if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
            throw new Error("当前浏览器无法使用麦克风，请记带看手记");
          }
          const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
          if (disposedRef.current || recordingIdRef.current !== rec.id) {
            stream.getTracks().forEach((t) => t.stop());
            return;
          }
          const mic = new MediaRecorder(stream);
          browserRecorderRef.current = mic;
          const parts: Blob[] = [];
          mic.ondataavailable = (e) => {
            if (e.data.size) parts.push(e.data);
          };
          mic.onstop = () => {
            stream.getTracks().forEach((t) => t.stop());
            if (!disposedRef.current && phaseRef.current !== "idle") {
              blobRef.current = new Blob(parts, { type: mic.mimeType });
              setPhase("ready");
            }
          };
          mic.start();
        } else {
          if (!Taro.getRecorderManager) throw new Error("当前设备无法录音，可填写带看手记");
          if (!recorderRef.current) {
            recorderRef.current = Taro.getRecorderManager();
            recorderRef.current.onStop((result: any) => {
              if (disposedRef.current || phaseRef.current === "idle") {
                removeTemp(result.tempFilePath);
                return;
              }
              if (pulseRef.current) clearInterval(pulseRef.current);
              setSeconds(
                Math.max(
                  1,
                  Math.ceil(
                    (accumulatedRef.current + (phaseRef.current === "recording" ? Date.now() - startedRef.current : 0)) /
                      1000
                  )
                )
              );
              filePathRef.current = result.tempFilePath;
              setPhase("ready");
            });
            recorderRef.current.onError((e: any) => {
              if (!disposedRef.current) {
                if (pulseRef.current) clearInterval(pulseRef.current);
                setPhase("idle");
                fail(e);
              }
            });
          }
          recorderRef.current.start({ format: "mp3", duration: 600000 });
        }
        setPhase("recording");
        startedRef.current = Date.now();
        accumulatedRef.current = 0;
        setSeconds(0);
        pulseRef.current = setInterval(() => {
          setSeconds(
            Math.ceil(
              (accumulatedRef.current + (phaseRef.current === "recording" ? Date.now() - startedRef.current : 0)) / 1000
            )
          );
        }, 250);
      } catch (e) {
        fail(e);
      } finally {
        setBusy(false);
      }
    };

    const upload = async () => {
      if (!recordingIdRef.current || busy || phase !== "ready") return;
      const activeId = recordingIdRef.current;
      setBusy(true);
      setError("");
      try {
        await refresh();
        if (disposedRef.current || recordingIdRef.current !== activeId) return;
        if (process.env.TARO_ENV === "h5") {
          if (!blobRef.current) throw new Error("本段没有音频，请重新录制");
          const form = new FormData();
          form.append("file", blobRef.current, "visit-audio");
          form.append("durationSeconds", String(seconds));
          const check = requestFence();
          const response = await fetch(`${ROOT}/visit-recordings/${recordingIdRef.current}/audio`, {
            method: "POST",
            headers: headers(),
            body: form
          });
          const data = await response.json();
          check();
          if (!response.ok || !data.success) throw new Error(data.message || "上传失败");
        } else {
          await apiUploadReVisitAudio(recordingIdRef.current, filePathRef.current, seconds);
          removeTemp(filePathRef.current);
        }
        blobRef.current = undefined;
        filePathRef.current = "";
        setPhase("idle");
        captureKeyRef.current = "";
        recordingIdRef.current = undefined;
        setConsent(false);
        await refresh();
      } catch (e) {
        fail(e);
      } finally {
        setBusy(false);
      }
    };

    const action = async (id: number, path: string) => {
      try {
        await request({ url: `${ROOT}/visit-recordings/${id}/${path}`, method: "POST" });
        if (path === "withdraw-consent") {
          if (playing === id) clearPlayer();
          if (recordingIdRef.current === id) discardLocal();
        }
        await refresh();
      } catch (e) {
        fail(e);
      }
    };

    const discardConsent = () => {
      const id = recordingIdRef.current;
      discardLocal();
      if (id) void action(id, "withdraw-consent");
    };

    const withdraw = (id: number) => {
      void Taro.showModal({
        title: "撤回本段录音同意",
        content: "撤回后将停止转写并关闭回听。",
        success: (r) => {
          if (r.confirm) void action(id, "withdraw-consent");
        }
      });
    };

    const roomNames = (r: any): string[] => [
      "未确定",
      ...(cap?.visits?.find((v: any) => v.id === r.visitAppointmentId)?.unitLabels || [])
    ];

    const review = (r: any) => {
      setSharedSummary("");
      setReviewing(r.id);
      setEdits((r.segments || []).map(() => ({ checked: false, person: 0, room: 0, action: 0, value: "" })));
    };

    const confirm = async (r: any) => {
      const selections = edits.flatMap((s, i) =>
        s.checked
          ? [
              {
                sourceIndex: i,
                speakerRole: s.person > 1 ? "CUSTOMER" : s.person === 1 ? "ADVISOR" : "UNKNOWN",
                linkedMemberId: s.person > 1 ? members[s.person - 2]?.id : undefined,
                unitLabel: s.room ? roomNames(r)[s.room] : undefined,
                useAs: ACTIONS[s.action],
                confirmedValue: s.value
              }
            ]
          : []
      );
      if (!selections.length) {
        setError("请先选择已核对的语句");
        return;
      }
      setBusy(true);
      try {
        await request({
          url: `${ROOT}/visit-recordings/${r.id}/confirm`,
          method: "POST",
          data: {
            selections,
            expectedNeedVersion: version,
            sharedSummary: sharedSummary.trim() || undefined
          }
        });
        setReviewing(undefined);
        await init();
        onConfirmed?.();
      } catch (e) {
        fail(e);
      } finally {
        setBusy(false);
      }
    };

    const updateEdit = (idx: number, patch: Partial<(typeof edits)[number]>) => {
      setEdits((prev) => prev.map((e, i) => (i === idx ? { ...e, ...patch } : e)));
    };

    return (
      <View className="visit-audio">
        <Text className="heading">现场录音</Text>
        {error && <Text className="problem">{error}</Text>}
        {cap && !cap.enabled && <Text>{cap.reason}</Text>}
        {cap?.enabled && (
          <>
            <Picker
              mode="selector"
              disabled={busy || phase !== "idle"}
              range={visitNames}
              value={Math.max(0, visitIndex)}
              onChange={(e) => selectVisitByIndex(Number(e.detail.value))}
            >
              <View className="field">{chosenVisit ? visitNames[visitIndex] : "选择本次带看"}</View>
            </Picker>
            {!cap.visits?.length && <Text>请先登记这位客户的带看。</Text>}
            <Input
              value={names}
              onInput={(e) => {
                setNames(e.detail.value);
                setConsent(false);
                captureKeyRef.current = "";
              }}
              disabled={busy || phase !== "idle"}
              className="field"
              placeholder="在场人员称谓，用顿号隔开"
            />
            <View className="consent">
              <Switch
                checked={consent}
                disabled={busy || phase !== "idle"}
                onChange={(e) => setConsent(Boolean(e.detail.value))}
              />
              <Text>已逐一取得在场所有人同意</Text>
            </View>
            {phase === "idle" && (
              <Button disabled={busy || !canStart} onClick={() => void start()}>
                开始本段录音
              </Button>
            )}
            {(phase === "recording" || phase === "paused") && (
              <>
                <Text>
                  {phase === "paused" ? "已暂停" : "录音中"} · {seconds} 秒
                </Text>
                <Button onClick={pause}>{phase === "paused" ? "继续录音" : "暂停录音"}</Button>
                <Button onClick={stop}>结束本段</Button>
                <Text>新成员加入后请结束本段，重新取得同意。</Text>
              </>
            )}
            {phase !== "idle" && <Button onClick={discardConsent}>撤回同意，舍弃本段</Button>}
            {phase === "ready" && (
              <Button disabled={busy} onClick={() => void upload()}>
                上传并转写 · {seconds} 秒
              </Button>
            )}
          </>
        )}

        {rows.map((r) => (
          <View key={r.id} className="record">
            <Text className="heading">
              {LABELS[r.transcriptionStatus] || r.transcriptionStatus} · {r.durationSeconds} 秒
            </Text>
            {r.failureNote && <Text>{r.failureNote}</Text>}
            {r.audioFileRef && <Button onClick={() => void listen(r.id, 0)}>回听本段</Button>}
            {playing === r.id && <Button onClick={clearPlayer}>停止回听</Button>}
            {r.transcriptionStatus === "FAILED" && <Button onClick={() => void action(r.id, "retry")}>重试转写</Button>}
            {!r.consentWithdrawn && <Button onClick={() => withdraw(r.id)}>撤回录音同意</Button>}
            {r.transcriptionStatus === "AWAITING_REVIEW" && reviewing !== r.id && (
              <Button onClick={() => review(r)}>核对语句</Button>
            )}
            {(r.segments || []).map((s: any, i: number) => (
              <View key={i} className="segment">
                {r.audioFileRef && (
                  <Button size="mini" onClick={() => void listen(r.id, s.startSec)}>
                    {s.startSec}–{s.endSec} 秒
                  </Button>
                )}
                <Text>
                  {s.speakerLabel} · {s.content}
                </Text>
                {reviewing === r.id && edits[i] && (
                  <>
                    <View className="consent">
                      <Switch
                        checked={edits[i].checked}
                        onChange={(e) => updateEdit(i, { checked: Boolean(e.detail.value) })}
                      />
                      <Text>归档本句</Text>
                    </View>
                    {edits[i].checked && (
                      <>
                        <Picker
                          mode="selector"
                          range={speakers}
                          value={Math.max(0, edits[i].person)}
                          onChange={(e) => updateEdit(i, { person: Number(e.detail.value), action: 0 })}
                        >
                          <View className="field">说话人 · {speakers[edits[i].person]}</View>
                        </Picker>
                        <Picker
                          mode="selector"
                          range={roomNames(r)}
                          value={Math.max(0, edits[i].room)}
                          onChange={(e) => updateEdit(i, { room: Number(e.detail.value) })}
                        >
                          <View className="field">房号 · {roomNames(r)[edits[i].room]}</View>
                        </Picker>
                        <Picker
                          mode="selector"
                          range={edits[i].person > 1 ? ACTION_NAMES : ["仅保存原句"]}
                          value={Math.max(0, edits[i].person > 1 ? edits[i].action : 0)}
                          onChange={(e) => updateEdit(i, { action: Number(e.detail.value) })}
                        >
                          <View className="field">处理 · {ACTION_NAMES[edits[i].action]}</View>
                        </Picker>
                        {edits[i].action > 0 && edits[i].action < 7 && (
                          <Input
                            value={edits[i].value}
                            onInput={(e) => updateEdit(i, { value: e.detail.value })}
                            className="field"
                            placeholder="输入与客户核实过的值"
                          />
                        )}
                      </>
                    )}
                  </>
                )}
              </View>
            ))}
            {reviewing === r.id && (
              <>
                <Textarea
                  value={sharedSummary}
                  onInput={(e) => setSharedSummary(e.detail.value)}
                  maxlength={800}
                  placeholder="允许同步到客户动态的摘要（选填）"
                />
                <Button disabled={busy} onClick={() => void confirm(r)}>
                  确认所选语句
                </Button>
              </>
            )}
          </View>
        ))}
      </View>
    );
  }
);

export default ReVisitRecording;
