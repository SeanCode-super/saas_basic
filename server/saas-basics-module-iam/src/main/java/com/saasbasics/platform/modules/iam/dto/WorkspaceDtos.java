package com.saasbasics.platform.modules.iam.dto;

import jakarta.validation.constraints.*;
import java.time.LocalDateTime;
import java.util.List;

public final class WorkspaceDtos {
    private WorkspaceDtos() {}
    public static final String KEY = "[a-zA-Z0-9_-]{16,64}";
    public record Home(String accountCode, boolean canOpen, boolean operator, boolean canIssue,
                       List<Space> workspaces, List<Invitation> invitations, String serverTime, String offlineUntil) {}
    public record Space(String workspacePublicId,long tenantId,String tenantCode,String tenantName,String kind,
                        String role,String version,boolean current,boolean canInvite,int seats,int occupied,
                        int monthlyGiftFen,LocalDateTime expiresAt,String serviceStatus,
                        LocalDateTime serviceUntil,boolean canRenew) {}
    public record Team(List<Person> members,List<Invitation> invitations) {}
    public record Person(String memberId,String name,String role,boolean owner) {}
    public record Invitation(String inviteId,String teamName,LocalDateTime expiresAt,String recipientHint) {}
    public record ActivationCode(String code,LocalDateTime expiresAt) {}
    public record LoginHint(String tenantCode,String username) {}
    public record Open(@NotBlank @Pattern(regexp="PERSONAL|TEAM") String kind,
                       @NotBlank @Size(min=2,max=40) String name,
                       @NotBlank @Pattern(regexp=KEY) String requestId) {}
    public record UpgradeToTeam(@Size(max=40) String teamName,
                                @NotBlank @Pattern(regexp=KEY) String requestId,
                                @Size(max=64) String totpCode) {
        public UpgradeToTeam(String teamName, String requestId) {
            this(teamName, requestId, null);
        }
    }
    public record Issue(@NotBlank @Pattern(regexp="PERSONAL|TEAM") String kind,
                        @NotBlank @Pattern(regexp=KEY) String requestId) {}
    public static final String USERNAME_PATTERN = "(?:1[3-9]\\d{9}|[a-zA-Z][a-zA-Z0-9_.-]{3,31})";
    public record Activate(@NotBlank @Size(max=128) String code,
                           @NotBlank @Pattern(regexp="PERSONAL|TEAM") String kind,
                           @NotBlank @Size(min=2,max=40) String name,
                           @NotBlank @Pattern(regexp=USERNAME_PATTERN, message="登录账号须为 11 位手机号，或英文字母开头的 4–32 位字母/数字/下划线") String username,
                           @NotBlank @Size(min=12,max=64) String password,
                           @NotBlank @Pattern(regexp=KEY) String requestId) {
        @Override public String toString(){ return "Workspace activation [redacted]"; }
    }
    public record Provision(@NotBlank @Pattern(regexp="PERSONAL|TEAM") String kind,
                            @NotBlank @Size(min=2,max=40) String name,
                            @NotBlank @Pattern(regexp=USERNAME_PATTERN, message="登录账号须为 11 位手机号，或英文字母开头的 4–32 位字母/数字/下划线") String username,
                            @Size(max=40) String nickname,
                            @NotBlank @Pattern(regexp=KEY) String requestId) {}
    public record ProvisionReceipt(long id, String tenantCode, String tenantName, String workspaceKind,
                                   String packageName, int seats, int monthlyGiftFen,
                                   String username, String temporaryPassword) {
        @Override public String toString() {
            return "WorkspaceProvisionReceipt[tenantCode=" + tenantCode + ", username=" + username + "]";
        }
    }
    public record SendInvite(@NotBlank @Size(max=40) String accountCode,
                             @NotBlank @Pattern(regexp=KEY) String requestId) {}
    public record Accept(@NotBlank @Pattern(regexp=KEY) String requestId) {}
    public record Switch(@NotBlank @Size(max=48) String workspacePublicId,
                         @NotBlank @Size(max=128) String version,@Size(max=64) String totpCode) {}
}
