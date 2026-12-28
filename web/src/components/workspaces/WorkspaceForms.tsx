import { useRef, useState, type FormEvent } from "react";
import { Check, Copy, UserRound, UsersRound } from "lucide-react";
import { toast } from "sonner";
import { createRequestId, extractApiErrorMessage } from "@saas-basics/core-sdk";
import type { PortalEntry } from "@saas-basics/core-sdk/api/portal";
import {
  activateWorkspace,
  type PilotKind,
  type Workspace
} from "@saas-basics/core-sdk/api/auth";
import { Button, cn, Input, ModalDialog } from "@saas-basics/ui";

export const kindName = {
  PERSONAL: "个人空间", TEAM: "团队空间", COMPANY: "公司空间", GROUP: "集团空间", PLATFORM: "平台运营"
} satisfies Record<Workspace["kind"], string>;

export function useRequestIds() {
  const unresolved = useRef(new Map<string, string>());
  return async function request<T>(key: string, send: (id: string) => Promise<T>) {
    const id = unresolved.current.get(key) ?? createRequestId();
    unresolved.current.set(key, id);
    const result = await send(id);
    unresolved.current.delete(key);
    return result;
  };
}

export function workspaceError(reason: unknown) {
  const message = extractApiErrorMessage(reason);
  if (/network error|timeout|ECONN|failed to fetch/i.test(message)) {
    return "网络暂时不可用，请检查连接后重试。";
  }
  return message;
}

export function CopyValue({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex items-center justify-between gap-2 rounded-lg bg-surface-subtle px-3 py-2">
      <div className="min-w-0">
        <span className="text-xs text-fg-muted">{label}</span>
        <div className="select-all break-all font-mono text-sm text-fg">{value}</div>
      </div>
      <Button type="button" variant="ghost" size="xs" aria-label={`复制${label}`} onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setCopied(true);
        } catch {
          toast.warning("无法访问剪贴板，请选中文字手动复制");
        }
      }}>
        {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
        {copied ? "已复制" : "复制"}
      </Button>
    </div>
  );
}

export function KindPicker({ kind, onChange, options = ["PERSONAL", "TEAM"] }: {
  kind: PilotKind;
  onChange: (kind: PilotKind) => void;
  options?: PilotKind[];
}) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-xs font-medium text-fg-secondary">空间类型</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {options.map((type) => {
          const Icon = type === "PERSONAL" ? UserRound : UsersRound;
          return (
            <label key={type} className={cn("cursor-pointer rounded-lg border px-3 py-2.5 text-sm focus-within:ring-2 focus-within:ring-brand/30",
              kind === type ? "border-brand bg-brand-soft text-brand-text" : "border-line text-fg")}>
              <span className="flex items-center gap-1.5 font-medium">
                <input className="sr-only" type="radio" name="kind" value={type} checked={kind === type} onChange={() => onChange(type)} />
                <Icon className="size-4" /> {kindName[type]}
                {kind === type && <Check className="ml-auto size-3.5" />}
              </span>
              <span className="mt-1 block text-xs">{type === "PERSONAL" ? "1 席 · 首月赠 20 元 AI 额度" : "5 席 · 首月赠 50 元 AI 额度"}</span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

export function WorkspaceName({ kind, error }: { kind: PilotKind; error?: string }) {
  return (
    <label className="grid gap-1 text-xs text-fg-secondary">
      空间名称
      <Input required name="name" minLength={2} maxLength={40} aria-invalid={Boolean(error)}
        className={error ? "border-danger" : undefined}
        placeholder={kind === "TEAM" ? "填写团队名称，2–40 字" : "给个人空间起个名字，2–40 字"} />
      {error && <span className="text-xs text-danger" role="alert">{error}</span>}
    </label>
  );
}

type Receipt = { tenantCode: string; username: string };
type ActivateFieldErrors = Partial<Record<"code" | "name" | "username" | "password", string>>;
const USERNAME_PATTERN = /^(?:1[3-9]\d{9}|[a-zA-Z][a-zA-Z0-9_.-]{3,31})$/;

export function ActivateWorkspaceDialog({ onClose, onActivated, passwordPolicy }: {
  passwordPolicy?: PortalEntry["passwordPolicy"];
  onClose: () => void;
  onActivated: (receipt: Receipt) => void;
}) {
  const [kind, setKind] = useState<PilotKind>("PERSONAL");
  const [fieldErrors, setFieldErrors] = useState<ActivateFieldErrors>({});
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const requestId = useRef("");
  const minLength = Math.max(12, passwordPolicy?.minLength ?? 12);
  const maxLength = Math.min(64, passwordPolicy?.maxLength ?? 64);
  const passwordHint = `${minLength}–${maxLength} 位，包含大小写字母、数字和特殊字符`;
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget;
    const values = new FormData(form);
    const name = String(values.get("name") ?? "").trim();
    const username = String(values.get("username") ?? "").trim();
    const code = String(values.get("code") ?? "").trim();
    const password = String(values.get("password") ?? "");
    const nextErrors: ActivateFieldErrors = {};
    if (!code) nextErrors.code = "请填写运营人员提供的邀请码。";
    if (name.length < 2 || name.length > 40) nextErrors.name = "空间名称请填写 2–40 个字符。";
    if (!USERNAME_PATTERN.test(username)) {
      nextErrors.username = "登录账号请填写 11 位手机号，或以英文字母开头的 4–32 位字母、数字、下划线、点或短横线。";
    }
    if (password.length < minLength || password.length > maxLength || !/[a-z]/.test(password) || !/[A-Z]/.test(password) ||
      !/[0-9]/.test(password) || !/[^a-zA-Z0-9\s]/.test(password) || password.trim() !== password) {
      nextErrors.password = `密码须为 ${passwordHint}，首尾请勿留空格。`;
    }
    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      setError("");
      return;
    }
    setPending(true);
    setFieldErrors({});
    setError("");
    try {
      requestId.current ||= createRequestId();
      const receipt = await activateWorkspace({ code, kind, name, username, password, requestId: requestId.current });
      form.reset();
      onActivated(receipt);
    } catch (err) {
      setError(workspaceError(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <ModalDialog open onOpenChange={(open) => { if (!open && !pending) onClose(); }}
      title="用邀请码开通工作区" description="首次使用请按邀请码选择空间类型。已有账号可登录后直接开通。" maxWidth="480px">
      <form noValidate onSubmit={submit} onChange={(event) => {
        requestId.current = "";
        if (event.target instanceof HTMLInputElement && event.target.name in fieldErrors) {
          const fieldName = event.target.name as keyof ActivateFieldErrors;
          setFieldErrors((prev) => {
            const copy = { ...prev };
            delete copy[fieldName];
            return copy;
          });
        }
      }}>
        <fieldset disabled={pending} className="grid gap-3">
          <KindPicker kind={kind} onChange={setKind} />
          <label className="grid gap-1 text-xs text-fg-secondary">
            邀请码
            <Input name="code" required maxLength={128} aria-invalid={Boolean(fieldErrors.code)}
              className={fieldErrors.code ? "border-danger" : undefined}
              placeholder="输入运营人员提供的邀请码" autoComplete="off" />
            {fieldErrors.code && <span className="text-xs text-danger" role="alert">{fieldErrors.code}</span>}
          </label>
          <WorkspaceName kind={kind} error={fieldErrors.name} />
          <label className="grid gap-1 text-xs text-fg-secondary">
            登录账号
            <Input required name="username" minLength={4} maxLength={32} aria-invalid={Boolean(fieldErrors.username)}
              className={fieldErrors.username ? "border-danger" : undefined}
              placeholder="11 位手机号，或英文字母开头的 4–32 位账号" autoComplete="username" />
            {fieldErrors.username && <span className="text-xs text-danger" role="alert">{fieldErrors.username}</span>}
          </label>
          <label className="grid gap-1 text-xs text-fg-secondary">
            设置登录密码
            <Input required type="password" name="password" minLength={minLength} aria-invalid={Boolean(fieldErrors.password)}
              className={fieldErrors.password ? "border-danger" : undefined}
              placeholder={passwordHint} autoComplete="new-password" />
            {fieldErrors.password && <span className="text-xs text-danger" role="alert">{fieldErrors.password}</span>}
          </label>
          {error && <p className="text-xs text-danger" role="alert">{error}</p>}
          <Button variant="primary" type="submit" size="md" loading={pending}>开通并返回登录</Button>
        </fieldset>
      </form>
    </ModalDialog>
  );
}
