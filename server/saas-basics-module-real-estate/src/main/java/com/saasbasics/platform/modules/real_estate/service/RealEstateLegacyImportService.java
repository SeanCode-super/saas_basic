package com.saasbasics.platform.modules.real_estate.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.modules.real_estate.dto.ReFinanceAndServiceDtos.*;
import com.saasbasics.platform.modules.real_estate.dto.ReOpportunityCreateRequest;
import com.saasbasics.platform.modules.real_estate.dto.ReProjectAndTradeDtos.*;
import com.saasbasics.platform.modules.real_estate.dto.ReSalesWorkbenchDtos.*;
import com.saasbasics.platform.modules.real_estate.entity.*;
import com.saasbasics.platform.modules.real_estate.mapper.*;
import java.math.BigDecimal;
import java.security.MessageDigest;
import java.time.LocalDateTime;
import java.time.YearMonth;
import java.util.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

@Service
public class RealEstateLegacyImportService {
    private static final Set<String> KINDS=Set.of("OPPORTUNITY","UNIT","VISIT","COMMISSION_OPENING","ORDER_PENDING");
    private final ReImportMappingMapper mappings;
    private final ReLegacyImportBatchMapper batches;
    private final ReProjectMapper projects;
    private final ReOrderMapper orders;
    private final ReCommissionLedgerMapper commission;
    private final ReOrphanDealMapper external;
    private final ReOpportunityMapper opportunities;
    private final RealEstateProjectAndInventoryService inventory;
    private final RealEstateFollowUpAndVisitService visits;
    private final RealEstateOpportunityService customers;
    private final RealEstateSecurityService security;
    private final ObjectMapper json;
    private final TransactionTemplate rowTransaction;
    private final RealEstatePostingPeriods periods;

    public RealEstateLegacyImportService(ReImportMappingMapper mappings,ReLegacyImportBatchMapper batches,ReProjectMapper projects,
            ReOrderMapper orders,ReCommissionLedgerMapper commission,ReOrphanDealMapper external,ReOpportunityMapper opportunities,
            RealEstateProjectAndInventoryService inventory,RealEstateFollowUpAndVisitService visits,RealEstateOpportunityService customers,
            RealEstateSecurityService security,ObjectMapper json,PlatformTransactionManager transactions,RealEstatePostingPeriods periods) {
        this.mappings=mappings; this.batches=batches;this.projects=projects; this.orders=orders;this.commission=commission;this.external=external;
        this.opportunities=opportunities;this.inventory=inventory;this.visits=visits;this.customers=customers;this.security=security;this.json=json;this.periods=periods;
        rowTransaction=new TransactionTemplate(transactions);rowTransaction.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        rowTransaction.setIsolationLevel(TransactionDefinition.ISOLATION_READ_COMMITTED);
    }
    private record Applied(Long target,BigDecimal amount,boolean replay) {}

    public LegacyImportResponse execute(LegacyImportRequest request) {
        var actor=AuthContext.requirePrincipal();
        String kind=Objects.toString(request.importKind(),"").trim().toUpperCase(Locale.ROOT);
        if (!KINDS.contains(kind)) throw invalid("请选取一种资料模板");
        var rows=Objects.requireNonNullElse(request.rows(),List.<LegacyImportRow>of());
        if (rows.isEmpty() || rows.size()>500) throw invalid("每次可导入 1 至 500 行");
        var errors=new ArrayList<String>();
        var submitted=new LinkedHashMap<String,String>();
        var phones=new HashSet<String>();
        int added=0,skipped=0;
        BigDecimal amount=BigDecimal.ZERO;
        for (int i=0;i<rows.size();i++) {
            var row=rows.get(i);
            try {
                if (row==null) throw invalid("空行");
                String hash=fingerprint(row);
                String ref=has(row.sourceRef())?row.sourceRef().trim():hash;
                if (ref.length()>120) throw invalid("外部编号超过 120 个字符");
                String processed=submitted.get(ref);
                if(processed!=null) {
                    if (!processed.equals(hash)) throw invalid("同一外部编号对应了不同资料");
                    skipped++;continue;
                }
                var reply=rowTransaction.execute(tx->{
                    mappings.serializeTenant(actor.tenantId());
                    var previous=mappings.existing(actor.tenantId(),kind,ref);
                    if(previous!=null) {
                        if(!previous.inputHash().equals(hash)) throw invalid("外部编号已迁入，内容有变化，请从原业务单更正");
                        return new Applied(previous.targetId(),previous.amount(),true);
                    }
                    if ("OPPORTUNITY".equals(kind) && has(row.customerMobile()) && phones.contains(row.customerMobile().trim()))
                        throw invalid("手机号在本批重复，请核实并引用已有客户编号");
                    var applied=apply(actor,kind,row,ref);
                    mappings.complete(actor.tenantId(),kind,ref,hash,applied.target(),applied.amount());
                    if (request.previewOnly()) tx.setRollbackOnly();
                    return applied;
                });
                submitted.put(ref,hash);
                if (has(row.customerMobile())) phones.add(row.customerMobile().trim());
                if (reply.replay()) skipped++; else added++;
                amount=amount.add(reply.amount());
            } catch (BizException e) {
                errors.add("第 "+(i+1)+" 行："+e.getMessage());
            } catch (org.springframework.dao.DataIntegrityViolationException | IllegalArgumentException e) {
                errors.add("第 "+(i+1)+" 行：字段格式、长度或业务唯一编号不符合要求");
            }
        }
        var batch=new ReLegacyImportBatchEntity();batch.setTenantId(actor.tenantId());batch.setImportKind(kind);
        batch.setTotalCount(rows.size());batch.setSuccessCount(added);batch.setSkippedCount(skipped);batch.setReconciledAmount(amount);
        batch.setErrorSummary(errors.isEmpty()?null:String.join("；",errors));batch.setCreatedBy(actor.userId());batch.setCreatedAt(LocalDateTime.now());
        batch.setStatus(request.previewOnly()?"PREVIEWED":errors.isEmpty()?"COMMITTED":"PARTIAL");batches.insert(batch);
        return new LegacyImportResponse(batch.getId(),kind,rows.size(),added,batch.getErrorSummary(),batch.getStatus(),skipped,amount);
    }

    private Applied apply(AuthPrincipal actor,String kind,LegacyImportRow row,String ref) {
        Long tenant=actor.tenantId();
        switch(kind) {
            case "OPPORTUNITY" -> {
                if (!has(row.customerSalutation())) throw invalid("客户称呼必填");
                var advisor=mappings.advisor(tenant,row.ownerUserId()!=null?row.ownerUserId():actor.userId());
                if (advisor==null) throw invalid("负责人账号不存在或已停用");
                if (has(row.customerMobile())) {
                    if (!row.customerMobile().trim().matches("1[0-9]{10}")) throw invalid("手机号格式有误");
                    if (customers.hasPhoneForMigration(tenant,row.customerMobile().trim())) throw invalid("手机号已有客户，请核实后引用已有机会");
                }
                var input=new HashMap<String,Object>();
                input.put("customerSalutation",row.customerSalutation());input.put("customerMobile",row.customerMobile());
                input.put("title",row.opportunityTitle());input.put("sourceType","LEGACY_IMPORT");input.put("sourceEvidenceNo",ref);
                var opp=customers.createOpportunity(json.convertValue(input,ReOpportunityCreateRequest.class),null);
                if (!advisor.id().equals(actor.userId())) {
                    mappings.assignOpportunity(tenant,opp.id(),advisor);mappings.assignBusiness(tenant,opp.crmBusinessId(),advisor);
                    mappings.assignCustomer(tenant,opp.primaryCustomerId(),advisor);
                }
                return new Applied(opp.id(),BigDecimal.ZERO,false);
            }
            case "UNIT" -> {
                var project=project(tenant,row.projectCode());var unit=row.unit();
                if(unit==null || !has(unit.buildingCode()) || !has(unit.roomNo())) throw invalid("楼栋、房号必填");
                if (unit.totalPrice()==null || unit.totalPrice().signum()<=0) throw invalid("请填正数在售总价");
                var result=inventory.upsertUnits(project.getId(),new UnitBatchUpsertRequest(false,List.of(unit)));
                return new Applied(result.units().getFirst().id(),unit.totalPrice(),false);
            }
            case "VISIT" -> {
                var project=project(tenant,row.projectCode()); Long id=row.opportunityId();
                if(id==null && has(row.opportunityRef())) {
                    var link=mappings.existing(tenant,"OPPORTUNITY",row.opportunityRef());
                    if (link!=null) id=link.targetId();
                }
                if(id==null || row.scheduledAt()==null) throw invalid("请填已迁入的客户外部编号或机会 ID，以及预约时间");
                var opp=opportunities.selectById(id);
                if (opp==null || !tenant.equals(opp.getTenantId()) || Integer.valueOf(1).equals(opp.getDeleted())) throw invalid("关联机会不存在");
                security.requireOpportunityDetails(opp,actor);
                long host=row.ownerUserId()==null?opp.getOwnerUserId():row.ownerUserId();
                if(mappings.advisor(tenant,host)==null) throw invalid("接待顾问账号不存在或已停用");
                var rooms=has(row.unitLabel())?List.of(row.unitLabel().trim()):List.<String>of();
                var invite=visits.createInvitation(new InvitationCreateRequest(id,"FIRST_VISIT",List.of(),"IN_PERSON","存量未完预约",row.scheduledAt(),project.getProjectName(),host,project.getProjectCode(),null,rooms));
                var result=visits.respondInvitation(invite.id(),new InvitationResponseRequest("ACCEPTED","原预约迁入",null,null,60,rooms),null);
                return new Applied(result.createdAppointmentId(),BigDecimal.ZERO,false);
            }
            case "COMMISSION_OPENING" -> {
                if (!has(row.orderNo()) || row.ownerUserId()==null || row.pendingOrderAmount()==null || row.pendingOrderAmount().signum()<=0)
                    throw invalid("请填原成交单号、受益人账号和正数期初余额");
                try { YearMonth.parse(Objects.toString(row.settlementMonth(),"")); } catch(java.time.DateTimeException e) {throw invalid("结算月须为 YYYY-MM");}
                var order=orders.selectOne(new LambdaQueryWrapper<ReOrderEntity>().eq(ReOrderEntity::getTenantId,tenant)
                        .eq(ReOrderEntity::getOrderNo,row.orderNo().trim()).eq(ReOrderEntity::getDeleted,0));
                if(order==null || !"SIGNED".equals(order.getOrderStatus())) throw invalid("找不到可核对的已签约原成交单");
                if (has(row.projectCode()) && !Objects.equals(order.getProjectId(),project(tenant,row.projectCode()).getId())) throw invalid("项目与原成交单不一致");
                if(mappings.advisor(tenant,row.ownerUserId())==null) throw invalid("受益人账号不存在或已停用");
                var entry=new ReCommissionLedgerEntity();entry.setTenantId(tenant);entry.setOrderId(order.getId());entry.setProjectId(order.getProjectId());
                entry.setBeneficiaryUserId(row.ownerUserId());entry.setContributionRole("LEGACY");entry.setLedgerType("OPENING_BALANCE");
                entry.setBaseAmount(row.pendingOrderAmount());entry.setSplitPct(BigDecimal.valueOf(100));entry.setCommissionAmount(row.pendingOrderAmount());
                entry.setCurrency(order.getCurrency());entry.setSettlementMonth(periods.forPosting(tenant,order.getReceivingLegalEntity(),row.settlementMonth()));entry.setSettlementStatus("ACCRUED");
                entry.setCreatedAt(LocalDateTime.now());entry.setNote("存量期初 "+ref);commission.insert(entry);
                return new Applied(entry.getId(),entry.getCommissionAmount(),false);
            }
            default -> {
                var project=project(tenant,row.projectCode());
                if(!has(row.customerSalutation()) || !has(row.opportunityTitle()) || row.pendingOrderAmount()==null || row.pendingOrderAmount().signum()<=0)
                    throw invalid("外部待认领成交须填买受人称呼、房号和成交金额");
                var ext=new ReOrphanDealEntity();ext.setTenantId(tenant);ext.setProjectId(project.getId());ext.setExternalDealRef(has(row.sourceRef())?row.sourceRef().trim():"LEG-"+fingerprint(row).substring(0,32));
                ext.setBuyerMaskedName(row.customerSalutation());ext.setUnitLabel(row.opportunityTitle());ext.setDealAmount(row.pendingOrderAmount());
                ext.setClaimStatus("UNCLAIMED");ext.setCreatedAt(LocalDateTime.now());ext.setUpdatedAt(LocalDateTime.now());external.insert(ext);
                return new Applied(ext.getId(),ext.getDealAmount(),false);
            }
        }
    }
    private ReProjectEntity project(Long tenant,String code) {
        if(!has(code)) throw invalid("项目编码必填");
        var result=projects.selectOne(new LambdaQueryWrapper<ReProjectEntity>().eq(ReProjectEntity::getTenantId,tenant)
                .eq(ReProjectEntity::getProjectCode,code.trim()).eq(ReProjectEntity::getDeleted,0));
        if(result==null) throw invalid("项目编码不存在");
        return result;
    }
    private String fingerprint(LegacyImportRow row) {
        try {return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(json.writeValueAsBytes(row)));}
        catch(java.security.NoSuchAlgorithmException | com.fasterxml.jackson.core.JsonProcessingException e) {throw new IllegalStateException(e);}
    }
    private static boolean has(String value) {return value!=null && !value.isBlank();}
    private static BizException invalid(String detail) {return new BizException("LEGACY_IMPORT_ROW",detail);}
}
