package com.saasbasics.platform.modules.real_estate.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.modules.real_estate.dto.ReMatchRequirements;
import com.saasbasics.platform.modules.real_estate.entity.*;
import com.saasbasics.platform.modules.real_estate.mapper.*;
import com.saasbasics.platform.modules.real_estate.mapper.ReSalesSignalMapper.*;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.*;
import java.util.stream.Collectors;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class RealEstateSalesSignals {
    public enum Response {
        SENT("已发出，等待反馈"), NO_REPLY("跟进后未回复"), BUDGET("预算不合适"),
        FAMILY("等家人决定"), QUESTION("有疑问待核实"), PROCEED("愿意继续商谈"),
        DECLINED("明确不考虑"), CLOSED("已结束跟进");
        final String label;
        Response(String label) { this.label=label; }
        boolean ended() { return this==DECLINED || this==CLOSED; }
    }
    public record Request(@NotNull Long quoteId, @NotNull Long previousId, @NotNull Response response,
                          @Size(max=360) String note, LocalDateTime nextAt) {}
    public record InventoryChange(Long id, String projectName, String unitLabel, String reason, String evidence,
                                  LocalDateTime changeTime, BigDecimal beforePrice, BigDecimal price, String currency) {}
    public record Event(Long id, Response response, String label, String note, LocalDateTime recordedAt, LocalDateTime nextAt) {}
    public record Tracking(Long quoteId, Long unitId, Integer priceVersion, String projectName, String unitLabel, String currency,
                           BigDecimal amount, LocalDateTime validUntil, boolean valid, boolean latest, List<Event> events) {
        Event current() { return events.isEmpty() ? null : events.getFirst(); }
        boolean closed() { return current()!=null && current().response().ended(); }
        boolean canSend() { return current()==null && latest && valid; }
    }
    public record Book(boolean canEdit, List<InventoryChange> changes, List<Tracking> quotes) {}

    private final ReSalesSignalMapper mapper;
    private final RealEstateSalesAccess access;
    private final ReOpportunityMapper opportunities;
    private final ReDailyQueueMapper queue;
    private final ObjectMapper json;

    public RealEstateSalesSignals(ReSalesSignalMapper mapper, RealEstateSalesAccess access,
            ReOpportunityMapper opportunities, ReDailyQueueMapper queue, ObjectMapper json) {
        this.mapper=mapper;
        this.access=access;
        this.opportunities=opportunities;
        this.queue=queue;
        this.json=json;
    }

    Book read(AuthPrincipal actor, ReOpportunityEntity row, List<ReShareGrantEntity> grants) {
        if (!Objects.equals(row.getOwnerUserId(),actor.userId()) && !access.canViewTeam(actor,row)) return null;
        return batch(actor,List.of(row),Map.of(row.getId(),grants),true).get(row.getId());
    }

    // The caller has already scoped and filtered the opportunities. Inventory alerts are personal.
    Map<Long,Book> batch(AuthPrincipal actor, List<? extends ReOpportunityEntity> rows,
                         Map<Long,List<ReShareGrantEntity>> grants, boolean history) {
        if (rows.isEmpty()) return Map.of();
        Map<Long,List<InventoryChange>> changes = new HashMap<>();
        if (RealEstateRoleAccess.has(actor,"ai","trade")) {
            var owned=rows.stream().filter(r -> Objects.equals(actor.userId(),r.getOwnerUserId())).toList();
            if (!owned.isEmpty()) changes=changes(actor,owned,grants);
        }
        var ids=rows.stream().map(ReOpportunityEntity::getId).toList();
        Map<Long,List<Tracking>> quotes = RealEstateRoleAccess.has(actor,"trade")
                ? tracking(mapper.quotes(actor.tenantId(),ids,history)) : Map.of();
        Map<Long,Book> result=new HashMap<>();
        for (var row:rows) {
            Long id=row.getId();
            if (changes.containsKey(id) || quotes.containsKey(id))
                result.put(id,new Book(Objects.equals(actor.userId(),row.getOwnerUserId()) && RealEstateRoleAccess.has(actor,"followup"),
                        changes.getOrDefault(id,List.of()), quotes.getOrDefault(id,List.of())));
        }
        return result;
    }

    private Map<Long,List<InventoryChange>> changes(AuthPrincipal actor, List<? extends ReOpportunityEntity> rows,
                                                    Map<Long,List<ReShareGrantEntity>> grants) {
        var profiles=rows.stream().collect(Collectors.toMap(ReOpportunityEntity::getId,r -> r));
        var votes=new HashMap<Long,RealEstatePendingFeedback.RoomVotes>();
        var favorites=new ArrayList<Favorite>();
        var ids=new ArrayList<Long>();
        for (var id:profiles.keySet()) {
            var shared=grants.getOrDefault(id,List.of());
            // If the upstream page is full, older exclusions may be missing. Withhold automatic suggestions.
            if (shared.size()>=100) continue;
            var v=RealEstatePendingFeedback.roomVotes(json,shared);
            v.positives().forEach((unit,since) -> favorites.add(new Favorite(id,unit,since)));
            votes.put(id,v);
            ids.add(id);
        }
        if (ids.isEmpty()) return Map.of();
        var candidates=mapper.changes(actor.tenantId(),actor.userId(),ids,favorites);
        if (candidates.isEmpty()) return Map.of();
        var relevant=candidates.stream().map(c->c.opportunityId).distinct().toList();
        var prefs=mapper.requirements(actor.tenantId(),relevant).stream()
                .collect(Collectors.groupingBy(RePreferenceEntity::getOpportunityId));
        Map<Long,List<InventoryChange>> result=new HashMap<>();
        Map<Long,ReMatchRequirements> filters=new HashMap<>();
        for (var c:candidates) {
            Long id=c.opportunityId;
            if (!votes.containsKey(id) || votes.get(id).rejected().contains(c.unitId)) continue;
            var criteria=filters.computeIfAbsent(id,k->ReMatchRequirements.from(profiles.get(k),
                    prefs.getOrDefault(k,List.of()),null,null,null));
            var change=match(c,criteria);
            if (change!=null) result.computeIfAbsent(id,k->new ArrayList<>()).add(change);
        }
        return result;
    }

    static InventoryChange match(Change c, ReMatchRequirements criteria) {
        // If a must-have could not be verified, leave it for manual matching.
        if (!criteria.questions().isEmpty() || !criteria.matchesChange(c.unitId,c.price,c.currency,c.areaSqm,c.productType,c.layoutText)) return null;
        boolean lower=c.beforePrice!=null && c.beforePrice.compareTo(c.price)>0;
        boolean crossed=lower && criteria.maxPrice()!=null && c.beforePrice.compareTo(criteria.maxPrice())>0;
        if ((!lower && !c.reopened) || (c.source==0 && !crossed)) return null;
        String reason=crossed ? "降至预算内" : lower ? "已降价" : "";
        if (c.reopened) reason=lower ? "重新可售 · "+reason : "重新可售";
        String evidence=switch(c.source) {
            case 4 -> "候补计划中的目标房号";
            case 3 -> "选房单中有人收藏或申请复看";
            case 2 -> "带看后列为意向房源";
            case 1 -> "该房号曾有获批报价";
            default -> "已登记为意向项目";
        };
        if (criteria.maxPrice()!=null) {
            var max=criteria.maxPrice();
            String ceiling="CNY".equals(c.currency) && max.compareTo(BigDecimal.valueOf(10000))>=0
                    ? max.movePointLeft(4).stripTrailingZeros().toPlainString()+" 万元" : max.stripTrailingZeros().toPlainString()+" "+c.currency;
            evidence+=" · 预算上限 "+ceiling;
        }
        return new InventoryChange(c.id,c.projectName,c.unitLabel,reason,evidence,c.changeTime,c.beforePrice,c.price,c.currency);
    }

    static Map<Long,List<Tracking>> tracking(List<Quote> rows) {
        var groups=rows.stream().collect(Collectors.groupingBy(q -> q.id,LinkedHashMap::new,Collectors.toList()));
        Map<Long,List<Tracking>> result=new HashMap<>();
        for (var group:groups.values()) {
            var q=group.getFirst();
            var events=group.stream().filter(r -> r.eventId!=null).map(r -> {
                var response=Response.valueOf(r.responseCode);
                return new Event(r.eventId,response,response.label,r.note,r.recordedAt,r.nextAt);
            }).toList();
            result.computeIfAbsent(q.opportunityId,k->new ArrayList<>()).add(new Tracking(q.id,q.unitId,q.priceVersion,
                    q.projectName,q.unitLabel,q.currency,q.amount,q.validUntil,q.valid,q.latest,events));
        }
        return result;
    }

    static Tracking find(Book book, ReQuoteEntity quote) {
        if (book==null || quote==null) return null;
        return book.quotes.stream().filter(q->q.quoteId.equals(quote.getId())).findFirst().orElse(null);
    }

    static RealEstateSalesBriefService.Plan quotePlan(Tracking q) {
        var e=q.current();
        if (!q.valid || !q.latest)
            return new RealEstateSalesBriefService.Plan("TRADE","复核原报价","记录原报价反馈，重新核价后再沟通。","房态、最新获批报价",null);
        if (e==null)
            return new RealEstateSalesBriefService.Plan("TRADE","获批报价待确认发出","核对房号和有效期，实际发送后登记发送方式和下次跟进时间。","获批报价单",null);
        String step=switch(e.response) {
            case BUDGET -> "核对超出预算的部分，准备预算内的备选房源。";
            case FAMILY -> "按约定准备家人关心的对比资料。";
            case QUESTION -> "逐项核实客户提出的问题，带上依据再答复。";
            case PROCEED -> "和客户确认下一步安排，成交进度以订单为准。";
            default -> "按登记的时间核实反馈，避免重复催问。";
        };
        return new RealEstateSalesBriefService.Plan("FOLLOW","报价跟进 · "+e.label,step,"报价记录、客户反馈",null);
    }

    @Transactional(isolation=Isolation.READ_COMMITTED)
    public void review(Long id, Long changeId) {
        var actor=AuthContext.get();
        RealEstateRoleAccess.require(actor,"ai","trade");
        access.lock(actor,id,true);
        var row=opportunities.selectById(id);
        var available=changes(actor,List.of(row),Map.of(id,queue.feedback(actor.tenantId(),List.of(id))));
        if (available.getOrDefault(id,List.of()).stream().noneMatch(c->c.id.equals(changeId))) throw changed();
        try {
            if (mapper.review(actor.tenantId(),id,changeId,actor.userId())!=1) throw changed();
        } catch (DuplicateKeyException duplicate) { throw changed(); }
    }

    @Transactional(isolation=Isolation.READ_COMMITTED)
    public void record(Long id, Request req) {
        var actor=AuthContext.get();
        RealEstateRoleAccess.require(actor,"trade");
        access.lock(actor,id,true);
        Long tenant=actor.tenantId();
        Long unit=mapper.lockQuoteUnit(tenant,id,req.quoteId);
        if (unit==null) throw changed();
        var quote=tracking(mapper.quotes(tenant,List.of(id),false)).getOrDefault(id,List.of()).stream()
                .filter(q->q.quoteId.equals(req.quoteId) && unit.equals(q.unitId)).findFirst().orElseThrow(RealEstateSalesSignals::changed);
        String note=validate(quote,req,LocalDateTime.now());
        try {
            if (mapper.append(tenant,id,req.quoteId,actor.userId(),req.previousId,req.response.name(),note,req.nextAt)!=1)
                throw changed();
        } catch (DuplicateKeyException duplicate) { throw changed(); }
    }

    static String validate(Tracking quote, Request req, LocalDateTime now) {
        Event prior=quote.current();
        if (!quote.quoteId.equals(req.quoteId) || !Objects.equals(req.previousId,prior==null ? 0L : prior.id)
                || quote.closed() || (prior==null)!=(req.response==Response.SENT)) throw changed();
        if (req.response==Response.SENT && (!quote.canSend() || quote.validUntil==null || !quote.validUntil.isAfter(now)))
            throw new BizException("QUOTE_STALE","报价已过期、已被替代或房态与价格已变，请先核实并重新报价");
        String note=Objects.toString(req.note,"").strip();
        if (note.isEmpty() || note.length()>360)
            throw new BizException("QUOTE_NOTE","请登记发送方式、实际反馈或跟进结果，最多 360 字");
        if (req.response.ended() ? req.nextAt!=null : req.nextAt==null || !req.nextAt.isAfter(now))
            throw new BizException("QUOTE_NEXT","请为进行中的报价选择未来的跟进时间，结束后不再安排提醒");
        return note;
    }

    private static BizException changed() {
        return new BizException("SALES_CHANGED","这条记录已变更或不属于该客户，请刷新档案核对");
    }
}
