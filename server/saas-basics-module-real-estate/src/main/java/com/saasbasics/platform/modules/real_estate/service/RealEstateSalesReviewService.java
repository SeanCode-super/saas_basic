package com.saasbasics.platform.modules.real_estate.service;

import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.modules.real_estate.dto.ReProjectAndTradeDtos.UnitUpsertItem;
import com.saasbasics.platform.modules.real_estate.dto.ReV13Dtos.NotificationDispatchRequest;
import com.saasbasics.platform.modules.real_estate.entity.ReUnitEntity;
import com.saasbasics.platform.modules.real_estate.mapper.ReSalesReviewMapper;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.*;
import java.util.*;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class RealEstateSalesReviewService {
    private final ReSalesReviewMapper mapper;
    private final RealEstateOperationsService operations;
    private final ObjectProvider<RealEstateV13CompletionService> notices;
    public RealEstateSalesReviewService(ReSalesReviewMapper mapper,RealEstateOperationsService operations,ObjectProvider<RealEstateV13CompletionService> notices) {
        this.mapper=mapper;this.operations=operations;this.notices=notices;
    }
    public record Report(LocalDate from,LocalDate through,String timezone,long due,long fulfilled,long cancelled,long walkIns,
                         BigDecimal attendancePercent,long signed,long rescinded,long netSigned,List<Map<String,Object>> units) {}
    private long count(Map<String,Object> values,String key) {return ((Number)values.get(key)).longValue();}
    public Report report(LocalDate from,LocalDate through,Long project) {
        AuthPrincipal user=AuthContext.get();
        if(from==null || through==null || through.isBefore(from) || through.isAfter(from.plusYears(1)))
            throw new BizException("REPORT_PERIOD","请选择不超过一年的起止日期");
        String zoneName=mapper.timezone(user.tenantId());
        var zone=ZoneId.of(zoneName);var now=LocalDateTime.now(zone);var end=through.plusDays(1).atStartOfDay();
        var start=from.atStartOfDay();var until=end.isBefore(now)?end:now;var scope=operations.scope(user);
        var visit=mapper.attendance(user.tenantId(),scope,start,end,until,project);
        var orders=mapper.transactions(user.tenantId(),scope,start,until,project);
        long due=count(visit,"due"),fulfilled=count(visit,"fulfilled"),signed=count(orders,"signed"),rescinded=count(orders,"rescinded");
        return new Report(from,through,zoneName,due,fulfilled,count(visit,"cancelled"),count(visit,"walkIns"),
                due==0?null:BigDecimal.valueOf(fulfilled*100).divide(BigDecimal.valueOf(due),2,RoundingMode.HALF_UP),
                signed,rescinded,signed-rescinded,mapper.feedback(user.tenantId(),scope,start,until,project));
    }
    @Transactional public void unitDecision(long visit,String label,String decision,String reason) {
        var unit=mapper.visitUnit(AuthContext.get().tenantId(),visit,label);
        if(unit==null)throw new BizException("VISIT_UNIT_SCOPE","该房号不在本次接待项目中");
        unitDecision(visit,unit,decision,reason);
    }
    @Transactional
    public void unitDecision(long visit,long unit,String decision,String reason) {
        if(decision==null || !Set.of("CONSIDERING","PASS","INTERESTED").contains(decision) || reason==null ||
           !Set.of("PRICE","LAYOUT","SURROUNDINGS","OTHER","UNKNOWN").contains(reason))
            throw new BizException("VISIT_UNIT_INPUT","请选择本套房的结果和原因");
        var user=AuthContext.get();
        if(mapper.addUnitDecision(user.tenantId(),user.userId(),visit,unit,decision,reason)==0)
            throw new BizException("VISIT_UNIT_SCOPE","只能记录本人有接待权限的实际带看房号");
    }
    @Transactional
    public void assign(long unit,long assignee,String title,LocalDate date) {
        var user=AuthContext.get();
        if(title==null || title.isBlank() || title.length()>160 || date==null)throw new BizException("REVIEW_TASK","请填写核查事项和完成日期");
        if(mapper.assignReviewTask(user.tenantId(),operations.scope(user),assignee,unit,title.trim(),date)!=1)
            throw new BizException("REVIEW_SCOPE","该人员或房号不在本次授权范围");
    }
    public void propose(long tenant,long user,ReUnitEntity unit,UnitUpsertItem item) {
        if(mapper.sameProposal(tenant,unit,item)==null)mapper.addProposal(tenant,user,unit,item);
    }
    public List<Map<String,Object>> proposals(long project){return mapper.proposals(AuthContext.get().tenantId(),project);}
    @Transactional
    public void decide(long id,boolean approve,String note) {
        var user=AuthContext.get();
        if(note==null || note.isBlank() || note.length()>300)throw new BizException("PRICE_NOTE","请填写审核依据");
        RealEstateRoleAccess.require(user,"team","governance");
        Long unit=mapper.lockProposal(user.tenantId(),id);
        if(unit==null)throw new BizException("PRICE_CLOSED","变价草稿已处理或不存在");
        if(approve){
            if(mapper.applyProposal(user.tenantId(),id)!=1)throw new BizException("PRICE_VERSION","房价已更新，请重新核价");
            var dispatcher=notices.getObject();
            for(var target:mapper.recipients(user.tenantId(),unit)){
                dispatcher.dispatchNotification(new NotificationDispatchRequest("UNIT_PRICE_CHANGED",target.get("userId"),target.get("opportunityId"),Math.toIntExact(id),
                  "关注房源的价格已更新","请打开销控表核对新的价格。",false,null,null));
            }
            dispatcher.invalidateRecommendationsForUnit(user.tenantId(),unit,"房源价格经复核已更新");
        }
        mapper.decideProposal(user.tenantId(),id,user.userId(),approve?"APPROVED":"REJECTED",note.trim());
    }
}
