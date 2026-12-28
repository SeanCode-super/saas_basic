package com.saasbasics.platform.modules.real_estate.service;

import com.saasbasics.platform.common.tenant.TenantFeatureProvider;
import com.saasbasics.platform.modules.real_estate.mapper.RePracticeMapper;
import com.saasbasics.platform.modules.real_estate.service.RealEstateAcquisition.Work;
import java.util.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Group observations by actual results. Do not copy customer narratives into other advisors' briefs. */
@Service
public class RealEstatePractice {
    @org.springframework.beans.factory.annotation.Autowired
    private RealEstateUsage edition;
    @org.springframework.beans.factory.annotation.Autowired
    @org.springframework.context.annotation.Lazy
    private RealEstateTeamProgress teamProgress;
    public record Channel(String channel,String topic,int works,int opens,int requests,int acquired,int contacted,int visited,int signed) {}
    public record Review(boolean team,List<Map<String,Object>> help,List<Map<String,Object>> advisors,
            List<Map<String,Object>> methods,List<Map<String,Object>> losses,List<Map<String,Object>> pipeline,
            List<Channel> content,RealEstateManagerHelp managerHelp,boolean teamProgress) {}

    private final RePracticeMapper practice;
    private final RealEstateOperationsService operations;
    private final RealEstateAcquisition acquisition;
    private final TenantFeatureProvider features;

    public RealEstatePractice(RePracticeMapper practice,RealEstateOperationsService operations,RealEstateAcquisition acquisition,
            TenantFeatureProvider features) {
        this.practice=practice;
        this.operations=operations;
        this.acquisition=acquisition;
        this.features=features;
    }

    @Transactional(readOnly=true)
    public Review review() {
        var a=RealEstateAdvisorDesk.actor();
        boolean team=RealEstateRoleAccess.managesOpportunities(a);
        var scope=operations.scope(a);
        var managerHelp=RealEstateManagerHelp.forUser(features,a,edition);
        boolean progress=teamProgress!=null && teamProgress.managedTeam(a);
        var params=new RePracticeMapper.ReviewScope(a.tenantId(),a.userId(),scope.all(),team,scope.departments(),
                managerHelp.request(),managerHelp.resolve(),progress);
        var help=managerHelp.visible()?RealEstateAdvisorDesk.withNullableFields(practice.pendingHelp(params),
                "topic","detail","deadline","title","advisor"):List.<Map<String,Object>>of();
        var advisors=practice.advisors(params);
        var methods=RealEstateAdvisorDesk.withNullableFields(practice.methods(params),"replacement","days");
        var losses=practice.losses(params);
        var pipeline=RealEstateAdvisorDesk.withNullableFields(practice.pipeline(params),
                "title","advisor","decisionDate","nextStep","due");
        var content=RealEstateRoleAccess.has(a,"create")?summarise(acquisition.works()):List.<Channel>of();
        return new Review(team,help,advisors,methods,losses,pipeline,content,managerHelp,progress && teamProgress.enabled(a));
    }

    private static List<Channel> summarise(List<Work> works) {
        Map<List<String>,int[]> groups=new LinkedHashMap<>();
        for (var w:works) {
            var row=groups.computeIfAbsent(List.of(w.channel(),w.topic()),k->new int[7]);
            row[0]++;row[1]+=w.opens();row[2]+=w.requests();row[3]+=w.acquired();row[4]+=w.contacted();
            row[5]+=w.visited();row[6]+=w.signed();
        }
        return groups.entrySet().stream().map(e->{var r=e.getValue();
            return new Channel(e.getKey().getFirst(),e.getKey().getLast(),r[0],r[1],r[2],r[3],r[4],r[5],r[6]);})
            .sorted(Comparator.comparingInt(Channel::signed).thenComparingInt(Channel::visited)
                    .thenComparingInt(Channel::contacted).reversed()).toList();
    }
}
