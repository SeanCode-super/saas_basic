package com.saasbasics.platform.modules.real_estate.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.modules.real_estate.dto.ReEnterpriseAndGroupDtos.LegalEntityBatchRequest;
import com.saasbasics.platform.modules.real_estate.entity.ReLegalEntityLedgerEntity;
import com.saasbasics.platform.modules.real_estate.mapper.*;
import jakarta.validation.constraints.*;
import java.io.IOException;
import java.io.Writer;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.time.YearMonth;
import java.util.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class RealEstateAccountingService {
    public record Close(@NotBlank @Size(max=128) String legal,@NotBlank String month,@NotBlank @Size(max=255) String evidence) {}
    public record Dispatch(@NotBlank @Size(max=128) String legal,@NotBlank @Size(max=80) String attemptKey) {}
    public record Acknowledgement(@NotBlank String legal,@NotBlank String voucherKey,@NotBlank @Size(max=80) String attemptKey,
                                  boolean accepted,@NotBlank @Size(max=128) String externalRef,@Size(max=250) String note) {}
    private final ReAccountingMapper accounting;
    private final ReLegalEntityLedgerMapper batches;
    private final ReGroupPolicyMapper policies;
    private final RealEstateOperationsService operations;
    private final ObjectMapper json;
    @org.springframework.beans.factory.annotation.Autowired private RealEstateSecurityService audit;
    public RealEstateAccountingService(ReAccountingMapper accounting,ReLegalEntityLedgerMapper batches,ReGroupPolicyMapper policies,RealEstateOperationsService operations,ObjectMapper json) {
        this.accounting=accounting;this.batches=batches;this.policies=policies;this.operations=operations;this.json=json;
    }
    private AuthPrincipal actor(){
        var actor=AuthContext.get();RealEstateRoleAccess.require(actor,"cash_review");return actor;
    }
    public List<String> companies() {var actor=actor();return accounting.authorizedEntities(actor.tenantId(),operations.scope(actor));}
    private void authorize(String legal){if(!companies().contains(legal)) throw new BizException("LEGAL_SCOPE","需要该法人全部单据的核算权限");}
    public List<Map<String,Object>> periods(String legal){authorize(legal);return accounting.periods(actor().tenantId(),legal);}
    @Transactional
    public void close(Close req){
        var actor=actor();authorize(req.legal());
        if(RealEstatePostingPeriods.month(req.month()).isAfter(YearMonth.now())) throw new BizException("PERIOD_FUTURE","未来账期不能提前关账");
        accounting.openPeriod(actor.tenantId(),req.legal(),req.month());accounting.lockPeriod(actor.tenantId(),req.legal(),req.month());
        accounting.closePeriod(actor.tenantId(),req.legal(),req.month(),actor.userId(),req.evidence());
    }
    @Transactional
    public List<ReLegalEntityLedgerEntity> generate(LegalEntityBatchRequest req){
        var actor=actor();YearMonth period=RealEstatePostingPeriods.month(req.settlementMonth());
        String number=req.batchNo().trim();
        if(number.length()>64 || number.isEmpty()) throw new BizException("BATCH_NO","请输入不超过 64 字的批次号");
        var result=new ArrayList<ReLegalEntityLedgerEntity>();
        for(String legal:companies()){
            // Lock the same period row as receipt, refund, accrual and close writers.
            accounting.openPeriod(actor.tenantId(),legal,period.toString());accounting.lockPeriod(actor.tenantId(),legal,period.toString());
            var old=batches.selectOne(new LambdaQueryWrapper<ReLegalEntityLedgerEntity>().eq(ReLegalEntityLedgerEntity::getTenantId,actor.tenantId())
                    .eq(ReLegalEntityLedgerEntity::getBatchNo,number).eq(ReLegalEntityLedgerEntity::getLegalEntityName,legal).last("FOR UPDATE"));
            if(old!=null) {
                if(!period.toString().equals(old.getSettlementMonth())) throw new BizException("BATCH_PERIOD","该批次号已用于其他月份");
                result.add(old);continue;
            }
            var row=new ReLegalEntityLedgerEntity();row.setTenantId(actor.tenantId());row.setBatchNo(number);row.setLegalEntityName(legal);
            row.setSettlementMonth(period.toString());row.setReconcileStatus("READY");row.setRetryCount(0);row.setVoucherKey(UUID.randomUUID().toString());
            row.setCreatedAt(LocalDateTime.now());row.setUpdatedAt(row.getCreatedAt());
            batches.insert(row);
            if(accounting.capture(actor.tenantId(),legal,period.toString(),row.getId())==0) {batches.deleteById(row.getId());continue;}
            var today=java.time.LocalDate.now();
            var effective=period.atEndOfMonth().isBefore(today)?period.atEndOfMonth():today;
            row.setAppliedPoliciesJson(json(policies.snapshot(actor.tenantId(),row.getId(),effective)));
            var sums=accounting.totals(actor.tenantId(),row.getId());
            row.setTotalsByCurrencyJson(json(sums));
            if(sums.size()==1) {row.setTotalReceiptAmount((BigDecimal)sums.getFirst().get("receipts"));row.setTotalCommissionAmount((BigDecimal)sums.getFirst().get("commissions"));}
            batches.updateById(row);result.add(row);
        }
        return result;
    }

    public List<ReLegalEntityLedgerEntity> recent(String legal){
        return recent(legal,null,null);
    }
    public List<ReLegalEntityLedgerEntity> recent(String legal,String month,Long beforeId){
        authorize(legal);
        String period = month==null || month.isBlank() ? null : RealEstatePostingPeriods.month(month).toString();
        return accounting.recent(actor().tenantId(),legal,period,beforeId);
    }
    private ReLegalEntityLedgerEntity lock(long id,String legal) {
        authorize(legal);
        var row=accounting.lockBatch(actor().tenantId(),id);
        if(row==null || !legal.equals(row.getLegalEntityName()) || row.getVoucherKey()==null) throw new BizException("VOUCHER_NOT_FOUND","未找到该法人的可投递凭证");
        return row;
    }
    @Transactional
    public Map<String,Object> dispatch(long id,Dispatch req) {
        var actor=actor();var row=lock(id,req.legal());
        var prior=accounting.attempt(actor.tenantId(),id,req.attemptKey());
        if(prior!=null) return prior;
        if(!Set.of("READY","FAILED").contains(row.getReconcileStatus())) throw new BizException("VOUCHER_STATE","该凭证正在等回执或已经入账");
        int attempt=row.getRetryCount()+1;
        accounting.createAttempt(actor.tenantId(),id,req.attemptKey(),attempt,actor.userId());
        row.setRetryCount(attempt);row.setReconcileStatus("AWAITING_ACK");batches.updateById(row);
        return accounting.attempt(actor.tenantId(),id,req.attemptKey());
    }
    @Transactional
    public void acknowledge(long id,Acknowledgement req) {
        var actor=actor();var row=lock(id,req.legal());
        if(!row.getVoucherKey().equals(req.voucherKey()))throw new BizException("VOUCHER_MISMATCH","回执的凭证键或法人不符");
        var attempt=accounting.attempt(actor.tenantId(),id,req.attemptKey());
        String status=req.accepted()?"POSTED":"FAILED";
        if(attempt==null)throw new BizException("ATTEMPT_MISSING","未找到此投递请求");
        if(status.equals(attempt.get("status")) && req.externalRef().equals(attempt.get("reference"))) return;
        if(!"AWAITING_ACK".equals(row.getReconcileStatus()) || !"AWAITING_ACK".equals(attempt.get("status")) ||
                ((Number)attempt.get("attemptNo")).intValue()!=row.getRetryCount())throw new BizException("STALE_VOUCHER_CALLBACK","旧回执无法改写最新确认");
        if(accounting.acknowledge(actor.tenantId(),id,req.attemptKey(),status,req.externalRef(),req.note())!=1)throw new BizException("VOUCHER_CHANGED","回执已经处理");
        row.setReconcileStatus(status);if(req.accepted())row.setExternalPostingRef(req.externalRef());batches.updateById(row);
    }
    private ReLegalEntityLedgerEntity requireVoucher(long id,String legal) {
        var actor=actor();authorize(legal);
        var row=batches.selectById(id);
        if(row==null || !actor.tenantId().equals(row.getTenantId()) || !legal.equals(row.getLegalEntityName()) || row.getVoucherKey()==null) throw new BizException("VOUCHER_NOT_FOUND","找不到该法人的待交换凭证");
        return row;
    }

    public record VoucherSources(List<Map<String,Object>> items,Long nextAfterId) {}

    @Transactional(readOnly=true)
    public VoucherSources sources(long id,String legal,long afterId,int size) {
        var voucher=requireVoucher(id,legal);
        int limit=Math.clamp(size,1,100);
        var lines=accounting.lines(voucher.getTenantId(),id,Math.max(0,afterId),limit+1);
        if(lines.size()<=limit)return new VoucherSources(lines,null);
        return new VoucherSources(lines.subList(0,limit),((Number)lines.get(limit-1).get("id")).longValue());
    }

    public void export(long id,String legal,Writer out) throws IOException {
        var actor=actor();
        var row=requireVoucher(id,legal);
        audit.recordAudit(actor.tenantId(),actor,"EXPORT_LEGAL_VOUCHER","RE_LEGAL_BATCH",String.valueOf(id),json(Map.of("legal",legal,"period",row.getSettlementMonth(),"voucherKey",row.getVoucherKey())));
        out.write("\uFEFF凭证键,法人,账期,来源,来源单号,凭证号,金额,币种\r\n");
        long after=0;
        List<Map<String,Object>> page;
        do {
            page=accounting.lines(actor.tenantId(),id,after,1000);
            for(var line:page) {
                out.write(String.join(",",csv(row.getVoucherKey()),csv(legal),csv(row.getSettlementMonth()),csv(line.get("kind")),csv(line.get("sourceId")),csv(line.get("voucher")),line.get("amount").toString(),csv(line.get("currency")))+"\r\n");
                after=((Number)line.get("id")).longValue();
            }
        }while(page.size()==1000);
        out.flush();
    }
    static String csv(Object raw){
        String s=Objects.toString(raw,"");if(s.matches("(?s)^\\s*[=+@-].*")) s="'"+s;
        return "\""+s.replace("\"","\"\"")+"\"";
    }
    private String json(Object value){try{return json.writeValueAsString(value);}catch(JsonProcessingException e){throw new BizException("VOUCHER_DATA","无法生成凭证快照");}}
}
