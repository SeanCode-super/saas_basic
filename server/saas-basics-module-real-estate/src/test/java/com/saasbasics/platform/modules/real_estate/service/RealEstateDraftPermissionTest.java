package com.saasbasics.platform.modules.real_estate.service;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.modules.real_estate.dto.ReFinanceAndServiceDtos.OfflineSyncRequest;
import com.saasbasics.platform.modules.real_estate.entity.ReOfflineDraftConflictEntity;
import com.saasbasics.platform.modules.real_estate.mapper.*;
import java.time.LocalDateTime;
import java.util.List;
import org.junit.jupiter.api.*;

class RealEstateDraftPermissionTest {
    private final ReOfflineDraftConflictMapper drafts=mock(ReOfflineDraftConflictMapper.class);
    private final ReVisitAppointmentMapper visits=mock(ReVisitAppointmentMapper.class);
    private final ReOpportunityMapper opportunities=mock(ReOpportunityMapper.class);
    private final RealEstateFollowUpAndVisitService writes=mock(RealEstateFollowUpAndVisitService.class);
    private final RealEstateFieldDraftService service=new RealEstateFieldDraftService(drafts,visits,opportunities,
            writes,new ObjectMapper(),mock(RealEstateTradeAndMatchService.class));

    @BeforeEach void signedInWithoutVisitAccess() {
        AuthContext.set(new AuthPrincipal(3L,10L,"team",56L,"consultant","顾问","STAFF","ONLINE",
                LocalDateTime.now().plusMinutes(5),List.of("biz_real_estate:query","biz_real_estate:followup"),
                List.of(),List.of(),List.of()));
    }
    @AfterEach void clear() { AuthContext.clear(); }

    @Test void cannotSubmitOrReplayAVisitAfterLosingVisitAccess() {
        var req=new OfflineSyncRequest("VISIT_FEEDBACK",21L,1,"{}","client-draft-001");
        assertThatThrownBy(()->service.sync(req)).isInstanceOf(BizException.class).hasMessageContaining("无权");
        verifyNoInteractions(visits,opportunities,drafts,writes);
    }

    @Test void cannotReadOrApplyAFormerVisitThroughConflicts() {
        var row=new ReOfflineDraftConflictEntity();
        row.setId(1L);
        row.setUserId(56L);
        row.setOpportunityId(90L);
        row.setDraftType("VISIT_FEEDBACK");
        row.setResolutionStatus("CONFLICT_PENDING");
        var follow=new ReOfflineDraftConflictEntity();
        follow.setId(2L);
        follow.setDraftType("FOLLOW_UP");
        when(drafts.visible(10L,56L)).thenReturn(List.of(row,follow));
        when(drafts.lockDraft(10L,1L)).thenReturn(row);
        assertThat(service.list()).singleElement().satisfies(item->assertThat(item.id()).isEqualTo(2L));
        assertThatThrownBy(()->service.resolve(1L,true)).isInstanceOf(BizException.class).hasMessageContaining("无权");
        verifyNoInteractions(visits,opportunities,writes);
    }
}
