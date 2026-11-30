package com.saasbasics.platform.modules.real_estate.controller;

import com.saasbasics.platform.common.api.ApiResponse;
import com.saasbasics.platform.common.auth.*;
import com.saasbasics.platform.modules.real_estate.dto.ReOperationsDtos.*;
import com.saasbasics.platform.modules.real_estate.service.RealEstateOperationsService;
import java.util.List;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/real-estate")
@RequireTenantFeature(value="real_estate",installedRevision=1)
public class RealEstateOperationsController {
    private final RealEstateOperationsService service;
    public RealEstateOperationsController(RealEstateOperationsService service) {this.service=service;}
    @RequireTenantFeature(value="real_estate",installedRevision=3)
    @GetMapping("/home/tasks") @RequirePermission("biz_real_estate:query")
    public ApiResponse<List<com.saasbasics.platform.modules.real_estate.dto.EstateHomeTask>> homeTasks() {
        return ApiResponse.success(service.homeTasks());
    }
    @GetMapping("/work-pages/{domain}/{page}") @RequirePermission("biz_real_estate:query")
    public ApiResponse<PageData> rows(@PathVariable String domain,@PathVariable String page,@RequestParam(required=false) Long recordId,
        @RequestParam(required=false) Long owner,@RequestParam(required=false) Long projectId,@RequestParam(defaultValue="1") int pageNo,@RequestParam(defaultValue="40") int size) {
        return ApiResponse.success(service.rows(domain+"/"+page,recordId,owner,pageNo,size,projectId));
    }
    @GetMapping("/team/members") @RequirePermission("biz_real_estate:query")
    public ApiResponse<List<Member>> members(@RequestParam(required=false) String keyword,@RequestParam(defaultValue="false") boolean partners) {
        return ApiResponse.success(service.selectableMembers(keyword,partners));
    }
    @GetMapping("/settings/phone-privacy") @RequirePermission("biz_real_estate:governance")
    public ApiResponse<java.util.Map<String,Object>> phonePolicy(){ return ApiResponse.success(service.phonePolicy()); }
    @PutMapping("/settings/phone-privacy") @RequirePermission("biz_real_estate:governance")
    public ApiResponse<Void> savePhonePolicy(@RequestParam int daily,@RequestParam int hourly){service.savePhonePolicy(daily,hourly);return ApiResponse.success(null);}
    @PutMapping("/finance/budgets") @RequirePermission("biz_real_estate:cash_review")
    public ApiResponse<Void> budget(@Valid @RequestBody Budget req){service.setBudget(req);return ApiResponse.success(null);}
    @PutMapping("/team/targets") @RequirePermission("biz_real_estate:team")
    public ApiResponse<Void> target(@Valid @RequestBody Target req){service.target(req);return ApiResponse.success(null);}
    @PostMapping("/team/coaching") @RequirePermission("biz_real_estate:team")
    public ApiResponse<Long> coach(@Valid @RequestBody Coaching req){return ApiResponse.success(service.coach(req));}
    @PostMapping("/staff-notices") @RequirePermission("biz_real_estate:oa_review")
    public ApiResponse<Long> publish(@Valid @RequestBody Notice req){return ApiResponse.success(service.publish(req));}
    @PostMapping("/staff-notices/{id}/acknowledge") @RequirePermission("biz_real_estate:oa")
    public ApiResponse<Void> acknowledge(@PathVariable Long id){service.acknowledge(id);return ApiResponse.success(null);}
    @GetMapping("/home-plans/holds") @RequirePermission("biz_real_estate:followup")
    public com.saasbasics.platform.common.api.ApiResponse<?> replacementHolds(@RequestParam long opportunityId) {
        return com.saasbasics.platform.common.api.ApiResponse.success(service.replacementHolds(opportunityId));
    }
    @PostMapping("/home-plans") @RequirePermission("biz_real_estate:followup")
    public ApiResponse<Long> homePlan(@Valid @RequestBody HomePlan req){return ApiResponse.success(service.saveHomePlan(req));}
    @PostMapping("/home-plans/{id}/close") @RequirePermission("biz_real_estate:followup")
    public ApiResponse<Void> closeHomePlan(@PathVariable long id,@RequestParam String result,@Valid @RequestBody ResolutionNote note) {
        service.closeHomePlan(id,result,note.note());return ApiResponse.success(null);
    }
    public record ResolutionNote(@jakarta.validation.constraints.NotBlank @jakarta.validation.constraints.Size(max=450) String note) {}
    @PostMapping("/settings/offline/{id}/keep-server") @RequirePermission("biz_real_estate:governance")
    public ApiResponse<Void> keepServer(@PathVariable long id) {service.keepServerVersion(id);return ApiResponse.success(null);}
    @PostMapping("/finance/documents") @RequirePermission("biz_real_estate:cashier")
    public ApiResponse<Long> document(@Valid @RequestBody FinanceDocument req){return ApiResponse.success(service.financeDocument(req));}
    @PostMapping("/finance/documents/{id}/review") @RequirePermission("biz_real_estate:cash_review")
    public ApiResponse<Void> review(@PathVariable Long id,@RequestParam boolean approved){service.reviewDocument(id,approved);return ApiResponse.success(null);}
    @PostMapping("/finance/documents/{id}/settlement") @RequirePermission("biz_real_estate:cashier")
    public ApiResponse<Void> settle(@PathVariable Long id,@Valid @RequestBody Payment req){service.settleDocument(id,req);return ApiResponse.success(null);}
    @PostMapping("/commissions/{id}/payment") @RequirePermission("biz_real_estate:commission_review")
    public ApiResponse<Void> pay(@PathVariable Long id,@Valid @RequestBody Payment req){service.pay(id,req);return ApiResponse.success(null);}
    @PutMapping("/orders/{id}/attribution") @RequirePermission("biz_real_estate:governance")
    public ApiResponse<Void> assign(@PathVariable Long id,@Valid @RequestBody StoreAssignment req){service.assignStore(id,req);return ApiResponse.success(null);}
}
