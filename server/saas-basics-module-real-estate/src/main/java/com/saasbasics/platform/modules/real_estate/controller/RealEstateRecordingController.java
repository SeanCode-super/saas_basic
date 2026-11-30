package com.saasbasics.platform.modules.real_estate.controller;

import com.saasbasics.platform.common.api.ApiResponse;
import com.saasbasics.platform.common.auth.*;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.modules.real_estate.dto.ReV13Dtos.*;
import com.saasbasics.platform.modules.real_estate.service.*;
import java.io.IOException;
import java.util.Map;
import org.springframework.http.*;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/real-estate")
@RequireTenantFeature(value=RealEstateApplication.APP_CODE, installedRevision=1)
public class RealEstateRecordingController {
    private final RealEstateVisitRecordingService service;
    public RealEstateRecordingController(RealEstateVisitRecordingService service) { this.service=service; }

    @GetMapping("/opportunities/{id}/recording-capability")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<RecordingCapability> capability(@PathVariable long id) { return ApiResponse.success(service.capability(id)); }

    @GetMapping("/settings/recording")
    @RequirePermission("biz_real_estate:governance")
    public ApiResponse<Map<String,Object>> settings() { return ApiResponse.success(service.configuration()); }

    @PutMapping("/settings/recording")
    @RequirePermission("biz_real_estate:governance")
    public ApiResponse<Map<String,Object>> configure(@RequestParam boolean enabled) { return ApiResponse.success(service.configure(enabled)); }

    @PostMapping(value="/visit-recordings/{id}/audio", consumes=MediaType.MULTIPART_FORM_DATA_VALUE)
    @RequirePermission("biz_real_estate:visit")
    public ApiResponse<VisitRecordingResponse> upload(@PathVariable long id,@RequestParam MultipartFile file,
            @RequestParam int durationSeconds) throws IOException {
        if (file.isEmpty() || file.getSize()>24L*1024*1024) throw new BizException("INVALID_AUDIO","每段录音最大 24 MB");
        return ApiResponse.success(service.upload(id,file.getBytes(),durationSeconds));
    }

    @GetMapping("/visit-recordings/{id}/audio")
    @RequirePermission("biz_real_estate:visit")
    public ResponseEntity<byte[]> playback(@PathVariable long id) {
        var audio=service.playback(id);
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).header("X-Content-Type-Options","nosniff")
                .contentType(MediaType.parseMediaType(audio.mime())).body(audio.content());
    }

    @PostMapping("/visit-recordings/{id}/retry")
    @RequirePermission("biz_real_estate:visit")
    public ApiResponse<VisitRecordingResponse> retry(@PathVariable long id) { return ApiResponse.success(service.retry(id)); }

    @PostMapping("/visit-recordings/{id}/confirm")
    @RequirePermission("biz_real_estate:visit")
    public ApiResponse<VisitRecordingResponse> confirm(@PathVariable long id,@RequestBody RecordingReviewRequest req) {
        return ApiResponse.success(service.confirm(id,req));
    }
}
