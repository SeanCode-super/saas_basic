package com.saasbasics.platform.modules.real_estate.controller;

import com.saasbasics.platform.common.api.ApiResponse;
import com.saasbasics.platform.common.auth.*;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.modules.real_estate.dto.ReOperationsDtos.Member;
import com.saasbasics.platform.modules.real_estate.service.RealEstateBuyerDocumentService;
import com.saasbasics.platform.modules.real_estate.service.RealEstateBuyerDocumentService.*;
import java.io.IOException;
import java.time.LocalDateTime;
import java.util.List;
import org.springframework.http.*;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequireTenantFeature(value="real_estate",installedRevision=1)
@RequirePermission("biz_real_estate:query")
@RequestMapping("/api/real-estate")
public class RealEstateBuyerDocumentController {
    private final RealEstateBuyerDocumentService service;
    public RealEstateBuyerDocumentController(RealEstateBuyerDocumentService service){this.service=service;}
    private static final String BASE="/orders/{order}/buyer-documents";
    public record GrantInput(long userId,String purpose,LocalDateTime until){}
    @GetMapping("/buyer-document-authorizations") public ApiResponse<List<com.saasbasics.platform.modules.real_estate.dto.BuyerDocumentAccess>> inbox(){return ApiResponse.success(service.inbox());}
    @GetMapping(BASE) public ApiResponse<Panel> panel(@PathVariable long order){return ApiResponse.success(service.panel(order));}
    @GetMapping(BASE+"/staff") public ApiResponse<List<Member>> staff(@PathVariable long order,@RequestParam(required=false) String keyword){return ApiResponse.success(service.staff(order,keyword));}
    @PutMapping(BASE+"/review") public ApiResponse<Boolean> review(@PathVariable long order,@RequestBody BuyerReview input){service.review(order,input);return ApiResponse.success(true);}
    @PostMapping(value=BASE,consumes=MediaType.MULTIPART_FORM_DATA_VALUE)
    public ApiResponse<Long> upload(@PathVariable long order,@RequestParam String buyerRef,@RequestParam String kind,@RequestParam String basis,
            @RequestParam String requestId,@RequestParam MultipartFile file) throws IOException {
        if(file.isEmpty() || file.getSize()>RealEstateBuyerDocumentService.MAX_BYTES)throw new BizException("BUYER_FILE_SIZE","材料最大 8 MB");
        return ApiResponse.success(service.upload(order,buyerRef,kind,basis,requestId,file.getBytes()));
    }
    @GetMapping(BASE+"/{id}/content") public ResponseEntity<byte[]> content(@PathVariable long order,@PathVariable long id,@RequestParam String purpose){
        var file=service.download(order,id,purpose);
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).header("X-Content-Type-Options","nosniff")
                .header(HttpHeaders.CONTENT_DISPOSITION,"attachment; filename=\"buyer-document-"+id+"."+file.extension()+"\"")
                .contentType(MediaType.parseMediaType(file.mime())).body(file.bytes());
    }
    @PostMapping(BASE+"/{id}/grants") public ApiResponse<Boolean> grant(@PathVariable long order,@PathVariable long id,@RequestBody GrantInput input){
        service.grant(order,id,input.userId(),input.purpose(),input.until());return ApiResponse.success(true);}
    @DeleteMapping(BASE+"/{id}/grants/{grant}") public ApiResponse<Boolean> withdraw(@PathVariable long order,@PathVariable long id,@PathVariable long grant){
        service.withdraw(order,id,grant);return ApiResponse.success(true);}
    @PostMapping(BASE+"/{id}/revoke") public ApiResponse<Boolean> revoke(@PathVariable long order,@PathVariable long id){service.revoke(order,id);return ApiResponse.success(true);}
}
