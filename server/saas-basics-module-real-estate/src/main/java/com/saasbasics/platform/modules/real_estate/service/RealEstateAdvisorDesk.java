package com.saasbasics.platform.modules.real_estate.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.common.tenant.TenantFeatureProvider;
import com.saasbasics.platform.modules.ai.api.AiGatewayFacade;
import com.saasbasics.platform.modules.real_estate.dto.ReSalesWorkbenchDtos.*;
import com.saasbasics.platform.modules.real_estate.entity.*;
import com.saasbasics.platform.modules.real_estate.mapper.*;
import jakarta.validation.constraints.*;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.*;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class RealEstateAdvisorDesk {
    @org.springframework.beans.factory.annotation.Autowired
    private RealEstateUsage edition;
    public record Action(@NotNull UUID key,@NotBlank @Pattern(regexp="HELP|RESOLVE|RIVAL|ROUND|ANSWER|BOOK|REVIEW") String kind,
            @Size(max=40) String topic,@NotBlank @Size(max=650) String detail,Long parent,Long grant,UUID ref,
            Long unit,LocalDateTime due,@DecimalMin("0") @DecimalMax("100000000000") BigDecimal price,
            @DecimalMin("0") @DecimalMax("100000") BigDecimal area,@Size(max=120) String source,
            LocalDate verified,LocalDate until,@Size(max=30) String step) {}
    public record Guest(long grant,String ref,String note,boolean revisit,String room,Long unit,String at,String received,
            String answer,String confirmed) {}
    public record Desk(String stage,String purpose,String obstacle,String next,LocalDateTime due,boolean replacement,
            List<Map<String,Object>> timeline,List<Map<String,Object>> rounds,List<Guest> inbox,
            List<Map<String,Object>> visits,List<Map<String,Object>> quotes,List<Map<String,Object>> commitments,
            RealEstateManagerHelp managerHelp,boolean deepAvailable) {
        public Desk(String stage,String purpose,String obstacle,String next,LocalDateTime due,boolean replacement,
                    List<Map<String,Object>> timeline,List<Map<String,Object>> rounds,List<Guest> inbox,
                    List<Map<String,Object>> visits,List<Map<String,Object>> quotes,List<Map<String,Object>> commitments,
                    RealEstateManagerHelp managerHelp) {
            this(stage,purpose,obstacle,next,due,replacement,timeline,rounds,inbox,visits,quotes,commitments,managerHelp,false);
        }
    }
    public record Brief(boolean ai,String advice) {}

    @org.springframework.beans.factory.annotation.Autowired
    private RealEstateModelRoute controlled;
    private final ReAdvisorDeskMapper deskMapper;
    private final ObjectMapper json;
    private final RealEstateSalesAccess access;
    private final RealEstateSecurityService security;
    private final ReOpportunityMapper opportunities;
    private final RealEstateProjectAndInventoryService stock;
    private final RealEstateFollowUpAndVisitService visits;
    private final ReShareGrantMapper grants;
    private final ObjectProvider<AiGatewayFacade> ai;
    private final TenantFeatureProvider features;

    public RealEstateAdvisorDesk(ReAdvisorDeskMapper deskMapper,ObjectMapper json,RealEstateSalesAccess access,
            RealEstateSecurityService security,ReOpportunityMapper opportunities,RealEstateProjectAndInventoryService stock,
            RealEstateFollowUpAndVisitService visits,ReShareGrantMapper grants,ObjectProvider<AiGatewayFacade> ai,
            TenantFeatureProvider features) {
        this.deskMapper=deskMapper; this.json=json; this.access=access; this.security=security; this.opportunities=opportunities;
        this.stock=stock; this.visits=visits; this.grants=grants; this.ai=ai; this.features=features;
    }
    static AuthPrincipal actor() {
        var a=AuthContext.get();
        RealEstateRoleAccess.require(a,"ai");
        RealEstateRoleAccess.require(a,"query");
        return a;
    }
    private static void check(boolean valid,String reason) {
        if (!valid) throw new BizException("RE_ADVISOR",reason);
    }
    private ReOpportunityEntity opportunity(AuthPrincipal a,long id,boolean lock) {
        var o=lock?opportunities.lockForNeeds(a.tenantId(),id):stock.requireOpportunity(a.tenantId(),id);
        check(o!=null && a.tenantId().equals(o.getTenantId()) && !Integer.valueOf(1).equals(o.getDeleted()),"客户不可见");
        security.requireOpportunityDetails(o,a);
        check((a.userId().equals(o.getOwnerUserId()) || access.canViewTeam(a,o))
                && !Integer.valueOf(1).equals(o.getInPool()) && !"SUMMARY_ONLY".equalsIgnoreCase(o.getVisibilityScope()),"无权查看该客户");
        return o;
    }
    private JsonNode parse(String raw) {
        try {return raw==null?json.createObjectNode():json.readTree(raw);}
        catch(Exception ignored){return json.createObjectNode();}
    }

    // MyBatis omits null map entries by default. Keep nullable response fields without changing global settings.
    static List<Map<String,Object>> withNullableFields(List<Map<String,Object>> rows, String... fields) {
        for (var row:rows) for (String field:fields) row.putIfAbsent(field,null);
        return rows;
    }

    @Transactional(readOnly=true)
    public Desk desk(long id) {
        var a=actor();
        var o=opportunity(a,id,false);
        boolean owner=a.userId().equals(o.getOwnerUserId());
        var managerHelp=RealEstateManagerHelp.forUser(features,a,edition).forOpportunity(a,o,access);
        long t=a.tenantId();
        var history=withNullableFields(deskMapper.history(t,id),
                "happened","beforeStage","afterStage","intent","summary","objection","nextStep");
        var events=withNullableFields(deskMapper.events(t,id,managerHelp.visible()),
                "topic","detail","facts","deadline","parent","unitId","room");
        var appointments=withNullableFields(deskMapper.appointments(t,id),
                "time","finished","project");
        var quotes=RealEstateRoleAccess.has(a,"trade")?withNullableFields(deskMapper.quotes(t,id),
                "unitId","amount","untilDate"):List.<Map<String,Object>>of();
        var commitments=withNullableFields(deskMapper.commitments(t,id,o.getOwnerUserId()),
                "title","due","kind");
        return new Desk(o.getStage(),o.getPurpose(),o.getBlockersText(),o.getNextAction(),o.getNextActionDueAt(),
                Integer.valueOf(1).equals(o.getOldHomeSaleDependent()),history,events,owner?inbox(t,id):List.of(),
                appointments,quotes,commitments,managerHelp,owner && controlled!=null && controlled.enabled("DEEP"));
    }

    private List<Guest> inbox(long tenant,long id) {
        var answers=deskMapper.answers(tenant,id);
        List<Guest> out=new ArrayList<>();
        var links=grants.selectList(new LambdaQueryWrapper<ReShareGrantEntity>()
                .eq(ReShareGrantEntity::getTenantId,tenant).eq(ReShareGrantEntity::getOpportunityId,id)
                .eq(ReShareGrantEntity::getRevoked,0).likeRight(ReShareGrantEntity::getShareToken,"PUB-")
                .gt(ReShareGrantEntity::getExpiresAt,LocalDateTime.now()).isNotNull(ReShareGrantEntity::getMemberFeedbackJson)
                .orderByDesc(ReShareGrantEntity::getId).last("LIMIT 100"));
        for (var link:links) for (var entry:RealEstateShareFeedback.entries(json,link).values()) {
            String ref=entry.get("requestRef");
            if (ref==null || entry.get("memberRef")==null || !"ADVISOR_ONLY".equals(entry.get("scope")) && !"GROUP".equals(entry.get("scope"))) continue;
            var payload=parse(entry.get("payload"));
            if (payload==null) continue;
            String note=payload.path("note").asText("").strip(),at=payload.path("visitAt").asText("");
            boolean revisit=payload.path("revisit").asBoolean();
            if (note.isBlank() && !revisit) continue;
            Long unit=payload.hasNonNull("visitUnit")?payload.path("visitUnit").asLong():null;
            String room=payload.path("room").asText("");
            if (unit!=null) for (var r:parse(entry.get("rooms"))) if (r.path("id").asLong()==unit)
                room=r.path("projectName").asText()+" "+r.path("unitLabel").asText();
            String reply="",booking="";
            for (var answer:answers) if (ref.equals(answer.get("ref"))) {
                if ("ANSWER".equals(answer.get("kind"))) reply=Objects.toString(answer.get("detail"),"");
                else booking=Objects.toString(answer.get("time"),"已处理");
            }
            out.add(new Guest(link.getId(),ref,note,revisit,room,unit,at,entry.get("receivedAt"),reply,booking));
        }
        out.sort(Comparator.comparing(Guest::received,Comparator.nullsLast(Comparator.reverseOrder())));
        return out;
    }

    @Transactional
    public boolean submit(long id,Action req) {
        var a=actor();
        long t=a.tenantId();
        var o=opportunity(a,id,true);
        boolean manager="RESOLVE".equals(req.kind());
        if (manager || "HELP".equals(req.kind()) || ("REVIEW".equals(req.kind()) && "经理陪谈".equals(req.step()))) {
            var managerHelp=RealEstateManagerHelp.forUser(features,a,edition).forOpportunity(a,o,access);
            if (!(manager ? managerHelp.resolve() : managerHelp.request())) {
                throw new BizException("FORBIDDEN","当前空间或岗位无权办理此操作");
            }
        }
        if (!manager) {
            check(a.userId().equals(o.getOwnerUserId()),"仅负责人可办理");
            RealEstateRoleAccess.require(a,"followup");
            if (!"REVIEW".equals(req.kind())) {
                var row=access.lock(a,id,true);
                check(!row.ordered,"已成交客户请使用售后服务");
            }
        }
        if (deskMapper.countAction(t,a.userId(),req.key().toString())>0) return false;
        var facts=new LinkedHashMap<String,Object>();
        String topic=Objects.toString(req.topic(),"").strip();
        Long unit=null,grantId=null,appointment=null,parent=null;
        String ref=null,member=null;
        String text=req.detail().strip();
        check(!text.isEmpty(),"请补充说明");
        switch (req.kind()) {
            case "HELP" -> {
                check(Set.of("陪访","谈判","案场核实","特批咨询").contains(topic) && req.due()!=null && req.due().isAfter(LocalDateTime.now()),
                        "请选择协助事项和未来期限");
                check(deskMapper.countPendingHelp(t,id,topic)==0,"同类协助正在处理中");
            }
            case "RESOLVE" -> {
                parent=req.parent();
                check(parent!=null && deskMapper.countHelpThread(t,id,parent)==1
                        && deskMapper.countHelpRequest(t,id,parent)==1,"该申请已处理或不存在");
                topic="经理回复";
            }
            case "ROUND" -> {
                check(req.unit()!=null && req.price()!=null && req.price().signum()>0 && !topic.isEmpty(),"请填写客户目标价、异议并选定房源");
                unit=req.unit();
                var current=live(t,unit);
                facts.put("list",current.get("price"));facts.put("target",req.price());
                facts.put("step",Objects.toString(req.step(),"待核实"));
                facts.put("version",current.get("version"));
            }
            case "RIVAL" -> {
                check(!topic.isEmpty() && req.price()!=null && req.price().signum()>0 && req.area()!=null && req.area().signum()>0
                    && req.source()!=null && !req.source().isBlank() && req.verified()!=null && !req.verified().isAfter(LocalDate.now())
                    && req.until()!=null && !req.until().isBefore(LocalDate.now()),"请核对竞品总价、面积、来源和有效期");
                facts.put("price",req.price());facts.put("area",req.area());facts.put("source",req.source());
                facts.put("verified",req.verified().toString());facts.put("until",req.until().toString());
            }
            case "REVIEW" -> {
                check(List.of("预算","通勤","户型","置换","家庭分歧","竞品","其他").contains(topic)
                    && req.step()!=null && List.of("共同复看","付款推演","补核资料","更换房源","经理陪谈","暂缓跟进").contains(req.step()),
                    "请选择实际卡点与采取的动作");
                facts.put("step",req.step());
                facts.put("stage",o.getStage());
                if ("竞品".equals(topic) && req.source()!=null) facts.put("destination",req.source().strip());
            }
            case "ANSWER","BOOK" -> {
                grantId=req.grant();
                check(grantId!=null && req.ref()!=null,"请选择反馈");
                var grant=grants.selectOne(new LambdaQueryWrapper<ReShareGrantEntity>()
                        .eq(ReShareGrantEntity::getTenantId,t).eq(ReShareGrantEntity::getId,grantId)
                        .eq(ReShareGrantEntity::getOpportunityId,id).eq(ReShareGrantEntity::getRevoked,0)
                        .gt(ReShareGrantEntity::getExpiresAt,LocalDateTime.now()).last("FOR UPDATE"));
                check(grant!=null,"链接已过期或撤回");
                ref=req.ref().toString();
                var entry=RealEstateShareFeedback.entries(json,grant).values().stream()
                        .filter(e->req.ref().toString().equals(e.get("requestRef")) && e.get("memberRef")!=null
                                && ("ADVISOR_ONLY".equals(e.get("scope"))||"GROUP".equals(e.get("scope"))))
                        .findFirst().orElseThrow(()->new BizException("RE_ADVISOR","客户已修改或撤回反馈，请刷新"));
                member=entry.get("memberRef");
                var data=parse(entry.get("payload"));
                check(deskMapper.countFeedbackAction(t,grantId,ref,req.kind())==0,"已处理，请刷新查看");
                if ("BOOK".equals(req.kind())) {
                    RealEstateRoleAccess.require(a,"visit");
                    check(data.path("revisit").asBoolean() && data.hasNonNull("visitAt") && "ADVISOR_ONLY".equals(entry.get("scope")),
                            "对方未选定复看时间");
                    unit=data.path("visitUnit").asLong();
                    var time=LocalDateTime.parse(data.path("visitAt").asText());
                    check(time.isAfter(LocalDateTime.now()) && time.equals(req.due()) && unit.equals(req.unit()),"时段已过或申请已改变，请重新核对");
                    check(jsonContains(grant.getUnitIdsJson(),unit),"房源不在本选房单内");
                    var current=live(t,unit);
                    topic="复看时间确认";text="已确认复看，请以最新日程为准";
                    appointment=book(t,id,member,grantId,time,unit,current);
                } else {
                    check(!data.path("note").asText("").isBlank() || data.path("revisit").asBoolean(),"已撤回该问题");
                    topic="顾问答复";
                }
            }
            default -> throw new BizException("RE_ADVISOR","不支持该操作");
        }
        try {
            deskMapper.insertEvent(new ReAdvisorDeskMapper.Event(t,id,a.userId(),req.kind(),topic,text,
                    json.writeValueAsString(facts),unit,parent,"HELP".equals(req.kind())?req.due():null,
                    grantId,member,ref,appointment,req.key().toString(),LocalDateTime.now()));
        } catch(com.fasterxml.jackson.core.JsonProcessingException e){throw new BizException("RE_ADVISOR","无法保存记录");}
        return true;
    }

    private boolean jsonContains(String ids,Long unit) {
        for (var item:parse(ids)) if (item.asLong()==unit) return true;
        return false;
    }
    private Map<String,Object> live(long t,long unit) {
        var rows=deskMapper.lockLiveUnit(t,unit);
        check(!rows.isEmpty(),"该房源需重新核验房态与价格");
        return rows.getFirst();
    }
    private long book(long t,long id,String member,long grant,LocalDateTime time,long unit,Map<String,Object> room) {
        var previous=deskMapper.lockActiveVisit(t,id,grant,member);
        if (!previous.isEmpty()) {
            var old=previous.getFirst();
            check(old.unit()==unit && "SCHEDULED".equals(old.status()),
                    "有在办预约，请先在带看日程核对房号及状态");
            var appt=old.appt();
            if (time.equals(old.startAt())) return appt;
            return visits.rescheduleVisit(appt,new RescheduleVisitRequest(time,time.plusHours(1),"家庭选房单改期",null,null,false,
                    "访客提交新时段，顾问已复核")).id();
        }
        var labels=List.of(room.get("label").toString());
        var invite=visits.createInvitation(new InvitationCreateRequest(id,"REVISIT",List.of(),"ONLINE","家庭选房单复看",
                time,room.get("location").toString(),null,room.get("code").toString(),null,labels));
        return visits.respondInvitation(invite.id(),new InvitationResponseRequest("ACCEPTED","已与访客核对",null,null,60,labels),null)
                .createdAppointmentId();
    }

    public Brief assist(long id) { return assist(id,false,null); }

    public Brief assist(long id,boolean deep,String key) {
        var data=desk(id);
        if (deep && (!data.deepAvailable() || key==null)) throw new BizException("DEEP_UNAVAILABLE","本次深度分析未授权");
        String reason="未检测到可用模型";
        try {
            var gateway=ai.getIfAvailable();
            if (gateway==null || (!deep && !gateway.hasUsableModel())) return localBrief(data,reason);
            // Structured, limited context. Do not send names, notes, guest content, amounts or addresses.
            var context=new LinkedHashMap<String,Object>();
            context.put("stage",data.stage());
            context.put("replacement",data.replacement());
            context.put("recentCompletedVisits",data.visits().stream()
                    .filter(v->("COMPLETED".equals(v.get("status"))||"LATE_COMPLETED".equals(v.get("status"))) && v.get("finished")!=null).count());
            context.put("validQuotes",data.quotes().stream().filter(q->"1".equals(String.valueOf(q.get("currentQuote")))).count());
            context.put("wantsVisit",data.inbox().stream().anyMatch(x->x.revisit() && x.confirmed().isBlank()));
            context.put("unanswered",data.inbox().stream().filter(x->!x.note().isBlank() && x.answer().isBlank()).count());
            context.put("openTasks",data.commitments().size());
            context.put("recentIntentLevels",data.timeline().stream().limit(4).map(x->Objects.toString(x.get("intent"),"未知")).toList());
            context.put("actions",data.rounds().stream().limit(6).map(x->x.get("kind")).toList());
            // No guest notes, names, purchase amounts or message bodies enter the model.
            if (deep) {
                context.put("rejectedCount",data.rounds().stream().filter(r->"REJECT".equals(r.get("kind"))).count());
                context.put("familiesResponded",data.inbox().size());
                context.put("completedActions",data.rounds().size());
            }
            String task=deep?"对照不同轮次的行为和反馈，给出推进证据、仍缺什么、两种可能解释与分别应问的问题，最后建议一次可执行的回访。300 字以内。":"";
            var command=new AiGatewayFacade.ChatCompletionCommand(null,deep?"RE_ADVISOR_DEEP":"RE_ADVISOR_DESK",List.of(
                    new AiGatewayFacade.ChatMessage("system","为置业顾问写一条内部建议，结合提供的阶段、变化和待办。用一句话讲证据，一句待核问题和一个建议动作。"+(deep?task:"150 字以内。")+"禁止推断动机、购买力、身份和成交概率，不承诺房态、政策或优惠，不代发消息。"),
                    new AiGatewayFacade.ChatMessage("user",json.writeValueAsString(context))),0.2,key);
            String reply=controlled!=null && controlled.applies()
                    ?controlled.advisor(command,id,()->{
                        var principal=actor();
                        var current=opportunity(principal,id,true);
                        if (!principal.userId().equals(current.getOwnerUserId()))
                            throw new BizException("USAGE_REVOKED","客户已交接，不可读取原建议");
                    }):gateway.complete(command).reply();
            desk(id);
            if(reply!=null && !reply.isBlank()) return new Brief(true,reply.substring(0,Math.min(400,reply.length())));
            reason="模型没有返回有效建议";
        } catch(BizException unavailable) {
            // Never expose remote error bodies or gateway credentials in the sales interface.
            if (unavailable.getCode().startsWith("USAGE_") || "AI_ROUTE_DENIED".equals(unavailable.getCode())) throw unavailable;
            reason=switch (unavailable.getCode()) {
                case "AI_PROVIDER_NOT_CONFIGURED" -> "模型通道未配置";
                case "AI_PROVIDER_UNAVAILABLE" -> providerFailure(unavailable.getMessage());
                default -> "平台暂未完成本次模型调用";
            };
        } catch(Exception unavailable) { reason="模型暂不可用"; }
        return localBrief(desk(id),reason);
    }

    static String providerFailure(String diagnostic) {
        String safe=Objects.toString(diagnostic,"");
        var status=java.util.regex.Pattern.compile("上游模型响应 HTTP ([1-5][0-9]{2})").matcher(safe);
        if(status.find()) {
            String code=status.group(1);
            return switch(code) {
                case "401","403" -> "模型服务未授权（HTTP "+code+"），请管理员核查通道";
                case "429" -> "模型服务受限（HTTP 429），请稍后重试";
                default -> "模型服务调用失败（HTTP "+code+"）";
            };
        }
        if(safe.contains("超时")) return "模型响应超时";
        if(safe.contains("模型调用异常")) return "模型请求未完成";
        return "模型服务调用失败";
    }

    static Brief localBrief(Desk data,String reason) {
        String text;
        if (data.inbox().stream().anyMatch(g->g.at()!=null && !g.at().isBlank() && g.confirmed().isBlank()))
            text="有未确认的复看时段。先核实房态、到场成员和顾问日程，再到家庭问答确认。";
        else if (data.inbox().stream().anyMatch(g->!g.note().isBlank() && g.answer().isBlank()))
            text="家庭选房单有未答复的留言。先逐项核实，再在原选房单回复。办完后检查是否还需安排复看。";
        else if (data.visits().stream().anyMatch(v->"SCHEDULED".equals(v.get("status"))||"CONFIRMED".equals(v.get("status"))))
            text="已有带看日程。先核对参与人和集合位置，再准备现场要验证的两项条件，无需重复邀约。";
        else if (!data.commitments().isEmpty())
            text="尚有未完成的承诺或跟进任务。先核对最早一项和交付时间，再跟客户确认是否解决了原问题。";
        else if (data.replacement())
            text="档案显示本次购买依赖旧房回款。先询问预计净回款和最晚付款日，再测算回款延迟的缺口。";
        else if (data.timeline().isEmpty())
            text="尚无有效沟通记录。先问清本次买房最希望解决的一个问题，再请客户确认预算和必须保留的条件。";
        else text="对照最近一次有效沟通，核实当时的顾虑是否仍存在，再约定下一次联系时间。";
        return new Brief(false,reason+"，以下为规则建议。"+text);
    }
}
