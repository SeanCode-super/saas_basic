package com.saasbasics.platform.modules.real_estate.controller;

import com.saasbasics.platform.common.api.ApiResponse;
import com.saasbasics.platform.common.auth.RequirePermission;
import com.saasbasics.platform.common.auth.RequireTenantFeature;
import com.saasbasics.platform.modules.real_estate.service.RealEstateAccountingService;
import com.saasbasics.platform.modules.real_estate.service.RealEstateAccountingService.*;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import java.io.IOException;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/real-estate/accounting")
@RequireTenantFeature(value="real_estate",installedRevision=1)
@RequirePermission("biz_real_estate:cash_review")
public class RealEstateAccountingController {
    private final RealEstateAccountingService accounting;
    public RealEstateAccountingController(RealEstateAccountingService accounting){this.accounting=accounting;}
    @GetMapping("/companies") public ApiResponse<?> companies(){return ApiResponse.success(accounting.companies());}
    @GetMapping("/periods") public ApiResponse<?> periods(@RequestParam String legal){return ApiResponse.success(accounting.periods(legal));}
    @PostMapping("/periods/close") public ApiResponse<?> close(@Valid @RequestBody Close req){accounting.close(req);return ApiResponse.success(null);}
    @GetMapping("/batches") public ApiResponse<?> batches(@RequestParam String legal,@RequestParam(required=false)String month,@RequestParam(required=false)Long beforeId){return ApiResponse.success(accounting.recent(legal,month,beforeId));}
    @GetMapping("/batches/{id}/sources")
    public ApiResponse<VoucherSources> sources(@PathVariable long id,@RequestParam String legal,
            @RequestParam(defaultValue="0") long afterId,@RequestParam(defaultValue="25") int size) {
        return ApiResponse.success(accounting.sources(id,legal,afterId,size));
    }
    @PostMapping("/batches/{id}/deliveries") public ApiResponse<?> dispatch(@PathVariable long id,@Valid @RequestBody Dispatch req){return ApiResponse.success(accounting.dispatch(id,req));}
    @PostMapping("/batches/{id}/ack") public ApiResponse<?> acknowledge(@PathVariable long id,@Valid @RequestBody Acknowledgement req){accounting.acknowledge(id,req);return ApiResponse.success(null);}
    @GetMapping("/batches/{id}/export") public void export(@PathVariable long id,@RequestParam String legal,HttpServletResponse response)throws IOException{
        response.setContentType("text/csv; charset=UTF-8");response.setHeader("Content-Disposition","attachment; filename=\"real-estate-voucher-"+id+".csv\"");
        accounting.export(id,legal,response.getWriter());
    }
}
