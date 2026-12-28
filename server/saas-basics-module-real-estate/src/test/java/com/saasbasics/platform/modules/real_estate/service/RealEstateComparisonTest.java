package com.saasbasics.platform.modules.real_estate.service;

import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.modules.real_estate.mapper.ReUnitMapper.RecapRoom;
import com.saasbasics.platform.modules.real_estate.service.RealEstateComparisonService.Selection;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.List;

import static org.assertj.core.api.Assertions.*;

class RealEstateComparisonTest {
    private RecapRoom room(long id) {
        return new RecapRoom("江岸","A"+id,null,new BigDecimal("90.00"),new BigDecimal("1250000.20"),
                "CNY","INTERESTED",id,3);
    }

    private Selection pick(long id) {
        return new Selection(id,3,new BigDecimal("1250000.2"),"CNY","江岸","A"+id,null,new BigDecimal("90"));
    }

    @Test void preservesBaselineAndDecimalValues() {
        assertThat(RealEstateComparisonService.verify(List.of(pick(2),pick(1)),List.of(room(1),room(2))))
                .containsExactly(2L,1L);
    }

    @Test void rejectsStaleDuplicateOrUnavailableSelections() {
        var current = List.of(room(1));
        for (var invalid : List.of(List.<Selection>of(),List.of(pick(1),pick(1)),List.of(pick(2)),
                List.of(new Selection(1L,2,room(1).totalPrice(),"CNY","江岸","A1",null,room(1).areaSqm())),
                List.of(new Selection(1L,3,BigDecimal.ONE,"CNY","江岸","A1",null,room(1).areaSqm())),
                List.of(new Selection(1L,3,room(1).totalPrice(),"CNY","江岸","A1",null,BigDecimal.ONE)))) {
            assertThatThrownBy(() -> RealEstateComparisonService.verify(invalid,current)).isInstanceOf(BizException.class);
        }
        assertThatThrownBy(() -> RealEstateComparisonService.verify(List.of(pick(1)),List.of())).isInstanceOf(BizException.class);
    }
}
