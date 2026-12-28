import { useRef, useState, type FormEvent } from "react";
import { UserPlus } from "lucide-react";
import { toast } from "sonner";
import { createRequestId, extractApiErrorMessage } from "@saas-basics/core-sdk";
import {
  issueWorkspaceActivation,
  provisionWorkspace,
  type PilotKind,
  type ProvisionWorkspaceReceipt,
  type WorkspaceActivation
} from "@saas-basics/core-sdk/api/auth";
import { formatDateTime } from "@saas-basics/shared-domain";
import { Button, InlineAlert, Input, ModalDialog } from "@saas-basics/ui";
import { CopyValue, KindPicker, kindName } from "@/components/workspaces/WorkspaceForms";

const USERNAME_PATTERN = /^(?:1[3-9]\d{9}|[a-zA-Z][a-zA-Z0-9_.-]{3,31})$/;

export interface ProvisionWorkspaceModalProps {
  open: boolean;
  defaultKind?: PilotKind;
  onClose: () => void;
  onProvisioned: (receipt: ProvisionWorkspaceReceipt) => void;
}

type FieldErrors = Partial<Record<"name" | "username" | "nickname", string>>;

export function ProvisionWorkspaceModal({
  open,
  defaultKind = "PERSONAL",
  onClose,
  onProvisioned
}: ProvisionWorkspaceModalProps) {
  const [mode, setMode] = useState<"direct" | "invite">("direct");
  const [kind, setKind] = useState<PilotKind>(defaultKind);
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [nickname, setNickname] = useState("");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [submitError, setSubmitError] = useState("");
  const [pending, setPending] = useState(false);
  const [activation, setActivation] = useState<WorkspaceActivation | null>(null);
  const requestIdRef = useRef("");

  const resetState = () => {
    setMode("direct");
    setKind(defaultKind);
    setName("");
    setUsername("");
    setNickname("");
    setFieldErrors({});
    setSubmitError("");
    setActivation(null);
    requestIdRef.current = "";
  };

  const handleClose = () => {
    if (pending) return;
    resetState();
    onClose();
  };

  const handleDirectSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending) return;

    const cleanName = name.trim();
    const cleanUsername = username.trim();
    const cleanNickname = nickname.trim();
    const nextErrors: FieldErrors = {};

    if (cleanName.length < 2 || cleanName.length > 40) {
      nextErrors.name = "空间名称请填写 2–40 个字符。";
    }
    if (!USERNAME_PATTERN.test(cleanUsername)) {
      nextErrors.username = "请填写 11 位手机号，或英文字母开头的 4–32 位账号。";
    }
    if (cleanNickname && (cleanNickname.length < 2 || cleanNickname.length > 40)) {
      nextErrors.nickname = "显示姓名如填写，需为 2–40 个字符。";
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      setSubmitError("");
      return;
    }

    setPending(true);
    setFieldErrors({});
    setSubmitError("");
    try {
      requestIdRef.current ||= createRequestId();
      const receipt = await provisionWorkspace({
        kind,
        name: cleanName,
        username: cleanUsername,
        nickname: cleanNickname || undefined,
        requestId: requestIdRef.current
      });
      resetState();
      onProvisioned(receipt);
    } catch (err) {
      setSubmitError(extractApiErrorMessage(err, "开通工作空间失败"));
    } finally {
      setPending(false);
    }
  };

  const handleIssueInvite = async () => {
    if (pending) return;
    setPending(true);
    setSubmitError("");
    try {
      const issued = await issueWorkspaceActivation({
        kind,
        requestId: createRequestId()
      });
      setActivation(issued);
      toast.success(`已生成${kindName[kind]}邀请码`);
    } catch (err) {
      setSubmitError(extractApiErrorMessage(err, "生成邀请码失败"));
    } finally {
      setPending(false);
    }
  };

  return (
    <ModalDialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) handleClose();
      }}
      title={
        <span className="inline-flex items-center gap-2">
          <UserPlus className="h-4 w-4 text-brand" />
          开通个人 / 团队空间
        </span>
      }
      description="个人版与团队版均作为独立隔离空间开通，自动装配房产业务模块、岗位权限与 14 天试用权益，不混入平台内部组织架构。"
      maxWidth="520px"
    >
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-surface-subtle p-1 text-xs">
          <button
            type="button"
            disabled={pending}
            onClick={() => {
              setMode("direct");
              setSubmitError("");
            }}
            className={
              mode === "direct"
                ? "cursor-pointer rounded-md bg-surface px-3 py-1.5 font-semibold text-fg shadow-xs"
                : "cursor-pointer rounded-md px-3 py-1.5 font-medium text-fg-secondary hover:text-fg"
            }
          >
            后台直接开通账号
          </button>
          <button
            type="button"
            disabled={pending}
            onClick={() => {
              setMode("invite");
              setSubmitError("");
            }}
            className={
              mode === "invite"
                ? "cursor-pointer rounded-md bg-surface px-3 py-1.5 font-semibold text-fg shadow-xs"
                : "cursor-pointer rounded-md px-3 py-1.5 font-medium text-fg-secondary hover:text-fg"
            }
          >
            生成邀请码自助开通
          </button>
        </div>

        {mode === "direct" ? (
          <form noValidate onSubmit={(e) => void handleDirectSubmit(e)}>
            <fieldset disabled={pending} className="grid gap-3">
              <KindPicker
                kind={kind}
                onChange={(nextKind) => {
                  setKind(nextKind);
                  requestIdRef.current = "";
                }}
              />

              <label className="grid gap-1 text-xs text-fg-secondary">
                <span>
                  空间名称 <span className="text-danger">*</span>
                </span>
                <Input
                  value={name}
                  aria-invalid={Boolean(fieldErrors.name)}
                  placeholder={kind === "TEAM" ? "如：朝阳核心渠道一部" : "如：张顾问个人工作室"}
                  maxLength={40}
                  onChange={(e) => {
                    setName(e.target.value);
                    requestIdRef.current = "";
                    if (fieldErrors.name) setFieldErrors((p) => ({ ...p, name: undefined }));
                  }}
                />
                {fieldErrors.name && (
                  <span className="text-xs text-danger" role="alert">
                    {fieldErrors.name}
                  </span>
                )}
              </label>

              <label className="grid gap-1 text-xs text-fg-secondary">
                <span>
                  客户登录账号（推荐填手机号） <span className="text-danger">*</span>
                </span>
                <Input
                  value={username}
                  aria-invalid={Boolean(fieldErrors.username)}
                  placeholder="11 位手机号，或英文字母开头的 4–32 位账号"
                  maxLength={32}
                  autoComplete="off"
                  onChange={(e) => {
                    setUsername(e.target.value);
                    requestIdRef.current = "";
                    if (fieldErrors.username) setFieldErrors((p) => ({ ...p, username: undefined }));
                  }}
                />
                {fieldErrors.username && (
                  <span className="text-xs text-danger" role="alert">
                    {fieldErrors.username}
                  </span>
                )}
              </label>

              <label className="grid gap-1 text-xs text-fg-secondary">
                <span>顾问 / 负责人姓名（选填）</span>
                <Input
                  value={nickname}
                  aria-invalid={Boolean(fieldErrors.nickname)}
                  placeholder="不填则默认使用空间名称"
                  maxLength={40}
                  onChange={(e) => {
                    setNickname(e.target.value);
                    requestIdRef.current = "";
                    if (fieldErrors.nickname) setFieldErrors((p) => ({ ...p, nickname: undefined }));
                  }}
                />
                {fieldErrors.nickname && (
                  <span className="text-xs text-danger" role="alert">
                    {fieldErrors.nickname}
                  </span>
                )}
              </label>

              <InlineAlert tone="info" title="安全初始化说明">
                开通后将自动生成高强度一次性初始密码，提交后弹窗展示一次；建议客户首次登录后及时修改密码。
              </InlineAlert>

              {submitError && (
                <InlineAlert tone="danger" title="开通失败">
                  {submitError}
                </InlineAlert>
              )}

              <div className="mt-1 flex items-center justify-end gap-2">
                <Button type="button" variant="outline" onClick={handleClose} disabled={pending}>
                  取消
                </Button>
                <Button type="submit" variant="primary" loading={pending}>
                  立即开通并生成凭据
                </Button>
              </div>
            </fieldset>
          </form>
        ) : (
          <div className="grid gap-3">
            {activation ? (
              <>
                <CopyValue label={`${kindName[kind]}邀请码`} value={activation.code} />
                <p className="text-xs text-fg-secondary">
                  请将邀请码发给客户，在 {formatDateTime(activation.expiresAt, false)} 前从登录页「用邀请码开通工作区」自行设置账号密码。关闭后不再显示。
                </p>
                <div className="flex items-center justify-end gap-2">
                  <Button type="button" variant="outline" onClick={() => setActivation(null)}>
                    继续发码
                  </Button>
                  <Button type="button" variant="primary" onClick={handleClose}>
                    完成
                  </Button>
                </div>
              </>
            ) : (
              <>
                <KindPicker kind={kind} onChange={setKind} />
                <p className="text-xs text-fg-secondary">
                  适合需要客户自己填写信息并自设密码的场景；邀请码 48 小时内单次有效。
                </p>
                {submitError && (
                  <InlineAlert tone="danger" title="发码失败">
                    {submitError}
                  </InlineAlert>
                )}
                <div className="flex items-center justify-end gap-2">
                  <Button type="button" variant="outline" onClick={handleClose} disabled={pending}>
                    取消
                  </Button>
                  <Button
                    type="button"
                    variant="primary"
                    loading={pending}
                    onClick={() => void handleIssueInvite()}
                  >
                    生成邀请码
                  </Button>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </ModalDialog>
  );
}
