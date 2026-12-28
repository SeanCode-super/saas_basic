package com.saasbasics.platform.modules.real_estate.service;

import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.modules.real_estate.entity.ReOpportunityEntity;
import com.saasbasics.platform.modules.real_estate.entity.ReWorkPlanEntity;
import com.saasbasics.platform.modules.real_estate.mapper.ReWorkPlanMapper;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.LocalDateTime;
import java.util.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Ordinary contacts and internal reviews cannot close an explicit customer commitment. */
@Service
public class RealEstateCustomerPromises {
    public enum Action { CREATE, ANSWER, POSTPONE, CANCEL }
    public enum Source { MANUAL, VISIT, MESSAGE, CALL, OBSTACLE }
    public record Request(@NotNull Action action, Long planId, @Size(max=180) String title,
                          LocalDateTime dueAt, @Size(max=240) String note, Source source) {}
    public record Item(Long id, String title, LocalDateTime dueAt, String status, String source, String note,
                       boolean overdue, LocalDateTime resolvedAt, Long priorId) {}
    public record Book(boolean canEdit, List<Item> items) {}

    private final ReWorkPlanMapper plans;
    private final RealEstateSalesAccess access;

    public RealEstateCustomerPromises(ReWorkPlanMapper plans, RealEstateSalesAccess access) {
        this.plans = plans;
        this.access = access;
    }

    static boolean reserved(String type) {
        return type != null && type.strip().toUpperCase(Locale.ROOT).startsWith("PROMISE_");
    }

    static String source(String type) {
        return switch(type) {
            case "PROMISE_VISIT" -> "带看";
            case "PROMISE_MESSAGE" -> "选房留言";
            case "PROMISE_CALL" -> "沟通记录";
            case "PROMISE_OBSTACLE" -> "成交障碍";
            default -> "手动登记";
        };
    }

    Book read(AuthPrincipal actor, ReOpportunityEntity opp, LocalDateTime now) {
        boolean owner = Objects.equals(actor.userId(),opp.getOwnerUserId());
        if (!owner && !access.canViewTeam(actor,opp)) return null;
        var rows = plans.promises(actor.tenantId(),opp.getId());
        return new Book(owner && RealEstateRoleAccess.has(actor,"followup"),rows.stream().map(p -> {
            boolean pending = "TODO".equals(p.getStatus());
            return new Item(p.getId(),p.getTitle(),p.getScheduledStartAt(),p.getStatus(),source(p.getTaskType()),
                    pending ? p.getCarryOverReason() : p.getResultNote(),
                    pending && !p.getScheduledStartAt().isAfter(now),pending ? null : p.getUpdatedAt(),p.getCarryOverFromId());
        }).toList());
    }

    @Transactional
    public Book change(Long id, Request req) {
        var actor = AuthContext.get();
        RealEstateRoleAccess.require(actor,"followup");
        var opp = access.lock(actor,id,true);
        var now = LocalDateTime.now();
        var rows = plans.promises(actor.tenantId(),id);
        boolean create = req.action()==Action.CREATE;
        boolean move = req.action()==Action.POSTPONE;
        String note = Objects.toString(req.note(),"").strip();
        String title = Objects.toString(req.title(),"").strip();
        String type = "PROMISE_" + Objects.requireNonNullElse(req.source(),Source.MANUAL).name();
        if (create && (title.isBlank() || req.planId()!=null))
            throw new BizException("PROMISE_TITLE","请填写承诺事项");
        ReWorkPlanEntity prior = null;
        if (!create) {
            prior = rows.stream().filter(r -> r.getId().equals(req.planId()) && "TODO".equals(r.getStatus()))
                    .findFirst().orElseThrow(RealEstateCustomerPromises::changed);
            if (note.isBlank()) throw new BizException("PROMISE_NOTE","请登记实际答复或变更原因");
            title = prior.getTitle();
            type = prior.getTaskType();
        }
        LocalDateTime due = req.dueAt()==null ? null : req.dueAt().withSecond(0).withNano(0);
        if (create || move) {
            if (due==null || !due.isAfter(now) || due.getYear()>9999)
                throw new BizException("PROMISE_DATE","请选择未来的答复时间");
            if (move && due.equals(prior.getScheduledStartAt()))
                throw new BizException("PROMISE_SAME","请选择新的答复时间");
            for (var row : rows) {
                if ("TODO".equals(row.getStatus()) && row.getTitle().equals(title) && row!=prior)
                    throw new BizException("PROMISE_EXISTS","已有同名待答复承诺，可直接改期");
            }
        }
        if (!create) {
            String state = switch(req.action()) {
                case ANSWER -> "DONE";
                case CANCEL -> "CANCELLED";
                case POSTPONE -> "DEFERRED_NEXT_DAY";
                default -> throw changed();
            };
            if (plans.closePromise(actor.tenantId(),id,prior.getId(),actor.userId(),state,note,now)!=1) throw changed();
        }
        if (create || move) {
            var plan = new ReWorkPlanEntity();
            plan.setTenantId(actor.tenantId());
            plan.setOwnerUserId(actor.userId());
            plan.setOpportunityId(id);
            plan.setTaskType(type);
            plan.setTitle(title);
            plan.setStatus("TODO");
            plan.setScheduledStartAt(due);
            plan.setPlanDate(due.toLocalDate());
            plan.setRemindAt(due.minusMinutes(15));
            plan.setReminderActive(1);
            plan.setAllDay(0);
            plan.setPriority("HIGH");
            if (move) {
                plan.setCarryOverFromId(prior.getId());
                plan.setCarryOverReason(note);
            }
            plan.setCreatedAt(now);
            plan.setUpdatedAt(now);
            plan.setCreatedBy(actor.userId());
            plan.setUpdatedBy(actor.userId());
            plan.setDeleted(0);
            plan.setVersion(1);
            if (plans.insert(plan)!=1) throw changed();
        }
        return read(actor,opp,now);
    }

    private static BizException changed() {
        return new BizException("PROMISE_CHANGED","该事项已变更，请刷新客户档案");
    }
}
