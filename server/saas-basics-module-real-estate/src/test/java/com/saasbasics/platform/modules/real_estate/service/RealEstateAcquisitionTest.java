package com.saasbasics.platform.modules.real_estate.service;

import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.common.tenant.TenantAccessContextHolder;
import com.saasbasics.platform.modules.real_estate.service.RealEstateAcquisition.Room;
import com.saasbasics.platform.modules.real_estate.service.RealEstateStudioInbox.Inquiry;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Set;

import static org.assertj.core.api.Assertions.*;

class RealEstateAcquisitionTest {
    @AfterEach void clean() { AuthContext.clear(); }

    private Room unit(int version,String price) {
        return new Room(5L,version,"江岸","浙江","1-101","三居","南",BigDecimal.TEN,new BigDecimal(price),"今天");
    }

    @Test void verifiesPublicationSnapshotWithoutDependingOnDecimalScale() {
        var cached=unit(2,"1234500.00");
        assertThat(cached.matches(unit(2,"1234500"))).isTrue();
        assertThat(cached.matches(unit(3,"1234500"))).isFalse();
        assertThat(cached.matches(unit(2,"1234600"))).isFalse();
        assertThat(cached.matches(null)).isFalse();
    }

    @Test void checksRangeAndRejectsDuplicateUnitsBeforeQuerying() {
        var studio=new RealEstateAcquisition(null,null,null);
        var room=unit(1,"123000");
        assertThatThrownBy(()->studio.current(18,List.of(room,room),true)).isInstanceOf(BizException.class);
        assertThatThrownBy(()->studio.current(18,List.of(),true)).isInstanceOf(BizException.class);
    }

    @Test void pollOnlyAcceptsMultipleDistinctSlotsThatAreStillVisible() {
        Set<String> live=Set.of("A","C");
        RealEstatePublicStudio.validate("CA",live,2);
        for (var codes:List.of("B","AB","CC","A","CAT","1,2",""))
            assertThatThrownBy(()->RealEstatePublicStudio.validate(codes,live,2)).isInstanceOf(BizException.class);
    }

    private Inquiry request(String phone,String slot,boolean consent) {
        return new Inquiry(RealEstateAcquisition.token(),"许女士",phone,"预约看房",slot,"A",null,"",consent);
    }

    @Test void requiresContactConsentAndChosenTime() {
        RealEstateStudioInbox.validate(request("13900000001","下午",true));
        for (var invalid:List.of(request("13900000001","下午",false),request("13900000001","随时",true),
                request("1390001","下午",true)))
            assertThatThrownBy(()->RealEstateStudioInbox.validate(invalid)).isInstanceOf(BizException.class);
    }

    @Test void followUpDeadlineStaysInsideTheRequestedWindow() {
        var day=LocalDateTime.of(2026,12,26,0,0);
        assertThat(RealEstateStudioInbox.nextSlot("下午",day.plusHours(9))).isEqualTo(day.plusHours(14));
        assertThat(RealEstateStudioInbox.nextSlot("上午",day.plusHours(10))).isEqualTo(day.plusHours(10).plusMinutes(15));
        assertThat(RealEstateStudioInbox.nextSlot("晚上",day.plusHours(21))).isEqualTo(day.plusDays(1).plusHours(18));
    }

    @Test void queryPermissionAloneDoesNotExposeAcquisitionData() {
        AuthContext.set(new AuthPrincipal(1L,18L,"demo",7L,"user","顾问",null,null,null,
                List.of("biz_real_estate:query"),List.of(),List.of(),List.of()));
        assertThatThrownBy(RealEstateAcquisition::actor).isInstanceOf(BizException.class);
    }

    @Test void authenticatedWritesRequireTheSameTenantAndActor() {
        var advisor=new AuthPrincipal(1L,18L,"demo",7L,"user","顾问",null,null,null,
                List.of("biz_real_estate:query","biz_real_estate:create"),List.of(),List.of(),List.of());
        AuthContext.set(advisor);
        assertThatThrownBy(RealEstateAcquisition::actor).isInstanceOf(BizException.class);
        try (var ignored=TenantAccessContextHolder.openTenant(19L,"other",7L)) {
            assertThatThrownBy(RealEstateAcquisition::actor).isInstanceOf(BizException.class);
        }
        try (var ignored=TenantAccessContextHolder.openTenant(18L,"demo",8L)) {
            assertThatThrownBy(RealEstateAcquisition::actor).isInstanceOf(BizException.class);
        }
        try (var ignored=TenantAccessContextHolder.openAuthenticated(advisor)) {
            assertThat(RealEstateAcquisition.actor()).isEqualTo(advisor);
        }
    }

    @Test void invalidOrMissingInputIsRejectedWithoutStorageOrModelAccess() {
        var advisor=new AuthPrincipal(1L,18L,"demo",7L,"user","顾问",null,null,null,
                List.of("biz_real_estate:query","biz_real_estate:create","biz_real_estate:trade","biz_real_estate:ai"),
                List.of(),List.of(),List.of());
        AuthContext.set(advisor);
        try (var ignored=TenantAccessContextHolder.openAuthenticated(advisor)) {
            var studio=new RealEstateAcquisition(null,null,null);
            assertThatThrownBy(()->studio.save(null)).isInstanceOf(BizException.class);
            assertThatThrownBy(()->studio.publish(null)).isInstanceOf(BizException.class);
            assertThatThrownBy(()->studio.compose(null)).isInstanceOf(BizException.class);
            assertThatThrownBy(()->RealEstateStudioInbox.validate(null)).isInstanceOf(BizException.class);
            assertThat(studio.currentPublished(18,List.of(),true)).isEmpty();
        }
    }
}
