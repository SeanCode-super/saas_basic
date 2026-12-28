package com.saasbasics.platform.modules.real_estate.service;

import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.auth.WorkspacePublisherGuard;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.common.tenant.TenantAccessContext.BypassOperation;
import com.saasbasics.platform.common.tenant.TenantAccessContextHolder;
import com.saasbasics.platform.modules.ai.api.WorkspaceAiMeter;
import com.saasbasics.platform.modules.real_estate.mapper.ReManagementAiMapper;
import com.saasbasics.platform.modules.real_estate.mapper.ReUsageMapper;
import com.saasbasics.platform.modules.real_estate.mapper.ReUsageMapper.*;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.time.*;
import java.util.*;
import java.util.function.Supplier;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.*;

/** Trial entitlements and provider receipts have separate lifecycles.
 * Job amounts use sixths of a fen. No balance here represents deposited funds. */
@Service
public class RealEstateUsage implements WorkspaceAiMeter {
    @Autowired
    private com.saasbasics.platform.security.vault.CredentialVaultService vault;
    @Autowired
    private com.saasbasics.platform.modules.real_estate.mapper.RePublicStudioMapper currentGrants;
    private final ReUsageMapper rows;
    private final ReManagementAiMapper grants;
    private final WorkspacePublisherGuard active;
    private final TransactionTemplate independent;
    private final TransactionTemplate joined;
    private final Clock clock;
    private static final ZoneId BUSINESS_ZONE=ZoneId.of("Asia/Shanghai");
    private static final Set<String> RETRYABLE=Set.of("FAILED","EXPIRED");
    private static final int TTL_MINUTES=10;

    @Autowired
    public RealEstateUsage(ReUsageMapper rows, ReManagementAiMapper grants, WorkspacePublisherGuard active,
                           PlatformTransactionManager tx) {
        this(rows,grants,active,tx,Clock.systemUTC());
    }
    RealEstateUsage(ReUsageMapper rows,ReManagementAiMapper grants,WorkspacePublisherGuard active,
                    PlatformTransactionManager tx,Clock clock) {
        this.rows=rows;
        this.grants=grants;
        this.active=active;
        this.clock=clock.withZone(BUSINESS_ZONE);
        independent=new TransactionTemplate(tx);
        independent.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        independent.setIsolationLevel(TransactionDefinition.ISOLATION_READ_COMMITTED);
        joined=new TransactionTemplate(tx);
    }

    public record Balance(long allowance,long used,long pending,long remaining) {}
    public record Summary(String workspaceId,String period,String timezone,boolean teamView,int seats,
                          Balance text,Balance ocr,Balance memo,Balance giftTicks,List<History> recent) {}
    private static String id() {return UUID.randomUUID().toString();}
    public static String digest(String value) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                    .digest(value.getBytes(StandardCharsets.UTF_8)));
        } catch(NoSuchAlgorithmException impossible) {throw new IllegalStateException(impossible);}
    }
    private LocalDateTime now() {return LocalDateTime.now(clock);}
    private static void check(boolean ok,String code,String message) {
        if (!ok) throw new BizException(code,message);
    }
    private static void match(boolean ok) {
        check(ok,"USAGE_MISMATCH","任务、用量或凭据不匹配，请核对原记录");
    }
    private static void context(long tenant) {
        match(tenant>1 && TenantAccessContextHolder.requiredTenantId()==tenant);
    }
    private void permitted(long tenant,long actor) {
        context(tenant);
        check(active.activePublisher(tenant,actor) && grants.aiEnabled(tenant,actor),
                "USAGE_REVOKED","当前工作区或岗位已无 AI 使用权限");
    }
    private <T> T isolated(Supplier<T> work) {
        return independent.execute(tx->work.get());
    }
    boolean recapAllowed(AuthPrincipal actor) {
        long tenant=actor.tenantId(),user=actor.userId();
        context(tenant);
        return isolated(()->{
            if (actor.expireAt()==null || !actor.expireAt().isAfter(LocalDateTime.now())
                    || !active.activePublisher(tenant,user)) return false;
            var codes=currentGrants.advisorPermissions(tenant,user);
            return codes.contains("*") || codes.contains("*:*:*") || codes.containsAll(List.of(
                    "biz_real_estate:query","biz_real_estate:followup","biz_real_estate:ai"));
        });
    }

    @Override public boolean managed(long tenant) {
        if (tenant<=1) return false;
        context(tenant);
        return rows.space(tenant,false)!=null;
    }
    private static long charge(String scene,int units) {
        switch (scene) {
            case "TEXT","MEMO","OCR" -> {match(units==1); return 0;}
            case "DEEP" -> {match(units==1); return 180;}
            case "LONG" -> {match(units>=1 && units<=7200); return units;}
            default -> throw new BizException("USAGE_SCENE","任务类型未启用");
        }
    }
    private static Balance balance(Space space,List<Total> totals,String bucket) {
        long limit=switch(bucket) {
            case "TEXT" -> 300L*space.seats();
            case "MEMO","OCR" -> 30L*space.seats();
            case "GIFT" -> 6L*(space.giftFen()+("TEAM".equals(space.kind())?1000L*Math.max(0,space.seats()-5):0));
            default -> throw new IllegalArgumentException("Unknown bucket");
        };
        long used=0,held=0;
        for (var total:totals) {
            long amount="GIFT".equals(bucket)?total.ticks():bucket.equals(total.scene())?total.units():0;
            if ("SETTLED".equals(total.state())) used+=amount;
            else held+=amount;
        }
        return new Balance(limit,used,held,Math.max(0,limit-used-held));
    }

    public Summary summary(String requested) {
        var actor=AuthContext.requirePrincipal();
        long tenant=actor.tenantId(),user=actor.userId();
        RealEstateRoleAccess.require(actor,"ai");
        return isolated(()->{
            permitted(tenant,user);
            var space=rows.space(tenant,false);
            check(space!=null,"USAGE_PLAN","当前空间未启用共享试点套餐");
            YearMonth month=YearMonth.now(clock);
            String period=month.toString();
            if (requested!=null && !requested.isBlank()) {
                check(requested.equals(period) || requested.equals(month.minusMonths(1).toString()),
                        "USAGE_PERIOD","请选择本月或上月");
                period=requested;
            }
            boolean team="TEAM".equals(space.kind()) && RealEstateRoleAccess.has(actor,"team");
            if (!period.equals(month.toString())) {
                var prior=rows.allowance(tenant,space.workspace(),period);
                space=prior!=null?prior:new Space(space.workspace(),space.kind(),0,0);
            }
            var totals=rows.totals(tenant,space.workspace(),period);
            return new Summary(space.workspace(),period,BUSINESS_ZONE.getId(),team,space.seats(),
                    balance(space,totals,"TEXT"),balance(space,totals,"OCR"),balance(space,totals,"MEMO"),
                    balance(space,totals,"GIFT"),rows.history(tenant,space.workspace(),team?null:user,period));
        });
    }

    @Override public Ticket begin(AuthPrincipal actor,String scene,String requestId,int units,String input) {
        RealEstateRoleAccess.require(actor,"ai");
        var ticket=reserve(actor.tenantId(),actor.userId(),scene,requestId,units,input);
        dispatch(ticket);
        return ticket;
    }
    // A tenant row serializes only reservation decisions. No network I/O inside the lock.
    Ticket reserve(long tenant,long user,String scene,String requestId,int units,String input) {
        context(tenant);
        return isolated(()->{
            var space=rows.space(tenant,true);
            if (space==null) return new Ticket(tenant,user,null,null);
            permitted(tenant,user);
            match(requestId!=null && requestId.matches("[a-zA-Z0-9_.:-]{16,64}")
                    && input!=null && input.matches("[a-f0-9]{64}"));
            long ticks=charge(scene,units);
            var time=now();
            String key=digest(space.workspace()+"|"+user+"|"+requestId);
            Job previous=rows.byKey(tenant,space.workspace(),key);
            if (previous!=null) {
                match(previous.actor()==user && previous.scene().equals(scene) && previous.input().equals(input)
                        && previous.units()==units && previous.ticks()==ticks);
                check(RETRYABLE.contains(previous.state()),"USAGE_DUPLICATE",
                        "任务已受理，请查看原结果或用量明细，勿重复提交");
            }
            String period=previous!=null?previous.period():YearMonth.from(time).toString();
            var totals=rows.totals(tenant,space.workspace(),period);
            boolean current=period.equals(YearMonth.from(time).toString());
            var plan=current?space:rows.allowance(tenant,space.workspace(),period);
            match(plan!=null);
            var available=balance(plan,totals,ticks>0?"GIFT":scene);
            check(available.remaining()>=(ticks>0?ticks:units),"USAGE_LIMIT",
                    ticks>0?"本月 AI 赠额不足，未发起付费调用":"此类基础包次数已用完，可改为手工办理");
            var job=new Job(previous==null?id():previous.id(),space.workspace(),tenant,user,key,input,period,
                    scene,units,ticks,"RESERVED",id(),time,time.plusMinutes(TTL_MINUTES));
            if (current) rows.saveAllowance(tenant,space,period);
            if (previous==null) rows.create(job); else match(rows.retry(job)==1);
            rows.createAttempt(job);
            rows.log(new Entry(tenant,job.id(),job.attempt(),"RESERVED",user,null,time));
            return new Ticket(tenant,user,job.id(),job.attempt());
        });
    }
    private static boolean matches(Job job,Ticket t) {
        return job!=null && job.actor()==t.user() && job.attempt().equals(t.attemptId());
    }
    void dispatch(Ticket t) {
        if (t.jobId()==null) return;
        isolated(()->{
            var job=locked(t);
            match(matches(job,t) && "RESERVED".equals(job.state()) && job.expires().isAfter(now()));
            permitted(t.tenant(),t.user());
            change(job,"SENT",null,t.user(),null);
            return true;
        });
    }
    @Override public void verifyDispatch(AuthPrincipal actor,String jobId,String scene) {
        match(actor!=null && jobId!=null);
        isolated(()->{
            permitted(actor.tenantId(),actor.userId());
            var job=rows.job(actor.tenantId(),jobId,false);
            match(job!=null && job.actor()==actor.userId() && "SENT".equals(job.state())
                    && job.scene().equals(scene) && job.expires().isAfter(now()));
            return true;
        });
    }
    private Job locked(Ticket t) {
        context(t.tenant());
        return rows.job(t.tenant(),t.jobId(),true);
    }
    private void change(Job job,String state,String model,long operator,String evidence) {
        var entry=new Entry(job.tenant(),job.id(),job.attempt(),state,operator,evidence,now());
        match(rows.change(entry)==1 && rows.changeAttempt(entry,safe(model,128))==1);
        try { rows.log(entry); }
        catch (org.springframework.dao.DuplicateKeyException duplicate) {
            throw new BizException("USAGE_PROOF_DUPLICATE","凭据编号已用于其他核账，请核对原记录");
        }
    }
    private static String safe(String v,int limit) {
        if (v==null || v.isBlank() || v.length()>limit || !v.matches("[a-zA-Z0-9_.:/@+-]+")) return null;
        return v;
    }
    @Override public void tokens(Ticket t,String model,String run,Integer prompt,Integer completion) {
        if (t.jobId()==null) return;
        isolated(()->{
            var job=locked(t);
            match(matches(job,t) && job.state().equals("SENT"));
            match(rows.tokens(t.tenant(),t.jobId(),t.attemptId(),safe(model,128),safe(run,96),prompt,completion)==1);
            return true;
        });
    }
    @Override public void success(Ticket t,String model) {
        if (t==null || t.jobId()==null) return;
        joined.executeWithoutResult(tx->{
            var job=locked(t);
            match(matches(job,t));
            if ("SETTLED".equals(job.state())) return;
            match("SENT".equals(job.state()) && job.expires().isAfter(now()));
            permitted(t.tenant(),t.user());
            change(job,"SETTLED",model,t.user(),null);
            // A rollback of the business write also undoes SETTLED. The attempt has no deliverable.
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override public void afterCompletion(int status) {
                    if (status==STATUS_ROLLED_BACK) stopNow(t,"FAILED");
                }
            });
        });
    }
    // Approval, encrypted delivery and deduction share one transaction.
    void deliver(Ticket t,String model,String binding,String answer,Runnable validate) {
        joined.executeWithoutResult(tx->{
            validate.run();
            var job=locked(t);
            match(matches(job,t) && "SENT".equals(job.state()));
            String scope=digest(binding);
            String cipher=vault.encrypt(job.id()+"|"+scope+"|"+answer);
            check(vault.isEncrypted(cipher),"USAGE_VAULT","安全存储未启用，未结算");
            match(rows.deliver(t.tenant(),job.id(),job.attempt(),scope,cipher,now().plusHours(24))==1);
            success(t,model);
        });
    }

    String previousResult(AuthPrincipal actor,String scene,String request,String binding,Runnable validate) {
        long tenant=actor.tenantId(),user=actor.userId();
        return isolated(()->{
            permitted(tenant,user);
            var space=rows.space(tenant,false);
            match(space!=null && request!=null && request.matches("[a-zA-Z0-9_.:-]{16,64}"));
            String key=digest(space.workspace()+"|"+user+"|"+request);
            validate.run();
            var old=rows.byKey(tenant,space.workspace(),key);
            if (old==null || !"SETTLED".equals(old.state())) return null;
            match(old.actor()==user && old.scene().equals(scene));
            String scope=digest(binding);
            String result=rows.result(tenant,old.id(),scope,now());
            check(result!=null && vault.isEncrypted(result),"USAGE_DUPLICATE","已处理，请核对原任务及有效期");
            String plain=vault.decrypt(result),prefix=old.id()+"|"+scope+"|";
            match(plain.startsWith(prefix));
            return plain.substring(prefix.length());
        });
    }

    void completeRecording(Ticket ticket,String model,java.util.function.IntSupplier write) {
        joined.executeWithoutResult(tx->{
            match(write.getAsInt()==1);
            success(ticket,model);
        });
    }
    @Override public void failure(Ticket t) { stop(t,"FAILED"); }
    @Override public void unknown(Ticket t) { stop(t,"UNKNOWN"); }
    private void stop(Ticket t,String state) {
        if (t==null || t.jobId()==null) return;
        // Never take a second connection against a row still locked by the caller.
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override public void afterCompletion(int status) { stopNow(t,state); }
            });
        } else stopNow(t,state);
    }
    private void stopNow(Ticket t,String state) {
        isolated(()->{
            var job=locked(t);
            if (matches(job,t) && ("SENT".equals(job.state()) || ("RESERVED".equals(job.state()) && state.equals("FAILED"))))
                change(job,state,null,t.user(),null);
            return true;
        });
    }

    /** A missing answer never becomes a customer charge. Supplier invoices remain independently reconcilable. */
    @Scheduled(fixedDelayString="${saas.real-estate.usage.sweep-ms:60000}", initialDelayString="60000")
    public void reap() {
        List<Due> due;
        try(var ignored=TenantAccessContextHolder.openSystemBypass(BypassOperation.SYSTEM_TASK_OR_ANNOTATION_IGNORE,
                "Find expired AI reservations by ID only")) {
            due=rows.expired(now());
        }
        for (var item:due) {
            try(var ignored=TenantAccessContextHolder.openTenant(item.tenant(),"usage-recovery",null)) {
                isolated(()->{
                    var j=rows.job(item.tenant(),item.id(),true);
                    if (j==null || !j.attempt().equals(item.attempt())) return true;
                    rows.purge(item.tenant(),j.id(),now());
                    if (!j.expires().isAfter(now()) && Set.of("RESERVED","SENT").contains(j.state()))
                        change(j,"RESERVED".equals(j.state())?"EXPIRED":"UNKNOWN",null,0,null);
                    else if ("UNKNOWN".equals(j.state()) && !j.expires().plusHours(24).isAfter(now()))
                        change(j,"FAILED",null,0,null);
                    return true;
                });
            } catch(RuntimeException ex) {
                LoggerFactory.getLogger(getClass()).warn("Usage recovery deferred for {}",item.id(),ex);
            }
        }
    }
    public record Receipt(String jobId,String attemptId,String source,String action,BigDecimal costCny) {}
    public record Evidence(String jobId,String attemptId,String period,String state,String scene,int units,
                           long giftTicks,String model,Integer promptTokens,Integer completionTokens,
                           String providerRef,BigDecimal costCny) {}
    private static AuthPrincipal operator() {
        var actor=AuthContext.requirePrincipal();
        check(actor.tenantId()==1L && "PLATFORM".equalsIgnoreCase(actor.userType()) &&
                (actor.isSuperAdmin() || (actor.permissions().contains("tenant:write")
                        && actor.permissions().contains("ai:billing:reconcile"))),
                "FORBIDDEN","需要平台 AI 核账权限");
        return actor;
    }
    private Space resolve(long tenant,String workspace) {
        context(tenant);
        var space=rows.space(tenant,false);
        match(space!=null && space.workspace().equals(workspace));
        return space;
    }
    public List<Evidence> pending(String workspace) { return pending(workspace,null); }

    public List<Evidence> pending(String workspace,String jobId) {
        operator();
        match(jobId==null || jobId.matches("[a-f0-9-]{36}"));
        long tenant=findTenant(workspace);
        try(var scope=TenantAccessContextHolder.openTenant(tenant,"usage-evidence",null)) {
            resolve(tenant,workspace);
            return rows.unverified(tenant,workspace,jobId);
        }
    }
    private long findTenant(String workspace) {
        match(workspace!=null && workspace.matches("[a-f0-9-]{36}"));
        var tenant=rows.tenantFor(workspace);
        match(tenant!=null && tenant>1);
        return tenant;
    }
    // The operator supplies a unique invoice line, never an amount to charge the customer.
    public boolean reconcile(String workspace,Receipt receipt) {
        var actor=operator();
        long tenant=findTenant(workspace);
        match(receipt!=null && receipt.source()!=null && receipt.source().matches("[A-Za-z0-9_./:-]{8,96}")
                && receipt.action()!=null && receipt.jobId()!=null && receipt.attemptId()!=null);
        String evidence=digest(receipt.source());
        try(var scope=TenantAccessContextHolder.openTenant(tenant,"usage-receipt",null)) {
            return isolated(()->{
                resolve(tenant,workspace);
                var job=rows.job(tenant,receipt.jobId(),true);
                match(job!=null && job.workspace().equals(workspace));
                var attempt=rows.attempt(tenant,job.id(),receipt.attemptId());
                match(attempt!=null && !"RESERVED".equals(attempt.state()) && !"EXPIRED".equals(attempt.state()));
                var event=new Entry(tenant,job.id(),attempt.attempt(),receipt.action(),actor.userId(),evidence,now());
                if ("COST".equals(receipt.action())) {
                    var cost=receipt.costCny();
                    match(cost!=null && cost.signum()>=0 && cost.scale()<=8 && cost.precision()-cost.scale()<=10);
                    if (attempt.cost()!=null) {
                        match(evidence.equals(attempt.receipt()) && cost.compareTo(attempt.cost())==0);
                        return false;
                    }
                    try {
                        match(rows.reconcile(tenant,job.id(),attempt.attempt(),cost,evidence,event.now())==1);
                    } catch (org.springframework.dao.DuplicateKeyException duplicate) {
                        throw new BizException("COST_DUPLICATE","该采购凭据已登记，请核对供应商账单行号");
                    }
                    try { rows.log(event); }
                    catch (org.springframework.dao.DuplicateKeyException duplicate) {
                        throw new BizException("COST_DUPLICATE","该凭据已用于其他核账");
                    }
                    return true;
                }
                match(receipt.costCny()==null && job.attempt().equals(attempt.attempt()));
                if (rows.recorded(event)) return false;
                boolean unknown="UNKNOWN".equals(job.state());
                match(switch (receipt.action()) {
                    case "FAILED" -> unknown;
                    case "REVERSED" -> "SETTLED".equals(job.state());
                    default -> false;
                });
                change(job,receipt.action(),null,actor.userId(),evidence);
                return true;
            });
        }
    }
}
