package com.saasbasics.platform.modules.real_estate.service;

import static com.saasbasics.platform.modules.real_estate.service.RealEstateCustomerPromises.*;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.modules.real_estate.entity.*;
import com.saasbasics.platform.modules.real_estate.mapper.*;
import com.saasbasics.platform.modules.real_estate.mapper.ReDailyQueueMapper.RadarRow;
import com.saasbasics.platform.modules.real_estate.dto.ReAdvisorAiDtos.*;
import com.saasbasics.platform.modules.real_estate.dto.ReProjectAndTradeDtos.*;
import com.saasbasics.platform.modules.real_estate.dto.ReOperationsDtos.Member;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.*;
import org.junit.jupiter.api.*;

class RealEstateCustomerPromisesTest {
    final ReWorkPlanMapper mapper = mock(ReWorkPlanMapper.class);
    final RealEstateSalesAccess access = mock(RealEstateSalesAccess.class);
    final RealEstateCustomerPromises service = new RealEstateCustomerPromises(mapper,access);
    final RadarRow row = new RadarRow();
    final LocalDateTime now = LocalDateTime.now().withSecond(0).withNano(0);
    final List<ReWorkPlanEntity> records = new ArrayList<>();

    @BeforeEach void setup() {
        AuthContext.set(new AuthPrincipal(10L,10L,"t",1L,"a","a","TENANT","ENABLED",now.plusDays(1),
                List.of("biz_real_estate:query","biz_real_estate:followup"),List.of(),List.of(),List.of()));
        row.setId(7L);
        row.setTenantId(10L);
        row.setOwnerUserId(1L);
        row.actionable = true;
        when(access.lock(AuthContext.get(),7L,true)).thenReturn(row);
        when(mapper.promises(10L,7L)).thenReturn(records);
        when(mapper.insert(any(ReWorkPlanEntity.class))).thenAnswer(inv -> {
            ReWorkPlanEntity plan = inv.getArgument(0);
            plan.setId((long) records.size()+1);
            records.add(plan);
            return 1;
        });
        when(mapper.closePromise(eq(10L),eq(7L),anyLong(),eq(1L),anyString(),anyString(),any())).thenAnswer(inv -> {
            var plan = records.get((int)(long)(Long)inv.getArgument(2)-1);
            if (!"TODO".equals(plan.getStatus())) return 0;
            plan.setStatus(inv.getArgument(4));
            plan.setResultNote(inv.getArgument(5));
            return 1;
        });
    }
    @AfterEach void clear() { AuthContext.clear(); }

    private Request create(String name) {
        return new Request(Action.CREATE,null,name,now.plusHours(2),null,Source.VISIT);
    }

    @Test void answerOnlyTheSelectedItemAndRejectStaleSubmissions() {
        service.change(7L,create("车位"));
        service.change(7L,create("物业费"));
        var answer = new Request(Action.ANSWER,1L,null,null," 已向客户说明车位可以租用 ",null);
        var book = service.change(7L,answer);
        assertThat(book.items()).extracting(Item::status).containsExactly("DONE","TODO");
        assertThat(book.items().getFirst().note()).isEqualTo("已向客户说明车位可以租用");
        assertThat(book.items().getLast().source()).isEqualTo("带看");
        assertThatThrownBy(() -> service.change(7L,answer)).isInstanceOf(BizException.class);
        assertThatThrownBy(() -> service.change(7L,new Request(Action.CANCEL,99L,null,null,"其他客户",null)))
                .isInstanceOf(BizException.class);
    }

    @Test void rescheduleRetainsPreviousDeadlineAndRequiresAReason() {
        service.change(7L,create("采光"));
        var due = now.plusDays(2);
        assertThatThrownBy(() -> service.change(7L,new Request(Action.POSTPONE,1L,null,due," ",null)))
                .isInstanceOf(BizException.class);
        var result = service.change(7L,new Request(Action.POSTPONE,1L,"不应替换",due,"改约现场实测",Source.MANUAL));
        assertThat(result.items()).extracting(Item::dueAt).containsExactly(now.plusHours(2),due);
        assertThat(result.items()).extracting(Item::status).containsExactly("DEFERRED_NEXT_DAY","TODO");
        assertThat(result.items().getLast().priorId()).isOne();
        assertThat(result.items().getLast().source()).isEqualTo("带看");
        assertThat(result.items().getLast().title()).isEqualTo("采光");
        assertThat(result.items().getFirst().note()).isEqualTo("改约现场实测");
    }

    @Test void rejectsEmptyPastDuplicateAndRacingChanges() {
        assertThatThrownBy(() -> service.change(7L,create(" "))).isInstanceOf(BizException.class);
        assertThatThrownBy(() -> service.change(7L,new Request(Action.CREATE,null,"车位",now,null,null)))
                .isInstanceOf(BizException.class);
        service.change(7L,create("车位"));
        assertThatThrownBy(() -> service.change(7L,create(" 车位 "))).isInstanceOf(BizException.class);
        doReturn(0).when(mapper).closePromise(anyLong(),anyLong(),anyLong(),anyLong(),anyString(),anyString(),any());
        assertThatThrownBy(() -> service.change(7L,new Request(Action.POSTPONE,1L,null,now.plusDays(1),"新约定",null)))
                .isInstanceOf(BizException.class);
        assertThat(records).hasSize(1);
    }

    @Test void readOnlyForManagersAndNoAccessForOtherAdvisors() {
        row.setOwnerUserId(3L);
        assertThat(service.read(AuthContext.get(),row,now)).isNull();
        when(access.canViewTeam(AuthContext.get(),row)).thenReturn(true);
        assertThat(service.read(AuthContext.get(),row,now).canEdit()).isFalse();
        var opps=mock(ReOpportunityMapper.class);
        when(opps.lockForNeeds(10L,7L)).thenReturn(row);
        var queue=mock(ReDailyQueueMapper.class);
        var gate=new RealEstateSalesAccess(opps,queue,null,mock(RealEstateSecurityService.class));
        assertThatThrownBy(() -> gate.lock(AuthContext.get(),7L,true)).isInstanceOf(BizException.class);
        assertThatThrownBy(() -> gate.lock(AuthContext.get(),7L,false)).isInstanceOf(BizException.class);
        verifyNoInteractions(queue);
    }

    @Test void scheduledVisitIsNotCompletedAndDormantScreenExcludesOpenCommitments() {
        row.scheduled = true;
        row.contactedAt = now.minusDays(15);
        var totals = new RealEstateAiConversionService.Milestones();
        totals.add(row);
        assertThat(totals.visited).isZero();
        assertThat(totals.quoted).isZero();
        assertThat(totals.contacted).isOne();
        assertThat(RealEstateAiConversionService.advice(row,now)).isNull();
        assertThat(RealEstateFeedAiService.dormant(row,now)).isFalse();
        row.scheduled = false;
        assertThat(RealEstateFeedAiService.dormant(row,now)).isTrue();
        row.visitedAt = now.minusDays(2);
        assertThat(RealEstateFeedAiService.dormant(row,now)).isFalse();
        row.visitedAt = null;
        row.promisePending = true;
        row.filed = true;
        assertThat(RealEstateFeedAiService.dormant(row,now)).isFalse();
        assertThat(RealEstateAiConversionService.advice(row,now)).isNull();
        row.promisePending = false;
        row.setNextActionDueAt(now.plusHours(1));
        assertThat(RealEstateFeedAiService.dormant(row,now)).isFalse();
        assertThat(RealEstateAiConversionService.advice(row,now)).isNull();
    }

    @Test void internalReviewCannotOverwriteCustomerAgreementOrRunTwice() {
        row.setNextAction("原回访");
        row.setNextActionDueAt(now.minusDays(1));
        when(access.lock(AuthContext.get(),7L,false)).thenReturn(row);
        var notifications = mock(ReNotificationRouteMapper.class);
        when(notifications.insert(any(ReNotificationRouteEntity.class))).thenReturn(1);
        var radar = new RealEstateAiConversionService(null,access,mapper,notifications,null,null);
        radar.nudgeConversion(7L,new RealEstateAiConversionService.ConversionNudgeRequest("假优惠","已成功申请"));
        assertThat(records.getFirst().getTaskType()).isEqualTo("INTERNAL_REVIEW");
        assertThat(records.getFirst().getTitle()).doesNotContain("假优惠","已成功申请");
        assertThat(row.getNextAction()).isEqualTo("原回访");
        assertThat(row.getNextActionDueAt()).isEqualTo(now.minusDays(1));
        row.nudgePending = true;
        assertThatThrownBy(() -> radar.nudgeConversion(7L,null)).isInstanceOf(BizException.class);
        assertThat(records).hasSize(1);
    }

    @Test void previewCannotBeSentAndConfirmedRoomsAreRechecked() {
        var ai = mock(ReAdvisorAiMapper.class);
        when(ai.findOpportunityDetail(10L,7L)).thenReturn(Map.of("owner_user_id",1L,"customer_name","内部称呼"));
        var matching = mock(RealEstateTradeAndMatchService.class);
        var unit = mock(UnitResponse.class);
        when(unit.id()).thenReturn(32L);
        when(unit.unitLabel()).thenReturn("1202");
        when(unit.totalPrice()).thenReturn(new BigDecimal("1234567"));
        when(unit.currency()).thenReturn("CNY");
        var room = new AiMatchedUnitItem(unit,"江岸","内部备注",List.of(),List.of());
        when(matching.matchUnitsForOpportunity(any(),any())).thenReturn(new AiMatchUnitResponse(7L,"","",List.of(room)));
        var advisor = new RealEstateAdvisorAiService(ai,matching,access,null,null,null,null,null,null,mock(ReAdvisorAgentMapper.class));
        assertThat(advisor.generateProposalCard(7L,null).wechatShareText()).isEmpty();
        var card = advisor.generateProposalCard(7L,new AdvisorProposalCardRequest(30,20,3.25,List.of(32L)));
        assertThat(card.wechatShareText()).contains("江岸 1202","1234567元","30%","20 年","3.25%","试算","\n")
                .doesNotContain("内部称呼","内部备注","98折","\\n");
        verify(matching).matchUnitsForOpportunity(any(),eq(List.of(32L)));
        assertThatThrownBy(() -> advisor.generateProposalCard(7L,new AdvisorProposalCardRequest(30,20,3.25,List.of(31L,32L))))
                .isInstanceOf(BizException.class);
        assertThatThrownBy(() -> advisor.generateProposalCard(7L,new AdvisorProposalCardRequest(30,20,3.25,List.of())))
                .isInstanceOf(BizException.class);
    }

    @Test void crmSyncWithOriginalDateDoesNotRescheduleOrCreateSpecialTasks() {
        var ai = mock(ReAdvisorAiMapper.class);
        when(ai.findOpportunityDetail(10L,7L)).thenReturn(Map.of("owner_user_id",1L,"next_action_due_at",now.plusDays(3)));
        var advisor = new RealEstateAdvisorAiService(ai,null,access,null,null,null,null,null,new com.fasterxml.jackson.databind.ObjectMapper(),mock(ReAdvisorAgentMapper.class));
        var req = new CrmSyncApplyRequest(null,null,null,null,null,null,null,null,null,
                "新约定",now.plusDays(2).toString(),null,false,null,false,null);
        assertThatThrownBy(() -> advisor.applyCrmAutoSync(7L,req)).isInstanceOf(BizException.class);
        verify(ai).findOpportunityDetail(10L,7L);
        verifyNoMoreInteractions(ai);
        var plan = new CrmSyncWorkPlanCandidate("内部资料核实","PROMISE_MANUAL",now.plusDays(1).toLocalDate().toString(),
                now.plusDays(1).toString(),"HIGH");
        var normal = new CrmSyncApplyRequest(null,null,null,null,null,null,null,null,null,
                null,null,null,true,plan,true,"内部备注");
        advisor.applyCrmAutoSync(7L,normal);
        verify(ai).insertWorkPlan(argThat(w -> "FOLLOW_UP".equals(w.get("taskType"))));
        verify(ai).insertFollowUp(argThat(f -> f.get("nextDueAt")==null));
    }

    @Test void rescueDelegatesToAcceptanceFlowOnlyForPermittedMembers() {
        var feed = mock(ReFeedAiMapper.class);
        var transfers = mock(RealEstatePoolAndTransferService.class);
        var operations = mock(RealEstateOperationsService.class);
        var service = new RealEstateFeedAiService(feed,access,transfers,null,null,operations,null,null);
        assertThatThrownBy(() -> service.rescueReassign(7L,6L)).isInstanceOf(BizException.class);
        verifyNoInteractions(feed,transfers);
        AuthContext.set(new AuthPrincipal(10L,10L,"t",1L,"a","a","TENANT","ENABLED",now.plusDays(1),
                List.of("biz_real_estate:query","biz_real_estate:manage","biz_real_estate:assign"),List.of(),List.of(),List.of()));
        when(operations.scope(any())).thenReturn(new RealEstateOperationsService.Scope(false,1L,List.of(10L)));
        when(feed.eligibleForTransfer(10L,7L,List.of(10L))).thenReturn(7L);
        when(feed.findOpportunityBasic(10L,7L)).thenReturn(Map.of("owner_user_id",3L));
        when(operations.member(any(),eq(6L))).thenReturn(new Member(6L,"乙",20L,"店外"),new Member(6L,"乙",10L,"本店"));
        assertThatThrownBy(() -> service.rescueReassign(7L,6L)).isInstanceOf(BizException.class);
        verifyNoInteractions(transfers);
        service.rescueReassign(7L,6L);
        verify(transfers).assignOrTransfer(eq(7L),argThat(r -> r.toUserId().equals(6L)));
    }
}
