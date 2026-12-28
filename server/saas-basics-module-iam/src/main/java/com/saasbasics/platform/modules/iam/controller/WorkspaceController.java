package com.saasbasics.platform.modules.iam.controller;

import com.saasbasics.platform.common.api.ApiResponse;
import com.saasbasics.platform.common.auth.RequirePermission;
import com.saasbasics.platform.modules.iam.dto.AuthLoginResponse;
import com.saasbasics.platform.modules.iam.dto.WorkspaceDtos.*;
import com.saasbasics.platform.modules.iam.service.WorkspaceService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api")
public class WorkspaceController {
    private final WorkspaceService service;
    public WorkspaceController(WorkspaceService service) { this.service=service; }

    @GetMapping("/auth/workspaces")
    public ApiResponse<Home> home() { return ApiResponse.success(service.home()); }

    @PostMapping("/auth/workspaces/switch")
    public ApiResponse<AuthLoginResponse> change(@Valid @RequestBody Switch request,HttpServletRequest http) {
        return ApiResponse.success(service.switchTo(request,http.getRemoteAddr(),http.getHeader("User-Agent")));
    }

    @PostMapping("/workspaces/activations")
    @RequirePermission("tenant:write")
    public ApiResponse<ActivationCode> issue(@Valid @RequestBody Issue request) {
        return ApiResponse.success(service.issue(request));
    }

    @PostMapping("/workspaces/provision")
    @RequirePermission("tenant:write")
    public ApiResponse<ProvisionReceipt> provision(@Valid @RequestBody Provision request) {
        return ApiResponse.success(service.provision(request));
    }

    @PostMapping("/public/workspaces/activate")
    public ApiResponse<LoginHint> activate(@Valid @RequestBody Activate request) {
        return ApiResponse.success(service.activate(request));
    }

    @PostMapping("/workspaces")
    public ApiResponse<Space> create(@Valid @RequestBody Open request) {
        return ApiResponse.success(service.open(request));
    }

    @PostMapping("/workspaces/upgrade-to-team")
    public ApiResponse<AuthLoginResponse> upgradeToTeam(
            @Valid @RequestBody UpgradeToTeam request,
            HttpServletRequest http) {
        return ApiResponse.success(service.upgradeToTeam(request, http.getRemoteAddr(), http.getHeader("User-Agent")));
    }

    @GetMapping("/workspaces/team")
    public ApiResponse<Team> team() { return ApiResponse.success(service.team()); }

    @PostMapping("/workspaces/invites")
    public ApiResponse<Invitation> invite(@Valid @RequestBody SendInvite request) {
        return ApiResponse.success(service.send(request));
    }

    @PostMapping("/invites/{inviteId}/accept")
    public ApiResponse<Space> accept(@PathVariable String inviteId,@Valid @RequestBody Accept request) {
        return ApiResponse.success(service.accept(inviteId,request));
    }

    @PostMapping("/workspaces/invites/{inviteId}/cancel")
    public ApiResponse<Boolean> cancel(@PathVariable String inviteId) {
        return ApiResponse.success(service.cancel(inviteId));
    }

    @PostMapping("/workspaces/members/{memberId}/revoke")
    public ApiResponse<Boolean> revoke(@PathVariable String memberId) {
        return ApiResponse.success(service.revoke(memberId));
    }
}
