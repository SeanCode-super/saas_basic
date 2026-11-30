package com.saasbasics.platform.modules.real_estate.controller;

import com.saasbasics.platform.common.api.ApiResponse;
import com.saasbasics.platform.modules.real_estate.service.RegionalOsmPlaceIndex;
import com.saasbasics.platform.security.transport.TransportCrypto;
import java.util.List;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Redistributes the published ODbL place datasets that feed regional search. */
@RestController
@RequestMapping("/api/public/real-estate/open-data/places")
@TransportCrypto(TransportCrypto.Rule.PLAIN)
public class RealEstateOpenPlaceDataController {
    private final RegionalOsmPlaceIndex index;

    public RealEstateOpenPlaceDataController(RegionalOsmPlaceIndex index) {
        this.index = index;
    }

    @GetMapping
    public ApiResponse<List<RegionalOsmPlaceIndex.Dataset>> datasets() {
        return ApiResponse.success(index.datasets());
    }

    @GetMapping("/{relationId}.json.gz")
    public ResponseEntity<Resource> download(@PathVariable long relationId) {
        Resource data = index.file(relationId);
        if (data == null) return ResponseEntity.notFound().build();
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType("application/gzip"))
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"osm-places-" + relationId + ".json.gz\"")
                .body(data);
    }
}
