// Audio stays on the device until preview and explicit approval. No browser speech service.
export function canCapture(): boolean {
  return Boolean(globalThis.isSecureContext && typeof globalThis.navigator?.mediaDevices?.getUserMedia === "function"
    && typeof MediaRecorder !== "undefined" && typeof AudioContext !== "undefined"
    && typeof OfflineAudioContext !== "undefined");
}

export type Capture = { finish: () => void; cancel: () => void };

export async function capture(onClip: (data: Blob) => void, onError: () => void): Promise<Capture> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1 }, video: false });
  const release = () => stream.getTracks().forEach(track => track.stop());
  try {
    const recorder = new MediaRecorder(stream);
    const pieces: Blob[] = [];
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    function finish() {
      clearTimeout(timer);
      if (recorder.state !== "inactive") recorder.stop();
      release();
    }
    function cancel() {
      cancelled = true;
      finish();
      pieces.length = 0;
    }
    recorder.ondataavailable = e => { if (!cancelled && e.data.size) pieces.push(e.data); };
    recorder.onstop = () => {
      clearTimeout(timer);
      release();
      if (cancelled) return;
      const blob = new Blob(pieces, { type: recorder.mimeType });
      if (!blob.size || blob.size > 20 * 1024 * 1024) onError();
      else onClip(blob);
    };
    recorder.onerror = () => { cancel(); onError(); };
    recorder.start();
    timer = setTimeout(finish, 120000);
    return { finish, cancel };
  } catch (error) {
    release();
    throw error;
  }
}

// Only canonical 16 kHz mono PCM samples are uploaded. Strip all device-specific metadata.
export function encodeMemo(samples: Float32Array): string {
  const length = Math.min(samples.length, 120 * 16000);
  if (length < 16000) throw new Error("请至少录制一秒钟，或改用手记");
  const bytes = new Uint8Array(length * 2 + 44);
  const view = new DataView(bytes.buffer);
  const label = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  label(0, "RIFF"); label(8, "WAVEfmt "); label(36, "data");
  view.setUint32(4, bytes.length - 8, true);
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, 16000, true);
  view.setUint32(28, 32000, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  view.setUint32(40, bytes.length - 44, true);
  for (let i = 0; i < length; i++) {
    const sample = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(44 + i * 2, sample < 0 ? sample * 32768 : sample * 32767, true);
  }
  let data = "";
  for (let offset = 0; offset < bytes.length; offset += 16384) {
    data += String.fromCharCode(...bytes.subarray(offset, offset + 16384));
  }
  return btoa(data);
}

export async function toWav(clip: Blob): Promise<string> {
  const context = new AudioContext();
  try {
    const source = await context.decodeAudioData(await clip.arrayBuffer());
    if (!Number.isFinite(source.duration) || source.duration < 1) throw new Error("请至少录制一秒钟");
    const offline = new OfflineAudioContext(1, Math.round(Math.min(120,source.duration) * 16000), 16000);
    const player = offline.createBufferSource();
    player.buffer = source;
    player.connect(offline.destination);
    player.start();
    return encodeMemo((await offline.startRendering()).getChannelData(0));
  } finally {
    await context.close();
  }
}
