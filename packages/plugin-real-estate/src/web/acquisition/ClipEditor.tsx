import { useEffect, useRef, useState } from "react";
import { makeFilm, recordType, type Shot } from "./film";
import { message } from "./studio";
import { qrImage } from "./ShareTools";

import type { StudioUI } from "./studio-ui";

type Props = {
  ui: StudioUI;
  title: string;
  script: string;
  name: string;
  url?: string;
  shot: string;
  report: (msg: string) => void;
};

export function ClipEditor({ ui, title, script, name, url, shot, report }: Props) {
  const { Button, Input, Textarea, card } = ui;
  const [shots, setShots] = useState<Shot[]>([]);
  const [voice, setVoice] = useState<string>();
  const [recording, setRecording] = useState(false);
  const [busy, setBusy] = useState<number>();
  const [result, setResult] = useState<{ url: string; type: string }>();
  const mic = useRef<MediaRecorder | null>(null);
  const abort = useRef<AbortController | null>(null);
  const alive = useRef(false);
  const urls = useRef(new Set<string>());
  const held = busy != null || recording;
  const total = shots.reduce((n, s) => n + s.seconds, 0);
  const captions = script
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean);
  function local(blob: Blob) {
    const link = URL.createObjectURL(blob);
    urls.current.add(link);
    return link;
  }
  function drop(link?: string) {
    if (link && urls.current.delete(link)) URL.revokeObjectURL(link);
  }
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      abort.current?.abort();
      if (mic.current?.state === "recording") mic.current.stop();
      mic.current?.stream.getTracks().forEach((track) => track.stop());
      urls.current.forEach((link) => URL.revokeObjectURL(link));
      urls.current.clear();
    };
  }, []);
  useEffect(() => {
    setResult(undefined);
  }, [shots, voice, title, name, url]);
  useEffect(() => () => drop(result?.url), [result]);
  const patch = (i: number, changes: Partial<Shot>) =>
    setShots(shots.map((s, j) => (i === j ? { ...s, ...changes } : s)));
  function add(list: FileList | null) {
    if (!list) return;
    const next = Array.from(list)
      .filter((file) => /^(image|video)\//.test(file.type))
      .slice(0, 8 - shots.length);
    if (next.length < list.length) report("仅支持照片和视频，最多 8 个镜头");
    setShots([
      ...shots,
      ...next.map((file, i) => ({
        url: local(file),
        video: file.type.startsWith("video/"),
        caption: captions[shots.length + i] || "",
        start: 0,
        seconds: 5
      }))
    ]);
  }
  async function record() {
    if (recording) {
      mic.current?.stop();
      return;
    }
    let stream: MediaStream | undefined;
    try {
      const type = recordType(true);
      if (!type || !navigator.mediaDevices?.getUserMedia) throw new Error("此环境无法录音，可以选择配音文件");
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!alive.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      const recorder = new MediaRecorder(stream, { mimeType: type });
      mic.current = recorder;
      const parts: Blob[] = [];
      recorder.ondataavailable = (e) => parts.push(e.data);
      const timer = setTimeout(() => {
        if (recorder.state === "recording") recorder.stop();
      }, 120000);
      recorder.onstop = () => {
        clearTimeout(timer);
        recorder.stream.getTracks().forEach((track) => track.stop());
        if (!alive.current) return;
        setRecording(false);
        drop(voice);
        setVoice(local(new Blob(parts, { type })));
      };
      recorder.start();
      setRecording(true);
    } catch (e) {
      stream?.getTracks().forEach((track) => track.stop());
      report(message(e));
    }
  }
  async function render(cover: boolean) {
    const controller = new AbortController();
    abort.current = controller;
    setBusy(0);
    setResult(undefined);
    try {
      const file = await makeFilm(
        { title, shots, voice, name: name || "看房顾问", qr: url ? qrImage(url) : undefined },
        cover,
        controller.signal,
        setBusy
      );
      if (!controller.signal.aborted) setResult({ url: local(file), type: file.type.split("/")[1] });
    } catch (e) {
      if (!controller.signal.aborted) report(message(e));
    } finally {
      setBusy(undefined);
    }
  }
  return (
    <section className={card}>
      <h3>
        实拍剪辑 <small>9∶16 · {total} 秒</small>
      </h3>
      <p>{shot}</p>
      <small>素材只在本机使用。竖屏居中取景，原声静音，短镜头会停留在最后一帧。请确认拥有素材的使用权。</small>
      <fieldset disabled={held}>
        <label className="rs-file">
          ＋ 添加照片或视频
          <input
            type="file"
            multiple
            accept="image/*,video/*"
            onChange={(e) => {
              add(e.target.files);
              e.target.value = "";
            }}
          />
        </label>
        {shots.map((s, i) => (
          <div className="rs-shot" key={s.url}>
            {s.video ? (
              <video playsInline controls muted src={s.url} />
            ) : (
              <img alt={"镜头 " + (i + 1)} src={s.url} />
            )}
            <div>
              <label>
                镜头 {i + 1} · 字幕
                <Textarea
                  rows={2}
                  value={s.caption}
                  maxLength={84}
                  onChange={(e) => patch(i, { caption: e.target.value })}
                />
              </label>
              <div className="rs-row">
                {s.video && (
                  <label>
                    起点 / 秒
                    <Input
                      type="number"
                      min={0}
                      max={3600}
                      value={s.start}
                      onChange={(e) => patch(i, { start: Math.min(3600, Math.max(0, Number(e.target.value))) })}
                    />
                  </label>
                )}
                <label>
                  时长
                  <select value={s.seconds} onChange={(e) => patch(i, { seconds: Number(e.target.value) })}>
                    {Array.from({ length: 15 }, (_, i) => (
                      <option key={i} value={i + 1}>
                        {i + 1} 秒
                      </option>
                    ))}
                  </select>
                </label>
                {i > 0 && (
                  <Button
                    onClick={() => {
                      const list = [...shots];
                      [list[i - 1], list[i]] = [list[i], list[i - 1]];
                      setShots(list);
                    }}
                  >
                    前移
                  </Button>
                )}
                <Button
                  onClick={() => {
                    drop(s.url);
                    setShots(shots.filter((item) => item !== s));
                  }}
                >
                  移除
                </Button>
              </div>
            </div>
          </div>
        ))}
        {shots.length > 0 && (
          <Button
            onClick={() => setShots(shots.map((s, i) => ({ ...s, caption: captions[i]?.slice(0, 84) || "" })))}
          >
            按口播分行重填字幕
          </Button>
        )}
      </fieldset>
      <div className="rs-row">
        <Button disabled={busy != null} onClick={() => void record()}>
          {recording ? "结束录音" : "录制配音"}
        </Button>
        <label className="rs-file">
          选择音频
          <input
            disabled={held}
            type="file"
            accept="audio/*"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) {
                drop(voice);
                setVoice(local(file));
              }
              e.target.value = "";
            }}
          />
        </label>
        {voice && (
          <Button
            disabled={held}
            onClick={() => {
              drop(voice);
              setVoice(undefined);
            }}
          >
            移除配音
          </Button>
        )}
      </div>
      {voice && <audio controls src={voice} />}
      <small>
        {url ? "已附本条作品二维码。" : "先发布到店铺可附上选房二维码。"}
        {voice ? "配音按成片时长截取。" : "没有配音时导出静音视频。"}导出期间请保持页面在前台。
      </small>
      <div className="rs-row">
        <Button disabled={held || !shots.length} onClick={() => void render(true)}>
          制作封面
        </Button>
        <Button variant="primary" disabled={held || !shots.length} onClick={() => void render(false)}>
          合成视频
        </Button>
        {busy != null && <Button onClick={() => abort.current?.abort()}>取消导出 · {busy}%</Button>}
      </div>
      {result && (
        <div className="rs-result">
          {result.type === "png" ? (
            <img src={result.url} alt="成品封面" />
          ) : (
            <video playsInline controls src={result.url} />
          )}
          <a download={"看房手记." + result.type} href={result.url}>
            下载{result.type === "png" ? "封面" : "成片"} · {result.type.toUpperCase()}
          </a>
        </div>
      )}
    </section>
  );
}
