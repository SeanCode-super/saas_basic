package com.saasbasics.platform.modules.real_estate.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.common.auth.*;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.modules.real_estate.dto.ReTourDtos.*;
import com.saasbasics.platform.modules.real_estate.entity.*;
import com.saasbasics.platform.modules.real_estate.mapper.*;
import com.saasbasics.platform.modules.real_estate.mapper.ReTourMapper.Outcome;
import java.time.*;
import java.util.*;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class RealEstateTourService {
    private final ReTourMapper mapper;
    private final ReProjectPoiMapper pois;
    private final RealEstateProjectAndInventoryService stock;
    private final RealEstateProjectDossierService dossiers;
    private final RealEstateOperationsService operations;
    private final RealEstateSalesAccess access;
    private final ObjectMapper json;
    private static final Set<String> KINDS=Set.of("GATE","GARAGE","LOCKER","GARDEN","MARKET","KINDERGARTEN","ELDERLY","RISK","PLAN","ROAD","SHOP");
    private static final Set<String> STATES=Set.of("OPEN","BUILDING","PLANNED","PAUSED","CHECK");
    private static final Set<String> CONCERNS=Set.of("COMMUTE","FAMILY","LIGHT","NOISE","BUDGET","DELIVERY","OTHER");
    public RealEstateTourService(ReTourMapper mapper,ReProjectPoiMapper pois,RealEstateProjectAndInventoryService stock,
          RealEstateProjectDossierService dossiers,RealEstateOperationsService operations,RealEstateSalesAccess access,ObjectMapper json) {
        this.mapper=mapper; this.pois=pois; this.stock=stock; this.dossiers=dossiers;
        this.operations=operations; this.access=access; this.json=json;
    }
    private AuthPrincipal actor() {
        var a=AuthContext.get();
        RealEstateRoleAccess.require(a,"query");
        return a;
    }
    public Profile profile(Long id) {
        var a=actor();
        stock.requireProject(a.tenantId(),id);
        return read(mapper,json,a.tenantId(),id);
    }
    static Profile read(ReTourMapper mapper,ObjectMapper json,long tenant,long id) {
        String raw=mapper.profile(tenant,id);
        if(raw==null) return Profile.empty();
        try { return json.readValue(raw,Profile.class); }
        catch (JsonProcessingException e) { throw new BizException("TOUR_READ","讲盘资料读取失败，请勿覆盖"); }
    }
    static void check(boolean valid,String message) {
        if(!valid) throw new BizException("TOUR_INVALID",message);
    }
    static void point(Point point,Point origin,double limit) {
        check(point!=null && Math.abs(point.lng())<=180 && Math.abs(point.lat())<=90 &&
              Math.hypot((point.lng()-origin.lng())*Math.cos(Math.toRadians(origin.lat())),point.lat()-origin.lat())*111320<=limit,
              "标点超出项目周边，请核对位置和坐标系");
    }
    static void evidence(String state,String source,String date,String photo) {
        check(STATES.contains(state),"配套状态无效");
        if(!"CHECK".equals(state)) check(source!=null && !source.isBlank() && date!=null && !date.isBlank(),"请记录核验依据和日期");
        if(date!=null && !date.isBlank()){
            try { check(!LocalDate.parse(date).isAfter(LocalDate.now()),"核验日期不能晚于今天"); }
            catch(java.time.format.DateTimeParseException e) { throw new BizException("TOUR_INVALID","核验日期无效"); }
        }
        if(photo!=null && !photo.isBlank()) {
            try {
                var u=java.net.URI.create(photo);
                check("https".equalsIgnoreCase(u.getScheme()) && u.getHost()!=null && u.getUserInfo()==null,"仅支持 HTTPS 照片链接");
            } catch(IllegalArgumentException e) {throw new BizException("TOUR_INVALID","照片链接无效");}
        }
    }
    @Transactional
    public Profile save(Long id,Profile draft) {
        var a=actor();
        RealEstateRoleAccess.require(a,"unit");
        var project=stock.requireProject(a.tenantId(),id);
        var c=GeoCoordConverter.toGcj02(project.getLongitude(),project.getLatitude(),project.getCoordSystem());
        check(c.lng()!=null && c.lat()!=null,"请先标定项目位置");
        var center=new Point(c.lng().doubleValue(),c.lat().doubleValue());
        if(!draft.outline().isEmpty() || !draft.towers().isEmpty())
            check(draft.source()!=null && !draft.source().isBlank(),"请填写总平图或现场测量依据");
        check(draft.outline().isEmpty() || draft.outline().size()>=3,"地块边界至少需要三个顶点");
        for(var p:draft.outline()) point(p,center,3000);
        if(!draft.outline().isEmpty()) {
            double area=0;
            for(int i=0;i<draft.outline().size();i++){
                var p=draft.outline().get(i);var q=draft.outline().get((i+1)%draft.outline().size());
                area+=(p.lng()-center.lng())*(q.lat()-center.lat())-(q.lng()-center.lng())*(p.lat()-center.lat());
            }
            check(Math.abs(area)>1e-9 && new HashSet<>(draft.outline()).size()==draft.outline().size(),"请按顺序点选有效的边界顶点");
        }
        var known=dossiers.dossier(project.getDossierJson()).buildings();
        Set<String> seen=new HashSet<>();
        for(var t:draft.towers()) {
            point(t.center(),center,3000);
            check(seen.add(t.code()) && known.stream().filter(b->b.code().equals(t.code())).count()==1,"请先登记唯一楼栋编号");
            check(t.width()>=3 && t.width()<=300 && t.depth()>=3 && t.depth()<=200 && t.storey()>=2 &&
                t.storey()<=10 && t.floors()>0 && t.floors()<=200 && Math.abs(t.angle())<=180,"楼栋尺寸、层高或角度不合理");
            check(known.stream().noneMatch(b->b.code().equals(t.code()) && b.floors()!=null && b.floors()!=t.floors()),"层数与楼栋档案不同，请先核对");
        }
        for(var p:draft.places()){
            check(KINDS.contains(p.kind()),"配套类型无效");
            point(p.point(),center,10000);
            evidence(p.state(),p.source(),p.checked(),p.photo());
        }
        if(!draft.reviews().isEmpty()) {
            var ids=pois.selectList(new LambdaQueryWrapper<ReProjectPoiEntity>()
                .select(ReProjectPoiEntity::getId).eq(ReProjectPoiEntity::getTenantId,a.tenantId())
                .eq(ReProjectPoiEntity::getProjectId,id).eq(ReProjectPoiEntity::getDeleted,0))
                .stream().map(ReProjectPoiEntity::getId).collect(Collectors.toSet());
            for(var r:draft.reviews()){
                check(ids.remove(r.poiId()),"配套已删除或重复，请重新加载");
                evidence(r.state(),r.source(),r.checked(),r.photo());
            }
        }
        var value=new Profile(draft.revision()+1,LocalDateTime.now().withNano(0).toString(),draft.source(),draft.outline(),
                draft.towers(),draft.places(),draft.reviews());
        try {
            String raw=json.writeValueAsString(value);
            if(draft.revision()==0) mapper.create(a.tenantId(),id,raw,a.userId());
            else if(mapper.update(a.tenantId(),id,raw,a.userId(),draft.revision())!=1) throw conflict();
        } catch(DuplicateKeyException e) { throw conflict(); }
          catch(JsonProcessingException e) { throw new BizException("TOUR_SAVE","讲盘资料格式无效"); }
        return value;
    }
    private BizException conflict() {return new BizException("TOUR_CHANGED","其他同事已更新资料，请重新载入后再编辑");}

    @Transactional
    public void present(Long id,Presentation p) {
        var a=actor();
        RealEstateRoleAccess.require(a,"followup");
        access.lock(a,p.opportunityId(),true);
        stock.requireProject(a.tenantId(),id);
        check(CONCERNS.contains(p.concern()),"请选择客户关注点");
        if(p.rivalId()!=null){
            check(!p.rivalId().equals(id),"请选择其他对比楼盘");
            stock.requireProject(a.tenantId(),p.rivalId());
        }
        if(p.unitId()!=null) check(id.equals(stock.requireUnit(a.tenantId(),p.unitId()).getProjectId()),"房号不属于本项目");
        mapper.present(a.tenantId(),id,p.opportunityId(),a.userId(),p.unitId(),p.rivalId(),p.concern());
    }
    static Totals totals(String label,List<Outcome> rows) {
        return new Totals(label,rows.size(),rows.stream().map(Outcome::opportunityId).distinct().count(),
            rows.stream().filter(r->r.scheduled()>0).map(Outcome::opportunityId).distinct().count(),
            rows.stream().filter(r->r.visits()>0).map(Outcome::opportunityId).distinct().count(),
            rows.stream().filter(r->r.visits()>1).map(Outcome::opportunityId).distinct().count(),
            rows.stream().filter(r->r.signed()>0).map(Outcome::opportunityId).distinct().count(),
            rows.stream().filter(r->r.rejection()!=null).map(Outcome::opportunityId).distinct().count());
    }
    static List<Totals> groups(List<Outcome> rows,Function<Outcome,String> key) {
        return rows.stream().filter(r->key.apply(r)!=null).collect(Collectors.groupingBy(key)).entrySet().stream()
            .map(e->totals(e.getKey(),e.getValue())).sorted(Comparator.comparingInt(Totals::presentations).reversed()
                .thenComparing(Totals::label)).limit(20).toList();
    }
    public Report report(Long id) {
        var a=actor();
        RealEstateRoleAccess.require(a,"team","manage");
        stock.requireProject(a.tenantId(),id);
        var scope=operations.scope(a);
        List<Outcome> raw=!scope.all() && scope.departments().isEmpty()?List.of():
            mapper.outcomes(a.tenantId(),id,scope.all()?null:scope.departments(),LocalDateTime.now().minusDays(30));
        var rows=raw.subList(0,Math.min(raw.size(),5000));
        return new Report(totals("近30天",rows),groups(rows,Outcome::advisor),groups(rows,Outcome::building),
            groups(rows,Outcome::room),groups(rows,Outcome::concern),groups(rows,Outcome::rival),groups(rows,Outcome::rejection),raw.size()>5000);
    }
}
