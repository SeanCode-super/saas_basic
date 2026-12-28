package com.saasbasics.platform.modules.iam.service;

import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.common.tenant.TenantAccessContextHolder;
import com.saasbasics.platform.modules.iam.entity.AuthSessionEntity;
import com.saasbasics.platform.modules.iam.mapper.*;
import com.saasbasics.platform.modules.iam.mapper.WorkspaceMapper.*;
import com.saasbasics.platform.modules.tenant.service.WorkspaceProvisioner;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.LocalDateTime;
import java.util.*;
import org.springframework.stereotype.Service;

@Service
public class WorkspaceAccess implements com.saasbasics.platform.common.auth.OfflineWorkspaceGuard,
        com.saasbasics.platform.common.auth.WorkspacePublisherGuard {
    private final WorkspaceMapper rows;
    private final RoleApiMapper permissions;
    private final UserRoleMapper pages;

    public WorkspaceAccess(WorkspaceMapper rows,RoleApiMapper permissions,UserRoleMapper pages) {
        this.rows=rows;
        this.permissions=permissions;
        this.pages=pages;
    }

    record Proof(Area area,Member member,Job job,String version,LocalDateTime until,LocalDateTime identityUntil) {}

    static String digest(String value) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                    .digest(value.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException error) { throw new IllegalStateException(error); }
    }

    static void require(boolean valid) {
        if (!valid) throw new BizException("WORKSPACE_REVOKED","空间、任职或授权已变化，请重新验证身份");
    }

    static boolean managed(Area area) {
        return area!=null && Set.of("PERSONAL","TEAM").contains(area.kind());
    }

    static boolean available(Area area) {
        return area!=null && area.tenant()!=1 && !"platform".equalsIgnoreCase(area.code())
                && Set.of("ACTIVE","ENABLED","TRIAL").contains(area.status())
                && (!area.expired() || managed(area));
    }

    static boolean active(Area area) {
        return available(area) && !area.expired();
    }

    // A client-provided tenant/phone is never used as evidence of membership.
    Proof proof(Member member,Area area) {
        require(active(area));
        return sessionProof(member,area);
    }

    // An expired subscription permits only an authenticated, online read-only session.
    // It must never turn a disabled account, revoked job or expired application back on.
    Proof sessionProof(Member member,Area area) {
        require(available(area) && member!=null && "ACTIVE".equals(member.status()) && member.tenant()==area.tenant());
        try (var scope=TenantAccessContextHolder.openTenant(area.tenant(),area.code(),member.user())) {
            long tenant=area.tenant(), user=member.user();
            var job=rows.job(tenant,user);
            require(job!=null && !"PLATFORM".equalsIgnoreCase(job.userType()));
            require(job.employeeId()!=null && job.employeeId()>0 && job.positionId()!=null && job.positionId()>0);
            var roles=rows.roles(tenant,user);
            require(!roles.isEmpty());
            if (managed(area)) {
                require(roles.size()==1 && member.roleCode().equals(roles.getFirst().code())
                        && member.roleCode().equals(job.positionCode()) && job.employeeId()!=null
                        && job.deptId()!=null && (area.expired()?rows.installedForSession(tenant):rows.installed(tenant))==1);
                require(!WorkspaceProvisioner.LEADER.equals(member.roleCode())
                        || ("TEAM".equals(area.kind()) && member.accountCode().equals(area.founder())));
            }
            var now=LocalDateTime.now();
            var granted=new TreeSet<>(permissions.selectPermissionCodesByUserId(tenant,user,now));
            var menu=pages.selectWorkspaceRolePages(tenant,user,"real_estate",now);
            if (managed(area)) require(granted.contains("biz_real_estate:query") && !menu.isEmpty());
            LocalDateTime until=managed(area)?null:area.expiresAt();
            for (var role:roles) if (role.expiresAt()!=null && (until==null||until.isAfter(role.expiresAt()))) until=role.expiresAt();
            // Derived seats have no independent login. Recheck the primary account on
            // every proof, including outstanding invitations and anonymous card access.
            String sourceVersion="-";
            if (!member.primaryLogin()) {
                var primary=rows.anchor(member.accountCode());
                require(primary!=null && primary.primaryLogin());
                var source=sessionProof(primary,rows.area(primary.tenant()));
                sourceVersion=source.version();
                // Seat entitlement belongs to the target. An expired personal trial does not
                // cancel an independently paid team seat. Employment still expires normally.
                if (source.identityUntil()!=null && (until==null || source.identityUntil().isBefore(until)))
                    until=source.identityUntil();
            }
            var identityUntil=until;
            if (area.expiresAt()!=null && (until==null || area.expiresAt().isBefore(until))) until=area.expiresAt();
            // Avoid session timestamps and mutable display preferences in the offline key.
            var version=digest(List.of(area.publicId(),area.revision(),area.tenantVersion(),area.kind(),
                    member.memberId(),member.revision(),job,roles,granted,menu,sourceVersion,Objects.toString(until,"-")).toString());
            return new Proof(area,member,job,version,until,identityUntil);
        }
    }

    Proof verify(AuthPrincipal actor) {
        var proof=verifySession(actor);
        require(active(proof.area()));
        return proof;
    }

    Proof verifySession(AuthPrincipal actor) {
        var member=rows.current(actor.tenantId(),actor.userId());
        var proof=sessionProof(member, rows.area(actor.tenantId()));
        verifyVersion(actor.sessionId(),proof);
        return proof;
    }

    void issued(AuthSessionEntity session, Long source) {
        if (Long.valueOf(1).equals(session.getTenantId())) return;
        var area=rows.area(session.getTenantId());
        if (!managed(area) && source==null) return;
        var member=rows.current(session.getTenantId(),session.getUserId());
        Proof proof=sessionProof(member,area);
        require(member.primaryLogin() || source!=null);
        rows.bindSession(session.getId(),member.tenant(),member.user(),proof.version(),source);
    }

    boolean validate(AuthSessionEntity session) {
        if (Long.valueOf(1).equals(session.getTenantId())) return false;
        var area=rows.area(session.getTenantId());
        if (!managed(area) && !"WORKSPACE".equals(session.getLoginType())) return false;
        var member=rows.current(session.getTenantId(),session.getUserId());
        var proof=sessionProof(member,area);
        verifyVersion(session.getId(),proof);
        return area.expired();
    }

    private void verifyVersion(Long session,Proof proof) {
        var version=rows.sessionVersion(session,proof.member().tenant(),proof.member().user());
        if (managed(proof.area()) || version!=null) require(proof.version().equals(version));
    }

    @Override
    public boolean activePublisher(long tenant,long user,boolean requireShare) {
        try (var scope=TenantAccessContextHolder.openTenant(tenant,"public-workspace",user)) {
            if (rows.installed(tenant)!=1) return false;
            if (requireShare) {
                var granted=permissions.selectPermissionCodesByUserId(tenant,user,LocalDateTime.now());
                if (!granted.contains("*") && !granted.contains("*:*:*")
                        && !(granted.contains("biz_real_estate:query")
                        && (granted.contains("biz_real_estate:share") || granted.contains("biz_real_estate:trade")))) return false;
            }
            var area=rows.area(tenant);
            if (!managed(area)) {
                // Legacy users can have employee_id=0. If set, the entire
                // employee, department and position chain must still be active.
                return (area==null || active(area)) && rows.job(tenant,user)!=null
                        && !rows.roles(tenant,user).isEmpty();
            }
            var member=rows.current(tenant,user);
            proof(member,area);
            return true;
        } catch (BizException e) {
            if (!"WORKSPACE_REVOKED".equals(e.getCode())) throw e;
            return false;
        }
    }

    @Override
    public void requireOffline(AuthPrincipal actor,String publicId,String version) {
        var proof=verify(actor);
        require(proof.area().publicId().equals(publicId) && proof.version().equals(version));
    }
}
