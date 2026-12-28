export type Shot = { url: string; video: boolean; caption: string; start: number; seconds: number };
export type Film = { name: string; title: string; shots: Shot[]; voice?: string; qr?: string };
type Frame = HTMLImageElement | HTMLVideoElement;

function load(media: HTMLMediaElement | HTMLImageElement, url: string) {
  return new Promise<void>((resolve, reject) => {
    const event = media instanceof HTMLImageElement ? "load" : "loadeddata";
    const fail = () => {
      clearTimeout(timer);
      reject(new Error("无法读取素材，请换用 JPG、PNG、MP4 或常见音频格式"));
    };
    const timer = setTimeout(fail, 15000);
    media.addEventListener(
      event,
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true }
    );
    media.addEventListener("error", fail, { once: true });
    media.src = url;
  });
}

async function source(s: Shot) {
  const el = s.video ? document.createElement("video") : new Image();
  if (el instanceof HTMLVideoElement) {
    el.playsInline = true;
    el.muted = true;
    el.preload = "auto";
  }
  await load(el, s.url);
  if (el instanceof HTMLVideoElement && s.start > 0) {
    if (s.start >= el.duration) throw new Error("镜头起点超过了原视频时长");
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("视频定位超时，请调整起点")), 6000);
      el.onseeked = () => {
        clearTimeout(timer);
        resolve();
      };
      el.currentTime = s.start;
    });
  }
  return el;
}

function lines(ctx: CanvasRenderingContext2D, text: string, width: number) {
  let row = "";
  const out: string[] = [];
  for (const ch of text) {
    if (ch === "\n" || ctx.measureText(row + ch).width > width) {
      if (row) out.push(row);
      row = "";
    }
    if (ch !== "\n") row += ch;
  }
  if (row) out.push(row);
  return out;
}

function draw(
  ctx: CanvasRenderingContext2D,
  media: Frame,
  info: Film,
  index: number,
  qr?: HTMLImageElement,
  cover = false
) {
  const w = media instanceof HTMLVideoElement ? media.videoWidth : media.naturalWidth;
  const h = media instanceof HTMLVideoElement ? media.videoHeight : media.naturalHeight;
  const scale = Math.max(720 / w, 1280 / h);
  ctx.fillStyle = "#132544";
  ctx.fillRect(0, 0, 720, 1280);
  ctx.drawImage(media, (720 - w * scale) / 2, (1280 - h * scale) / 2, w * scale, h * scale);
  const shade = ctx.createLinearGradient(0, 0, 0, 1280);
  shade.addColorStop(0, "#0b1220a8");
  shade.addColorStop(0.36, "#0b122000");
  shade.addColorStop(0.64, "#0b122040");
  shade.addColorStop(1, "#0b1220ec");
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, 720, 1280);
  ctx.fillStyle = "#bfdbfe";
  ctx.font = "600 26px sans-serif";
  ctx.fillText(info.name + "   /   看房手记", 46, 104, 620);
  ctx.font = cover ? "bold 64px sans-serif" : "bold 46px sans-serif";
  ctx.fillStyle = "white";
  lines(ctx, info.title, 628)
    .slice(0, 4)
    .forEach((line, i) => ctx.fillText(line, 44, 202 + i * (cover ? 82 : 62)));
  if (!cover) {
    ctx.font = "600 35px sans-serif";
    const rows = lines(ctx, info.shots[index].caption, 610).slice(0, 6);
    rows.forEach((line, i) => {
      const y = 970 - (rows.length - 1 - i) * 56;
      ctx.fillStyle = "#0b1220bc";
      ctx.fillRect(43, y - 40, ctx.measureText(line).width + 24, 54);
      ctx.fillStyle = "white";
      ctx.fillText(line, 55, y);
    });
  }
  if (qr) {
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(qr, 46, 1020, 164, 164);
    ctx.fillStyle = "white";
    ctx.font = "600 26px sans-serif";
    ctx.fillText("扫码查看房源与最新总价", 236, 1108);
  }
}

export function recordType(audio = false) {
  const formats = audio
    ? ["audio/mp4", "audio/webm;codecs=opus", "audio/webm"]
    : ["video/mp4;codecs=avc1.42E01F,mp4a.40.2", "video/mp4", "video/webm;codecs=vp8,opus", "video/webm"];
  return typeof MediaRecorder === "undefined" ? undefined : formats.find((f) => MediaRecorder.isTypeSupported(f));
}

export async function makeFilm(info: Film, cover: boolean, signal: AbortSignal, progress: (n: number) => void) {
  const canvas = document.createElement("canvas");
  canvas.width = 720;
  canvas.height = 1280;
  const ctx = canvas.getContext("2d");
  if (!ctx || !info.shots.length) throw new Error("请先添加实拍镜头");
  const qr = info.qr ? new Image() : undefined;
  if (qr && info.qr) await load(qr, info.qr);
  const frames: Frame[] = [];
  let stream: MediaStream | undefined, audio: AudioContext | undefined, recorder: MediaRecorder | undefined;
  try {
    if (!cover && info.voice) {
      audio = new AudioContext({ sampleRate: 48000, latencyHint: "playback" });
      await audio.resume();
    }
    for (const shot of cover ? info.shots.slice(0, 1) : info.shots) {
      signal.throwIfAborted();
      frames.push(await source(shot));
    }
    draw(ctx, frames[0], info, 0, qr, cover);
    if (cover)
      return await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("封面生成失败"))), "image/png")
      );
    const type = recordType();
    if (!type || !canvas.captureStream) throw new Error("当前浏览器不支持合成视频，请在电脑浏览器中导出。");
    stream = canvas.captureStream(25);
    let track: AudioBufferSourceNode | undefined;
    if (audio && info.voice) {
      track = audio.createBufferSource();
      track.buffer = await audio.decodeAudioData(await (await fetch(info.voice)).arrayBuffer());
      const dest = audio.createMediaStreamDestination();
      track.connect(dest);
      stream.addTrack(dest.stream.getAudioTracks()[0]);
    }
    signal.throwIfAborted();
    recorder = new MediaRecorder(stream, {
      mimeType: type,
      videoBitsPerSecond: 3700000,
      audioBitsPerSecond: 128000
    });
    const chunks: Blob[] = [];
    const done = new Promise<void>((resolve) => {
      recorder!.onstop = () => resolve();
    });
    recorder.ondataavailable = (e) => {
      if (e.data.size) chunks.push(e.data);
    };
    recorder.start();
    track?.start();
    const total = info.shots.reduce((s, item) => s + item.seconds, 0);
    let elapsed = 0;
    for (const [i, frame] of frames.entries()) {
      if (frame instanceof HTMLVideoElement) await frame.play();
      const start = performance.now(),
        seconds = info.shots[i].seconds;
      do {
        signal.throwIfAborted();
        if (document.hidden) throw new Error("导出时请保持页面在前台，请重新导出");
        if (recorder.state === "inactive") throw new Error("录制中断，请重试");
        draw(ctx, frame, info, i, qr);
        progress(Math.min(99, Math.floor(((elapsed + (performance.now() - start) / 1000) / total) * 100)));
        await new Promise((resolve) => setTimeout(resolve, 38));
      } while (performance.now() - start < seconds * 1000);
      if (frame instanceof HTMLVideoElement) frame.pause();
      elapsed += seconds;
    }
    recorder.stop();
    await done;
    if (!chunks.length) throw new Error("未生成视频，请更换浏览器重试");
    return new Blob(chunks, { type: type.split(";")[0] });
  } finally {
    if (recorder && recorder.state !== "inactive") recorder.stop();
    stream?.getTracks().forEach((track) => track.stop());
    await audio?.close();
    for (const f of frames)
      if (f instanceof HTMLVideoElement) {
        f.pause();
        f.removeAttribute("src");
        f.load();
      }
  }
}
