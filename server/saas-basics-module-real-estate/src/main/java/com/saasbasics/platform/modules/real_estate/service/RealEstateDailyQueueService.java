package com.saasbasics.platform.modules.real_estate.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.modules.real_estate.dto.ReAdvisorAiDtos.*;
import com.saasbasics.platform.modules.real_estate.entity.ReShareGrantEntity;
import com.saasbasics.platform.modules.real_estate.entity.ReWorkPlanEntity;
import com.saasbasics.platform.modules.real_estate.mapper.ReCockpitMapper;
import com.saasbasics.platform.modules.real_estate.mapper.ReDailyQueueMapper;
import com.saasbasics.platform.modules.real_estate.mapper.ReDailyQueueMapper.Row;
import com.saasbasics.platform.modules.real_estate.service.RealEstateSalesBriefService.*;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.*;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class RealEstateDailyQueueService {
    private final ReDailyQueueMapper mapper;
    private final ReCockpitMapper cockpit;
    private final RealEstateOperationsService operations;
    private final ObjectMapper json;
    private final RealEstateSalesSignals signals;

    public RealEstateDailyQueueService(ReDailyQueueMapper mapper, ReCockpitMapper cockpit,
            RealEstateOperationsService operations, ObjectMapper json, RealEstateSalesSignals signals) {
        this.signals = signals;
        this.mapper = mapper;
        this.cockpit = cockpit;
        this.operations = operations;
        this.json = json;
    }

    private List<Long> departments(AuthPrincipal actor, Long deptId) {
        if (!RealEstateRoleAccess.managesOpportunities(actor))
            throw new BizException("FORBIDDEN","当前岗位无权查看团队客户详情");
        var scope = operations.scope(actor);
        if (deptId == null) return scope.all() ? null : scope.departments();
        if (!scope.all() && !scope.departments().contains(deptId))
            throw new BizException("FORBIDDEN","无权查看该部门");
        return cockpit.listSubtreeDeptIds(actor.tenantId(),deptId).stream()
                .filter(id -> scope.all() || scope.departments().contains(id)).toList();
    }

    @Transactional(readOnly = true)
    public DailyActionQueueResponse load(boolean team, Long deptId, Long ownerId, int page) {
        var actor = AuthContext.get();
        RealEstateRoleAccess.require(actor,"query");
        var departments = team ? departments(actor,deptId) : null;
        boolean trade = RealEstateRoleAccess.has(actor,"trade");
        var now = LocalDateTime.now();
        List<Candidate> candidates = new ArrayList<>();
        long cursor = 0;
        int active = 0;
        while (departments == null || !departments.isEmpty()) {
            var rows = mapper.batch(actor.tenantId(),actor.userId(),team,departments,trade,cursor);
            if (rows.isEmpty()) break;
            active += rows.size();
            var ids = rows.stream().map(Row::getId).toList();
            var promises = promiseEvents(actor,ids,now);
            var grants = mapper.feedback(actor.tenantId(),ids).stream()
                    .collect(Collectors.groupingBy(ReShareGrantEntity::getOpportunityId));
            var books=signals.batch(actor,rows,grants,false);
            for (var row : rows) {
                var book=books.get(row.getId());
                var family = RealEstatePendingFeedback.collect(json,grants.getOrDefault(row.getId(),List.of()),
                        RealEstatePendingFeedback.cutoff(row.latest,row.completed));
                var tracked=RealEstateSalesSignals.find(book,row.quote);
                if (tracked!=null && tracked.current()!=null) row.quote=null;
                var candidate = withPromises(row,candidate(row,family,now),promises.getOrDefault(row.getId(),List.of()),now);
                candidate=withSignals(row,candidate,book,now);
                if (candidate != null) candidates.add(candidate);
            }
            if (rows.size() < 300) break;
            cursor = rows.getLast().getId();
        }
        return report(candidates,active,team,team ? ownerId : null,page,now);
    }

    @Transactional(readOnly = true)
    public DailyActionQueueResponse review(boolean team, Long deptId, Long ownerId, int page, int review) {
        var actor = AuthContext.get();
        RealEstateRoleAccess.require(actor,"query");
        var scope = team ? departments(actor,deptId) : null;
        if (review < 0 || review > 2) throw new BizException("BAD_REQUEST","请选择复盘栏目");
        var now = LocalDateTime.now();
        var tomorrow = now.toLocalDate().plusDays(1).atStartOfDay();
        var buckets = List.of(new ArrayList<Candidate>(),new ArrayList<Candidate>(),new ArrayList<Candidate>());
        long cursor = 0;
        while (scope == null || !scope.isEmpty()) {
            var rows = mapper.review(actor.tenantId(),actor.userId(),team,scope,now,tomorrow,tomorrow.plusDays(1),cursor);
            if (rows.isEmpty()) break;
            var promises = promiseEvents(actor,rows.stream().filter(r -> r.actionable)
                    .map(ReDailyQueueMapper.ReviewRow::getId).toList(),now);
            for (var row : rows) addReview(row,now,buckets,promises.getOrDefault(row.getId(),List.of()));
            if (rows.size() < 300) break;
            cursor = rows.getLast().getId();
        }
        return reviewReport(buckets,team,team ? ownerId : null,page,review,now);
    }

    private Map<Long,List<ReWorkPlanEntity>> promiseEvents(AuthPrincipal actor, List<Long> ids, LocalDateTime now) {
        if (ids.isEmpty()) return Map.of();
        return mapper.promiseEvents(actor.tenantId(),ids,now.toLocalDate().atStartOfDay(),now).stream()
                .collect(Collectors.groupingBy(ReWorkPlanEntity::getOpportunityId));
    }

    // The query orders commitments by deadline. Never clear a promise just because a contact occurred.
    private static Candidate annotate(Candidate base, List<ReWorkPlanEntity> items) {
        if (items.isEmpty()) return base;
        var lines = new ArrayList<String>();
        for (var p : items.stream().limit(3).toList()) {
            boolean done = "DONE".equals(p.getStatus());
            lines.add((done ? "已答复 " : "待答复 ") + TIME.format(done ? p.getUpdatedAt() : p.getScheduledStartAt())
                    + " · " + p.getTitle());
        }
        if (items.size()>3) lines.add("另有 " + (items.size()-3) + " 项，查看客户承诺");
        return new Candidate(base.id,base.title,base.owner,base.advisor,base.priority,base.at,base.code,base.reason,
                base.plan,base.commitment,base.signal,lines);
    }

    static Candidate withPromises(Row row, Candidate base, List<ReWorkPlanEntity> items, LocalDateTime now) {
        var open = items.stream().filter(p -> "TODO".equals(p.getStatus())).toList();
        if (open.isEmpty()) return base;
        var due = open.getFirst().getScheduledStartAt();
        boolean late = !due.isAfter(now);
        boolean today = due.isBefore(now.toLocalDate().plusDays(1).atStartOfDay());
        if (!today) return base == null || Set.of("INTENT","FIRST","AFTER_VISIT").contains(base.code)
                ? null : annotate(base,open);
        if (base!=null && (base.priority<=1 && (base.at==null || !due.isBefore(base.at))
                || !late && base.priority==0)) return annotate(base,open);
        boolean keepAction = base != null && (base.priority<=3 || "SHARE_FEEDBACK".equals(base.code));
        var plan = keepAction ? base.plan : new Plan("PROMISE","客户承诺待答复","核实结果后逐项登记答复，需改期时保留原因。","",null);
        String original = base == null ? "" : base.commitment;
        if (keepAction && base.priority<=1)
            original = (base.reason + " " + original).strip();
        return annotate(new Candidate(row.getId(),row.getTitle(),row.getOwnerUserId(),row.getOwnerUserName(),
                late ? 0 : 1,due,late ? "OVERDUE" : "PROMISE",late ? "承诺已到期" : "今日承诺",
                plan,original,base==null ? null : base.signal,List.of()),open);
    }

    private static Candidate entry(ReDailyQueueMapper.ReviewRow row, LocalDateTime at, String code,
                                   String label, String title, String detail) {
        return new Candidate(row.getId(),row.getTitle(),row.getOwnerUserId(),row.getOwnerUserName(),
                "OVERDUE".equals(code) ? 0 : 1,at,code,label,new Plan(row.actionable ? "REVIEW" : "STOP",title,detail,null,null),"",null,List.of());
    }

    static void addReview(ReDailyQueueMapper.ReviewRow r, LocalDateTime now, List<? extends List<Candidate>> buckets) {
        addReview(r,now,buckets,List.of());
    }

    static void addReview(ReDailyQueueMapper.ReviewRow r, LocalDateTime now, List<? extends List<Candidate>> buckets,
                          List<ReWorkPlanEntity> items) {
        var today = now.toLocalDate().atStartOfDay();
        var tomorrow = today.plusDays(1);
        var due = r.getNextActionDueAt();
        if (due != null && r.contactedAt != null && !r.contactedAt.isBefore(due)) due = null;
        boolean contacted = r.contactedAt != null && !r.contactedAt.isBefore(today);
        boolean visited = r.visitedAt != null && !r.visitedAt.isBefore(today);
        var action = Objects.toString(r.getNextAction(),"").strip();
        var follow = action.isEmpty() ? "回访" : "回访 · " + action;
        var open = items.stream().filter(p -> "TODO".equals(p.getStatus())).toList();
        boolean missing = due == null && r.nextVisit == null && open.isEmpty();
        if (contacted || visited) {
            var facts = new StringJoiner("　");
            if (contacted) facts.add(TIME.format(r.contactedAt) + " 有效沟通");
            if (visited) facts.add(TIME.format(r.visitedAt) + " 完成带看");
            String next = !r.actionable ? "仅查看记录" : missing ? "下一步尚未定时"
                    : (due != null ? TIME.format(due) + " " + follow : "")
                    + (r.nextVisit != null ? "　" + TIME.format(r.nextVisit) + " 带看" : "")
                    + (open.isEmpty() ? "" : "　待答复承诺 " + open.size() + " 项");
            buckets.get(0).add(entry(r,visited ? r.visitedAt : r.contactedAt,"PROGRESS","今日推进",facts.toString(),next));
        }
        if (!r.actionable) return;
        var answered = items.stream().filter(p -> "DONE".equals(p.getStatus())).toList();
        var pending = open.stream().filter(p -> p.getScheduledStartAt().isBefore(tomorrow)).toList();
        var next = open.stream().filter(p -> !p.getScheduledStartAt().isBefore(tomorrow)
                && p.getScheduledStartAt().isBefore(tomorrow.plusDays(1))).toList();
        if (due != null && due.isBefore(tomorrow)) {
            boolean late = !due.isAfter(now);
            buckets.get(1).add(entry(r,due,late ? "OVERDUE" : "DUE",late ? "回访到期" : "今日稍后",TIME.format(due),follow));
        } else if ((visited || contacted) && missing) {
            buckets.get(1).add(entry(r,null,"MISSING","未定时间",visited ? "带看后待安排" : "沟通后待安排",
                    r.getNextActionDueAt() == null && !action.isEmpty() ? action : "确认下一步和时间"));
        }
        boolean call = due != null && !due.isBefore(tomorrow) && due.isBefore(tomorrow.plusDays(1));
        if (call || r.tomorrowVisits != null) {
            var first = r.tomorrowVisits == null ? due : tomorrow.toLocalDate().atTime(
                    java.time.LocalTime.parse(r.tomorrowVisits.substring(0,5)));
            if (call && due.isBefore(first)) first = due;
            buckets.get(2).add(entry(r,first,"TOMORROW","明日约定",
                    r.tomorrowVisits == null ? "约定回访" : r.tomorrowVisits + " 带看",call ? TIME.format(due) + " " + follow : ""));
        }
        mergeReview(r,buckets.get(0),answered,now,0);
        mergeReview(r,buckets.get(1),pending,now,1);
        mergeReview(r,buckets.get(2),next,now,2);
    }

    private static void mergeReview(ReDailyQueueMapper.ReviewRow r, List<Candidate> list,
            List<ReWorkPlanEntity> items, LocalDateTime now, int bucket) {
        if (items.isEmpty()) return;
        var first = items.getFirst();
        var at = bucket==0 ? first.getUpdatedAt() : first.getScheduledStartAt();
        boolean late = bucket==1 && !at.isAfter(now);
        Candidate existing = !list.isEmpty() && Objects.equals(list.getLast().id,r.getId()) ? list.removeLast() : null;
        if (existing == null) {
            String label = bucket==0 ? "今日已答复" : bucket==2 ? "明日承诺" : late ? "承诺已到期" : "今日承诺";
            existing = entry(r,at,late ? "OVERDUE" : "PROMISE",label,"客户承诺 " + items.size() + " 项","");
        } else if (bucket!=0 && (existing.at==null || at.isBefore(existing.at))) {
            existing = entry(r,at,late ? "OVERDUE" : existing.code,late ? "承诺已到期" : existing.reason,
                    existing.plan.title(),existing.plan.step());
        }
        list.add(annotate(existing,items));
    }

    static DailyActionQueueResponse reviewReport(List<? extends List<Candidate>> buckets, boolean team,
            Long ownerId, int page, int review, LocalDateTime now) {
        var counts = buckets.stream().map(list -> (int) list.stream()
                .filter(c -> ownerId == null || ownerId.equals(c.owner)).count()).toList();
        var data = report(buckets.get(review),0,team,ownerId,page,now);
        var advisors = new LinkedHashMap<Long,AdvisorSummary>();
        data.advisors().forEach(a -> advisors.put(a.ownerUserId(),a));
        if (team) for (var list : buckets) for (var c : list)
            advisors.putIfAbsent(c.owner,new AdvisorSummary(c.owner,c.advisor,0,0,0,Map.of()));
        return new DailyActionQueueResponse(data.dateLabel(),0,"按当前归属统计，每栏按客户去重",
                data.items(),List.copyOf(advisors.values()),data.total(),data.page(),data.pages(),counts);
    }

    record Candidate(Long id, String title, Long owner, String advisor, int priority, LocalDateTime at,
                     String code, String reason, Plan plan, String commitment, FeedbackSignal signal,
                     List<String> promiseLines, List<String> signalLines) {
        Candidate(Long id, String title, Long owner, String advisor, int priority, LocalDateTime at, String code,
                  String reason, Plan plan, String commitment, FeedbackSignal signal, List<String> promiseLines) {
            this(id,title,owner,advisor,priority,at,code,reason,plan,commitment,signal,promiseLines,List.of());
        }
    }

    // Preserve the customer's existing appointment/commitment, even when another quote is due.
    static Candidate withSignals(Row row, Candidate base, RealEstateSalesSignals.Book book, LocalDateTime now) {
        if (book==null) return base;
        var tomorrow=now.toLocalDate().plusDays(1).atStartOfDay();
        var open=book.quotes().stream().filter(q -> !q.closed() && q.current()!=null && q.current().nextAt()!=null)
                .sorted(Comparator.comparing(q -> q.current().nextAt())).toList();
        var due=open.stream().filter(q -> q.current().nextAt().isBefore(tomorrow)).toList();
        var unsent=book.quotes().stream().filter(RealEstateSalesSignals.Tracking::canSend).toList();
        var lines=new ArrayList<String>();
        for (var q:due.stream().limit(2).toList()) {
            var e=q.current();
            lines.add(TIME.format(e.nextAt())+" · 报价 #"+q.quoteId()+" · "+e.label()
                    +(!q.latest() || !q.valid() ? " · 需重新核价" : ""));
        }
        if (due.size()>2) lines.add("另有 "+(due.size()-2)+" 份报价到期跟进");
        if (!unsent.isEmpty()) lines.add(unsent.size()+" 份获批报价待确认发出");
        if (!book.changes().isEmpty()) {
            var c=book.changes().getFirst();
            lines.add(c.projectName()+" "+c.unitLabel()+" · "+c.reason()
                    +(book.changes().size()>1 ? " 等 "+book.changes().size()+" 套" : ""));
        }
        boolean generic=base!=null && Set.of("INTENT","FIRST","AFTER_VISIT","REVIEW").contains(base.code);
        if (lines.isEmpty()) {
            boolean resolved=book.quotes().stream().anyMatch(RealEstateSalesSignals.Tracking::closed);
            return generic && (!open.isEmpty() || resolved && "FIRST".equals(base.code)) ? null : base;
        }
        var quote=!due.isEmpty() ? due.getFirst() : unsent.isEmpty() ? null : unsent.getFirst();
        var at=!due.isEmpty() ? quote.current().nextAt() : null;
        boolean late=at!=null && !at.isAfter(now);
        if (base!=null && !generic && (base.priority<=1 || at==null || !late && base.priority<=3)) {
            return new Candidate(base.id,base.title,base.owner,base.advisor,late ? 0 : base.priority,
                    late ? at : base.at,late ? "OVERDUE" : base.code,late ? "报价跟进已到期 · "+base.reason : base.reason,
                    base.plan,base.commitment,base.signal,base.promiseLines,lines);
        }
        var plan=quote!=null ? RealEstateSalesSignals.quotePlan(quote) :
                new Plan("MATCH","核对房源变化","对照原需求确认房号、价格和可售状态，再按约定联系。","最新销控、客户需求",null);
        return new Candidate(row.getId(),row.getTitle(),row.getOwnerUserId(),row.getOwnerUserName(),
                late ? 0 : at!=null ? 1 : 4,at,late ? "OVERDUE" : quote==null ? "INVENTORY" : "QUOTE",
                at!=null ? TIME.format(at)+(late ? " 报价跟进已到期" : " 报价待跟进") : quote==null ? "房源变化待核对" : "报价待确认发出",
                plan,base==null ? Objects.toString(row.getNextAction(),"") : base.commitment,
                base==null ? null : base.signal,base==null ? List.of() : base.promiseLines,lines);
    }

    private static final DateTimeFormatter TIME = DateTimeFormatter.ofPattern("MM-dd HH:mm");

    static Candidate candidate(Row row, Feedback family, LocalDateTime now) {
        var facts = new Facts(false,false,row.latest,row.completed,row.scheduled,family,row.quote);
        var plan = RealEstateSalesBriefService.build(row,facts).plan();
        if ("STOP".equals(plan.action())) return null;
        var tomorrow = now.toLocalDate().plusDays(1).atStartOfDay();
        var due = row.getNextActionDueAt();
        var contacted = row.latest == null ? null : row.latest.getOccurredAt();
        boolean reachedToday = contacted != null && contacted.toLocalDate().equals(now.toLocalDate());
        if (due != null && contacted != null && !contacted.isBefore(due)) due = null;
        var visit = row.scheduled == null ? null : row.scheduled.getScheduledStartAt();
        var protection = row.getProtectionUntil();
        var at = due;
        String reason, code;
        int priority;
        if (due != null && !due.isAfter(now)) {
            priority = 0; code = "OVERDUE"; reason = TIME.format(due) + " 回访已到期";
        } else if (visit != null && visit.isBefore(tomorrow) && (due == null || visit.isBefore(due))) {
            priority = 1; at = visit; code = "VISIT_TODAY"; reason = TIME.format(at) + " 已约带看";
        } else if (due != null && due.isBefore(tomorrow)) {
            priority = 1; code = "DUE"; reason = TIME.format(due) + " 约定回访";
        } else if ("TRADE".equals(plan.action())) {
            priority = 2; code = "QUOTE"; reason = "先核实房态与报价";
        } else if (family.signal() != null && (due == null || family.revisit()) && visit == null) {
            priority = family.revisit() ? 2 : 4;
            at = family.signal().receivedAt();
            code = family.revisit() ? "REVISIT_REQUEST" : "SHARE_FEEDBACK";
            reason = family.revisit() ? "客户申请复看" : "选房反馈待处理";
        } else if (protection != null && protection.isAfter(now) && !protection.isAfter(now.plusHours(24))) {
            priority = 3; at = protection; code = "PROTECTION"; reason = TIME.format(at) + " 保护期结束";
        } else if (due != null || visit != null || reachedToday
                && (row.completed == null || !row.completed.getActualEndAt().isAfter(contacted))) {
            return null;
        } else if (family.conflict() || family.revisit() || row.quote != null || row.getBlockersText() != null && !row.getBlockersText().isBlank()) {
            priority = 4; code = "REVIEW"; reason = "尚未约定下一步";
        } else if (row.completed != null && (row.latest == null || row.latest.getOccurredAt() == null
                || row.latest.getOccurredAt().isBefore(row.completed.getActualEndAt()))) {
            priority = 5; at = row.completed.getActualEndAt(); code = "AFTER_VISIT"; reason = TIME.format(at) + " 带看后待回访";
        } else if (row.getIntentLevel() != null && row.getIntentLevel() >= 4) {
            priority = 6; code = "INTENT"; reason = "高意向 · 未约时间";
        } else if (row.latest == null && row.completed == null) {
            priority = 7; code = "FIRST"; reason = "暂无有效沟通记录";
        } else return null;
        String commitment = due == null && row.getNextActionDueAt() != null ? "" : Objects.toString(row.getNextAction(),"");
        if (due != null && !due.isBefore(tomorrow)) commitment = TIME.format(due) + " " + commitment;
        return new Candidate(row.getId(),row.getTitle(),row.getOwnerUserId(),row.getOwnerUserName(),
                priority,at,code,reason,plan,commitment,family.signal(),List.of());
    }

    static DailyActionQueueResponse report(List<Candidate> rows, int active, boolean team, Long ownerId, int page, LocalDateTime now) {
        var sorted = rows.stream().sorted(Comparator.comparingInt(Candidate::priority)
                .thenComparing(Candidate::at,Comparator.nullsLast(Comparator.naturalOrder()))
                .thenComparing(Candidate::id)).toList();
        List<AdvisorSummary> advisors = new ArrayList<>();
        if (team) {
            var grouped = sorted.stream().collect(Collectors.groupingBy(Candidate::owner,LinkedHashMap::new,Collectors.toList()));
            grouped.forEach((id,list) -> {
                Map<String,Integer> reasons = new LinkedHashMap<>();
                int overdue = 0, pendingRevisits = 0;
                for (var c : list) {
                    reasons.merge(c.plan.title(),1,Integer::sum);
                    if ("OVERDUE".equals(c.code)) overdue++;
                    if (c.signal != null && c.signal.revisit() && "VISIT".equals(c.plan.action())) pendingRevisits++;
                }
                advisors.add(new AdvisorSummary(id,list.getFirst().advisor,list.size(),overdue,pendingRevisits,reasons));
            });
        }
        var filtered = sorted.stream().filter(c -> ownerId == null || ownerId.equals(c.owner)).toList();
        int pages = Math.max(1,(filtered.size()+4)/5);
        int current = Math.clamp(page,1,pages);
        List<DailyActionItem> items = new ArrayList<>();
        for (int i=(current-1)*5; i<Math.min(current*5,filtered.size()); i++) {
            var c = filtered.get(i);
            var p = c.plan;
            items.add(new DailyActionItem(i+1,c.id,c.title,c.owner,c.advisor,c.code,c.reason,p.title(),p.step(),
                    p.question(),p.action(),c.commitment,c.signal,c.promiseLines,c.signalLines));
        }
        return new DailyActionQueueResponse(now.format(DateTimeFormatter.ofPattern("MM月dd日")),active,
                "今日重点 " + filtered.size() + " 组 · 回访或承诺到期 "
                + filtered.stream().filter(c -> "OVERDUE".equals(c.code)).count()
                + " 组 · 优先准备带看 " + filtered.stream().filter(c -> "VISIT_TODAY".equals(c.code)).count() + " 组",items,advisors,filtered.size(),current,pages,null);
    }
}
