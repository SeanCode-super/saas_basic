package com.saasbasics.platform.modules.real_estate.service;

import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.modules.real_estate.mapper.ReSelectionResultsMapper;
import java.time.LocalDateTime;
import java.util.List;
import org.junit.jupiter.api.*;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

class RealEstateSelectionResultsTest {
    private final RealEstateOperationsService operations=mock(RealEstateOperationsService.class);
    private final RealEstateSelectionResults service=new RealEstateSelectionResults(mock(ReSelectionResultsMapper.class),operations);
    private void login(boolean full,String... actions) {
        var permissions=java.util.Arrays.stream(actions).map(x->"biz_real_estate:"+x).toList();
        var user=new AuthPrincipal(1L,10L,"t",2L,"advisor","advisor","TENANT","ENABLED",
                LocalDateTime.now().plusDays(1),permissions,List.of(),List.of(),List.of());
        AuthContext.set(user);
        when(operations.scope(user)).thenReturn(new RealEstateOperationsService.Scope(full,2L,List.of(4L)));
    }
    @AfterEach void cleanup() { AuthContext.clear(); }

    @Test void askingForTeamCannotExpandAnAdvisorsScope() {
        login(false,"query","ai","commission_self");
        var report=service.report(999,true);
        assertThat(report.canTeam()).isFalse();
        assertThat(report.team()).isFalse();
        assertThat(report.days()).isEqualTo(90);
        assertThat(report.total().cash()).isNull();
        assertThat(report.total().commission()).isZero();
    }

    @Test void limitedManagerCannotSeeTeamFinancialsViaSelfPermission() {
        login(false,"query","ai","team","cash_review","commission_self");
        var report=service.report(30,true);
        assertThat(report.team()).isTrue();
        assertThat(report.total().cash()).isNull();
        assertThat(report.total().commission()).isNull();
    }

    @Test void companyWideAccessAloneGrantsNoCashOrCommissionVisibility() {
        login(true,"query","ai","team");
        var report=service.report(180,true);
        assertThat(report.total().cash()).isNull();
        assertThat(report.total().commission()).isNull();
        login(true,"query","ai","team","cash_review","commission_review");
        report=service.report(180,true);
        assertThat(report.total().cash()).isZero();
        assertThat(report.total().commission()).isZero();
    }

    @Test void rejectsMissingSelectionPermission() {
        login(true,"query","team");
        assertThatThrownBy(()->service.report(90,true)).isInstanceOf(BizException.class);
    }
}
