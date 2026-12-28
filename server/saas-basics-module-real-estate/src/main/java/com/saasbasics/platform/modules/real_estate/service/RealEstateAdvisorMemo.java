package com.saasbasics.platform.modules.real_estate.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.auth.WorkspacePublisherGuard;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.common.tenant.TenantAccessContextHolder;
import com.saasbasics.platform.common.tenant.TenantAppAccess;
import com.saasbasics.platform.modules.real_estate.dto.ReAdvisorMemoDtos.*;
import com.saasbasics.platform.modules.real_estate.dto.ReSalesWorkbenchDtos.FollowUpCreateRequest;
import com.saasbasics.platform.modules.real_estate.entity.ReOpportunityEntity;
import com.saasbasics.platform.modules.real_estate.entity.RePreferenceEntity;
import com.saasbasics.platform.modules.real_estate.mapper.*;
import com.saasbasics.platform.modules.real_estate.mapper.ReAdvisorMemoMapper.*;
import com.saasbasics.platform.modules.real_estate.service.RealEstateTranscriptionContext.Vocabulary;
import com.saasbasics.platform.security.vault.CredentialVaultService;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.LocalDateTime;
import java.util.*;
import java.util.function.Function;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

/** A private memo is neither a recorded visit nor evidence of contact. Only reviewed facts reach the CRM. */
@Service
public class RealEstateAdvisorMemo {
    @org.springframework.beans.factory.annotation.Autowired
    private RealEstateAudioPolicy audioPolicy;
    private final ReAdvisorMemoMapper rows;
    private final ReOpportunityMapper opportunities;
    private final RePreferenceMapper preferences;
    private final RePublicStudioMapper grants;
    private final ReTranscriptionContextMapper vocabulary;
    private final WorkspacePublisherGuard members;
    private final TenantAppAccess apps;
    private final CredentialVaultService vault;
    private final RealEstateFollowUpAndVisitService follow;
    private final RealEstateTranscriptionGateway asr;
    private final RealEstateUsage usage;
    private final TransactionTemplate tx;
    private final Set<String> approved;

    public RealEstateAdvisorMemo(ReAdvisorMemoMapper rows,ReOpportunityMapper opportunities,
            RePreferenceMapper preferences,RePublicStudioMapper grants,ReTranscriptionContextMapper vocabulary,
            WorkspacePublisherGuard members,TenantAppAccess apps,CredentialVaultService vault,
            RealEstateFollowUpAndVisitService follow,RealEstateTranscriptionGateway asr,RealEstateUsage usage,
            PlatformTransactionManager transactions,
            @Value("${saas.real-estate.memo.approved-tenants:}") String approvedTenants) {
        this.rows=rows;
        this.opportunities=opportunities;
        this.preferences=preferences;
        this.grants=grants;
        this.vocabulary=vocabulary;
        this.members=members;
        this.apps=apps;
        this.vault=vault;
        this.follow=follow;
        this.asr=asr;
        this.usage=usage;
        this.tx=new TransactionTemplate(transactions);
        this.tx.setIsolationLevel(TransactionDefinition.ISOLATION_READ_COMMITTED);
        this.approved=new HashSet<>(Arrays.asList(approvedTenants.strip().split("\\s*,\\s*")));
    }

    private record Session(Scope scope,ReOpportunityEntity customer,boolean dnd,Set<String> known,boolean audio) {}
    private record Reservation(Row row,boolean first) {}

    private static BizException refused() {
        return new BizException("MEMO_ACCESS_DENIED","仅限当前负责顾问处理自己的复盘，请重新核对工作区、任职和客户归属");
    }
    private static BizException changed() {
        return new BizException("MEMO_STALE","草稿、客户资料或回访计划已变化，请重新打开核对");
    }
    private static BizException invalid(String why) {
        return new BizException("MEMO_INVALID",why);
    }
    private static String digest(String data,byte[] audio) {
        try {
            var md=MessageDigest.getInstance("SHA-256");
            md.update(data.getBytes(StandardCharsets.UTF_8));
            if (audio!=null) md.update(audio);
            return HexFormat.of().formatHex(md.digest());
        } catch (NoSuchAlgorithmException ex) { throw new IllegalStateException(ex); }
    }

    private Scope scope(long opportunity) {
        var actor=AuthContext.requirePrincipal();
        if (actor.userId()==null || actor.tenantId()==null || opportunity<1
                || !actor.tenantId().equals(TenantAccessContextHolder.requiredTenantId())
                || !actor.userId().equals(TenantAccessContextHolder.current().actorId())) throw refused();
        for (String action:List.of("query","followup")) RealEstateRoleAccess.require(actor,action);
        return new Scope(actor.tenantId(),actor.userId(),opportunity);
    }

    private boolean grant(Scope s, AuthPrincipal actor) {
        if (actor.expireAt()==null || !actor.expireAt().isAfter(LocalDateTime.now())
                || !members.activePublisher(s.tenant(),s.advisor())
                || !apps.isInstalled(s.tenant(),RealEstateApplication.APP_CODE,1)) throw refused();
        var active=grants.advisorPermissions(s.tenant(),s.advisor());
        boolean admin=active.contains("*") || active.contains("*:*:*");
        if (!admin && !active.containsAll(List.of("biz_real_estate:query","biz_real_estate:followup"))) throw refused();
        return approved.contains(String.valueOf(s.tenant())) && asr.configured() && audioPolicy.allows(s.tenant(),"memo")
                && RealEstateRoleAccess.has(actor,"ai") && (admin || active.contains("biz_real_estate:ai"));
    }

    // All mutations acquire the opportunity lock first. Do not hold it across a supplier call.
    private <T> T authorized(Scope s,boolean audio,Function<Session,T> body) {
        return tx.execute(status->{
            var opp=opportunities.lockForNeeds(s.tenant(),s.opportunity());
            if (opp==null || !Objects.equals(opp.getOwnerUserId(),s.advisor()) || Integer.valueOf(1).equals(opp.getInPool())
                    || "SUMMARY_ONLY".equalsIgnoreCase(opp.getVisibilityScope())) throw refused();
            boolean enabled=grant(s,AuthContext.requirePrincipal());
            if (audio && !enabled) throw new BizException("MEMO_ASR_DISABLED","本工作区未授权短口述转写，请改用文字复盘");
            rows.expire(s);
            var known=new LinkedHashSet<String>();
            for (var row:preferences.selectList(new LambdaQueryWrapper<RePreferenceEntity>()
                    .eq(RePreferenceEntity::getTenantId,s.tenant()).eq(RePreferenceEntity::getOpportunityId,s.opportunity())
                    .eq(RePreferenceEntity::getDeleted,0).orderByAsc(RePreferenceEntity::getId))) {
                if (row.getContent()!=null) known.add(row.getContent().strip());
            }
            return body.apply(new Session(s,opp,follow.hasActiveDnd(s.tenant(),opp.getFamilyId(),LocalDateTime.now()),known,enabled));
        });
    }

    private String seal(Scope s,String text) {
        String encrypted=vault.encrypt(s+"|"+text);
        if (!vault.isEncrypted(encrypted)) throw new BizException("MEMO_VAULT_DISABLED","安全存储未启用，请使用常规跟进");
        return encrypted;
    }

    private Memo view(Session auth,Row row) {
        if (row==null || auth.scope().opportunity()!=row.opportunity()) throw refused();
        boolean review="REVIEW".equals(row.state());
        if (review && row.seconds()>0 && !auth.audio()) {
            return new Memo(row.id(),row.kind(),"RESTRICTED",row.seconds(),row.created(),null,List.of(),null,null,null,null,null);
        }
        String text=null;
        List<Quote> quotes=List.of();
        String version=null;
        if (review) {
            String prefix=auth.scope()+"|";
            if (!vault.isEncrypted(row.content())) throw changed();
            String sealed=vault.decrypt(row.content());
            if (!sealed.startsWith(prefix)) throw changed();
            text=sealed.substring(prefix.length());
            var opp=auth.customer();
            quotes=AdvisorMemoReview.quotes(text,opp,auth.known());
            version=digest(Arrays.asList(row.id(),row.hash(),opp.getVersion(),opp.getBudgetMax(),opp.getNextAction(),
                    opp.getNextActionDueAt(),auth.dnd(),auth.known(),quotes).toString(),null);
        }
        return new Memo(row.id(),row.kind(),row.state(),row.seconds(),row.created(),text,quotes,version,
                row.followUp(),row.summary(),row.action(),row.due());
    }

    public Context read(long opportunity) {
        var s=scope(opportunity);
        return authorized(s,false,auth->new Context(auth.audio(),auth.dnd(),auth.customer().getNextAction(),
                auth.customer().getNextActionDueAt(),rows.recent(s).stream().map(row->view(auth,row)).toList()));
    }

    private Reservation reserve(Scope s, String key,String hash,int seconds,String note) {
        return authorized(s,seconds>0,auth->{
            var row=rows.existing(s,key);
            if (row!=null) {
                if (row.opportunity()!=s.opportunity() || !row.hash().equals(hash))
                    throw new BizException("MEMO_DUPLICATE","请求号已绑定另一份复盘，请重新发起");
                return new Reservation(row,false);
            }
            // Prove encrypted storage works before reserving usage or dispatching any audio.
            String cipher=seal(s,seconds==0?note:"check");
            rows.create(s,key,hash,seconds,seconds==0?cipher:null);
            Row saved=rows.existing(s,key);
            if (saved==null) throw changed();
            return new Reservation(saved,true);
        });
    }

    private Vocabulary hints(Scope s) {
        return asr.acceptsVocabulary()
                ?Vocabulary.from(vocabulary.onSaleNames(s.tenant(),s.opportunity(),null)):Vocabulary.EMPTY;
    }
    private void failed(Scope s,long id,boolean unknown) {
        tx.executeWithoutResult(status->rows.finish(s,id,"PROCESSING",unknown?"UNKNOWN":"FAILED",null,null,null));
    }

    public Memo submit(long opportunity,Submit req) {
        try {
            return generate(opportunity,req);
        } finally {
            if (req.wav()!=null) Arrays.fill(req.wav(),(byte)0);
        }
    }
    private Memo generate(long opportunity,Submit req) {
        var s=scope(opportunity);
        if (req.requestId()==null || !req.requestId().matches("[a-zA-Z0-9_-]{16,64}")) throw invalid("复盘请求号无效");
        String note=Objects.toString(req.note(),"").strip();
        if ((req.wav()==null)==note.isEmpty() || note.length()>2000) throw invalid("请只提交一段本人短口述或 2000 字以内的手记");
        if (req.wav()!=null && !(req.approvedTranscription() && req.selfOnly()))
            throw new BizException("MEMO_CONSENT_REQUIRED","请确认只有本人声音、已去除个人识别信息并同意本次受控转写");
        int seconds=req.wav()==null?0:AdvisorMemoReview.seconds(req.wav());
        String hash=digest(s+"|"+seconds+"|"+note,req.wav());
        var reservation=reserve(s,req.requestId(),hash,seconds,note);
        long id=reservation.row().id();
        if (!reservation.first() || seconds==0)
            return authorized(s,false,auth->view(auth,rows.find(s,id)));

        var actor=AuthContext.requirePrincipal();
        boolean sent=false;
        try {
            var ticket=usage.begin(actor,"MEMO",req.requestId(),1,hash);
            try {
                var vocabularyBefore=authorized(s,true,auth->{
                    if (!"PROCESSING".equals(rows.find(s,id).state())) throw changed();
                    return hints(s);
                });
                sent=true;
                var segments=asr.transcribe(req.wav(),"audio/wav",seconds,vocabularyBefore,ticket.attemptId());
                StringBuilder text=new StringBuilder();
                int previous=-1;
                for (var part:segments) {
                    if (part.startSec()<previous || text.length()+part.content().length()>2000)
                        throw new BizException("MEMO_TRANSCRIPT_INVALID","转写时间顺序或长度异常，请改用文字核对");
                    previous=part.startSec();
                    text.append(part.content());
                }
                if (text.toString().isBlank()) throw new BizException("MEMO_TRANSCRIPT_INVALID","未得到可核实的内容，请改用文字核对");
                return authorized(s,true,auth->{
                    vocabularyBefore.requireStillVisibleIn(hints(s));
                    if (rows.finish(s,id,"PROCESSING","REVIEW",seal(s,text.toString()),null,null)!=1) throw changed();
                    usage.success(ticket,asr.modelId());
                    return view(auth,rows.find(s,id));
                });
            } catch (RuntimeException e) {
                if (!sent || definitive(e)) usage.failure(ticket);
                else usage.unknown(ticket);
                throw e;
            }
        } catch (RuntimeException e) {
            failed(s,id,sent && !definitive(e));
            throw e;
        }
    }

    private static boolean definitive(RuntimeException ex) {
        return ex instanceof BizException e && Set.of("ASR_SEGMENTS_MISSING","ASR_SEGMENTS_INVALID","MEMO_TRANSCRIPT_INVALID").contains(e.getCode());
    }

    public Memo confirm(long opportunity,long id,Review req) {
        var s=scope(opportunity);
        String fingerprint=digest(req.toString(),null);
        return authorized(s,false,auth->{
            var row=rows.find(s,id);
            if (row==null) throw refused();
            var draft=view(auth,row);
            if ("CONFIRMED".equals(row.state())) {
                if (!fingerprint.equals(row.reviewHash())) throw changed();
                return draft;
            }
            if (!"REVIEW".equals(draft.state()) || !draft.version().equals(req.version())) throw changed();
            if (!req.reviewed() || req.summary()==null || req.summary().isBlank() || req.summary().length()>1000)
                throw invalid("请核对本次摘要后再保存");
            var now=LocalDateTime.now();
            String action=Objects.toString(req.action(),"").strip();
            if (action.isEmpty()!=(req.due()==null) || action.length()>120 || req.due()!=null
                    && (!req.due().isAfter(now) || req.due().isAfter(now.plusYears(2))))
                throw invalid("回访需同时填事项和两年内的未来时间，或都留空");
            if (auth.dnd() && !action.isEmpty()) throw invalid("客户已设勿扰，本次仅可归档");
            if (!action.isEmpty() && !req.replaceNext() && (auth.customer().getNextAction()!=null
                    || auth.customer().getNextActionDueAt()!=null)) throw invalid("请确认更新客户的下一步，已有日程会保留");
            var selected=new LinkedHashSet<>(req.accepted());
            var individual=new HashSet<>(req.checkedSeparately());
            if (selected.size()!=req.accepted().size() || individual.size()!=req.checkedSeparately().size()
                    || !selected.containsAll(individual)) throw invalid("请重新核对勾选项");
            for (Integer index:selected) {
                if (index==null || index<0 || index>=draft.quotes().size()) throw invalid("存在无原文依据的内容");
                var q=draft.quotes().get(index);
                // Match the freshly reviewed original. A blanket copy of all accepted IDs is not a separate review.
                boolean requiresReview = !"NEW".equals(q.reason());
                if (requiresReview != individual.contains(index)) throw invalid("请仅对关键、冲突或不明确的事实逐条核实");
            }
            var saved=follow.addFollowUp(new FollowUpCreateRequest(opportunity,row.created(),List.of(),"NOTE_ONLY",null,null,
                    false,req.summary().strip(),null,null,null,"ADVISOR_MEMO",action.isBlank()?null:action,
                    s.advisor(),req.due(),false,null,false));
            for (Integer index:selected) {
                var pref=new RePreferenceEntity();
                pref.setTenantId(s.tenant()); pref.setOpportunityId(opportunity);
                pref.setProposerLabel("顾问核对"); pref.setIsJointRequirement(0);
                pref.setCategory("ADVISOR_MEMO"); pref.setRequirementLevel("PREFERRED");
                pref.setSourceKind("ADVISOR_NOTE"); pref.setContent(draft.quotes().get(index).text());
                pref.setConfirmedJoint(0); pref.setCreatedAt(now); pref.setCreatedBy(s.advisor());
                pref.setUpdatedAt(now); pref.setUpdatedBy(s.advisor()); pref.setDeleted(0);
                preferences.insert(pref);
            }
            if (rows.finish(s,id,"REVIEW","CONFIRMED",null,saved.id(),fingerprint)!=1) throw changed();
            return view(auth,rows.find(s,id));
        });
    }

    public boolean discard(long opportunity,long id) {
        var s=scope(opportunity);
        return authorized(s,false,auth->{
            var row=rows.find(s,id);
            if (row==null) throw refused();
            if ("DISCARDED".equals(row.state())) return true;
            if ("CONFIRMED".equals(row.state())) throw invalid("已归档的复盘请从正式跟进查看");
            if (rows.finish(s,id,row.state(),"DISCARDED",null,null,null)!=1) throw changed();
            return true;
        });
    }
}
