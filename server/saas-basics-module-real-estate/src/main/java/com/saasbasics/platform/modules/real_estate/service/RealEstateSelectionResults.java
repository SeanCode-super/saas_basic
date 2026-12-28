package com.saasbasics.platform.modules.real_estate.service;

import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.modules.real_estate.mapper.ReSelectionResultsMapper;
import java.math.BigDecimal;
import java.util.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** One observation per first confirmed opportunity/unit pair. Never use compensation to rank homes. */
@Service
public class RealEstateSelectionResults {
    private final ReSelectionResultsMapper results;
    private final RealEstateOperationsService operations;
    public RealEstateSelectionResults(ReSelectionResultsMapper results,RealEstateOperationsService operations) {
        this.results=results;
        this.operations=operations;
    }

    public record Metrics(String dimension,String name,Long projectId,int presented,int customers,int visits,int quotes,
            int orders,int signed,int passed,int inactive,Double daysToSign,BigDecimal cash,BigDecimal commission) {}
    public record Report(int days,boolean team,boolean canTeam,Metrics total,List<Metrics> groups) {}
    private static class Bucket {
        final String dimension,name;
        final Long project;
        final Set<Long> customers=new HashSet<>();
        int count,visits,quotes,orders,signed,passed,inactive;
        long hours;
        BigDecimal cash=BigDecimal.ZERO,commission=BigDecimal.ZERO;
        Bucket(String dimension,String name,Long project) {this.dimension=dimension;this.name=name;this.project=project;}
        Metrics metrics(boolean showCash,boolean showCommission) {
            return new Metrics(dimension,name,project,count,customers.size(),visits,quotes,orders,signed,passed,inactive,
                    signed==0?null:Math.round(hours*10.0/24/signed)/10.0,showCash?cash:null,showCommission?commission:null);
        }
    }

    @Transactional(readOnly=true)
    public Report report(int period,boolean requested) {
        var a=AuthContext.get();
        RealEstateRoleAccess.require(a,"query");
        RealEstateRoleAccess.require(a,"ai");
        var scope=operations.scope(a);
        boolean canTeam=RealEstateRoleAccess.managesOpportunities(a) && RealEstateRoleAccess.has(a,"analytics","team","manage");
        boolean team=requested && canTeam;
        boolean cash=scope.all() && RealEstateRoleAccess.has(a,"cash_review");
        boolean commission=scope.all() && RealEstateRoleAccess.has(a,"commission_review")
                || !team && RealEstateRoleAccess.has(a,"commission_self");
        int days=List.of(30,90,180,365).contains(period)?period:90;
        var groups=new LinkedHashMap<String,Bucket>();
        var total=new Bucket("all","全部",null);
        var query=new ReSelectionResultsMapper.ReportScope(a.tenantId(),a.userId(),days,team,scope.all(),
                scope.departments(),cash,commission);
        results.forEachDelivery(query,context->{
            var row=context.getResultObject();
            var project=groups.computeIfAbsent("p"+row.projectId(),k->new Bucket("project",row.projectName(),row.projectId()));
            var advisor=groups.computeIfAbsent("a"+row.advisorId(),k->new Bucket("advisor",row.advisor(),null));
            var type=groups.computeIfAbsent("l"+row.layoutName(),k->new Bucket("layout",row.layoutName(),null));
            for (var b:List.of(total,project,advisor,type)) {
                b.count++;
                b.customers.add(row.opportunityId());
                if (row.visited()) b.visits++;
                if (row.quoted()) b.quotes++;
                if (row.subscribed()) b.orders++;
                if (row.signTime()!=null) {b.signed++;b.hours+=row.cycleHours();}
                if (!row.subscribed() && row.passed()) b.passed++;
                else if (!row.visited() && !row.quoted() && !row.subscribed() && row.aged()) b.inactive++;
                if (cash) b.cash=b.cash.add(row.net());
                if (commission) b.commission=b.commission.add(row.paid());
            }
        });
        return new Report(days,team,canTeam,total.metrics(cash,commission),
                groups.values().stream().map(x->x.metrics(cash,commission)).sorted(Comparator.comparingInt(Metrics::presented).reversed()).toList());
    }
}
