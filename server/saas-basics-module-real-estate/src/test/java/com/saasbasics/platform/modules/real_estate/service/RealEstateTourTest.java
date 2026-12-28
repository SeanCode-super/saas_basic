package com.saasbasics.platform.modules.real_estate.service;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;
import com.baomidou.mybatisplus.core.MybatisConfiguration;
import com.baomidou.mybatisplus.core.metadata.TableInfoHelper;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.modules.real_estate.dto.ReTourDtos.*;
import com.saasbasics.platform.modules.real_estate.dto.ReProjectAndTradeDtos.*;
import com.saasbasics.platform.modules.real_estate.entity.*;
import com.saasbasics.platform.modules.real_estate.mapper.*;
import com.saasbasics.platform.modules.real_estate.mapper.ReTourMapper.Outcome;
import java.math.BigDecimal;
import java.time.*;
import java.util.List;
import org.apache.ibatis.builder.MapperBuilderAssistant;
import org.junit.jupiter.api.*;

class RealEstateTourTest {
    private final ReTourMapper logs = mock(ReTourMapper.class);
    private final ReProjectPoiMapper pois = mock(ReProjectPoiMapper.class);
    private final RealEstateSalesAccess access = mock(RealEstateSalesAccess.class);
    private final RealEstateProjectDossierService dossiers = mock(RealEstateProjectDossierService.class);
    private final RealEstateProjectAndInventoryService stock = mock(RealEstateProjectAndInventoryService.class);
    private final ObjectMapper json = new ObjectMapper();
    private final RealEstateTourService service = new RealEstateTourService(logs,pois,stock,dossiers,
        mock(RealEstateOperationsService.class),access,json);
    private final ReProjectEntity project = new ReProjectEntity();

    @BeforeAll static void init() {
        TableInfoHelper.initTableInfo(new MapperBuilderAssistant(new MybatisConfiguration(), ""),ReProjectPoiEntity.class);
    }
    @BeforeEach void start() {
        AuthContext.set(new AuthPrincipal(10L,10L,"alpha",101L,"agent","顾问","TENANT","ENABLED",
            LocalDateTime.now().plusHours(1),List.of("biz_real_estate:query","biz_real_estate:unit","biz_real_estate:followup"),
            List.of(),List.of(),List.of()));
        project.setId(7L);project.setTenantId(10L);project.setDeleted(0);
        project.setLongitude(BigDecimal.valueOf(116.5));project.setLatitude(BigDecimal.valueOf(39.9));
        project.setCoordSystem("GCJ02");project.setProjectName("测试");
        when(stock.requireProject(10L,7L)).thenReturn(project);
        when(dossiers.dossier(null)).thenReturn(new ProjectDossier(java.util.Map.of(),List.of()));
    }
    @AfterEach void clear() { AuthContext.clear(); }

    @Test void versionedCalibrationRejectsConflictingEdits() throws Exception {
        var point = new Point(116.501,39.901);
        var gate = new Place("南门","GATE",point,"OPEN","实地踏勘","2025-01-01",null);
        var saved=service.save(7L,new Profile(0,null,"",List.of(),List.of(),List.of(gate),List.of()));
        verify(logs).create(eq(10L),eq(7L),anyString(),eq(101L));
        when(logs.profile(10L,7L)).thenReturn(json.writeValueAsString(saved));
        assertThat(service.profile(7L)).isEqualTo(saved);
        assertThat(saved.revision()).isEqualTo(1);
        assertThatThrownBy(()->service.save(7L,saved)).hasMessageContaining("其他同事");
        assertThatThrownBy(()->service.report(7L)).isInstanceOf(BizException.class);
    }
    @Test void rejectsUntrustedEvidenceAndInvalidPoints() {
        var center=new Point(116.5,39.9);
        assertThatThrownBy(()->RealEstateTourService.point(new Point(115,39.9),center,3000)).isInstanceOf(BizException.class);
        assertThatThrownBy(()->RealEstateTourService.evidence("OPEN","","",null)).isInstanceOf(BizException.class);
        assertThatThrownBy(()->RealEstateTourService.evidence("CHECK",null,null,"javascript:alert(1)")).isInstanceOf(BizException.class);
        assertThatThrownBy(()->RealEstateTourService.evidence("OPEN","说明","2099-11-11",null)).isInstanceOf(BizException.class);
        assertThatThrownBy(()->service.save(7L,new Profile(0,null,"总平图",List.of(center,center,center),
            List.of(),List.of(),List.of()))).hasMessageContaining("边界");
    }
    @Test void requiresOwnerThenChecksRoomAndProject() {
        var p=new Presentation(35L,22L,null,"COMMUTE");
        var other=new ReUnitEntity();other.setProjectId(8L);
        when(stock.requireUnit(10L,22L)).thenReturn(other);
        assertThatThrownBy(()->service.present(7L,p)).hasMessageContaining("房号");
        verify(access).lock(AuthContext.get(),35L,true);
        verifyNoInteractions(logs);
        other.setProjectId(7L);
        service.present(7L,p);
        verify(logs).present(10L,7L,35L,101L,22L,null,"COMMUTE");
        when(access.lock(any(),eq(35L),eq(true))).thenThrow(new BizException("DENIED","已转交"));
        assertThatThrownBy(()->service.present(7L,p)).hasMessageContaining("已转交");
        verifyNoMoreInteractions(logs);
    }
    @Test void multipleVisitsCountOneOpportunity() {
        var first=new Outcome(1,11,"甲","A","A1",null,"COMMUTE","PRICE",2,2,1);
        var second=new Outcome(2,11,"甲","A","A2",null,"LIGHT",null,1,1,1);
        var third=new Outcome(3,22,"乙",null,null,null,"BUDGET",null,1,0,0);
        var rows=List.of(first,second,third);
        assertThat(RealEstateTourService.totals("全盘",rows)).isEqualTo(new Totals("全盘",3,2,2,1,1,1,1));
        assertThat(RealEstateTourService.groups(rows,Outcome::building)).containsExactly(new Totals("A",2,1,1,1,1,1,1));
    }
    @Test void guestProjectionStripsPrivateMetadataAndNonVerifiedNodes() throws Exception {
        var projects=mock(ReProjectMapper.class);
        var guest=new RealEstateGuestTour(dossiers,projects,pois,logs,json);
        var unit=new ReUnitEntity();unit.setId(77L);unit.setProjectId(7L);
        project.setSandtableId(19L);
        when(projects.selectById(7L)).thenReturn(project);
        var verified=new ModelNode("internal-a","1#",.4,.2,.1,.1,0,25,true);
        var hidden=new ModelNode("internal-b","2#",.4,.6,.1,.1,0,23,false);
        when(dossiers.find(10L,19L)).thenReturn(new SandtableView(19L,500,300,List.of(verified,hidden)));
        var poi=new ReProjectPoiEntity();poi.setId(1L);poi.setLatitude(project.getLatitude());poi.setLongitude(project.getLongitude());
        poi.setCoordSystem("GCJ02");poi.setPoiName("东站");poi.setNote("内部说明");poi.setPoiType("SUBWAY");
        when(pois.selectList(any())).thenReturn(List.of(poi));
        assertThat(guest.scenes(11L,List.of(unit))).isEmpty();
        var scenes=guest.scenes(10L,List.of(unit));
        assertThat(scenes.getFirst().unitIds()).containsExactly(77L);
        assertThat(json.writeValueAsString(scenes)).contains("1#","东站").doesNotContain("2#","internal","内部说明","assetId");
    }
}
