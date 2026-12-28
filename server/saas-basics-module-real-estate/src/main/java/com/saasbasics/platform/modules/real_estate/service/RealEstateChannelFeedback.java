package com.saasbasics.platform.modules.real_estate.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.common.tenant.TenantAccessContext;
import com.saasbasics.platform.common.tenant.TenantAccessContextHolder;
import com.saasbasics.platform.modules.real_estate.dto.ReSalesWorkbenchDtos.WorkPlanCreateRequest;
import com.saasbasics.platform.modules.real_estate.dto.ReV13Dtos.PublicShareCreateRequest;
import com.saasbasics.platform.modules.real_estate.entity.ReShareGrantEntity;
import com.saasbasics.platform.modules.real_estate.entity.ReUnitEntity;
import com.saasbasics.platform.modules.real_estate.mapper.ReChannelFeedbackMapper;
import com.saasbasics.platform.modules.real_estate.mapper.ReSelectionMapper;
import com.saasbasics.platform.modules.real_estate.mapper.ReShareGrantMapper;
import com.saasbasics.platform.modules.real_estate.service.RealEstateSelection.Plan;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

/** Manually reviewed text and transcripts. No network calls, raw recording storage or model access. */
@Service
public class RealEstateChannelFeedback {
    private static final String CLOSED = "原选房单、分享或客户授权已失效，请重新核对";
    private static final String CONFLICT = "该消息编号或请求已用于其他内容，请核实原消息";
    private static final Set<String> CHANNELS = Set.of("WECHAT","WECOM");
    private record Snapshot(Map<Long, BigDecimal> prices, Map<Long, Integer> versions) {}
    public record Input(String channel, String messageId, String type, String content,
                        boolean authorized, boolean reviewed, String requestId) {}
    public record Receipt(long taskId, boolean duplicate) {}
    public record Withdrawal(String phoneLast4) {}
    public record Withdrawn(boolean revoked) {}
    public record Review(long taskId, String type, String content, String createdAt) {}

    private final RealEstatePlanAccess rights;
    private final RealEstateSalesAccess sales;
    private final RealEstateSelection selection;
    private final ReSelectionMapper plans;
    private final ReShareGrantMapper shares;
    private final ReChannelFeedbackMapper messages;
    private final RealEstateSecurityService security;
    private final RealEstateFollowUpAndVisitService work;
    private final ObjectMapper json;

    public RealEstateChannelFeedback(RealEstatePlanAccess rights, RealEstateSalesAccess sales,
            RealEstateSelection selection, ReSelectionMapper plans, ReShareGrantMapper shares,
            ReChannelFeedbackMapper messages, RealEstateSecurityService security,
            RealEstateFollowUpAndVisitService work, ObjectMapper json) {
        this.rights=rights;
        this.sales=sales;
        this.selection=selection;
        this.plans=plans;
        this.shares=shares;
        this.messages=messages;
        this.security=security;
        this.work=work;
        this.json=json;
    }

    private static void check(boolean ok, String message) {
        if (!ok) throw new BizException("SELECTION_CHANNEL", message);
    }

    private Plan plan(long tenant, long opportunity, Integer revision) {
        var rows=plans.plans(tenant, List.of(opportunity));
        check(rows.size()==1, CLOSED);
        try {
            var plan=json.readValue(rows.getFirst().payload(),Plan.class);
            check(plan!=null && Objects.equals(plan.revision(),revision),CLOSED);
            return plan;
        } catch (JsonProcessingException bad) {
            throw new BizException("SELECTION_CHANNEL",CLOSED);
        }
    }

    void bind(ReShareGrantEntity share, PublicShareCreateRequest request) {
        var actor=rights.publisher(false);
        check(request.channel()!=null && CHANNELS.contains(request.channel()) && request.selectionRevision()!=null
                && request.selectionRevision()>0 && request.prices()!=null && share.getExpiresAt().isAfter(LocalDateTime.now())
                && !share.getExpiresAt().isAfter(LocalDateTime.now().plusDays(7)), "请核对分享渠道、原方案和七天有效期");
        var row=sales.lock(actor,share.getOpportunityId(),true);
        check(!row.ordered && !"SUMMARY_ONLY".equalsIgnoreCase(row.getVisibilityScope()),CLOSED);
        var plan=plan(actor.tenantId(),share.getOpportunityId(),request.selectionRevision());
        check(plan.shortlist().equals(request.unitIds()),"请先保存当前房源和对比顺序，再生成分享");
        var versions=selection.verifySelected(actor.tenantId(),plan,request.prices(),row.getBudgetMax(),share.getPublicStockHash());
        share.setSelectionChannel(request.channel());
        share.setSelectionRevision(request.selectionRevision());
        try {
            share.setSelectionPricesJson(json.writeValueAsString(new Snapshot(request.prices(),versions)));
        } catch (JsonProcessingException bad) {
            throw new BizException("SELECTION_CHANNEL",CLOSED);
        }
    }

    private void verify(ReShareGrantEntity share, boolean authorized) {
        long tenant=share.getTenantId(), advisor=share.getCreatorUserId();
        check(rights.active(tenant,advisor,false),CLOSED);
        var eligible=messages.eligible(tenant,advisor,List.of(share.getId()),authorized);
        check(eligible.size()==1 && eligible.getFirst().id()==share.getId(),CLOSED);
        var plan=plan(tenant,share.getOpportunityId(),share.getSelectionRevision());
        try {
            var old=json.readValue(share.getSelectionPricesJson(),Snapshot.class);
            check(plan.shortlist().equals(List.of(json.readValue(share.getUnitIdsJson(),Long[].class))),CLOSED);
            var live=selection.verifySelected(tenant,plan,old.prices(),eligible.getFirst().ceiling(),share.getPublicStockHash());
            check(live.equals(old.versions()),"房源已经更新，请联系顾问重新分享");
        } catch (JsonProcessingException bad) {
            throw new BizException("SELECTION_CHANNEL",CLOSED);
        }
    }

    void requireCurrent(ReShareGrantEntity share) {
        verify(share,false);
    }

    Set<Long> importable(AuthPrincipal actor, List<ReShareGrantEntity> rows) {
        var ids=rows.stream().filter(g->g.getSelectionChannel()!=null && actor.userId().equals(g.getCreatorUserId()))
                .map(ReShareGrantEntity::getId).toList();
        if (ids.isEmpty() || !RealEstateRoleAccess.has(actor,"trade","share") || !RealEstateRoleAccess.has(actor,"ai")
                || !RealEstateRoleAccess.has(actor,"followup") || !rights.active(actor.tenantId(),actor.userId(),false)) {
            return Set.of();
        }
        var eligible=new HashMap<Long,BigDecimal>();
        for (var row:messages.eligible(actor.tenantId(),actor.userId(),ids,true))
            eligible.put(row.id(),row.ceiling());
        Map<Long,Snapshot> snapshots=new HashMap<>();
        Set<Long> rooms=new HashSet<>();
        for (var row:rows) {
            if (!eligible.containsKey(row.getId()) || row.getSelectionPricesJson()==null) continue;
            try {
                var snapshot=json.readValue(row.getSelectionPricesJson(),Snapshot.class);
                if (snapshot==null || snapshot.prices()==null || snapshot.versions()==null
                        || snapshot.prices().isEmpty() || snapshot.prices().size()>3
                        || !snapshot.versions().keySet().equals(snapshot.prices().keySet())) continue;
                snapshots.put(row.getId(),snapshot);
                rooms.addAll(snapshot.prices().keySet());
            } catch (JsonProcessingException invalid) {
                // Corrupt or unsupported historical snapshots cannot authorize an import.
            }
        }
        if (rooms.isEmpty()) return Set.of();
        Map<Long,ReUnitEntity> live=new HashMap<>();
        for (var unit:messages.liveStock(actor.tenantId(),rooms)) live.put(unit.getId(),unit);
        Set<Long> allowed=new HashSet<>();
        for (var row:rows) {
            var old=snapshots.get(row.getId());
            if (old==null) continue;
            var ceiling=eligible.get(row.getId());
            var current=old.prices().keySet().stream().map(live::get).toList();
            if (current.stream().allMatch(u->u!=null && old.prices().get(u.getId())!=null
                    && u.getTotalPrice().compareTo(old.prices().get(u.getId()))==0
                    && Objects.equals(u.getPriceVersion(),old.versions().get(u.getId()))
                    && (ceiling==null || u.getTotalPrice().compareTo(ceiling)<=0))
                    && (row.getPublicStockHash()==null || row.getPublicStockHash().equals(RealEstateShareIssue.stockHash(current))))
                allowed.add(row.getId());
        }
        return Set.copyOf(allowed);
    }

    // The caller holds the grant row FOR UPDATE. A second device cannot change the first guest's decision.
    void recordConsent(ReShareGrantEntity share, String device, String scope, Boolean allow) {
        var member=RealEstateShareFeedback.deviceKey(share.getShareToken(),device);
        if (Boolean.TRUE.equals(allow)) {
            check(AuthContext.get()==null && member!=null && "ADVISOR_ONLY".equals(scope)
                    && share.getChannelRevokedAt()==null && (share.getChannelMemberDigest()==null
                    || member.equals(share.getChannelMemberDigest())), "请受邀客户在原浏览器选择仅顾问可见并自主授权");
            verify(share,false);
            if (share.getChannelGrantedAt()==null) {
                share.setChannelMemberDigest(member);
                share.setChannelGrantedAt(LocalDateTime.now(ZoneOffset.UTC));
            }
        } else if (member!=null && member.equals(share.getChannelMemberDigest()) && share.getChannelRevokedAt()==null
                && (Boolean.FALSE.equals(allow) || !"ADVISOR_ONLY".equals(scope))) {
            share.setChannelRevokedAt(LocalDateTime.now(ZoneOffset.UTC));
            cancel(share);
        }
    }

    /** Pick only a credential the browser actually presented. Do not fetch any notes or revive expired access. */
    public String boundDevice(String token, String suffix, Collection<String> devices) {
        if (token==null || !token.matches("PUB-[0-9a-f]{32}") || suffix==null || !suffix.matches("[0-9]{4}")) return null;
        Map<String,String> supplied = new HashMap<>();
        for (String device : devices) {
            var digest = RealEstateShareFeedback.deviceKey(token,device);
            if (digest != null) supplied.put(digest,device);
        }
        if (supplied.isEmpty()) return null;
        try (var ignored = TenantAccessContextHolder.openSystemBypass(
                TenantAccessContext.BypassOperation.PUBLIC_PORTAL_RESOLUTION, "re-public-channel-browser")) {
            var match = shares.selectOne(new LambdaQueryWrapper<ReShareGrantEntity>()
                    .select(ReShareGrantEntity::getChannelMemberDigest)
                    .eq(ReShareGrantEntity::getShareToken,token)
                    .eq(ReShareGrantEntity::getRecipientPhoneLast4,suffix)
                    .isNotNull(ReShareGrantEntity::getChannelGrantedAt)
                    .in(ReShareGrantEntity::getSelectionChannel,CHANNELS)
                    .in(ReShareGrantEntity::getChannelMemberDigest,supplied.keySet()));
            return match == null ? null : supplied.get(match.getChannelMemberDigest());
        }
    }

    /** Withdrawal remains available when the card can no longer be viewed. Never read the customer's notes or inventory. */
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Withdrawn withdraw(String token, Withdrawal request, String device) {
        String unavailable = "请在原授权浏览器中打开原卡片，并核对受邀手机号后四位";
        check(token != null && token.matches("PUB-[0-9a-f]{32}") && request != null
                && request.phoneLast4() != null && request.phoneLast4().matches("[0-9]{4}"), unavailable);
        String digest = RealEstateShareFeedback.deviceKey(token, device);
        check(digest != null, unavailable);
        ReShareGrantEntity share;
        // Lock the same grant as import. Only the original device can match the stored digest.
        try (var ignored = TenantAccessContextHolder.openSystemBypass(
                TenantAccessContext.BypassOperation.PUBLIC_PORTAL_RESOLUTION, "re-public-channel-withdrawal")) {
            share = shares.selectOne(new LambdaQueryWrapper<ReShareGrantEntity>()
                    .select(ReShareGrantEntity::getId, ReShareGrantEntity::getTenantId,
                            ReShareGrantEntity::getSelectionChannel, ReShareGrantEntity::getChannelRevokedAt)
                    .eq(ReShareGrantEntity::getShareToken, token)
                    .eq(ReShareGrantEntity::getRecipientPhoneLast4, request.phoneLast4())
                    .eq(ReShareGrantEntity::getChannelMemberDigest, digest)
                    .isNotNull(ReShareGrantEntity::getChannelGrantedAt)
                    .in(ReShareGrantEntity::getSelectionChannel, CHANNELS)
                    .last("FOR UPDATE"));
        }
        check(share != null, unavailable);
        try (var ignored = TenantAccessContextHolder.openTenant(share.getTenantId(), "public_channel_withdrawal", 0L)) {
            if (share.getChannelRevokedAt() == null) {
                int changed = shares.update(null, new LambdaUpdateWrapper<ReShareGrantEntity>()
                        .eq(ReShareGrantEntity::getTenantId, share.getTenantId())
                        .eq(ReShareGrantEntity::getId, share.getId())
                        .eq(ReShareGrantEntity::getChannelMemberDigest, digest)
                        .isNull(ReShareGrantEntity::getChannelRevokedAt)
                        .set(ReShareGrantEntity::getChannelRevokedAt, LocalDateTime.now(ZoneOffset.UTC)));
                check(changed == 1, unavailable);
            }
            cancel(share);
            return new Withdrawn(true);
        }
    }

    void cancel(ReShareGrantEntity share) {
        if (share.getSelectionChannel()!=null) messages.cancelPending(share.getTenantId(),share.getId());
    }

    private ReShareGrantEntity lock(String token) {
        var actor=rights.publisher(false);
        check(token!=null && token.matches("PUB-[0-9a-f]{32}"),CLOSED);
        var grant=shares.selectOne(new LambdaQueryWrapper<ReShareGrantEntity>()
                .eq(ReShareGrantEntity::getTenantId,actor.tenantId()).eq(ReShareGrantEntity::getCreatorUserId,actor.userId())
                .eq(ReShareGrantEntity::getShareToken,token).last("FOR UPDATE"));
        check(grant!=null && grant.getSelectionChannel()!=null && token.equals(grant.getShareToken()),CLOSED);
        var row=sales.lock(actor,grant.getOpportunityId(),true);
        check(!row.ordered && !"SUMMARY_ONLY".equalsIgnoreCase(row.getVisibilityScope()),CLOSED);
        verify(grant,true);
        return grant;
    }

    @Transactional(isolation=Isolation.READ_COMMITTED)
    public Receipt record(String token, Input input) {
        check(input!=null && input.authorized() && input.reviewed(), "请核对客户授权和原消息");
        check(input.type()!=null && Set.of("TEXT","VOICE_TRANSCRIPT").contains(input.type())
                && input.content()!=null && !input.content().isBlank() && input.content().length()<=2000
                && input.messageId()!=null && input.messageId().matches("[A-Za-z0-9_-]{1,80}")
                && input.requestId()!=null && input.requestId().matches("[A-Fa-f0-9]{8}(-[A-Fa-f0-9]{4}){3}-[A-Fa-f0-9]{12}"),
                "请核对消息编号、内容和来源");
        var grant=lock(token);
        long tenant=grant.getTenantId();
        check(grant.getSelectionChannel().equals(input.channel()), "请使用原分享渠道");
        String request=input.requestId().toLowerCase(java.util.Locale.ROOT);
        var prior=messages.original(tenant,input.channel(),input.messageId(),request);
        if (!prior.isEmpty()) {
            var old=prior.getFirst();
            check(prior.size()==1 && old.grantId()==grant.getId() && old.channel().equals(input.channel())
                    && old.messageId().equals(input.messageId()) && old.type().equals(input.type())
                    && input.content().strip().equals(security.decryptSensitive(old.cipher())), CONFLICT);
            return new Receipt(old.taskId(),true);
        }
        String title=("WECHAT".equals(input.channel())?"微信":"企微")+"选房反馈待跟进 · "
                + ("TEXT".equals(input.type())?"文字":"已核对的语音转写");
        var task=work.createWorkPlan(new WorkPlanCreateRequest(grant.getOpportunityId(),"CHANNEL_FEEDBACK",
                title,LocalDate.now(),null,null,true,"NORMAL",null));
        try {
            check(messages.save(new ReChannelFeedbackMapper.Entry(tenant,grant.getId(),grant.getOpportunityId(),
                    grant.getSelectionRevision(),input.channel(),input.messageId(),request,input.type(),
                    security.encryptSensitive(input.content().strip()),grant.getCreatorUserId(),grant.getChannelGrantedAt(),
                    task.id()))==1,CONFLICT);
        } catch (DuplicateKeyException collision) {
            // A different grant raced for this message. Roll back its work plan too.
            throw new BizException("SELECTION_CHANNEL",CONFLICT);
        }
        return new Receipt(task.id(),false);
    }

    @Transactional(isolation=Isolation.READ_COMMITTED)
    public List<Review> history(String token) {
        var grant=lock(token);
        return messages.history(grant.getTenantId(), grant.getCreatorUserId(), grant.getId()).stream()
                .map(row->new Review(row.taskId(),row.type(),security.decryptSensitive(row.cipher()),
                        row.createdAt().atOffset(ZoneOffset.UTC).toString())).toList();
    }
}
