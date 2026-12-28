package com.saasbasics.platform.modules.iam.service;

import static com.saasbasics.platform.modules.iam.service.WorkspaceAccess.*;

import com.saasbasics.platform.common.auth.*;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.common.tenant.TenantAccessContextHolder;
import com.saasbasics.platform.config.DeploymentProperties;
import com.saasbasics.platform.modules.iam.dto.AuthLoginResponse;
import com.saasbasics.platform.modules.iam.dto.WorkspaceDtos.*;
import com.saasbasics.platform.modules.iam.mapper.*;
import com.saasbasics.platform.modules.iam.mapper.WorkspaceMapper.*;
import com.saasbasics.platform.modules.tenant.mapper.WorkspaceBootstrapMapper;
import com.saasbasics.platform.modules.tenant.service.WorkspaceProvisioner;
import com.saasbasics.platform.security.vault.CredentialVaultService;
import java.security.SecureRandom;
import java.time.*;
import java.util.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(isolation = Isolation.READ_COMMITTED)
public class WorkspaceService {
    private final org.springframework.beans.factory.ObjectProvider<WorkspaceDepartureGuard> departure;
    private final WorkspaceMapper rows;
    private final WorkspaceAccess access;
    private final WorkspaceProvisioner provisioner;
    private final WorkspaceBootstrapMapper quotas;
    private final AuthService auth;
    private final PasswordPolicyMapper policies;
    private final PasswordSecurityService passwords;
    private final CredentialVaultService vault;
    private final SecureRandom random=new SecureRandom();
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private DeploymentProperties deploymentProperties;

    private void requireSaasMode() {
        if (deploymentProperties != null && deploymentProperties.isPrivateMode()) {
            throw new BizException("PRIVATE_MODE_UNSUPPORTED", "当前为企业私有化部署版本，不支持 SaaS 邀请码开户或多空间自助创建");
        }
    }

    public WorkspaceService(WorkspaceMapper rows,WorkspaceAccess access,WorkspaceProvisioner provisioner,
            WorkspaceBootstrapMapper quotas,AuthService auth,PasswordPolicyMapper policies,
            PasswordSecurityService passwords, CredentialVaultService vault,
            org.springframework.beans.factory.ObjectProvider<WorkspaceDepartureGuard> departure) {
        this.departure=departure;
        this.rows=rows;
        this.access=access;
        this.provisioner=provisioner;
        this.quotas=quotas;
        this.auth=auth;
        this.policies=policies;
        this.passwords=passwords;
        this.vault=vault;
    }

    private String id() { return UUID.randomUUID().toString(); }
    private String secret() {
        byte[] b=new byte[32];
        random.nextBytes(b);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(b);
    }
    private String login() { return "w"+id().replace("-","").substring(0,24); }
    private static String clean(String v) {
        String name=v.strip();
        if (name.length()<2 || name.length()>40 || name.codePoints().anyMatch(Character::isISOControl))
            throw new BizException("WORKSPACE_NAME","请填写 2 至 40 个字符的空间名");
        return name;
    }
    private static BizException conflict() {
        return new BizException("WORKSPACE_CONFLICT","原请求、成员或空间状态已变化，请刷新后重试");
    }
    private static boolean operator(AuthPrincipal actor) {
        return actor.isPlatformTenant() || "PLATFORM".equalsIgnoreCase(actor.userType());
    }
    private boolean canIssue(AuthPrincipal actor) {
        return actor.tenantId()==1 && "PLATFORM".equalsIgnoreCase(actor.userType())
                && (actor.isSuperAdmin() || actor.permissions()!=null && actor.permissions().contains("tenant:write"));
    }
    private static String instant(LocalDateTime time) { return time.atZone(ZoneId.systemDefault()).toInstant().toString(); }
    private static String title(Area area,Member member) {
        return switch(area.kind()) {
            case "PERSONAL" -> "独立顾问";
            case "TEAM" -> member.accountCode().equals(area.founder())?"团队负责人":"团队顾问";
            case "GROUP" -> "集团成员";
            default -> "公司成员";
        };
    }
    private static boolean owner(Proof proof) {
        return "TEAM".equals(proof.area().kind()) && proof.member().accountCode().equals(proof.area().founder())
                && WorkspaceProvisioner.LEADER.equals(proof.member().roleCode());
    }
    private Space view(Proof proof,boolean current) {
        var a=proof.area();
        return new Space(a.publicId(),a.tenant(),a.code(),a.name(),a.kind(),title(a,proof.member()),
                proof.version(),current,owner(proof),a.seats(),managed(a)?rows.occupied(a.tenant()):0,a.gift(),proof.until(),
                a.expired()?"READ_ONLY":a.trialEndsAt()!=null && a.trialEndsAt().equals(a.expiresAt())?"TRIAL":"ACTIVE",
                a.expiresAt(),managed(a) && proof.member().accountCode().equals(a.founder()));
    }

    private Proof verified(AuthPrincipal actor) {
        require(!operator(actor));
        auth.requireWorkspaceLogin(actor);
        return access.verify(actor);
    }

    public Home home() {
        var actor=AuthContext.requirePrincipal();
        LocalDateTime now=LocalDateTime.now();
        if (operator(actor)) {
            if (deploymentProperties != null && deploymentProperties.isPrivateMode()) {
                var enterprise=new Space("private-"+actor.tenantId(),actor.tenantId(),actor.tenantCode(),
                        "企业工作台","COMPANY","企业管理员",
                        digest("private/"+actor.sessionId()),true,false,0,0,0,null,"ACTIVE",null,false);
                return new Home("",false,false,false,List.of(enterprise),List.of(),instant(now),instant(now));
            }
            var platform=new Space("platform",actor.tenantId(),actor.tenantCode(),"平台空间","PLATFORM",
                    "平台运营",digest("platform/"+actor.sessionId()),true,false,0,0,0,null,"ACTIVE",null,false);
            return new Home("",false,true,canIssue(actor),List.of(platform),List.of(),instant(now),instant(now));
        }
        // Legacy sessions without a live position or verifiable sign-in may
        // keep their existing tenant, never gain switching or offline rights.
        var existing=rows.area(actor.tenantId());
        if (!managed(existing)) {
            boolean trusted=auth.workspaceLoginVerified(actor);
            var job=rows.job(actor.tenantId(),actor.userId());
            if (!trusted || job==null || job.employeeId()==null || job.employeeId()==0
                    || job.positionId()==null || job.positionId()==0 || rows.roles(actor.tenantId(),actor.userId()).isEmpty()) {
                String kind=existing==null?"COMPANY":existing.kind();
                var restricted=new Space(existing==null?"legacy-"+actor.tenantId():existing.publicId(),actor.tenantId(),
                        actor.tenantCode(),existing==null?actor.tenantCode():existing.name(),kind,"当前账号",
                        digest("current-only/"+actor.sessionId()),true,false,0,0,0,null,"ACTIVE",null,false);
                return new Home("",false,false,false,List.of(restricted),List.of(),instant(now),instant(now));
            }
        }
        auth.requireWorkspaceLogin(actor);
        // An older user can establish only their own currently authenticated login.
        // Serialize on the existing tenant for first-use races on multiple devices.
        if (rows.current(actor.tenantId(),actor.userId())==null) {
            String type=rows.lockExisting(actor.tenantId());
            require(type!=null && !"PLATFORM".equals(type));
            var area=rows.area(actor.tenantId());
            require(!managed(area));
            if (area==null) rows.addArea(id(),actor.tenantId(),"GROUP".equals(type)?"GROUP":"COMPANY",null,null,0,0);
            if (rows.current(actor.tenantId(),actor.userId())==null) {
                var account=id();
                rows.addMember(id(),account,actor.tenantId(),actor.userId(),"EXISTING",true);
                rows.event(actor.tenantId(),actor.userId(),"VERIFIED_LOGIN",account);
            }
        }
        var current=access.verifySession(actor);
        var account=current.member().accountCode();
        var list=new ArrayList<Space>();
        list.add(view(current,true));
        for (var m:rows.memberships(account)) {
            if (actor.tenantId()==m.tenant()) continue;
            try { list.add(view(access.sessionProof(m,rows.area(m.tenant())),false)); }
            catch (BizException e) { if (!"WORKSPACE_REVOKED".equals(e.getCode())) throw e; }
        }
        LocalDateTime deadline=now.plusHours(8);
        if (actor.expireAt()!=null && actor.expireAt().isBefore(deadline)) deadline=actor.expireAt();
        // Apply the DB's remaining duration to our session clock. The purchase clock
        // and the JVM need not share the same timezone or wall-clock offset.
        if (current.until()!=null) {
            var remaining=java.time.Duration.between(current.area().databaseNow(),current.until());
            var limit=now.plus(remaining);
            if (limit.isBefore(deadline)) deadline=limit;
        }
        boolean expired=current.area().expired();
        return new Home(account,!expired,false,false,List.copyOf(list),expired?List.of():rows.incoming(account),
                instant(now),instant(expired?now:deadline));
    }

    public AuthLoginResponse switchTo(Switch req,String ip,String agent) {
        var actor=AuthContext.requirePrincipal();
        require(!operator(actor));
        auth.requireWorkspaceLogin(actor);
        var source=access.verifySession(actor);
        var account=source.member().accountCode();
        var allowed=rows.owned(account,req.workspacePublicId());
        require(allowed!=null && allowed.tenant()!=actor.tenantId());
        var area=rows.lockArea(allowed.tenant());
        require(available(area) && area.publicId().equals(req.workspacePublicId()));
        var member=rows.target(area.tenant(),account);
        require(member!=null);
        try (var target=TenantAccessContextHolder.openTenant(area.tenant(),area.code(),member.user())) {
            require(rows.lockUser(area.tenant(),member.user())!=null);
            require(req.version().equals(access.sessionProof(member,area).version()));
            var result=auth.issueWorkspaceSession(area.tenant(),member.user(),req.totpCode(),ip,agent,actor.sessionId());
            require(req.version().equals(access.sessionProof(member,area).version()));
            // Taking away the source during the exchange must not mint a new session.
            require(source.version().equals(access.verifySession(actor).version()));
            rows.event(area.tenant(),member.user(),"SWITCH_IN",String.valueOf(result.currentUser().sessionId()));
            return result;
        }
    }

    public ActivationCode issue(Issue req) {
        requireSaasMode();
        var actor=AuthContext.requirePrincipal();
        require(canIssue(actor));
        auth.requireWorkspaceLogin(actor);
        require(rows.lockUser(actor.tenantId(),actor.userId())!=null);
        var old=rows.issued(actor.userId(),req.requestId());
        if (old!=null) {
            if (old.codeEnc()==null || !old.kind().equals(req.kind()) || !old.expiresAt().isAfter(LocalDateTime.now())) throw conflict();
            return new ActivationCode(vault.decrypt(old.codeEnc()),old.expiresAt());
        }
        String code=secret();
        var until=LocalDateTime.now().withNano(0).plusHours(48);
        rows.issue(digest(code),vault.encrypt(code),req.kind(),actor.userId(),req.requestId(),until);
        rows.event(actor.tenantId(),actor.userId(),"ISSUE_"+req.kind(),req.requestId());
        return new ActivationCode(code,until);
    }

    public ProvisionReceipt provision(Provision req) {
        requireSaasMode();
        var actor=AuthContext.requirePrincipal();
        require(canIssue(actor));
        auth.requireWorkspaceLogin(actor);
        require(rows.lockUser(actor.tenantId(),actor.userId())!=null);
        if (rows.byRequest(req.requestId())!=null) {
            throw new BizException("WORKSPACE_DUPLICATE_REQUEST","该开通请求已处理，请刷新空间台账查看");
        }
        String name=clean(req.name());
        String username=req.username().strip();
        String displayName=(req.nickname()!=null && !req.nickname().isBlank()) ? clean(req.nickname()) : name;
        var basePolicy=policies.selectActivePolicy(actor.tenantId());
        int minLen=Math.max(12, basePolicy!=null && basePolicy.getMinLength()!=null ? basePolicy.getMinLength() : 12);
        int maxLen=basePolicy!=null && basePolicy.getMaxLength()!=null ? basePolicy.getMaxLength() : 20;
        int targetMax=Math.max(minLen, Math.min(maxLen, 16));
        String tempPassword=passwords.generateInitialPassword(
                new InitialPasswordIssuer.Rules(minLen,targetMax,true,true,true,true));
        String account=id();
        var opened=create(account,req.kind(),name,req.requestId(),username,displayName,
                passwords.hash(tempPassword),true,true);
        try (var scope=TenantAccessContextHolder.openTenant(opened.tenantId(),opened.tenantCode(),opened.userId())) {
            var policy=policies.selectActivePolicy(opened.tenantId());
            require(policy!=null);
            passwords.validate(tempPassword,policy);
        }
        rows.event(actor.tenantId(),actor.userId(),"PROVISION_"+req.kind(),opened.tenantCode());
        boolean team="TEAM".equals(req.kind());
        return new ProvisionReceipt(
                opened.tenantId(),
                opened.tenantCode(),
                name,
                req.kind(),
                team ? "房产团队版" : "房产个人版",
                team ? 5 : 1,
                team ? 5000 : 2000,
                username,
                tempPassword);
    }

    public LoginHint activate(Activate req) {
        requireSaasMode();
        var code=rows.lockCode(digest(req.code().strip()));
        if (code==null || !code.kind().equals(req.kind()) || !code.expiresAt().isAfter(LocalDateTime.now()))
            throw new BizException("WORKSPACE_CODE","邀请码无效、已过期或空间类型不匹配");
        String name=clean(req.name());
        if (code.tenant()!=null) {
            if (!req.requestId().equals(code.usedRequest())) throw conflict();
            var a=rows.area(code.tenant());
            require(active(a));
            try (var scope=TenantAccessContextHolder.openTenant(a.tenant(),a.code(),null)) {
                var primary=rows.anchor(a.founder());
                if (!a.name().equals(name) || primary==null || !req.username().equals(rows.username(a.tenant(),primary.user())))
                    throw conflict();
                return new LoginHint(a.code(),req.username());
            }
        }
        String raw=req.password();
        if (raw.length()<12 || raw.length()>64 || !raw.matches(".*[A-Z].*") || !raw.matches(".*[a-z].*")
                || !raw.matches(".*[0-9].*") || !raw.matches(".*[^A-Za-z0-9\\s].*"))
            throw new BizException("WORKSPACE_PASSWORD","请使用 12 至 64 位密码，需含大小写字母、数字和特殊字符");
        String account=id();
        var opened=create(account,req.kind(),name,req.requestId(),req.username(),req.username(),passwords.hash(raw),true);
        try (var scope=TenantAccessContextHolder.openTenant(opened.tenantId(),opened.tenantCode(),opened.userId())) {
            var policy=policies.selectActivePolicy(opened.tenantId());
            require(policy!=null);
            passwords.validate(raw,policy);
        }
        if (rows.consume(code.codeHash(),req.requestId(),opened.tenantId())!=1) throw conflict();
        return new LoginHint(opened.tenantCode(),req.username());
    }

    public Space open(Open req) {
        requireSaasMode();
        var origin=verified(AuthContext.requirePrincipal());
        String account=origin.member().accountCode();
        require(rows.lockAccount(account)!=null);
        var name=clean(req.name());
        var existing=rows.founded(account,req.kind(),req.requestId());
        if (!existing.isEmpty()) {
            var found=existing.getFirst();
            if (existing.size()!=1 || !req.requestId().equals(found.requestId()) || !name.equals(found.name())
                    || !req.kind().equals(found.kind())) throw new BizException("WORKSPACE_EXISTS","已开通过此类空间，请在工作区中查看");
            return view(access.proof(rows.target(found.tenant(),account),found),found.tenant()==origin.area().tenant());
        }
        var opened=create(account,req.kind(),name,req.requestId(),login(),origin.job().name(),passwords.hash(secret()),false);
        return view(access.proof(rows.current(opened.tenantId(),opened.userId()),rows.area(opened.tenantId())),false);
    }

    public AuthLoginResponse upgradeToTeam(UpgradeToTeam req, String ip, String agent) {
        requireSaasMode();
        var actor = AuthContext.requirePrincipal();
        var origin = verified(actor);
        String account = origin.member().accountCode();
        require(rows.lockAccount(account) != null);
        var area = rows.lockArea(actor.tenantId());
        if (area == null || !"PERSONAL".equals(area.kind()) || !account.equals(area.founder()) || !active(area)) {
            throw new BizException("WORKSPACE_UPGRADE_UNAVAILABLE", "仅有效状态的个人空间创始人支持原地升级为团队空间");
        }
        boolean alreadyOwnsTeam = rows.founded(account, "TEAM", req.requestId()).stream()
                .anyMatch(existing -> "TEAM".equals(existing.kind()));
        if (alreadyOwnsTeam) {
            throw new BizException("WORKSPACE_TEAM_EXISTS", "您名下已拥有团队空间，无需将个人空间重复升级为团队空间");
        }
        String teamName = (req.teamName() != null && !req.teamName().isBlank()) ? clean(req.teamName()) : area.name();
        if (rows.upgradeAreaToTeam(area.tenant()) != 1) {
            throw conflict();
        }
        if (rows.promoteFounderMember(area.tenant(), account, WorkspaceProvisioner.LEADER) != 1) {
            throw conflict();
        }
        try (var target = TenantAccessContextHolder.openTenant(area.tenant(), area.code(), actor.userId())) {
            require(rows.lockUser(area.tenant(), actor.userId()) != null);
            provisioner.upgradePersonalToTeam(area.tenant(), area.code(), actor.userId(), teamName);
            rows.event(area.tenant(), actor.userId(), "UPGRADE_TO_TEAM", req.requestId());
            return auth.issueWorkspaceSession(area.tenant(), actor.userId(), req.totpCode(), ip, agent, actor.sessionId());
        }
    }

    private WorkspaceProvisioner.Opened create(String account,String kind,String name,String request,
                                               String username,String nickname,String hash,boolean primary) {
        return create(account,kind,name,request,username,nickname,hash,primary,false);
    }

    private WorkspaceProvisioner.Opened create(String account,String kind,String name,String request,
                                               String username,String nickname,String hash,boolean primary,
                                               boolean needResetPassword) {
        boolean team="TEAM".equals(kind);
        require(team||"PERSONAL".equals(kind));
        var o=provisioner.create(name,team,username,nickname==null?name:nickname,hash,needResetPassword);
        rows.addArea(id(),o.tenantId(),kind,account,request,team?5:1,team?5000:2000);
        rows.addMember(id(),account,o.tenantId(),o.userId(),team?WorkspaceProvisioner.LEADER:WorkspaceProvisioner.ADVISOR,primary);
        count(o.tenantId());
        access.proof(rows.current(o.tenantId(),o.userId()),rows.area(o.tenantId()));
        rows.event(o.tenantId(),o.userId(),"OPEN_"+kind,request);
        return o;
    }

    private void count(long tenant) {
        if (quotas.seatUsage(tenant,rows.occupied(tenant))!=1) throw conflict();
    }

    private Proof leader(boolean addingMember) {
        var actor=AuthContext.requirePrincipal();
        require(!operator(actor));
        auth.requireWorkspaceLogin(actor);
        var p=access.verifySession(actor);
        require(owner(p));
        var a=rows.lockArea(actor.tenantId());
        if (addingMember) require(active(a));
        var locked=access.sessionProof(rows.target(actor.tenantId(),p.member().accountCode()),a);
        require(owner(locked) && locked.version().equals(p.version()));
        return locked;
    }

    public Team team() {
        var p=leader(false);
        var a=p.area();
        var members=new ArrayList<Person>();
        for (var m:rows.members(a.tenant())) {
            var job=rows.job(a.tenant(),m.user());
            members.add(new Person(m.memberId(),job==null?"岗位已停用":job.name(),title(a,m),m.accountCode().equals(a.founder())));
        }
        return new Team(members,rows.outgoing(a.tenant()));
    }

    private Invitation inviteView(Offer o,Area a) {
        return new Invitation(o.inviteId(),a.name(),o.expiresAt(),o.target().substring(o.target().length()-8));
    }

    public Invitation send(SendInvite req) {
        var p=leader(true);
        long tenant=p.area().tenant(), actor=p.member().user();
        String account=req.accountCode().strip();
        var old=rows.sent(tenant,actor,req.requestId());
        if (old!=null) {
            if (!account.equals(old.target()) || !"PENDING".equals(old.status()) || !old.expiresAt().isAfter(LocalDateTime.now()))
                throw conflict();
            return inviteView(old,p.area());
        }
        var recipient=rows.anchor(account);
        if (recipient==null) throw new BizException("WORKSPACE_RECIPIENT","请核对对方在我的工作区显示的身份号");
        access.proof(recipient,rows.area(recipient.tenant()));
        var member=rows.target(tenant,account);
        if (member!=null && "ACTIVE".equals(member.status())) throw new BizException("WORKSPACE_JOINED","对方已在团队内");
        var pending=rows.pending(tenant,account);
        if (pending!=null) return inviteView(pending,p.area());
        String id=id();
        rows.offer(id,tenant,actor,account,req.requestId(),LocalDateTime.now().plusHours(48));
        rows.event(tenant,actor,"INVITE",id);
        return inviteView(rows.sent(tenant,actor,req.requestId()),p.area());
    }

    public Space accept(String id,Accept req) {
        var user=verified(AuthContext.requirePrincipal());
        var account=user.member().accountCode();
        var found=rows.received(id,account);
        if (found==null) throw conflict();
        var area=rows.lockArea(found.tenant());
        require(active(area) && "TEAM".equals(area.kind()));
        var offer=rows.lockOffer(id,area.tenant());
        if (offer==null || !account.equals(offer.target())) throw conflict();
        var prev=rows.target(area.tenant(),account);
        if ("ACCEPTED".equals(offer.status())) {
            if (prev==null || !"ACTIVE".equals(prev.status()) || !req.requestId().equals(offer.acceptedRequest()))
                throw conflict();
            return view(access.proof(prev,area),user.area().tenant()==area.tenant());
        }
        if (!"PENDING".equals(offer.status()) || !offer.expiresAt().isAfter(LocalDateTime.now()))
            throw new BizException("WORKSPACE_INVITE_EXPIRED","邀请已过期或撤销");
        var issuer=rows.current(area.tenant(),offer.actorId());
        require(owner(access.proof(issuer,area)));
        if (rows.occupied(area.tenant())>=area.seats()) throw new BizException("WORKSPACE_FULL","团队席位已满，请负责人处理后重试");
        if (prev!=null && "ACTIVE".equals(prev.status())) throw conflict();
        // Seat, credentialless local user, membership and receipt commit together.
        try (var scope=TenantAccessContextHolder.openTenant(area.tenant(),area.code(),null)) {
            long local=provisioner.add(area.tenant(),login(),user.job().name(),passwords.hash(secret()),WorkspaceProvisioner.ADVISOR);
            if (prev==null) rows.addMember(id(),account,area.tenant(),local,WorkspaceProvisioner.ADVISOR,false);
            else if (rows.rejoin(prev.memberId(),id(),area.tenant(),local)!=1) throw conflict();
            if (rows.finish(id,area.tenant(),"ACCEPTED",req.requestId())!=1) throw conflict();
            count(area.tenant());
            rows.event(area.tenant(),local,"ACCEPT",id);
            return view(access.proof(rows.current(area.tenant(),local),area),false);
        }
    }

    public boolean cancel(String id) {
        var p=leader(false);
        var o=rows.lockOffer(id,p.area().tenant());
        if (o==null) throw conflict();
        if ("CANCELLED".equals(o.status())) return true;
        if (rows.finish(id,p.area().tenant(),"CANCELLED",null)!=1) throw conflict();
        rows.event(p.area().tenant(),p.member().user(),"CANCEL",id);
        return true;
    }

    public boolean revoke(String id) {
        var p=leader(false);
        long tenant=p.area().tenant();
        var m=rows.byId(tenant,id);
        if (m==null || m.primaryLogin() || p.member().memberId().equals(id)) throw conflict();
        if ("REVOKED".equals(m.status())) return true;
        var job=rows.job(tenant,m.user());
        var guard=departure.getIfAvailable();
        if (guard==null) throw new BizException("HANDOVER_UNAVAILABLE","客户交接服务暂不可用，请稍后重试");
        guard.handOver(tenant,m.user(),p.member().user());
        if (rows.revoke(tenant,id)!=1 || rows.retire(tenant,m.user())!=1) throw conflict();
        if (job!=null && job.employeeId()!=null) rows.retireEmployee(tenant,job.employeeId());
        rows.signOut(tenant,m.user());
        count(tenant);
        rows.event(tenant,p.member().user(),"REVOKE",id);
        return true;
    }
}
