package com.saasbasics.platform.modules.real_estate.service;

import static com.saasbasics.platform.modules.real_estate.service.RealEstateDailyQueueService.*;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.modules.real_estate.entity.*;
import com.saasbasics.platform.modules.real_estate.mapper.*;
import com.saasbasics.platform.modules.real_estate.mapper.ReDailyQueueMapper.Row;
import com.saasbasics.platform.modules.real_estate.service.RealEstateSalesBriefService.Feedback;
import java.time.LocalDateTime;
import java.util.*;
import java.util.stream.LongStream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.AfterEach;

class RealEstateDailyQueueTest {
    final LocalDateTime now = LocalDateTime.of(2026,12,25,10,0);
    final Feedback none = new Feedback(false,false);

    Row row(long id) {
        var r = new Row();
        r.setId(id);
        r.setOwnerUserId(id % 2 + 1);
        r.setTitle("客户" + id);
        r.setOwnerUserName("顾问" + r.getOwnerUserId());
        r.setIntentLevel(5);
        return r;
    }

    private final com.fasterxml.jackson.databind.ObjectMapper json = new com.fasterxml.jackson.databind.ObjectMapper();

    private ReShareGrantEntity vote(String scope,String payload,LocalDateTime at) throws Exception {
        var g = new ReShareGrantEntity();
        g.setShareToken("PUB-demo");
        var rooms = List.of(new ReShareGrantMapper.SharedRoom(7L,"江岸","101"));
        g.setMemberFeedbackJson(json.writeValueAsString(Map.of("device",Map.of(
                "scope",scope,"payload",payload,"receivedAt",at.toString(),"rooms",json.writeValueAsString(rooms)))));
        return g;
    }

    @Test void newRequestAfterContactSurfacesOnceWithoutCopyingNotes() throws Exception {
        var r = row(12);
        r.latest = new ReFollowUpEntity();
        r.latest.setOccurredAt(now.minusHours(1));
        var request = vote("ADVISOR_ONLY","{\"room\":\"101\",\"revisit\":true,\"note\":\"私人留言\"}",now);
        var pending = RealEstatePendingFeedback.collect(json,List.of(request),RealEstatePendingFeedback.cutoff(r.latest,null));
        var c = candidate(r,pending,now);
        assertThat(c.code()).isEqualTo("REVISIT_REQUEST");
        assertThat(c.plan().action()).isEqualTo("VISIT");
        assertThat(c.signal().revisitRooms()).containsExactly("江岸 101");
        var team = report(List.of(c),1,true,null,1,now);
        assertThat(team.toString()).doesNotContain("私人留言");
        assertThat(team.advisors().getFirst().pendingRevisits()).isOne();
        r.latest.setOccurredAt(now);
        var handled = RealEstatePendingFeedback.collect(json,List.of(request),RealEstatePendingFeedback.cutoff(r.latest,null));
        assertThat(candidate(r,handled,now)).isNull();
        r.scheduled = new ReVisitAppointmentEntity();
        r.scheduled.setScheduledStartAt(now.plusDays(1));
        assertThat(candidate(r,pending,now)).isNull();
    }

    @Test void groupsByVerifiedRoomAcrossLinksAndIgnoresHiddenOrSpoofedVotes() throws Exception {
        var a = vote("GROUP","{\"reactions\":{\"101\":\"FAVORITE\",\"假房号\":\"FAVORITE\"}}",now);
        var b = vote("ADVISOR_ONLY","{\"reactions\":{\"101\":\"EXCLUDE\"}}",now);
        var hidden = vote("SELF_ONLY","{\"revisit\":true}",now);
        var liked = RealEstatePendingFeedback.collect(json,List.of(a,hidden),null);
        assertThat(liked.signal().favorites()).containsExactly("江岸 101");
        assertThat(liked.revisit()).isFalse();
        assertThat(candidate(row(1),liked,now).plan().title()).contains("收藏");
        var both = RealEstatePendingFeedback.collect(json,List.of(a,b),null);
        assertThat(both.signal().conflicts()).containsExactly("江岸 101");
        assertThat(both.signal().favorites()).isEmpty();
        assertThat(both.signal().excluded()).isEmpty();
        assertThat(candidate(row(1),both,now).plan().title()).contains("不同");
        var past = vote("GROUP","{\"revisit\":true,\"submittedAt\":\"2099-01-01\"}",now.minusDays(1));
        assertThat(RealEstatePendingFeedback.collect(json,List.of(past),now).signal()).isNull();
        assertThat(candidate(row(2),RealEstatePendingFeedback.collect(json,List.of(b),null),now).plan().action()).isEqualTo("MATCH");
    }

    @AfterEach void clear() { AuthContext.clear(); }

    @Test void ranksPromisesBeforeUnscheduledLeadsAndPaginatesByOwner() {
        var rows = LongStream.rangeClosed(1,13).mapToObj(this::row).toList();
        rows.get(10).setNextActionDueAt(now.minusHours(1));
        rows.get(12).setNextActionDueAt(now.minusDays(1));
        rows.get(11).setNextActionDueAt(now.plusHours(2));
        var ranked = rows.stream().map(r -> candidate(r,none,now)).toList();
        var all = report(ranked,13,true,null,1,now);
        assertThat(all.items()).extracting("opportunityId").containsExactly(13L,11L,12L,1L,2L);
        assertThat(all.advisors().getFirst().overdue()).isEqualTo(2);
        assertThat(all.pages()).isEqualTo(3);
        var second = report(ranked,13,true,2L,2,now);
        assertThat(second.total()).isEqualTo(7);
        assertThat(second.items()).extracting("opportunityId").containsExactly(7L,9L);
        assertThat(second.items().getFirst().rank()).isEqualTo(6);
        assertThat(report(ranked,13,false,null,1,now).advisors()).isEmpty();
    }

    @Test void respectsLaterPlansAndSurfacesStaleQuoteWithoutScript() {
        var r = row(1);
        r.setNextActionDueAt(now.plusDays(1));
        assertThat(candidate(r,new Feedback(false,true),now)).isNull();
        r.quote = new ReQuoteEntity();
        r.quote.setSubscribable(false);
        var c = candidate(r,none,now);
        assertThat(c.code()).isEqualTo("QUOTE");
        assertThat(c.plan().question()).isNull();
        r.setStage("CANCELLED");
        assertThat(candidate(r,none,now)).isNull();
    }

    @Test void doesNotRepeatSameDayOutreachUnlessNewVisitOrNewCommitment() {
        var r = row(1);
        r.setNextActionDueAt(now.minusHours(2));
        r.latest = new ReFollowUpEntity();
        r.latest.setOccurredAt(now.minusHours(1));
        assertThat(candidate(r,none,now)).isNull();
        r.setNextActionDueAt(now.plusHours(1));
        assertThat(candidate(r,none,now).code()).isEqualTo("DUE");
        r.setNextActionDueAt(null);
        r.completed = new ReVisitAppointmentEntity();
        r.completed.setActualEndAt(now.minusMinutes(5));
        assertThat(candidate(r,none,now).code()).isEqualTo("AFTER_VISIT");
    }

    @Test void separatesVisitPreparationFromPostVisitAndRevisit() {
        var r = row(2);
        r.completed = new ReVisitAppointmentEntity();
        r.completed.setActualEndAt(now.minusDays(1));
        assertThat(candidate(r,none,now).code()).isEqualTo("AFTER_VISIT");
        assertThat(candidate(r,new Feedback(false,true),now).plan().action()).isEqualTo("VISIT");
        r.scheduled = new ReVisitAppointmentEntity();
        r.scheduled.setScheduledStartAt(now.plusHours(2));
        var c = candidate(r,new Feedback(false,true),now);
        assertThat(c.code()).isEqualTo("VISIT_TODAY");
        assertThat(c.plan().action()).isNotEqualTo("VISIT");
    }

    @Test void reviewCountsEachCustomerOncePerBucketAndKeepsBothAppointments() {
        var lists = List.of(new ArrayList<Candidate>(),new ArrayList<Candidate>(),new ArrayList<Candidate>());
        var r = new ReDailyQueueMapper.ReviewRow();
        r.setId(12L);
        r.setOwnerUserId(2L);
        r.visitedAt = now.minusHours(1);
        r.contactedAt = now;
        r.actionable = true;
        r.setNextActionDueAt(now.plusDays(1));
        r.setNextAction("核对预算");
        r.nextVisit = now.plusDays(1).minusHours(1);
        r.tomorrowVisits = "09:00、15:00";
        addReview(r,now,lists);
        r.setId(13L);
        r.setOwnerUserId(3L);
        r.actionable = false;
        addReview(r,now,lists);
        var report = reviewReport(lists,true,2L,1,2,now);
        assertThat(report.reviewCounts()).containsExactly(1,0,1);
        assertThat(report.items().getFirst().whyNow()).contains("09:00","15:00");
        assertThat(report.items().getFirst().actionGoal()).contains("10:00","核对预算");
        assertThat(report.advisors()).hasSize(2);
        assertThat(lists.getFirst().getLast().plan().action()).isEqualTo("STOP");
        assertThat(lists.getFirst().getLast().plan().step()).doesNotContain("预算");
    }

    @Test void fulfilledPromiseAndHistoricalContactDoNotCountAsOverdue() {
        var lists = List.of(new ArrayList<Candidate>(),new ArrayList<Candidate>(),new ArrayList<Candidate>());
        var r = new ReDailyQueueMapper.ReviewRow();
        r.actionable = true;
        r.setNextActionDueAt(now.minusDays(2));
        r.contactedAt = now.minusDays(1);
        addReview(r,now,lists);
        assertThat(lists).allMatch(List::isEmpty);
        r.contactedAt = now;
        addReview(r,now,lists);
        assertThat(lists.get(1).getFirst().code()).isEqualTo("MISSING");
        r.setNextActionDueAt(now.toLocalDate().plusDays(1).atStartOfDay());
        addReview(r,now,lists);
        assertThat(lists.get(2)).hasSize(1);
    }

    private ReWorkPlanEntity promise(String name, LocalDateTime due, String state) {
        var item = new ReWorkPlanEntity();
        item.setTitle(name);
        item.setScheduledStartAt(due);
        item.setUpdatedAt(now.minusMinutes(5));
        item.setStatus(state);
        return item;
    }

    @Test void communicationDoesNotClearMultipleCommitmentsAndEveningMergesEachBucketOnce() {
        var a = promise("车位",now.minusHours(3),"DONE");
        var b = promise("物业费",now.minusHours(2),"TODO");
        var c = promise("采光",now.plusHours(1),"TODO");
        var d = promise("户型图",now.plusDays(1),"TODO");
        var items = List.of(a,b,c,d);
        var r = row(2);
        r.latest = new ReFollowUpEntity();
        r.latest.setOccurredAt(now.minusMinutes(10));
        var day = withPromises(r,candidate(r,none,now),items,now);
        assertThat(day.code()).isEqualTo("OVERDUE");
        assertThat(day.promiseLines()).hasSize(3);
        assertThat(day.promiseLines().toString()).contains("物业费","采光","户型图").doesNotContain("车位");
        var review = new ReDailyQueueMapper.ReviewRow();
        review.setId(2L);
        review.contactedAt = r.latest.getOccurredAt();
        review.actionable = true;
        review.tomorrowVisits = "16:00";
        review.setNextActionDueAt(now.plusHours(2));
        var groups = List.of(new ArrayList<Candidate>(),new ArrayList<Candidate>(),new ArrayList<Candidate>());
        addReview(review,now,groups,items);
        groups.forEach(list -> assertThat(list).hasSize(1));
        assertThat(groups.get(0).getFirst().promiseLines().getFirst()).contains("已答复","车位");
        assertThat(groups.get(1).getFirst().promiseLines()).hasSize(2);
        assertThat(groups.get(1).getFirst().code()).isEqualTo("OVERDUE");
        assertThat(groups.get(2).getFirst().promiseLines().getFirst()).contains("户型图");
        assertThat(groups.get(2).getFirst().at()).isEqualTo(d.getScheduledStartAt());
    }

    @Test void overduePromiseStillShowsScheduledVisit() {
        var r = row(21);
        r.scheduled = new ReVisitAppointmentEntity();
        r.scheduled.setScheduledStartAt(now.plusHours(3));
        var c = withPromises(r,candidate(r,none,now),List.of(promise("车位",now.minusHours(1),"TODO")),now);
        assertThat(c.code()).isEqualTo("OVERDUE");
        assertThat(c.commitment()).contains("13:00","已约带看");
        assertThat(c.promiseLines().getFirst()).contains("车位");
    }

    @Test void futurePromiseRespectsQuietPeriodAndAppearsTomorrowWithoutActivity() {
        var item = promise("回图",now.plusDays(1),"TODO");
        var r = row(3);
        assertThat(withPromises(r,candidate(r,none,now),List.of(item),now)).isNull();
        var review = new ReDailyQueueMapper.ReviewRow();
        var groups = List.of(new ArrayList<Candidate>(),new ArrayList<Candidate>(),new ArrayList<Candidate>());
        addReview(review,now,groups,List.of(item));
        assertThat(groups.get(2)).isEmpty();
        review.actionable = true;
        addReview(review,now,groups,List.of(item));
        assertThat(groups.get(2).getFirst().promiseLines().getFirst()).contains("回图");
        assertThat(groups.get(1)).isEmpty();
    }

    void login(String... permissions) {
        AuthContext.set(new AuthPrincipal(10L,10L,"t",1L,"a","a","TENANT","ENABLED",now.plusDays(1),
                List.of(permissions),List.of(),List.of(),List.of()));
    }

    @Test void rejectsScopeExpansionAndIntersectsSubtree() {
        var mapper = mock(ReDailyQueueMapper.class);
        var cockpit = mock(ReCockpitMapper.class);
        var operations = mock(RealEstateOperationsService.class);
        var queue = new RealEstateDailyQueueService(mapper,cockpit,operations,null,null);
        login("biz_real_estate:query");
        assertThatThrownBy(() -> queue.load(true,null,null,1)).isInstanceOf(BizException.class);
        assertThatThrownBy(() -> queue.review(true,null,null,1,0)).isInstanceOf(BizException.class);
        verifyNoInteractions(mapper);
        login("biz_real_estate:query","biz_real_estate:team");
        when(operations.scope(any())).thenReturn(new RealEstateOperationsService.Scope(false,1L,List.of(5L,6L)));
        when(cockpit.listSubtreeDeptIds(10L,5L)).thenReturn(List.of(5L,6L,7L));
        assertThatThrownBy(() -> queue.load(true,7L,null,1)).isInstanceOf(BizException.class);
        queue.review(true,5L,null,1,0);
        verify(mapper).review(eq(10L),eq(1L),eq(true),eq(List.of(5L,6L)),any(),any(),any(),eq(0L));
        queue.load(true,5L,null,1);
        verify(mapper).batch(10L,1L,true,List.of(5L,6L),false,0L);
    }
}
