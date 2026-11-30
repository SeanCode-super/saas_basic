package com.saasbasics.platform.modules.real_estate.controller;
import com.saasbasics.platform.common.api.ApiResponse;
import com.saasbasics.platform.common.auth.RequirePermission;
import com.saasbasics.platform.common.auth.RequireTenantFeature;
import com.saasbasics.platform.modules.real_estate.service.RealEstateSalesReviewService;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import org.springframework.web.bind.annotation.*;

@RestController @RequireTenantFeature(value="real_estate",installedRevision=1) @RequestMapping("/api/real-estate")
public class RealEstateSalesReviewController {
    private final RealEstateSalesReviewService service;
    public RealEstateSalesReviewController(RealEstateSalesReviewService service){this.service=service;}
    public record Decision(String decision,String reason) {}
    public record Task(long userId,String title,LocalDate due) {}
    public record Review(@NotNull Boolean approve,String note) {}
    @GetMapping("/analytics/visit-conversion") @RequirePermission("biz_real_estate:analytics")
    public ApiResponse<RealEstateSalesReviewService.Report> report(@RequestParam LocalDate from,@RequestParam LocalDate through,@RequestParam(required=false)Long projectId){
        return ApiResponse.success(service.report(from,through,projectId));
    }
    @PutMapping("/appointments/{visit}/unit-feedback/{unit}") @RequirePermission("biz_real_estate:visit")
    public ApiResponse<Void> feedback(@PathVariable long visit,@PathVariable long unit,@RequestBody Decision req){
        service.unitDecision(visit,unit,req.decision(),req.reason());return ApiResponse.success(null);
    }
    @PostMapping("/analytics/units/{unit}/review-task") @RequirePermission("biz_real_estate:team")
    public ApiResponse<Void> assign(@PathVariable long unit,@RequestBody Task req){service.assign(unit,req.userId(),req.title(),req.due());return ApiResponse.success(null);}
    @GetMapping("/projects/{project}/price-proposals") @RequirePermission("biz_real_estate:unit")
    public ApiResponse<List<Map<String,Object>>> proposals(@PathVariable long project){return ApiResponse.success(service.proposals(project));}
    @PostMapping("/price-proposals/{id}/review") @RequirePermission("biz_real_estate:unit")
    public ApiResponse<Void> review(@PathVariable long id,@Valid @RequestBody Review req){service.decide(id,req.approve(),req.note());return ApiResponse.success(null);}
}
