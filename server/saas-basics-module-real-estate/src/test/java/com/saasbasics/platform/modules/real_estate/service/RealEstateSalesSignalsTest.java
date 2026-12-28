package com.saasbasics.platform.modules.real_estate.service;

import static com.saasbasics.platform.modules.real_estate.service.RealEstateSalesSignals.*;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.modules.real_estate.dto.ReMatchRequirements;
import com.saasbasics.platform.modules.real_estate.entity.*;
import com.saasbasics.platform.modules.real_estate.mapper.*;
import com.saasbasics.platform.modules.real_estate.mapper.ReSalesSignalMapper.*;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.*;
import org.junit.jupiter.api.*;

class RealEstateSalesSignalsTest {
    final LocalDateTime now=LocalDateTime.now().withNano(0);
    final ReSalesSignalMapper mapper=mock(ReSalesSignalMapper.class);
    final RealEstateSalesAccess access=mock(RealEstateSalesAccess.class);
    final ReOpportunityMapper opportunities=mock(ReOpportunityMapper.class);
    final ReDailyQueueMapper queue=mock(ReDailyQueueMapper.class);
    final ObjectMapper json=new ObjectMapper();
    final RealEstateSalesSignals service=new RealEstateSalesSignals(mapper,access,opportunities,queue,json);
    final ReDailyQueueMapper.Row row=new ReDailyQueueMapper.Row();
    final Change c=new Change();
    final Quote q=new Quote();

    void login(String... permissions) {
        AuthContext.set(new AuthPrincipal(10L,10L,"t",1L,"a","a","TENANT","ENABLED",now.plusDays(1),
                List.of(permissions),List.of(),List.of(),List.of()));
    }

    @BeforeEach void setup() {
        login("biz_real_estate:query","biz_real_estate:followup","biz_real_estate:trade");
        row.setId(13L);
        row.setTenantId(10L);
        row.setOwnerUserId(1L);
        row.setBudgetCurrency("CNY");
        row.setBudgetMax(BigDecimal.valueOf(2300000));
        c.id=88L; c.opportunityId=13L; c.unitId=7L; c.currency="CNY"; c.source=2;
        c.beforePrice=BigDecimal.valueOf(2350000); c.price=BigDecimal.valueOf(2260000);
        c.layoutText="三室两厅"; c.areaSqm=BigDecimal.valueOf(98); c.productType="RESIDENTIAL";
        c.projectName="湖畔"; c.unitLabel="1202"; c.changeTime=now;
        q.id=25L; q.opportunityId=13L; q.unitId=7L; q.valid=true; q.latest=true; q.priceVersion=2;
        q.validUntil=now.plusDays(1); q.amount=c.price;
        when(mapper.quotes(eq(10L),eq(List.of(13L)),anyBoolean())).thenReturn(List.of(q));
        when(mapper.changes(eq(10L),eq(1L),eq(List.of(13L)),anyList())).thenReturn(List.of(c));
        when(opportunities.selectById(13L)).thenReturn(row);
    }

    @AfterEach void cleanup() { AuthContext.clear(); }

    RePreferenceEntity hard(String key,String content) {
        var p=new RePreferenceEntity(); p.setCategory(key); p.setContent(content);
        p.setOpportunityId(13L); p.setRequirementLevel("REQUIRED"); return p;
    }

    @Test void projectAloneRequiresActualBudgetCrossing() {
        var criteria=ReMatchRequirements.from(row,List.of(),null,null,null);
        c.source=0;
        assertThat(match(c,criteria).reason()).isEqualTo("降至预算内");
        c.beforePrice=BigDecimal.valueOf(2300000);
        assertThat(match(c,criteria)).isNull();
        c.source=1;
        assertThat(match(c,criteria).reason()).isEqualTo("已降价");
        c.beforePrice=c.price;
        assertThat(match(c,criteria)).isNull();
        c.reopened=true;
        assertThat(match(c,criteria).reason()).isEqualTo("重新可售");
        c.price=BigDecimal.valueOf(2300001);
        assertThat(match(c,criteria)).isNull();
    }

    @Test void hardLimitsCurrencyAndExcludedUnitsAreRespected() {
        var match=ReMatchRequirements.from(row,List.of(hard("AREA_MIN","98"), hard("LAYOUT","3室"),
                hard("PRODUCT","住宅")),null,null,null);
        assertThat(match(c,match)).isNotNull();
        c.layoutText="13室";
        assertThat(match(c,match)).isNull();
        c.layoutText="3 室";
        c.areaSqm=null;
        assertThat(match(c,match)).isNull();
        c.areaSqm=BigDecimal.valueOf(99); c.currency="USD";
        assertThat(match(c,match)).isNull();
        c.currency="CNY";
        assertThat(match(c,ReMatchRequirements.from(row,List.of(hard("EXCLUDED_UNIT_ID","7")),null,null,null))).isNull();
        assertThat(match(c,ReMatchRequirements.from(row,List.of(hard("LAYOUT","两室"),hard("LAYOUT","三室")),null,null,null))).isNull();
    }

    ReShareGrantEntity vote(String scope,String choice) throws Exception {
        var g=new ReShareGrantEntity();
        g.setShareToken("PUB-demo");
        var payload=json.writeValueAsString(Map.of("reactions",Map.of("1202",choice),"note","家庭私人留言"));
        var rooms=json.writeValueAsString(List.of(new ReShareGrantMapper.SharedRoom(7L,"湖畔","1202")));
        g.setMemberFeedbackJson(json.writeValueAsString(Map.of("device",Map.of(
                "scope",scope,"payload",payload,"receivedAt",now.minusDays(1).toString(),"rooms",rooms))));
        return g;
    }

    @Test void visibleExclusionWinsAndPrivateVotesStayPrivate() throws Exception {
        var shared=List.of(vote("ADVISOR_ONLY","FAVORITE"),vote("GROUP","EXCLUDE"));
        assertThat(service.read(AuthContext.get(),row,shared).changes()).isEmpty();
        assertThat(RealEstatePendingFeedback.roomVotes(json,List.of(vote("SELF_ONLY","FAVORITE"))).positives()).isEmpty();
        var visible=service.read(AuthContext.get(),row,List.of(vote("GROUP","FAVORITE")));
        assertThat(visible.changes()).hasSize(1);
        assertThat(visible.toString()).doesNotContain("家庭私人留言");
        verify(mapper).changes(10L,1L,List.of(13L),List.of(new Favorite(13L,7L,now.minusDays(1))));
    }

    @Test void managersCanReadOnlyAuthorizedQuotesAndReceiveNoOtherAdvisorsInventory() {
        row.setOwnerUserId(2L);
        assertThat(service.read(AuthContext.get(),row,List.of())).isNull();
        when(access.canViewTeam(AuthContext.get(),row)).thenReturn(true);
        var book=service.read(AuthContext.get(),row,List.of());
        assertThat(book.canEdit()).isFalse();
        assertThat(book.changes()).isEmpty();
        assertThat(book.quotes()).hasSize(1);
        verify(mapper,never()).changes(any(),any(),anyList(),anyList());
        login("biz_real_estate:query","biz_real_estate:ai");
        row.setOwnerUserId(1L);
        assertThat(service.read(AuthContext.get(),row,List.of()).quotes()).isEmpty();
        assertThatThrownBy(()->service.record(13L,request(0L,Response.SENT))).isInstanceOf(BizException.class);
    }

    @Test void reviewRechecksVisibilityExclusionsAndEventIdentity() {
        assertThatThrownBy(()->service.review(13L,87L)).isInstanceOf(BizException.class);
        verify(mapper,never()).review(any(),any(),any(),any());
        when(mapper.review(10L,13L,88L,1L)).thenReturn(1,0);
        service.review(13L,88L);
        assertThatThrownBy(()->service.review(13L,88L)).isInstanceOf(BizException.class);
        verify(access,times(3)).lock(AuthContext.get(),13L,true);
    }

    Request request(long previous,Response response) {
        return new Request(25L,previous,response,"  已与客户核实  ",response.ended() ? null : now.plusHours(3));
    }
    Tracking quote() { return tracking(List.of(q)).get(13L).getFirst(); }
    void sent() { q.eventId=61L; q.responseCode="SENT"; q.nextAt=now.plusDays(2); q.note="微信发送"; }

    @Test void approvalDoesNotImplyDeliveryAndEachVersionHasItsOwnHistory() {
        assertThat(quote().current()).isNull();
        assertThat(quote().canSend()).isTrue();
        assertThatThrownBy(()->validate(quote(),request(0,Response.BUDGET),now)).isInstanceOf(BizException.class);
        assertThat(validate(quote(),request(0,Response.SENT),now)).isEqualTo("已与客户核实");
        q.validUntil=now;
        assertThatThrownBy(()->validate(quote(),request(0,Response.SENT),now)).isInstanceOf(BizException.class);
        q.validUntil=now.plusDays(1); q.latest=false;
        assertThatThrownBy(()->validate(quote(),request(0,Response.SENT),now)).isInstanceOf(BizException.class);
        sent(); q.valid=false;
        assertThat(validate(quote(),request(61L,Response.FAMILY),now)).isNotBlank();
        assertThat(quotePlan(quote()).action()).isEqualTo("TRADE");
        assertThatThrownBy(()->validate(quote(),request(61L,Response.SENT),now)).isInstanceOf(BizException.class);
        assertThatThrownBy(()->validate(quote(),request(60L,Response.FAMILY),now)).isInstanceOf(BizException.class);
    }

    @Test void feedbackRequiresRealNotesAndFutureFollowupUnlessEnded() {
        sent();
        for (var req:List.of(new Request(25L,61L,Response.PROCEED,"  ",now.plusDays(1)),
                new Request(25L,61L,Response.FAMILY,"等家人",now),
                new Request(25L,61L,Response.NO_REPLY,"未接通",null),
                new Request(25L,61L,Response.CLOSED,"结束",now.plusHours(1))))
            assertThatThrownBy(()->validate(quote(),req,now)).isInstanceOf(BizException.class);
        assertThat(validate(quote(),request(61,Response.DECLINED),now)).isNotBlank();
        q.responseCode="DECLINED";
        assertThatThrownBy(()->validate(quote(),request(61,Response.QUESTION),now)).isInstanceOf(BizException.class);
    }

    @Test void writeGuardsOwnershipQuoteBindingAndLostRace() {
        var req=request(0,Response.SENT);
        when(mapper.lockQuoteUnit(10L,13L,25L)).thenReturn(null,6L);
        assertThatThrownBy(()->service.record(13L,req)).isInstanceOf(BizException.class);
        assertThatThrownBy(()->service.record(13L,req)).isInstanceOf(BizException.class);
        verify(mapper,never()).append(any(),any(),any(),any(),any(),any(),any(),any());
        when(mapper.lockQuoteUnit(10L,13L,25L)).thenReturn(7L);
        when(mapper.append(10L,13L,25L,1L,0L,"SENT","已与客户核实",req.nextAt())).thenReturn(1,0);
        service.record(13L,req);
        assertThatThrownBy(()->service.record(13L,req)).isInstanceOf(BizException.class);
        verify(access,times(4)).lock(AuthContext.get(),13L,true);
    }

    @Test void dueQuoteAndRoomCanCoexistWithAPromiseAndVisit() {
        sent(); q.nextAt=now.minusHours(1);
        row.scheduled=new ReVisitAppointmentEntity(); row.scheduled.setScheduledStartAt(now);
        var base=RealEstateDailyQueueService.candidate(row,new RealEstateSalesBriefService.Feedback(false,false),now);
        var promise=new ReWorkPlanEntity(); promise.setStatus("TODO"); promise.setScheduledStartAt(now); promise.setTitle("答复车位问题");
        var promised=RealEstateDailyQueueService.withPromises(row,base,List.of(promise),now);
        var result=RealEstateDailyQueueService.withSignals(row,promised,service.read(AuthContext.get(),row,List.of()),now);
        assertThat(result.code()).isEqualTo("OVERDUE");
        assertThat(result.signalLines().toString()).contains("报价 #25","降至预算内");
        assertThat(result.promiseLines().toString()).contains("车位");
        assertThat(result.commitment()+result.reason()).contains("带看");
    }

    @Test void openQuoteIsNotADormantOrUncontactedLead() {
        var r=new ReDailyQueueMapper.RadarRow();
        r.actionable=true;
        r.contactedAt=now.minusDays(15);
        assertThat(RealEstateFeedAiService.dormant(r,now)).isTrue();
        r.quotePending=true;
        assertThat(RealEstateFeedAiService.dormant(r,now)).isFalse();
        r.contactedAt=null;
        assertThat(RealEstateAiConversionService.advice(r,now)).isNull();
    }

    @Test void scheduledFutureFeedbackDoesNotCreateGenericContactToday() {
        sent();
        var book=new Book(true,List.of(),List.of(quote()));
        var base=RealEstateDailyQueueService.candidate(row,new RealEstateSalesBriefService.Feedback(false,false),now);
        assertThat(RealEstateDailyQueueService.withSignals(row,base,book,now)).isNull();
        q.nextAt=now;
        var due=RealEstateDailyQueueService.withSignals(row,null,new Book(true,List.of(),List.of(quote())),now);
        assertThat(due.priority()).isZero();
    }
}
