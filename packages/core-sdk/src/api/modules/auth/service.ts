import { sha256 } from "@noble/hashes/sha2.js";
import { http } from "../../../http";
import type { ApiResponse } from "../../../types/http";

const powTextEncoder = new TextEncoder();

function powBytesToHex(bytes: Uint8Array): string {
  let hex = "";
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, "0");
  }
  return hex;
}

export async function solveSmartCaptchaPow(salt: string, difficulty: number): Promise<string> {
  const prefix = "0".repeat(Math.max(1, difficulty));
  for (let i = 0; i < 400_000; i++) {
    if (i > 0 && i % 4096 === 0) {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    const nonce = i.toString(16);
    const hashHex = powBytesToHex(sha256(powTextEncoder.encode(`${salt}:${nonce}`)));
    if (hashHex.startsWith(prefix)) {
      return nonce;
    }
  }
  return "0";
}
import type {
  AuthCurrentUser,
  AuthLoginRequest,
  AuthLoginResponse,
  CaptchaChallenge,
  MfaSetupResponse,
  MfaStatusResponse,
  OnlineSession,
  PasswordResetConfirmPayload,
  PasswordResetSendCodePayload,
  PasswordResetSendCodeResponse,
  SmartCaptchaChallenge,
  TenantInviteAcceptPayload,
  TenantInviteResponse,
  AssignmentChoice,
  VerifyCaptchaPayload,
  VerifyCaptchaResponse
} from "./types";

export async function fetchAuthCaptcha(): Promise<CaptchaChallenge> {
  const response = await http.get<ApiResponse<CaptchaChallenge>>("/auth/captcha");
  return response.data.data;
}

export async function fetchSmartCaptchaChallenge(mode: "AUTO" | "SMART" | "SLIDER" = "AUTO"): Promise<SmartCaptchaChallenge> {
  const response = await http.get<ApiResponse<SmartCaptchaChallenge>>("/auth/captcha/challenge", {
    params: { mode }
  });
  return response.data.data;
}

export async function verifySmartCaptcha(payload: VerifyCaptchaPayload): Promise<VerifyCaptchaResponse> {
  const response = await http.post<ApiResponse<VerifyCaptchaResponse>>("/auth/captcha/verify", payload);
  return response.data.data;
}

export async function fetchMfaStatus(): Promise<MfaStatusResponse> {
  const response = await http.get<ApiResponse<MfaStatusResponse>>("/auth/mfa/status");
  return response.data.data;
}

export async function setupMfa(): Promise<MfaSetupResponse> {
  const response = await http.post<ApiResponse<MfaSetupResponse>>("/auth/mfa/setup");
  return response.data.data;
}

export async function enableMfa(totpCode: string): Promise<MfaStatusResponse> {
  const response = await http.post<ApiResponse<MfaStatusResponse>>("/auth/mfa/enable", { totpCode });
  return response.data.data;
}

export async function disableMfa(password: string, totpCode: string): Promise<MfaStatusResponse> {
  const response = await http.post<ApiResponse<MfaStatusResponse>>("/auth/mfa/disable", { password, totpCode });
  return response.data.data;
}

export async function loginByPassword(payload: AuthLoginRequest): Promise<AuthLoginResponse> {
  const response = await http.post<ApiResponse<AuthLoginResponse>>("/auth/login", payload);
  return response.data.data;
}

export async function fetchCurrentUser(): Promise<AuthCurrentUser> {
  const response = await http.get<ApiResponse<AuthCurrentUser>>("/auth/me");
  return response.data.data;
}

export async function logoutSession(): Promise<void> {
  await http.post<ApiResponse<null>>("/auth/logout");
}

export async function fetchOnlineSessions(): Promise<OnlineSession[]> {
  const response = await http.get<ApiResponse<OnlineSession[]>>("/auth/online-sessions");
  return response.data.data;
}

export async function kickoutOnlineSession(sessionNo: string): Promise<void> {
  await http.delete<ApiResponse<null>>(`/auth/online-sessions/${sessionNo}`);
}

export async function fetchSsoAuthorizeUrl(
  channel: string,
  redirectUri?: string,
  tenantCode?: string
): Promise<{ channel: string; authorizeUrl: string; state: string }> {
  const response = await http.get<ApiResponse<{ channel: string; authorizeUrl: string; state: string }>>("/auth/sso/authorize-url", {
    params: { channel, redirectUri, tenantCode }
  });
  return response.data.data;
}

export async function loginBySso(payload: { channel: string; authCode: string; state?: string; tenantCode?: string }): Promise<AuthLoginResponse> {
  const response = await http.post<ApiResponse<AuthLoginResponse>>("/auth/sso/callback", payload);
  return response.data.data;
}

export async function selectAuthContext(assignmentPublicId: string): Promise<AuthCurrentUser> {
  const response = await http.put<ApiResponse<AuthCurrentUser>>("/auth/context", { assignmentPublicId });
  return response.data.data;
}

export async function fetchAssignmentOptions(): Promise<AssignmentChoice[]> {
  const response = await http.get<ApiResponse<AssignmentChoice[]>>("/auth/context-options");
  return response.data.data ?? [];
}

export async function clearAuthContext(): Promise<AuthCurrentUser> {
  const response = await http.delete<ApiResponse<AuthCurrentUser>>("/auth/context");
  return response.data.data;
}

export async function sendPasswordResetCode(payload: PasswordResetSendCodePayload): Promise<PasswordResetSendCodeResponse> {
  const response = await http.post<ApiResponse<PasswordResetSendCodeResponse>>("/auth/password-reset/send-code", payload);
  return response.data.data;
}

export async function confirmPasswordReset(payload: PasswordResetConfirmPayload): Promise<void> {
  await http.post<ApiResponse<null>>("/auth/password-reset/confirm", payload);
}

export async function fetchTenantInvitePreview(token: string): Promise<TenantInviteResponse> {
  const response = await http.get<ApiResponse<TenantInviteResponse>>(`/auth/invites/${encodeURIComponent(token)}`);
  return response.data.data;
}

export async function acceptTenantInvite(token: string, payload: TenantInviteAcceptPayload): Promise<TenantInviteResponse> {
  const response = await http.post<ApiResponse<TenantInviteResponse>>(`/auth/invites/${encodeURIComponent(token)}/accept`, payload);
  return response.data.data;
}

