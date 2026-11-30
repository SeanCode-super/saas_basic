package com.saasbasics.platform.modules.real_estate.service;

import com.saasbasics.platform.modules.real_estate.entity.*;
import com.saasbasics.platform.modules.real_estate.mapper.*;
import java.time.LocalDateTime;
import com.saasbasics.platform.common.tenant.TenantAccessContext;
import com.saasbasics.platform.common.tenant.TenantAccessContextHolder;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class RealEstateOaSettlement {
    private final ReStoreOaItemMapper items;
    private final ReDirectExpenseMapper expenses;
    public RealEstateOaSettlement(ReStoreOaItemMapper items, ReDirectExpenseMapper expenses) {
        this.items=items; this.expenses=expenses;
    }
    @Transactional
    public void reconcile(ReStoreOaItemMapper.Outcome outcome) {
        var item=items.lockItem(outcome.tenantId(),outcome.id());
        if (item!=null && "PENDING".equals(item.getStatus())) finish(item,outcome.status(),null);
    }
    void finish(ReStoreOaItemEntity item,String status,Long reviewer) {
        var now=LocalDateTime.now();
        if ("APPROVED".equals(status) && "EXPENSE_REIMBURSE".equals(item.getOaKind()) && item.getExpenseId()==null) {
            var exp=new ReDirectExpenseEntity();
            exp.setTenantId(item.getTenantId()); exp.setDeptId(item.getDeptId()); exp.setApplicantUserId(item.getApplicantUserId());
            exp.setProjectId(item.getProjectId()); exp.setExpenseCategory(item.getOaKind()); exp.setAmount(item.getAmount());
            exp.setCurrency("CNY"); exp.setDescription(item.getTitle()); exp.setExpenseDate(now.toLocalDate());
            exp.setApprovalStatus(status); exp.setApprovedBy(reviewer); exp.setApprovedAt(now); exp.setCreatedAt(now);
            expenses.insert(exp); item.setExpenseId(exp.getId());
        }
        item.setStatus(status); item.setReviewerUserId(reviewer); item.setReviewedAt(now); items.updateById(item);
    }
}

@Component
class RealEstateWorkflowReconciliation {
    private final ReStoreOaItemMapper items;
    private final RealEstateOaSettlement settlement;
    RealEstateWorkflowReconciliation(ReStoreOaItemMapper items,RealEstateOaSettlement settlement) {this.items=items;this.settlement=settlement;}
    @Scheduled(fixedDelayString="${saas.real-estate.workflow-reconcile-ms:30000}")
    public void reconcileCompletedApprovals() {
        java.util.List<ReStoreOaItemMapper.Outcome> completed;
        try(var ignored=TenantAccessContextHolder.openSystemBypass(TenantAccessContext.BypassOperation.SYSTEM_TASK_OR_ANNOTATION_IGNORE,"reconcile completed real estate workflows")) {
            completed=items.completedWorkflowItems();
        }
        for(var outcome:completed) {
            try(var ignored=TenantAccessContextHolder.openTenant(outcome.tenantId(),outcome.tenantCode(),null)) {
                settlement.reconcile(outcome);
            }
        }
    }
}
