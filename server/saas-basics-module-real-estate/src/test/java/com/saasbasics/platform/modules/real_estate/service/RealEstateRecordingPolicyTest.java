package com.saasbasics.platform.modules.real_estate.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.*;

import com.baomidou.mybatisplus.core.MybatisConfiguration;
import com.baomidou.mybatisplus.core.metadata.TableInfoHelper;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.modules.real_estate.dto.ReMatchRequirements;
import com.saasbasics.platform.modules.real_estate.entity.*;
import com.saasbasics.platform.modules.real_estate.mapper.ReTenantConfigMapper;
import java.math.BigDecimal;
import java.util.List;
import org.apache.ibatis.builder.MapperBuilderAssistant;
import org.junit.jupiter.api.Test;

class RealEstateRecordingPolicyTest {
    @Test
    void tenantOptInWithoutApprovedTranscriptionDoesNotReceiveCustomerAudio() {
        TableInfoHelper.initTableInfo(new MapperBuilderAssistant(new MybatisConfiguration(),""), ReTenantConfigEntity.class);
        var configs=mock(ReTenantConfigMapper.class);
        var config=new ReTenantConfigEntity();
        config.setAudioRecordingEnabled(1);
        when(configs.selectOne(any())).thenReturn(config);
        var json=new ObjectMapper();
        var noAsr=new RealEstateTranscriptionGateway("","whisper-1","",json);
        var storage=mock(RealEstateRecordingMedia.class);
        var records=new RealEstateVisitRecordingService(null,null,null,null,null,configs,null,null,null,noAsr,storage,null,null,json);
        assertThat(records.unavailableReason(19L)).contains("尚未配置受控转写服务");
        assertThatThrownBy(()->noAsr.transcribe(new byte[]{1}, "audio/wav", 1)).isInstanceOf(BizException.class);
        verifyNoInteractions(storage);
    }

    @Test
    void needCompilationUsesConfirmedFactsAndKeepsMemberPreferencesSeparate() {
        var opportunity=new ReOpportunityEntity();
        opportunity.setBudgetMax(new BigDecimal("2800000"));
        var required=preference("BEDROOMS","REQUIRED","CONFIRMED","三房");
        var unresolved=preference("AREA_MIN","REQUIRED","TO_CONFIRM","200");
        var orientation=preference("ORIENTATION","PREFERRED","DIRECT_QUOTE","南");
        var criteria=ReMatchRequirements.from(opportunity,List.of(required,unresolved,orientation),new BigDecimal("3000000"),null,null);
        assertThat(criteria.maxPrice()).isEqualByComparingTo("2800000");
        assertThat(criteria.layoutPatterns()).hasSize(1);
        assertThat(criteria.minArea()).isNull();
        var unit=new ReUnitEntity();
        unit.setOrientation("南北");
        assertThat(criteria.preferences().getFirst().matches(unit,new ReProjectEntity())).isTrue();
        var conflict=ReMatchRequirements.from(opportunity,List.of(required,preference("BEDROOMS","REQUIRED","CONFIRMED","两室")),null,null,null);
        assertThat(conflict.contradictory()).isTrue();
    }

    private RePreferenceEntity preference(String category,String level,String source,String value) {
        var pref=new RePreferenceEntity();
        pref.setCategory(category); pref.setRequirementLevel(level); pref.setSourceKind(source); pref.setContent(value);
        return pref;
    }
}
