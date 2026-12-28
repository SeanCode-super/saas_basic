import { useMemo, useState } from "react";
import qrcode from "qrcode-generator";
import type { StudioUI } from "./studio-ui";
import { copy } from "./studio";

export function qrImage(url: string) {
  const qr = qrcode(0, "M");
  qr.addData(url);
  qr.make();
  return qr.createDataURL(6, 24);
}

export function ShareTools({
  Button,
  url,
  text,
  card
}: {
  Button: StudioUI["Button"];
  url: string;
  text?: string;
  card?: { name: string; topic: string };
}) {
  const [notice, setNotice] = useState("");
  const code = useMemo(() => qrImage(url), [url]);
  const send = async (value: string) => setNotice((await copy(value)) ? "已复制" : "");
  return (
    <div className="rs-share">
      <a href={code} download="选房入口.gif">
        <img alt="选房二维码，点击下载" src={code} />
      </a>
      <div>
        <div className="rs-row">
          <Button size="xs" type="button" variant="primary" onClick={() => void send(url)}>
            复制链接
          </Button>
          {text && (
            <Button size="xs" type="button" onClick={() => void send(text + "\n" + url)}>
              复制配文和链接
            </Button>
          )}
          {card && (
            <Button
              size="xs"
              type="button"
              onClick={() => void poster(url, card.name, card.topic).catch(() => setNotice("海报制作失败，请重试"))}
            >
              下载海报
            </Button>
          )}
          <a href={url} target="_blank" rel="noreferrer">
            打开页面 ↗
          </a>
          {navigator.share && (
            <Button size="xs" type="button" onClick={() => void navigator.share({ url }).catch(() => {})}>
              系统分享
            </Button>
          )}
        </div>
        <small role="status">{notice || "点击二维码保存图片"}</small>
      </div>
    </div>
  );
}

// Keep volatile inventory and prices behind the live link. The printed card can remain in use.
async function poster(url: string, name: string, topic: string) {
  const canvas = document.createElement("canvas");
  canvas.width = 900;
  canvas.height = 1200;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error();
  const img = new Image();
  img.src = qrImage(url);
  await img.decode();
  ctx.fillStyle = "#132544";
  ctx.fillRect(0, 0, 900, 1200);
  ctx.fillStyle = "#bfdbfe";
  ctx.font = "600 30px sans-serif";
  ctx.fillText("看 房 手 记     /     " + topic, 70, 104);
  ctx.strokeStyle = "#578ad8";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(70, 151);
  ctx.lineTo(830, 151);
  ctx.stroke();
  ctx.fillStyle = "white";
  ctx.font = "bold 80px sans-serif";
  const title =
    topic === "朝向与采光"
      ? ["客厅亮，", "书桌旁也亮吗？"]
      : topic === "户型动线"
        ? ["从玄关到餐桌，", "要绕几步？"]
        : ["同一份预算，", "怎么选更合适？"];
  title.forEach((line, i) => ctx.fillText(line, 68, 290 + i * 115));
  ctx.fillStyle = "#dbeafe";
  ctx.font = "34px sans-serif";
  ctx.fillText("先看房源，按自己的需要筛选。", 70, 508);
  ctx.strokeStyle = "#93c5fd";
  ctx.lineWidth = 4;
  ctx.strokeRect(72, 590, 360, 180);
  ctx.strokeRect(432, 590, 210, 180);
  ctx.strokeRect(642, 590, 188, 180);
  ctx.beginPath();
  ctx.moveTo(248, 590);
  ctx.lineTo(248, 708);
  ctx.lineTo(312, 708);
  ctx.moveTo(740, 770);
  ctx.lineTo(740, 720);
  ctx.arc(740, 720, 50, Math.PI / 2, Math.PI);
  ctx.stroke();
  ctx.fillStyle = "#f8fafc";
  ctx.fillRect(0, 840, 900, 360);
  ctx.fillStyle = "#0f172a";
  ctx.font = "bold 45px sans-serif";
  ctx.fillText("扫码看最新房源", 70, 957);
  ctx.font = "30px sans-serif";
  ctx.fillText("置业顾问   " + name, 70, 1037, 480);
  ctx.fillStyle = "#475569";
  ctx.font = "24px sans-serif";
  ctx.fillText("房态与参考总价请以打开时为准", 70, 1117);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, 570, 884, 272, 272);
  const a = document.createElement("a");
  a.href = canvas.toDataURL("image/png");
  a.download = "看房手记-" + topic + ".png";
  a.click();
}
