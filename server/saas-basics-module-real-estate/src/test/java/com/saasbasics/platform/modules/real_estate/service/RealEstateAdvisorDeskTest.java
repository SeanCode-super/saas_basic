package com.saasbasics.platform.modules.real_estate.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.modules.ai.api.AiGatewayFacade;
import org.mockito.ArgumentCaptor;
import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.common.tenant.TenantFeatureProvider;
import com.saasbasics.platform.modules.real_estate.entity.ReOpportunityEntity;
import com.saasbasics.platform.modules.real_estate.entity.ReShareGrantEntity;
import com.saasbasics.platform.modules.real_estate.mapper.ReAdvisorDeskMapper;
import com.saasbasics.platform.modules.real_estate.mapper.RePracticeMapper;
import com.saasbasics.platform.modules.real_estate.mapper.ReOpportunityMapper;
import com.saasbasics.platform.modules.real_estate.mapper.ReShareGrantMapper;
import com.saasbasics.platform.modules.real_estate.mapper.ReDailyQueueMapper.RadarRow;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.ObjectProvider;
import com.saasbasics.platform.modules.real_estate.mapper.ReManagementAiMapper;
import com.saasbasics.platform.modules.real_estate.mapper.ReConversionLookupMapper;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

class RealEstateAdvisorDeskTest {
    private final RealEstateOperationsService operations=mock(RealEstateOperationsService.class);
    private final RealEstateSalesAccess sales=mock(RealEstateSalesAccess.class);
    private final RealEstateProjectAndInventoryService stock=mock(RealEstateProjectAndInventoryService.class);
    private final RealEstateSecurityService security=mock(RealEstateSecurityService.class);
    private final ReAdvisorDeskMapper deskMapper=mock(ReAdvisorDeskMapper.class);
    private final RePracticeMapper practiceMapper=mock(RePracticeMapper.class);
    private final ObjectMapper json=new ObjectMapper();
    private final ReOpportunityMapper mapper=mock(ReOpportunityMapper.class);
    private final TenantFeatureProvider features=mock(TenantFeatureProvider.class);
    private final RealEstateAdvisorDesk desk=new RealEstateAdvisorDesk(deskMapper,json,sales,security,mapper,stock,null,
            mock(ReShareGrantMapper.class),null,features);

    private AuthPrincipal login(String... actions) {
        var permissions=Arrays.stream(actions).map(x->"biz_real_estate:"+x).toList();
        var a=new AuthPrincipal(1L,10L,"t",2L,"advisor","advisor","TENANT","ENABLED",
                LocalDateTime.now().plusDays(1),permissions,List.of(),List.of(),List.of());
        AuthContext.set(a);
        when(operations.scope(a)).thenReturn(new RealEstateOperationsService.Scope(false,a.userId(),List.of(4L)));
        return a;
    }
    @AfterEach void cleanup() { AuthContext.clear(); }

    private ReOpportunityEntity opportunity(AuthPrincipal a, long owner) {
        var o=new ReOpportunityEntity();
        o.setTenantId(a.tenantId());
        o.setOwnerUserId(owner);
        o.setVisibilityScope("FULL");
        o.setInPool(0);
        o.setDeptId(4L);
        when(stock.requireOpportunity(a.tenantId(),7L)).thenReturn(o);
        when(mapper.lockForNeeds(a.tenantId(),7L)).thenReturn(o);
        return o;
    }

    private RealEstateAdvisorDesk.Action assistance(String kind) {
        return new RealEstateAdvisorDesk.Action(UUID.randomUUID(),kind,"REVIEW".equals(kind)?"预算":"陪访","约看",
                "RESOLVE".equals(kind)?19L:null,null,null,null,LocalDateTime.now().plusHours(2),
                null,null,null,null,null,"经理陪谈");
    }

    @Test void companyNeedsBothExplicitEditionAndAddOnAndCurrentTenantRole() {
        var a=login("query","ai","followup");
        opportunity(a,a.userId());
        when(features.getEffectiveFeatures(a.tenantId())).thenReturn(Set.of("real_estate.workspace.company","*"),
                Set.of("real_estate.workspace.company","real_estate.manager_help"),
                Set.of("real_estate.workspace.personal","real_estate.manager_help","*"));
        assertThat(desk.desk(7).managerHelp()).isEqualTo(RealEstateManagerHelp.NONE);
        assertThat(desk.desk(7).managerHelp()).isEqualTo(new RealEstateManagerHelp(true,false));
        // A previously authorized desk is not a grant to submit after an edition change.
        assertThatThrownBy(()->desk.submit(7,assistance("HELP"))).isInstanceOf(BizException.class);
        verify(features,times(3)).getEffectiveFeatures(a.tenantId());
        verify(features,never()).hasFeature(anyLong(),anyString());
        verify(deskMapper).events(a.tenantId(),7L,false);
        verify(deskMapper).events(a.tenantId(),7L,true);
        verify(sales,never()).lock(any(),anyLong(),anyBoolean());
    }

    @Test void noWildcardBypassForPersonalTeamGroupOrMalformedEditions() {
        var a=new AuthPrincipal(1L,10L,"t",2L,"admin","admin","TENANT","ENABLED",
                LocalDateTime.now().plusDays(1),List.of("*"),List.of("real_estate.workspace.company",
                "real_estate.manager_help"),List.of(),List.of());
        AuthContext.set(a);
        var o=opportunity(a,a.userId());
        when(sales.canViewTeam(a,o)).thenReturn(true);
        for (String marker:List.of("real_estate.workspace.personal","real_estate.workspace.team",
                "real_estate.workspace.group","real_estate.workspace.unknown","real_estate.workspace.*",
                "saas.real_estate.workspace.personal","real_estate.workspace")) {
            when(features.getEffectiveFeatures(a.tenantId())).thenReturn(Set.of("*","saas.real_estate.all",
                    "real_estate.workspace.company",marker,"real_estate.manager_help"));
            for (String kind:List.of("HELP","RESOLVE","REVIEW")) {
                assertThatThrownBy(()->desk.submit(7,assistance(kind))).isInstanceOf(BizException.class)
                        .extracting(ex->((BizException)ex).getCode()).isEqualTo("FORBIDDEN");
            }
        }
        verifyNoInteractions(deskMapper);
    }

    @Test void incompleteNewMarkersAndMissingOrDisabledTenantsFailClosed() {
        var a=login("query","ai","followup","team");
        when(features.getEffectiveFeatures(a.tenantId())).thenReturn(Set.of(),Set.of("dashboard"),
                Set.of("real_estate","real_estate.manager_help"), Set.of("real_estate.workspace.company","saas.real_estate.all"));
        for (int i=0;i<4;i++) assertThat(RealEstateManagerHelp.forUser(features,a)).isEqualTo(RealEstateManagerHelp.NONE);
        when(features.getEffectiveFeatures(a.tenantId())).thenReturn(null);
        assertThat(RealEstateManagerHelp.forUser(features,a)).isEqualTo(RealEstateManagerHelp.NONE);
        verifyNoInteractions(deskMapper);
    }

    @Test void legacyAndCompanyAdvisorsCanRequestOnlyForTheirOwnCustomer() {
        var a=login("query","ai","followup");
        var o=opportunity(a,a.userId());
        when(features.getEffectiveFeatures(a.tenantId())).thenReturn(Set.of("real_estate","saas.real_estate.all"),
                Set.of("real_estate.workspace.company","real_estate.manager_help"));
        when(sales.lock(a,7L,true)).thenReturn(new RadarRow());
        assertThat(desk.submit(7,assistance("HELP"))).isTrue();
        assertThat(desk.submit(7,assistance("HELP"))).isTrue();
        assertThatThrownBy(()->desk.submit(7,assistance("RESOLVE"))).isInstanceOf(BizException.class);
        o.setOwnerUserId(55L);
        assertThatThrownBy(()->desk.submit(7,assistance("HELP"))).isInstanceOf(BizException.class);
        verify(deskMapper,times(2)).insertEvent(argThat(event->event.tenant()==a.tenantId() && event.actor()==a.userId()
                && event.opportunity()==7 && "HELP".equals(event.kind()) && event.deadline()!=null && event.parent()==null));
    }

    @Test void managerCannotResolveOutsideTeamOrPretendToBeCustomerOwner() {
        var a=login("query","ai","team","followup");
        var o=opportunity(a,55L);
        when(features.getEffectiveFeatures(a.tenantId())).thenReturn(Set.of("real_estate.workspace.company","real_estate.manager_help"));
        assertThatThrownBy(()->desk.submit(7,assistance("RESOLVE"))).isInstanceOf(BizException.class);
        when(sales.canViewTeam(a,o)).thenReturn(true);
        assertThatThrownBy(()->desk.submit(7,assistance("HELP"))).isInstanceOf(BizException.class);
        verifyNoInteractions(deskMapper);
        assertThat(desk.desk(7).managerHelp()).isEqualTo(new RealEstateManagerHelp(false,true));
        when(deskMapper.countHelpThread(a.tenantId(),7L,19L)).thenReturn(1);
        when(deskMapper.countHelpRequest(a.tenantId(),7L,19L)).thenReturn(1);
        assertThat(desk.submit(7,assistance("RESOLVE"))).isTrue();
        verify(deskMapper).insertEvent(argThat(event->event.tenant()==a.tenantId() && event.actor()==a.userId()
                && event.opportunity()==7 && "RESOLVE".equals(event.kind()) && event.deadline()==null && event.parent()==19));
    }

    @Test void practiceDoesNotLoadHelpWhenEditionOrRoleRevoked() {
        var a=login("query","ai","team","followup");
        when(features.getEffectiveFeatures(a.tenantId())).thenReturn(Set.of("real_estate.workspace.personal",
                "real_estate.manager_help","*"),Set.of("real_estate.workspace.company","real_estate.manager_help"));
        var practice=new RealEstatePractice(practiceMapper,operations,mock(RealEstateAcquisition.class),features);
        var first=practice.review();
        assertThat(first.managerHelp()).isEqualTo(RealEstateManagerHelp.NONE);
        assertThat(first.help()).isEmpty();
        login("query","ai");
        var second=practice.review();
        assertThat(second.managerHelp()).isEqualTo(RealEstateManagerHelp.NONE);
        assertThat(second.help()).isEmpty();
        verify(practiceMapper,never()).pendingHelp(any());
        verify(practiceMapper,times(2)).methods(argThat(scope->!scope.resolveHelp() && !scope.requestHelp()));
    }

    @Test void managerPracticeChecksResolutionPerRowInTheSameDepartmentScopeAsTheQueue() {
        var a=login("query","ai","team","followup");
        when(features.getEffectiveFeatures(a.tenantId())).thenReturn(Set.of("real_estate.workspace.company","real_estate.manager_help"));
        var practice=new RealEstatePractice(practiceMapper,operations,mock(RealEstateAcquisition.class),features);
        assertThat(practice.review().managerHelp()).isEqualTo(new RealEstateManagerHelp(true,true));
        var scope=new RePracticeMapper.ReviewScope(a.tenantId(),a.userId(),false,true,List.of(4L),true,true);
        verify(practiceMapper).pendingHelp(scope);
        verify(practiceMapper).advisors(scope);
        verify(practiceMapper).methods(scope);
        verify(practiceMapper).losses(scope);
        verify(practiceMapper).pipeline(scope);
    }

    @Test void onlyVisibleCustomersAreReadableAndOnlyOwnersCanRecord() {
        login("query");
        assertThatThrownBy(()->desk.desk(7)).isInstanceOf(BizException.class);
        var a=login("ai","query","team","followup");
        var o=new ReOpportunityEntity();
        o.setTenantId(a.tenantId());
        o.setOwnerUserId(77L);
        when(stock.requireOpportunity(a.tenantId(),7L)).thenReturn(o);
        when(mapper.lockForNeeds(a.tenantId(),7L)).thenReturn(o);
        assertThatThrownBy(()->desk.desk(7)).isInstanceOf(BizException.class);
        when(sales.canViewTeam(a,o)).thenReturn(true);
        o.setVisibilityScope("SUMMARY_ONLY");
        assertThatThrownBy(()->desk.desk(7)).isInstanceOf(BizException.class);
        o.setVisibilityScope("FULL");
        o.setInPool(1);
        assertThatThrownBy(()->desk.desk(7)).isInstanceOf(BizException.class);
        o.setInPool(0);
        var action=new RealEstateAdvisorDesk.Action(UUID.randomUUID(),"REVIEW","预算","核实",null,null,null,null,
                null,null,null,null,null,null,"共同复看");
        assertThatThrownBy(()->desk.submit(7,action)).isInstanceOf(BizException.class).hasMessageContaining("负责人");
        verifyNoInteractions(deskMapper);
    }

    @Test void sendsOnlyEvidenceFlagsToTheModelAndChecksSuccessSeparatelyFromFallback() {
        ObjectProvider<AiGatewayFacade> provider=mock(ObjectProvider.class);
        var gateway=mock(AiGatewayFacade.class);
        when(provider.getIfAvailable()).thenReturn(gateway);
        when(gateway.hasUsableModel()).thenReturn(true);
        when(gateway.complete(any())).thenReturn(new AiGatewayFacade.ChatCompletionOutput(
                "test","stub","先核实复看时段",10,10,10L));
        var assistant=spy(new RealEstateAdvisorDesk(deskMapper,json,sales,security,mapper,stock,null,null,provider,features));
        var inbox=new RealEstateAdvisorDesk.Guest(55,"private-request","private-text",true,"private-room",11L,
                "2027-01-11T10:00:00",null,"","");
        var sample=new RealEstateAdvisorDesk.Desk("VISITED","private-purpose","private-barrier","private-next",null,true,
                List.of(Map.of("intent","A","summary","private-summary")),List.of(Map.of("kind","HELP","detail","private-help")),
                List.of(inbox),List.of(Map.of("status","SCHEDULED","project","private-project")),
                List.of(Map.of("currentQuote",1,"amount",6399900)),List.of(),new RealEstateManagerHelp(true,false));
        doReturn(sample).when(assistant).desk(90);
        assertThat(assistant.assist(90)).isEqualTo(new RealEstateAdvisorDesk.Brief(true,"先核实复看时段"));
        var captured=ArgumentCaptor.forClass(AiGatewayFacade.ChatCompletionCommand.class);
        verify(gateway).complete(captured.capture());
        var payload=captured.getValue().messages().getLast().content();
        assertThat(payload).contains("\"wantsVisit\":true","\"validQuotes\":1","\"recentCompletedVisits\":0")
                .doesNotContain("private","6399900","2027-01-11");
        when(gateway.hasUsableModel()).thenReturn(false);
        var fallback=assistant.assist(90);
        assertThat(fallback.ai()).isFalse();
        assertThat(fallback.advice()).contains("规则建议","复看时段");
    }

    @Test void unavailableModelNeverLeaksDiagnosticsOrFabricatesAnAnswer() {
        var notice=RealEstateAdvisorDesk.providerFailure("上游模型响应 HTTP 401 [secret internal provider details]");
        assertThat(notice).contains("401").doesNotContain("secret","internal");
        var example=new RealEstateAdvisorDesk.Desk("NEW",null,null,null,null,false,List.of(),List.of(),List.of(),
                List.of(Map.of("status","SCHEDULED")),List.of(),List.of(),RealEstateManagerHelp.NONE);
        var output=RealEstateAdvisorDesk.localBrief(example,notice);
        assertThat(output.ai()).isFalse();
        assertThat(output.advice()).contains("规则建议","已有带看日程");
    }

    @Test void answeringDoesNotBookAndOldRepliesCannotCloseNewRequests() throws Exception {
        var g=new ReShareGrantEntity();
        g.setShareToken("PUB-example");
        String data=json.writeValueAsString(Map.of("note","到访","revisit",true,"visitAt","2027-02-04T09:00:00","visitUnit",9));
        g.setMemberFeedbackJson(json.writeValueAsString(Map.of("browser",Map.of("receivedAt","2026-12-01T12:00:00",
                "rooms","[{\"id\":9,\"projectName\":\"A\",\"unitLabel\":\"101\"}]","requestRef","fresh","payload",data,"scope","ADVISOR_ONLY"))));
        var pending=RealEstateSelection.family(json,List.of(g),new HashMap<>(),new HashMap<>(),Set.of("fresh:ANSWER","old:BOOK"));
        assertThat(pending.signals().getFirst().revisit()).isTrue();
        assertThat(pending.signals().getFirst().unitId()).isEqualTo(9L);
        assertThat(pending.signals().getFirst().note()).isEmpty();
        var done=RealEstateSelection.family(json,List.of(g),new HashMap<>(),new HashMap<>(),Set.of("fresh:ANSWER","fresh:BOOK"));
        assertThat(done.signals()).noneMatch(s->s.revisit()||!s.note().isEmpty());
        var history=RealEstateSelection.family(json,List.of(g),new HashMap<>(),new HashMap<>());
        assertThat(history.signals().getFirst().note()).isEqualTo("到访");
        assertThat(RealEstateShareFeedback.visible(json,g,false,"other")).isEmpty();
    }

    @Test void filteringByStoreDoesNotDowngradeAnAuthorizedCompanyReader() {
        var actor = login("analytics");
        when(operations.scope(actor)).thenReturn(new RealEstateOperationsService.Scope(true,actor.userId(),List.of()));
        var db = mock(ReManagementAiMapper.class);
        var mgmt = new RealEstateManagementAiService(db,operations,null,null,null,json);
        var all = new ReManagementAiMapper.Access(actor.tenantId(), actor.userId(), true, List.of());
        when(db.history(all,4L)).thenReturn(List.of(Map.of("id",44L, "dept_id",4L, "created_by_name","同事")));
        assertThat(mgmt.listBriefingHistory(4L)).hasSize(1);
        verify(db).history(all,4L);
        when(operations.scope(actor)).thenReturn(new RealEstateOperationsService.Scope(false,actor.userId(),List.of(8L)));
        assertThatThrownBy(() -> mgmt.listBriefingHistory(4L)).isInstanceOf(BizException.class);
    }

    @Test void staleAiSessionCannotCallModelsOrRetrieveExternalKnowledge() {
        var actor = login("query","analytics","ai");
        var reports = mock(ReManagementAiMapper.class);
        var lookup = mock(ReConversionLookupMapper.class);
        var knowledge = mock(RealEstateKnowledgeRagBridge.class);
        ObjectProvider<AiGatewayFacade> provider = mock(ObjectProvider.class);
        var mgmt = new RealEstateManagementAiService(reports,operations,null,knowledge,provider,json);
        var service = new RealEstateAiConversionService(lookup,null,null,null,provider,json);
        when(reports.monthlyOpportunities(any(),any(),any())).thenReturn(List.of(Map.of("stage","LOST")));
        mgmt.analyzeLossAttribution(null,"2026-12");
        mgmt.scanRiskRadar(null);
        service.extractLeadFromChat(new RealEstateAiConversionService.LeadExtractRequest("本周看房","微信"));
        verify(reports,atLeastOnce()).aiEnabled(actor.tenantId(),actor.userId());
        verify(lookup).aiEnabled(actor.tenantId(),actor.userId());
        verifyNoInteractions(provider,knowledge);
    }

    @Test void chatTextNeverFlowsIntoAnAuthorizedDraftSuggestion() {
        var actor = login("query","ai");
        var lookup = mock(ReConversionLookupMapper.class);
        when(lookup.aiEnabled(actor.tenantId(),actor.userId())).thenReturn(true);
        ObjectProvider<AiGatewayFacade> provider = mock(ObjectProvider.class);
        var gateway = mock(AiGatewayFacade.class);
        when(provider.getIfAvailable()).thenReturn(gateway);
        var service = new RealEstateAiConversionService(lookup,null,null,null,provider,json);
        service.extractLeadFromChat(new RealEstateAiConversionService.LeadExtractRequest(
                "张女士 13800000001 想看房，担心采光。不要转发这句","私密渠道"));
        var captured = ArgumentCaptor.forClass(AiGatewayFacade.ChatCompletionCommand.class);
        verify(gateway).complete(captured.capture());
        assertThat(captured.getValue().messages().toString()).contains("采光")
                .doesNotContain("张女士","13800000001","不要转发这句","私密渠道");
    }

    @Test void knownBudgetsOnlyInScopedCalendarMonthAndCompletedOrdersOverrideStaleStages() {
        var a=login("query","team","ai");
        var db=mock(ReManagementAiMapper.class);
        var mgmt=new RealEstateManagementAiService(db,operations,null,mock(RealEstateKnowledgeRagBridge.class),
                mock(ObjectProvider.class),json);
        var start=LocalDateTime.of(2026,12,1,0,0);
        List<Map<String,Object>> rows=List.of(
                Map.of("stage","LOST","budget_max",new BigDecimal("1000000"),"budget_currency","CNY"),
                Map.of("stage","LOST","budget_max",new BigDecimal("2000000"),"budget_currency","USD"),
                Map.of("stage","LOST"),
                Map.of("stage","CONTACTED","has_order",1,"visit_cnt",2),
                Map.of("stage","SIGNED","visit_cnt",1));
        var access = new ReManagementAiMapper.Access(a.tenantId(), a.userId(), false, List.of(4L));
        when(db.monthlyOpportunities(access, start, start.plusMonths(1))).thenReturn(rows);
        var result=mgmt.analyzeLossAttribution(null,"2026-12");
        assertThat(result.totalAnalyzedOpportunities()).isEqualTo(5);
        assertThat(result.stalledOrLostCount()).isEqualTo(3);
        assertThat(result.unknownBudgetCount()).isEqualTo(2);
        assertThat(result.atRiskGmv()).isEqualByComparingTo("1000000");
        assertThat(result.visitedNotSubscribedCount()).isZero();
        assertThatThrownBy(()->mgmt.analyzeLossAttribution(null,"2026-13")).isInstanceOf(BizException.class);
        assertThatThrownBy(()->mgmt.analyzeLossAttribution(77L,"2026-12")).isInstanceOf(BizException.class);
    }
}
