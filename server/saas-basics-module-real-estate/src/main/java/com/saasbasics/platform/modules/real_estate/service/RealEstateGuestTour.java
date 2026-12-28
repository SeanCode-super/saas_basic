package com.saasbasics.platform.modules.real_estate.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.modules.real_estate.dto.ReProjectAndTradeDtos.ModelNode;
import com.saasbasics.platform.modules.real_estate.dto.ReTourDtos.*;
import com.saasbasics.platform.modules.real_estate.entity.*;
import com.saasbasics.platform.modules.real_estate.mapper.*;
import java.util.*;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;

/** Called only inside the validated guest grant's tenant, with already re-checked rooms. */
@Service
public class RealEstateGuestTour {
    private final RealEstateProjectDossierService dossiers;
    private final ReProjectMapper projects;
    private final ReProjectPoiMapper pois;
    private final ReTourMapper profiles;
    private final ObjectMapper json;
    public RealEstateGuestTour(RealEstateProjectDossierService dossiers,ReProjectMapper projects,
            ReProjectPoiMapper pois,ReTourMapper profiles,ObjectMapper json) {
        this.dossiers=dossiers;this.projects=projects;this.pois=pois;this.profiles=profiles;this.json=json;
    }
    public List<GuestScene> scenes(long tenant,Collection<ReUnitEntity> rooms) {
        var result=new ArrayList<GuestScene>();
        for(var group:rooms.stream().collect(Collectors.groupingBy(ReUnitEntity::getProjectId)).entrySet()) {
            var p=projects.selectById(group.getKey());
            if(p==null || !Objects.equals(tenant,p.getTenantId()) || !Integer.valueOf(0).equals(p.getDeleted())) continue;
            var center=GeoCoordConverter.toGcj02(p.getLongitude(),p.getLatitude(),p.getCoordSystem());
            if(center.lng()==null || center.lat()==null) continue;
            var origin=GeoCoordConverter.toWgs84(p.getLongitude(),p.getLatitude(),p.getCoordSystem());
            var model=dossiers.find(tenant,p.getSandtableId());
            // No asset ids, signed URLs, personal contacts, review notes, internal photos or map credentials.
            List<ModelNode> nodes=model==null?List.of():model.nodes().stream().filter(n->n.verified() && n.buildingCode()!=null)
                    .map(n->new ModelNode(n.buildingCode(),n.buildingCode(),n.x(),n.z(),n.width(),n.depth(),n.angle(),n.floors(),true)).toList();
            var profile=RealEstateTourService.read(profiles,json,tenant,p.getId());
            var nearby=new ArrayList<GuestPlace>();
            for(var row:pois.selectList(new LambdaQueryWrapper<ReProjectPoiEntity>()
                .eq(ReProjectPoiEntity::getTenantId,tenant).eq(ReProjectPoiEntity::getProjectId,p.getId())
                .eq(ReProjectPoiEntity::getDeleted,0).eq(ReProjectPoiEntity::getVerifyStatus,"VERIFIED")
                .orderByAsc(ReProjectPoiEntity::getDistanceMeters).last("LIMIT 100"))) {
                var pos=GeoCoordConverter.toGcj02(row.getLongitude(),row.getLatitude(),row.getCoordSystem());
                if(pos.lng()==null || pos.lat()==null) continue;
                var wgs=GeoCoordConverter.toWgs84(row.getLongitude(),row.getLatitude(),row.getCoordSystem());
                var state=profile.reviews().stream().filter(r->r.poiId()==row.getId()).map(Review::state).findFirst().orElse("CHECK");
                nearby.add(new GuestPlace(row.getPoiName(),Integer.valueOf(1).equals(row.getAdverseFlag())?"ADVERSE":row.getPoiType(),
                    new Point(pos.lng().doubleValue(),pos.lat().doubleValue()),GeoCoordConverter.distanceMeters(origin,wgs),state));
            }
            nearby.sort(Comparator.comparingInt(GuestPlace::distance));
            result.add(new GuestScene(p.getProjectName(),group.getValue().stream().map(ReUnitEntity::getId).sorted().toList(),
                new Point(center.lng().doubleValue(),center.lat().doubleValue()),model==null?1:model.width(),model==null?1:model.height(),nodes,nearby));
        }
        return result;
    }
}
