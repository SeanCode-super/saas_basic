package com.saasbasics.platform.modules.real_estate.service;

import com.saasbasics.platform.common.auth.*;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.modules.real_estate.mapper.ReCockpitMapper;
import com.saasbasics.platform.modules.real_estate.mapper.ReCockpitMapper.CohortRow;
import java.time.LocalDateTime;
import java.util.*;
import java.util.stream.LongStream;
import org.junit.jupiter.api.*;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

class RealEstateFunnelTest {
    private CohortRow row(long id) {
        var r = new CohortRow();
        r.id=id; r.ownerId=id%2+1; r.stage="NEW";
        return r;
    }

    @Test void countsRecordedMilestonesAndAssignsOneHighestBucket() {
        var first=row(1); first.visits=3; first.stage="LOST";
        var second=row(2); second.visits=2; second.quoted=1;
        var signed=row(3); signed.orderStep=2;
        var closed=row(4); closed.stage="CLOSED";
        var rows=List.of(first,second,signed,closed);
        var summary=RealEstateFunnel.summary(rows);
        assertThat(summary).extracting("count").containsExactly(4L,0L,0L,2L,2L,1L,1L,1L);
        assertThat(summary.get(4).conversionPct()).isEqualByComparingTo("50");
        assertThat(summary).extracting("openCount").containsExactly(0L,0L,0L,0L,0L,1L,0L,0L);
        assertThat(summary).extracting("lostCount").containsExactly(0L,0L,0L,0L,1L,0L,0L,0L);
        assertThat(RealEstateFunnel.page(rows,"REVISITED","LOST",null,1).items().getFirst().nextStep()).contains("仅复盘");
        assertThat(RealEstateFunnel.summary(List.of())).allMatch(s->s.conversionPct().signum()==0);
    }

    @Test void advisorFilterAndPagingPreserveBoundaries() {
        var rows=LongStream.rangeClosed(1,13).mapToObj(this::row).toList();
        rows.getFirst().paused=1;
        rows.get(2).scheduled=1;
        var first=RealEstateFunnel.page(rows,"NEW","OPEN",2L,1);
        assertThat(first.owners()).extracting("count").containsExactly(7,6);
        assertThat(first.items().getFirst().nextStep()).contains("暂停");
        assertThat(first.items().get(1).nextStep()).contains("已有预约");
        assertThat(RealEstateFunnel.page(rows,"NEW","OPEN",2L,9).items()).extracting("id").containsExactly(11L,13L);
        assertThat(RealEstateFunnel.page(rows,"NEW","OPEN",3L,1).items()).isEmpty();
        assertThatThrownBy(()->RealEstateFunnel.page(rows,"BAD","OPEN",null,1)).isInstanceOf(BizException.class);
    }

    @AfterEach void clear() { AuthContext.clear(); }

    @Test void respectsOrgScopeAndCalendarBoundaries() {
        var mapper=mock(ReCockpitMapper.class);
        var ops=mock(RealEstateOperationsService.class);
        var service=new RealEstateManagementCockpitService(mapper,ops,null,null,null);
        AuthContext.set(new AuthPrincipal(10L,10L,"t",1L,"a","a","TENANT","ENABLED",LocalDateTime.now().plusDays(1),
                List.of("biz_real_estate:query","biz_real_estate:team"),List.of(),List.of(),List.of()));
        when(ops.scope(any())).thenReturn(new RealEstateOperationsService.Scope(false,1L,List.of(5L,6L)));
        when(mapper.listSubtreeDeptIds(10L,5L)).thenReturn(List.of(5L,6L,7L));
        assertThatThrownBy(()->service.funnel(7L,"2026-12","NEW","OPEN",null,1)).isInstanceOf(BizException.class);
        service.funnel(5L,"2026-12","NEW","OPEN",null,1);
        verify(mapper).cohort(10L,false,List.of(5L,6L),1L,true,true,
                LocalDateTime.of(2026,12,1,0,0),LocalDateTime.of(2027,1,1,0,0),true);
    }
}
