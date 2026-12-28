package com.saasbasics.platform.modules.real_estate.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.modules.ai.api.AiGatewayFacade;
import com.saasbasics.platform.modules.real_estate.entity.*;
import com.saasbasics.platform.modules.real_estate.mapper.*;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.time.LocalDateTime;
import com.saasbasics.platform.modules.real_estate.dto.ReAdvisorAiDtos.FeedbackSignal;
import java.time.format.DateTimeFormatter;
import java.util.*;

@Service
public class RealEstateSalesBriefService {
    private final RealEstateTradeAndMatchService matching;
    private final RealEstateOpportunityService profiles;
    private final RealEstateCustomerPromises promises;
    private final RealEstateSalesSignals signals;
    private final ReOpportunityMapper opportunities;
    private final RealEstateSecurityService security;
    private final ReFollowUpMapper followUps;
    private final ReVisitAppointmentMapper visits;
    private final ReShareGrantMapper shares;
    private final ReQuoteMapper quotes;
    private final ReOrderMapper orders;
    private final RealEstateFollowUpAndVisitService followUpService;
    private final ObjectMapper json;
    private final ObjectProvider<AiGatewayFacade> gateway;

    public RealEstateSalesBriefService(ReOpportunityMapper opportunities, RealEstateSecurityService security,
            ReFollowUpMapper followUps, ReVisitAppointmentMapper visits, ReShareGrantMapper shares,
            ReQuoteMapper quotes, ReOrderMapper orders, RealEstateFollowUpAndVisitService followUpService, ObjectMapper json,
            ObjectProvider<AiGatewayFacade> gateway, RealEstateTradeAndMatchService matching,
            RealEstateOpportunityService profiles, RealEstateCustomerPromises promises, RealEstateSalesSignals signals) {
        this.signals = signals;
        this.promises = promises;
        this.profiles = profiles;
        this.matching = matching;
        this.opportunities = opportunities;
        this.security = security;
        this.followUps = followUps;
        this.visits = visits;
        this.shares = shares;
        this.quotes = quotes;
        this.orders = orders;
        this.followUpService = followUpService;
        this.json = json;
        this.gateway = gateway;
    }

    public record Plan(String action, String title, String step, String materials, String question) {}
    public record Brief(Plan plan, List<String> evidence, String commitment, LocalDateTime dueAt, String draft,
                        List<String> recap, List<ReUnitMapper.RecapRoom> choices, FeedbackSignal signal, RealEstateDealSheet sheet) {}
    record Feedback(boolean conflict, boolean revisit, FeedbackSignal signal, List<String> notes) {
        Feedback(boolean conflict, boolean revisit) { this(conflict,revisit,null,List.of()); }
    }
    record Facts(boolean paused, boolean ordered, ReFollowUpEntity latest, ReVisitAppointmentEntity completed,
                 ReVisitAppointmentEntity scheduled, Feedback family, ReQuoteEntity quote) {}

    @Transactional(readOnly = true)
    public Brief read(Long id) {
        var actor = AuthContext.get();
        RealEstateRoleAccess.require(actor, "query");
        var o = opportunities.selectById(id);
        security.requireOpportunityDetails(o, actor);
        if (!Integer.valueOf(0).equals(o.getDeleted()) || Integer.valueOf(1).equals(o.getInPool()))
            throw new BizException("FORBIDDEN", "该客户当前不可跟进");
        Long tenant = actor.tenantId();
        var now = LocalDateTime.now();
        boolean paused = followUpService.hasActiveDnd(tenant, o.getFamilyId(), now);
        boolean ordered = orders.exists(new LambdaQueryWrapper<ReOrderEntity>()
                .eq(ReOrderEntity::getTenantId, tenant).eq(ReOrderEntity::getOpportunityId, id)
                .eq(ReOrderEntity::getDeleted, 0).in(ReOrderEntity::getOrderStatus, "SUBSCRIBED", "SIGNED", "SWAP_PENDING"));
        if (paused || ordered || terminal(o))
            return build(o, new Facts(paused, ordered, null, null, null, new Feedback(false,false), null));
        var history = followUps.selectList(new LambdaQueryWrapper<ReFollowUpEntity>()
                .eq(ReFollowUpEntity::getTenantId, tenant).eq(ReFollowUpEntity::getOpportunityId, id)
                .eq(ReFollowUpEntity::getDeleted, 0)
                .and(w -> w.eq(ReFollowUpEntity::getDeferred, 1).or(q -> q.eq(ReFollowUpEntity::getEffectiveComm, 1)
                        .and(c -> c.isNull(ReFollowUpEntity::getChannel).or().notIn(ReFollowUpEntity::getChannel,"AI_SYNC","NOTE_ONLY"))))
                .orderByDesc(ReFollowUpEntity::getOccurredAt, ReFollowUpEntity::getId).last("LIMIT 3"));
        var latest = history.isEmpty() ? null : history.getFirst();
        if (deferred(latest))
            return build(o, new Facts(false, false, latest, null, null, new Feedback(false,false), null));
        var completed = visitQuery(tenant, id).in(ReVisitAppointmentEntity::getStatus,"COMPLETED","LATE_COMPLETED")
                .orderByDesc(ReVisitAppointmentEntity::getActualEndAt, ReVisitAppointmentEntity::getScheduledStartAt).last("LIMIT 1");
        var scheduled = visitQuery(tenant, id).in(ReVisitAppointmentEntity::getStatus,"SCHEDULED","CONFIRMED")
                .gt(ReVisitAppointmentEntity::getScheduledEndAt, now)
                .orderByAsc(ReVisitAppointmentEntity::getScheduledStartAt).last("LIMIT 1");
        var grants = shares.selectList(new LambdaQueryWrapper<ReShareGrantEntity>()
                .eq(ReShareGrantEntity::getTenantId, tenant).eq(ReShareGrantEntity::getOpportunityId, id)
                .eq(ReShareGrantEntity::getRevoked, 0).gt(ReShareGrantEntity::getExpiresAt, now)
                .isNotNull(ReShareGrantEntity::getMemberFeedbackJson)
                .orderByDesc(ReShareGrantEntity::getId).last("LIMIT 100"));
        var quote = RealEstateRoleAccess.has(actor, "trade") ? quotes.latestForBrief(tenant, id) : null;
        var book = signals.read(actor,o,grants);
        var tracked = RealEstateSalesSignals.find(book,quote);
        var lastVisit = visits.selectOne(completed);
        var brief = build(o, new Facts(false, false, latest, lastVisit, visits.selectOne(scheduled),
                RealEstatePendingFeedback.collect(json, grants, RealEstatePendingFeedback.cutoff(latest,lastVisit)), tracked!=null && tracked.closed() ? null : quote),tracked);
        var evidence = new ArrayList<>(brief.evidence);
        history.stream().skip(1).filter(row -> !deferred(row)).map(RealEstateSalesBriefService::communication)
                .forEach(evidence::add);
        List<String> recap = new ArrayList<>();
        List<String> pending = new ArrayList<>();
        List<ReUnitMapper.RecapRoom> choices = List.of(), rooms = List.of();
        if (lastVisit != null) {
            appendNotes(recap, lastVisit.getFeedbackItemsJson(), "");
            if (appendNotes(pending, lastVisit.getPendingQuestionsJson(), ""))
                pending.forEach(line -> recap.add("带看时待答复 · " + line));
            else {
                recap.addAll(pending);
                pending.clear();
            }
            if (filled(lastVisit.getNextPromise())) recap.add("现场约定 · " + lastVisit.getNextPromise());
            if (filled(lastVisit.getProjectCode()) && RealEstateRoleAccess.has(actor,"ai","share","trade")) {
                rooms = matching.recapChoices(o,lastVisit.getId());
                recap.addAll(compare(rooms));
                if (RealEstateRoleAccess.has(actor,"share","trade") && !"TRADE".equals(brief.plan.action)) choices = rooms;
            }
        }
        var detail = profiles.loadDetailResponse(o,actor);
        var sheet = RealEstateDealSheet.build(detail,history,lastVisit,rooms);
        if (sheet != null) sheet = sheet.withActions(DealObstacle.analyze(o,tracked!=null && tracked.closed() ? null : quote,
                brief.signal,latest,lastVisit,pending),promises.read(actor,o,now),book);
        if (tracked!=null && !tracked.closed()) {
            var event=tracked.current();
            evidence.add("报价单 #"+tracked.quoteId()+" · "+(event==null ? "尚未确认发出" : event.label()));
        }
        return new Brief(brief.plan, evidence, brief.commitment, brief.dueAt, null, recap, choices, brief.signal,sheet);
    }

    private boolean appendNotes(List<String> recap, String raw, String prefix) {
        if (!filled(raw)) return true;
        try {
            var notes = json.readTree(raw);
            if (notes != null && notes.isArray()) for (var note : notes) {
                if (note.isTextual() && filled(note.textValue())) recap.add(prefix + note.textValue());
            }
        } catch (JsonProcessingException malformed) {
            recap.add("复盘内容无法解析，请核对原始带看记录");
            return false;
        }
        return true;
    }

    static List<String> compare(List<ReUnitMapper.RecapRoom> rooms) {
        if (rooms.isEmpty()) return List.of("同项目暂无符合档案条件且已核验的可售备选");
        List<String> result = new ArrayList<>();
        var base = rooms.getFirst();
        result.add(base.projectName() + " · 当前房源总价，优惠另核");
        for (var room : rooms) {
            String decision = "INTERESTED".equals(room.decision()) ? "感兴趣" :
                    "CONSIDERING".equals(room.decision()) ? "考虑中" : "备选";
            String delta = "";
            if (room != base && Objects.equals(base.currency(),room.currency())) {
                var gap = room.totalPrice().subtract(base.totalPrice());
                delta = gap.signum()==0 ? " · 同价" : " · 比首套" + (gap.signum()>0 ? "高 " : "低 ")
                        + gap.abs().stripTrailingZeros().toPlainString();
            }
            result.add(decision + " " + room.unitLabel() + " · " + Objects.toString(room.layoutText(),"")
                    + (room.areaSqm()==null ? "" : " " + room.areaSqm().stripTrailingZeros().toPlainString()+"㎡")
                    + " · " + room.totalPrice().stripTrailingZeros().toPlainString()+" "+room.currency()+delta);
        }
        return result;
    }

    private LambdaQueryWrapper<ReVisitAppointmentEntity> visitQuery(Long tenant, Long id) {
        return new LambdaQueryWrapper<ReVisitAppointmentEntity>().eq(ReVisitAppointmentEntity::getTenantId, tenant)
                .eq(ReVisitAppointmentEntity::getOpportunityId, id).eq(ReVisitAppointmentEntity::getDeleted, 0);
    }

    static Feedback feedback(ObjectMapper json, List<ReShareGrantEntity> grants) {
        return RealEstatePendingFeedback.collect(json,grants,null);
    }

    private static boolean ended(ReOpportunityEntity o) {
        return Set.of("LOST", "CLOSED", "CANCELLED", "DROPPED", "INVALID").contains(Objects.toString(o.getStage(), ""));
    }

    private static boolean terminal(ReOpportunityEntity o) {
        return ended(o) || Set.of("SUBSCRIBED", "SIGNED", "DEAL", "WON").contains(Objects.toString(o.getStage(), ""));
    }

    private static String time(LocalDateTime at) {
        return at == null ? "" : at.format(DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm")) + " ";
    }

    private static boolean filled(String text) { return text != null && !text.isBlank(); }

    private static boolean deferred(ReFollowUpEntity row) {
        return row != null && Integer.valueOf(1).equals(row.getDeferred());
    }

    private static String communication(ReFollowUpEntity row) {
        String text = filled(row.getInterestsAndObjections()) ? row.getInterestsAndObjections() : row.getQuoteOrSummary();
        return time(row.getOccurredAt()) + "有效沟通" + (filled(text) ? " · " + text : "");
    }

    static Brief build(ReOpportunityEntity o, Facts f) {
        return build(o,f,null);
    }

    private static Brief build(ReOpportunityEntity o, Facts f, RealEstateSalesSignals.Tracking tracked) {
        List<String> evidence = new ArrayList<>();
        var q = f.quote;
        boolean stale = q != null && !Boolean.TRUE.equals(q.getSubscribable());
        boolean over = DealObstacle.overBudget(o,q);
        if (f.paused) evidence.add("家庭中有成员处于免打扰期");
        if (f.ordered) evidence.add("已有认购或签约订单");
        if (terminal(o)) evidence.add(ended(o) ? "机会已结束" : "已进入成交阶段");
        if (stale) evidence.add("最近一份已审批报价未通过当前有效性、价格或房态校验");
        if (over) evidence.add("最近报价比预算上限高 " + q.getPayableTotalPrice().subtract(o.getBudgetMax()).stripTrailingZeros().toPlainString() + " " + q.getCurrency());
        if (f.scheduled != null) evidence.add(time(f.scheduled.getScheduledStartAt()) + "已安排带看");
        if (f.family.conflict) evidence.add("同一套房同时有人收藏和排除");
        if (f.family.revisit) evidence.add("分享反馈中有人勾选希望复看");
        if (!f.paused && !f.ordered && !terminal(o) && filled(o.getBlockersText())) evidence.add("档案记录的顾虑 · " + o.getBlockersText());
        if (!f.paused && !f.ordered && !terminal(o) && Integer.valueOf(1).equals(o.getOldHomeSaleDependent())) evidence.add("档案注明购房依赖旧房出售");
        if (deferred(f.latest)) {
            evidence.add(time(f.latest.getOccurredAt()) + "已暂缓跟进"
                    + (filled(f.latest.getDeferReason()) ? " · " + f.latest.getDeferReason() : ""));
        } else if (f.latest != null) evidence.add(communication(f.latest));
        if (f.completed != null) evidence.add(time(f.completed.getActualEndAt() == null ? f.completed.getScheduledStartAt() : f.completed.getActualEndAt())
                + "已带看" + (filled(f.completed.getNextPromise()) ? " · " + f.completed.getNextPromise() : ""));
        if (q != null && !stale && !over) evidence.add("最近有已审批报价，未发现房态或价格版本冲突");
        if (o.getBudgetMax() == null && !deferred(f.latest) && !terminal(o) && !f.paused && !f.ordered) evidence.add("档案尚未填写预算上限");
        if (evidence.isEmpty()) evidence.add("已有预算上限，暂无有效沟通或已完成的带看记录");
        var plan = decide(o, f, stale, over, tracked);
        boolean stop = "STOP".equals(plan.action);
        if (!stop) f.family.notes.forEach(note -> evidence.add("选房留言 · " + note));
        return new Brief(plan, evidence, stop ? null : o.getNextAction(), stop ? null : o.getNextActionDueAt(), null, List.of(), List.of(), stop ? null : f.family.signal,null);
    }

    private static Plan decide(ReOpportunityEntity o, Facts f, boolean stale, boolean over,
                               RealEstateSalesSignals.Tracking tracked) {
        if (f.paused) return new Plan("STOP","先核对免打扰范围","暂停主动联系，核对成员、渠道和恢复时间。","成员联系偏好",null);
        if (f.ordered || terminal(o)) return ended(o) && !f.ordered
                ? new Plan("STOP","机会已结束","复盘未成交原因，停止邀约。","最后一次跟进记录",null)
                : new Plan("STOP","核对成交手续","对照订单核实签约节点和待补材料，避免重复邀约。","订单进度、缺件清单",null);
        if (deferred(f.latest)) return new Plan("STOP","已暂缓跟进","核实暂缓原因和恢复条件，暂不邀约。","最近一次跟进记录",null);
        if (stale) return new Plan("TRADE","旧报价需要复核","先核实房态和审批有效期，重新算价前不要沿用旧金额。","最新销控、审批记录、原报价单",null);
        if (over) return new Plan("MATCH","报价超过预算上限","保留客户最看重的条件，找一套预算内的房源作对照。","两套房的总价、首付和月供对照表","如果把总价控制在原预算内，面积和位置您更想保留哪一个？");
        if (f.family.conflict) return new Plan("FOLLOW","同一套房有不同意见","分别确认喜欢和排除的原因，再找一家人都能接受的条件。","争议房源的户型图、同价位备选房","这套房里，大家最想保留的优点和最难接受的地方分别是什么？");
        if (f.scheduled != null) return new Plan("FOLLOW","已有带看安排","按原预约准备，列出现场要验证的问题，无需重复约看。","预约信息、看房路线、户型对照图","这次看房，您希望现场重点核实哪件事？");
        var signal = f.family.signal;
        if (signal != null && signal.revisit())
            return new Plan("VISIT","回应复看请求","先核实房态，再确认同行人、时间和现场要解决的问题。","房态、预约时段、带看待答问题","您这周哪天方便再看房？这次最想现场确认什么？");
        if (signal != null && signal.hasNote())
            return new Plan("FOLLOW","回复选房留言","在客户档案的跟进依据中查看原话，核实后逐项答复。","客户留言、已核实的房源资料","您留言里提到的情况，还有什么细节需要我一起核实吗？");
        if (signal != null && !signal.favorites().isEmpty())
            return new Plan("FOLLOW","确认收藏理由","先问清客户喜欢的地方，再确认是否值得约一次复看。","收藏房源户型图、带看记录","您收藏的房子，最吸引您的是哪一点？还有哪里想再看一遍？");
        if (signal != null && !signal.excluded().isEmpty())
            return new Plan("MATCH","调整备选房源","先问清排除原因，换房时避开同样的问题。","已排除房源、同预算备选","您暂时不考虑的房子里，主要是哪一点不合适？");
        if (Integer.valueOf(1).equals(o.getOldHomeSaleDependent())) return new Plan("FOLLOW","先确认旧房回款时间","核对旧房出售进度与新房付款节点。","两笔交易的时间表、付款节点清单","旧房现在进展到哪一步了，您希望什么时候再考虑新房付款？");
        if (filled(o.getBlockersText()))
            return new Plan("FOLLOW","确认上次提到的顾虑是否还在","对照记录逐项核实，优先解决仍影响决定的那一项。","上次沟通要点、相关房源资料","上次聊到的几个考虑里，现在还有哪一点最影响您的决定？");
        if (f.family.revisit) return new Plan("VISIT","有人提出复看需求","确认意向是否仍有效，再约好参与人和时间。","上次看房记录、复看路线","这次想再看哪套房，哪些家人方便一起去？");
        if (f.latest != null && filled(f.latest.getInterestsAndObjections()))
            return new Plan("FOLLOW","核实上次沟通的关注点","先核实上次提到的偏好，再决定是否需要换房源。","上次沟通要点、备选房源对照表","上次聊到的条件里，您现在最看重哪一项？");
        if (f.quote!=null && tracked!=null) return RealEstateSalesSignals.quotePlan(tracked);
        if (f.quote != null) return new Plan("FOLLOW","核实客户对报价的反馈","确认客户是否看过这份报价，逐项解释仍有疑问的费用。","有效报价单、付款节点明细","这份报价里，您最想先弄清哪一笔费用？");
        if (f.completed != null) return new Plan("FOLLOW","带看后再确认取舍","先核对带看承诺是否完成，再确认保留和排除的房源。","带看记录、待答问题、户型对比","看过的房子里，哪套还值得保留，主要是哪里打动您？");
        if (o.getBudgetMax() == null) return new Plan("FOLLOW","先确认预算边界","分别记录总价上限和每月可接受的支出。","需求记录表、付款方式清单","您选房时更在意总价上限，还是每个月的支出？");
        return new Plan("MATCH","用两套房核实偏好","在预算内选两套差异明显的房源，让客户比较。","同预算房源的面积和通勤对照表","同样的预算，您希望住得宽敞些，还是通勤更短些？");
    }

    public Brief question(Long id) {
        var brief = read(id);
        if (brief.plan.question == null) throw new BizException("RE_BRIEF_PAUSED","当前不适合生成沟通问题，请刷新档案");
        var ai = gateway.getIfAvailable();
        if (ai == null) throw new BizException("AI_UNAVAILABLE","当前未启用 AI 服务");
        // Only fixed scenario text leaves this module. No notes, amounts, IDs or contact data.
        var result = ai.complete(new AiGatewayFacade.ChatCompletionCommand(null,"re-sales-brief-v1", List.of(
                new AiGatewayFacade.ChatMessage("system","你是房产顾问。根据给定任务换一种问法，只输出一句自然、简短、开放的中文问句。不要编造事实、承诺、施压、报价或索取个人信息。"),
                new AiGatewayFacade.ChatMessage("user",brief.plan.step + " 参考问法：" + brief.plan.question)), 0.2));
        String draft = result == null || result.reply() == null ? "" : result.reply().strip();
        if (draft.length() > 100 || !draft.matches("[^。！？!?\\r\\n0-9]+[？?]"))
            throw new BizException("RE_INVALID_QUESTION","未生成可用问句，请参考原建议");
        return new Brief(brief.plan, brief.evidence, brief.commitment, brief.dueAt, draft, brief.recap, brief.choices, brief.signal,brief.sheet);
    }
}
