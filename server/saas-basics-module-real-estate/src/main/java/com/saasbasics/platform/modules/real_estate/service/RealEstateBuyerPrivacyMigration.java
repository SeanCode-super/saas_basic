package com.saasbasics.platform.modules.real_estate.service;

import com.saasbasics.platform.common.tenant.*;
import com.saasbasics.platform.modules.real_estate.mapper.ReBuyerDocumentMapper;
import java.util.List;
import org.slf4j.*;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/** Resumes by primary key in bounded batches. Tenant-scoped transactions recheck every contract under its own lock. */
@Component
public class RealEstateBuyerPrivacyMigration {
    private static final Logger LOG=LoggerFactory.getLogger(RealEstateBuyerPrivacyMigration.class);
    private final ReBuyerDocumentMapper docs;
    private final RealEstateBuyerDocumentService service;
    private long cursor;
    private boolean finished;
    private long firstFailure=Long.MAX_VALUE;
    public RealEstateBuyerPrivacyMigration(ReBuyerDocumentMapper docs,RealEstateBuyerDocumentService service){this.docs=docs;this.service=service;}
    @Scheduled(initialDelayString="${saas.real-estate.buyer-migration-delay-ms:60000}",fixedDelayString="${saas.real-estate.buyer-migration-delay-ms:60000}")
    public void migrate(){
        if(finished)return;
        List<ReBuyerDocumentMapper.Legacy> batch;
        try(var ctx=TenantAccessContextHolder.openSystemBypass(TenantAccessContext.BypassOperation.SYSTEM_TASK_OR_ANNOTATION_IGNORE,"List historical contract IDs requiring buyer privacy migration")){
            batch=docs.legacyTenants(cursor);
        }
        if(batch.isEmpty()){
            finished=firstFailure==Long.MAX_VALUE;
            if(!finished){cursor=Math.max(0L,firstFailure-1);firstFailure=Long.MAX_VALUE;}
            return;
        }
        for(var head:batch){
            try(var ctx=TenantAccessContextHolder.openTenant(head.tenantId(),"real-estate-buyer-privacy",0L)){
                service.protectHistoricalContract(head.tenantId(),head.id());
            }catch(RuntimeException e){
                firstFailure=Math.min(firstFailure,head.id());
                LOG.warn("合同材料加密将在下批次重试 tenant={} order={} error={}",head.tenantId(),head.id(),e.getClass().getSimpleName());
            }
            cursor=head.id();
        }
    }
}
