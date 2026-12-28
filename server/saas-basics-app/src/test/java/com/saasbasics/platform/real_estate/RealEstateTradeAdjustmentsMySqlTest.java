package com.saasbasics.platform.real_estate;

import static org.assertj.core.api.Assertions.*;

import com.saasbasics.platform.SaasBasicsApplication;
import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.common.tenant.TenantAccessContextHolder;
import com.saasbasics.platform.modules.real_estate.dto.ReFinanceAndServiceDtos.*;
import com.saasbasics.platform.modules.real_estate.dto.ReOperationsDtos.*;
import com.saasbasics.platform.modules.real_estate.dto.ReProjectAndTradeDtos.*;
import com.saasbasics.platform.modules.real_estate.service.*;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.YearMonth;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.MySQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

@SpringBootTest(classes=SaasBasicsApplication.class)
@Testcontainers(disabledWithoutDocker=true)
class RealEstateTradeAdjustmentsMySqlTest {
    @Container static final MySQLContainer<?> MYSQL=new MySQLContainer<>("mysql:8.3.0")
            .withDatabaseName("saas_basics").withUsername("root").withPassword("root");
    @DynamicPropertySource static void db(DynamicPropertyRegistry r) {
        r.add("spring.datasource.url",MYSQL::getJdbcUrl);r.add("spring.datasource.username",MYSQL::getUsername);
        r.add("spring.datasource.password",MYSQL::getPassword);
    }
    @org.junit.jupiter.api.BeforeAll
    static void separateGeneratedOrderNumbersFromFixedFixtures(@Autowired JdbcTemplate database) {
        database.execute("ALTER TABLE biz_re_order AUTO_INCREMENT=2000000");
        database.execute("ALTER TABLE biz_re_quote AUTO_INCREMENT=2000000");
    }
    @Autowired JdbcTemplate jdbc;
    @Autowired RealEstateFinanceAndOaService finance;
    @Autowired RealEstateOperationsService work;
    @Autowired RealEstateTradeAndMatchService trade;
    @Autowired RealEstateProjectAndInventoryService inventory;
    @Autowired RealEstateTradeDeadlines deadlines;
    @Autowired RealEstateAccountingService accounts;
    @Autowired RealEstateTierCommissionService tierCommission;
    @Autowired RealEstateAfterSalesAndGovernanceService aftersales;

    interface Session extends AutoCloseable {void close();}
    private Session as(long t,long user) {return as(t,user,List.of("*"));}
    private Session as(long t,long user,List<String> grants) {
        var principal=new AuthPrincipal(t,t,"T"+t,user,"user"+user,"经办人"+user,"TENANT","ENABLED",
                LocalDateTime.now().plusHours(2),grants,List.of(),List.of(),List.of());
        AuthContext.set(principal);
        var isolation=TenantAccessContextHolder.openAuthenticated(principal);
        return ()->{isolation.close();AuthContext.clear();};
    }
    private static BigDecimal money(String value){return new BigDecimal(value);}
    private Long id(String sql,Object...args){return jdbc.queryForObject(sql,Long.class,args);}
    private long linkCustomerAndBusiness(long tenant, String stage) {
        long customerId = 100_000 + tenant;
        long businessId = 200_000 + tenant;
        jdbc.update("INSERT INTO crm_customer(id,tenant_id,customer_code,name) VALUES(?,?,?,'测试客户')",
                customerId, tenant, "C" + tenant);
        jdbc.update("INSERT INTO crm_business(id,tenant_id,business_code,name,customer_id,stage) VALUES(?,?,?,'购房需求',?,?)",
                businessId, tenant, "BIZ-RE-" + tenant, customerId, stage);
        jdbc.update("UPDATE biz_re_opportunity SET primary_customer_id=?, crm_business_id=? WHERE tenant_id=? AND id=?",
                customerId, businessId, tenant, tenant);
        return businessId;
    }
    private void seed(long t,String orderStatus,String saleMode) {
        jdbc.update("INSERT INTO plat_tenant(id,tenant_code,tenant_name,package_id) VALUES(?,?,?,4)",t,"T"+t,"真实办理"+t);
        jdbc.update("INSERT INTO biz_re_project(id,tenant_id,project_code,project_name,city,sale_mode,receiving_legal_entity) VALUES(?,?,?,'住宅项目','苏州',?,'签约公司')",t,t,"P"+t,saleMode);
        jdbc.update("INSERT INTO biz_re_unit(id,tenant_id,project_id,building_code,unit_no,room_no,unit_label,unit_status,total_price,last_verified_at) VALUES(?,?,?,'1','1','101','1-101',?,2500000,NOW())",t,t,t,orderStatus);
        jdbc.update("INSERT INTO biz_re_opportunity(id,tenant_id,opportunity_code,title,crm_business_id,primary_customer_id,owner_user_id) VALUES(?,?,?,'测试家庭',100,101,11)",t,t,"H"+t);
        jdbc.update("""
            INSERT INTO biz_re_order(id,tenant_id,order_no,opportunity_id,project_id,unit_id,quote_id,owner_user_id,sale_mode,
              buyer_info_json,compliance_materials_json,payment_method,order_status,agreed_total_price,receiving_legal_entity)
            VALUES(?,?,?,?,?,?,?,11,?,'[{"name":"买受人甲"}]','{"original":"verified"}','ALL_CASH',?,2500000,'签约公司')
            """,t,t,"O"+t,t,t,t,t,saleMode,orderStatus);
    }

    @Test void twoActualReceiptsAndLaterRefundKeepBothPaymentVouchersAndReverseTheOriginalShares() {
        long t=314;seed(t,"SIGNED","AGENCY");
        jdbc.update("INSERT INTO biz_re_contribution_event(tenant_id,opportunity_id,contributor_user_id,role_type,event_source,occurred_at) VALUES(?,?,12,'FIRST_DEVELOPER','SELF',NOW())",t,t);
        long refund;
        try(var ignored=as(t,11)) {
            finance.saveScheme(new CommissionSchemeCreateRequest(t,"实收代理费",money("20"),money("30"),BigDecimal.ZERO,money("70"),BigDecimal.ZERO,BigDecimal.ZERO,"CASH_ONLY"));
            var first=new ReceiptRecordRequest(t,null,"AGENCY_SERVICE_FEE","BANK_TRANSFER",money("30000"),"第一期回单",LocalDateTime.now().minusMonths(2));
            var second=new ReceiptRecordRequest(t,null,"AGENCY_SERVICE_FEE","BANK_TRANSFER",money("20000"),"第二期回单",LocalDateTime.now().minusMonths(1));
            var receipt=finance.recordReceipt(first,"银行1");finance.recordReceipt(second,"银行2");
            assertThat(finance.recordReceipt(first,"银行重推").id()).isEqualTo(receipt.id());
            assertThatThrownBy(()->finance.recordReceipt(new ReceiptRecordRequest(t,null,"AGENCY_SERVICE_FEE","BANK_TRANSFER",money("29999"),"第一期回单",first.receivedAt()),"银行1")).isInstanceOf(BizException.class);
            var shares=finance.listLedgers(t,null);
            assertThat(shares.stream().map(r->r.commissionAmount().intValue()).toList()).containsExactlyInAnyOrder(1800,4200,1200,2800);
            String exported=finance.commissionCsv(shares.stream().map(CommissionLedgerResponse::id).toList());
            assertThat(exported).contains("CNY","4200.00","1800.00");
            long auditId=id("SELECT id FROM biz_re_audit_log WHERE tenant_id=? AND action_type='EXPORT_COMMISSION_LEDGER'",t);
            assertThatThrownBy(()->jdbc.update("UPDATE biz_re_audit_log SET actor_user_id=99 WHERE id=?",auditId)).hasMessageContaining("append-only");
            assertThatThrownBy(()->jdbc.update("DELETE FROM biz_re_audit_log WHERE id=?",auditId)).hasMessageContaining("append-only");
            assertThat(id("SELECT actor_user_id FROM biz_re_audit_log WHERE id=?",auditId)).isEqualTo(11);
            long ref=shares.stream().filter(r->r.commissionAmount().intValue()==1800).findFirst().orElseThrow().id();
            jdbc.update("INSERT INTO biz_re_commission_dispute(tenant_id,ledger_id,order_id,appellant_user_id,reason_code,detail_text,sla_due_at) VALUES(?,?,?,12,'AMOUNT','核对',NOW()+INTERVAL 2 DAY)",t,ref,t);
            assertThatThrownBy(()->work.pay(ref,new Payment("发放"+ref))).isInstanceOf(BizException.class);
            for (var share:shares) if(!share.id().equals(ref)) work.pay(share.id(),new Payment("发放"+share.id()));
            jdbc.update("UPDATE biz_re_commission_dispute SET dispute_status='RESOLVED' WHERE tenant_id=? AND ledger_id=?",t,ref);
            work.pay(ref,new Payment("发放"+ref));
            refund=work.financeDocument(new FinanceDocument(t,"REFUND","退费通知","委托方",money("10000"),LocalDate.now(),receipt.id(),"该代理费退回原付款方"));
        }
        try(var ignored=as(t,12)) {work.reviewDocument(refund,true);}
        try(var ignored=as(t,11)) {
            work.settleDocument(refund,new Payment("本期退款银行流水"));work.settleDocument(refund,new Payment("本期退款银行流水"));
            assertThat(id("SELECT COUNT(*) FROM biz_re_receipt_record WHERE tenant_id=?",t)).isEqualTo(2);
            var operating=finance.getFinanceOverview(t);
            assertThat(operating.agencyServiceFeeReceived()).isEqualByComparingTo("40000");
            assertThat(operating.companyHousingCashReceived()).isEqualByComparingTo("0");
            assertThat(operating.accruedCommission()).isEqualByComparingTo("10000");
            assertThat(operating.clawbackCommission()).isEqualByComparingTo("2000");
            assertThat(operating.netOperatingContribution()).isEqualByComparingTo("32000");
            assertThat(finance.getFinanceOverview(t,"USD").signedGmv()).isEqualByComparingTo("0");
            assertThat(id("SELECT SUM(paid_commission_amount) FROM biz_re_commission_ledger WHERE tenant_id=? AND settlement_status='PAID' AND payment_voucher IS NOT NULL",t)).isEqualTo(10000);
            var adjustments=finance.listLedgers(t,null).stream().filter(r->r.ledgerType().equals("CLAWBACK")).toList();
            assertThat(adjustments.stream().map(r->r.commissionAmount().intValue()).toList()).containsExactlyInAnyOrder(-600,-1400);
            var firstPage=finance.listLedgers(t,null,null,t,null,true,1);
            assertThat(firstPage).containsExactly(adjustments.getFirst());
            var earlierPage=finance.listLedgers(t,null,null,t,firstPage.getFirst().id(),true,1);
            assertThat(earlierPage).containsExactly(adjustments.getLast());
            assertThat(finance.listLedgers(t,null,adjustments.getLast().id(),t,null,true,1)).isEqualTo(earlierPage);
            assertThat(finance.listLedgers(t,null,null,t+10000,null,true,50)).isEmpty();
            assertThat(adjustments).allMatch(r->r.settlementMonth().equals(YearMonth.now().toString()));
            assertThat(id("SELECT SUM(commission_amount) FROM biz_re_commission_ledger WHERE tenant_id=? AND beneficiary_user_id=12",t)).isEqualTo(2400);
            assertThat(id("SELECT SUM(commission_amount) FROM biz_re_commission_ledger WHERE tenant_id=? AND beneficiary_user_id=11",t)).isEqualTo(5600);
            assertThat(id("SELECT COUNT(*) FROM biz_re_commission_ledger WHERE tenant_id=? AND refund_document_id=? AND source_ledger_id IS NOT NULL",t,refund)).isEqualTo(2);
            assertThat(id("SELECT SUM(remaining_deficit_amount) FROM biz_re_personal_deficit_ledger WHERE tenant_id=? AND status='PENDING_OFFSET'",t)).isEqualTo(2000);
        }
    }

    @Test void unsignedAmendmentRebuildsOnlyUnpaidBalanceAndSignedLoanNeedsAnAgreementAndReapproval() {
        long t=315;seed(t,"SUBSCRIBED","SELF_MANAGED");
        jdbc.update("INSERT INTO biz_re_payment_schedule(id,tenant_id,order_id,project_id,phase_no,phase_kind,due_amount,due_date) VALUES(?,?,?, ?,1,'DEPOSIT',50000,CURDATE())",t,t,t,t);
        long change;
        try(var ignored=as(t,11)) {
            finance.recordReceipt(new ReceiptRecordRequest(t,t,"HOUSING_CASH","BANK_TRANSFER",money("50000"),"已付定金",null),"定金");
            var requested=trade.modifyBuyerOrPayment(t,new OrderModifyRequest("[{\"name\":\"共同买受人乙\"}]","MORTGAGE",money("30"),null,null,"增名、变更付款",null,null));
            assertThat(requested.paymentMethod()).isEqualTo("ALL_CASH");assertThat(requested.buyerInfoJson()).contains("买受人甲");
            change=requested.pendingAmendmentId();
            final long firstRequest=change;
            assertThatThrownBy(()->trade.reviewAmendment(t,firstRequest,new AmendmentDecision(true,"本人审批"))).isInstanceOf(BizException.class);
        }
        try(var ignored=as(t,12)) {
            var modified=trade.reviewAmendment(t,change,new AmendmentDecision(true,"资格证明已核验"));
            assertThat(modified.paymentMethod()).isEqualTo("MORTGAGE");assertThat(modified.buyerInfoJson()).contains("共同买受人乙");
            assertThat(modified.complianceMissingJson()).contains("新买受人");assertThat(modified.paymentSchedules().stream().map(r->r.dueAmount().intValue()).toList()).containsExactly(50000,700000,1750000);
            assertThat(modified.paymentSchedules().get(0).paidAmount()).isEqualByComparingTo("50000");
            assertThat(id("SELECT schedule_id FROM biz_re_receipt_record WHERE tenant_id=?",t)).isEqualTo(t);
            assertThat(trade.reviewAmendment(t,change,new AmendmentDecision(true,"重送")).pendingAmendmentId()).isNull();
            jdbc.update("UPDATE biz_re_order SET order_status='SIGNED',mortgage_stage='BANK_APPROVED' WHERE tenant_id=?",t);
            assertThatThrownBy(()->trade.modifyBuyerOrPayment(t,new OrderModifyRequest(null,"ALL_CASH",null,null,null,"改全款",null,null))).isInstanceOf(BizException.class);
            assertThatThrownBy(()->trade.modifyBuyerOrPayment(t,new OrderModifyRequest(null,"ALL_CASH",null,null,null,"改全款","补充协议一",null))).isInstanceOf(BizException.class);
            trade.updateMortgageStage(t,new OrderMortgageRequest("REJECTED","银行退回"));
            var after=trade.modifyBuyerOrPayment(t,new OrderModifyRequest(null,"ALL_CASH",null,null,null,"银行拒贷转全款","补充协议二",null));
            change=after.pendingAmendmentId();
        }
        try(var ignored=as(t,11)) {
            var result=trade.reviewAmendment(t,change,new AmendmentDecision(true,"补充协议和拒贷函均已核实"));
            assertThat(result.orderStatus()).isEqualTo("SIGNED");assertThat(result.mortgageStage()).isNull();
            assertThat(result.paymentSchedules().stream().map(PaymentScheduleResponse::phaseKind).toList()).containsExactly("DEPOSIT","BALANCE");
            assertThat(result.paymentSchedules().get(1).dueAmount()).isEqualByComparingTo("2450000");
            assertThat(id("SELECT COUNT(*) FROM biz_re_contract_amendment WHERE tenant_id=? AND previous_json IS NOT NULL AND status='APPROVED'",t)).isEqualTo(2);
        }
    }

    private void unit(long tenant,long id,String type,String status,String price) {
        jdbc.update("INSERT INTO biz_re_unit(id,tenant_id,project_id,building_code,unit_no,room_no,unit_label,unit_status,product_type,total_price,last_verified_at) VALUES(?,?,?,'2','1',?,?,?,?,?,NOW())",
                id,tenant,tenant,String.valueOf(id),type+"-"+id,status,type,money(price));
    }
    private void approvedQuote(long tenant,long id,String status,String cost) {
        jdbc.update("INSERT INTO biz_re_quote(id,tenant_id,opportunity_id,project_id,unit_id,list_total_price,payable_total_price,approval_status,price_version_at_quote,valid_until,created_by) VALUES(?,?,?,?,?,?,?,?,1,NOW()+INTERVAL 5 DAY,11)",
                id,tenant,tenant,tenant,id,money(cost),money(cost),status);
    }
    private OrderSubscribeRequest subscribe(long tenant,long id) {
        return new OrderSubscribeRequest(tenant,id,id,"ALL_CASH","[{\"name\":\"买受人甲\",\"sharePct\":100}]",null,List.of(),null,null);
    }
    @Test void droppingFromThreeSignedHomesToTwoReversesOnlyEarnedAwardsAndRecoversTwoPaidBonuses() {
        long t=323,second=533232,third=533233;seed(t,"SIGNED","SELF");String month=YearMonth.now().toString();
        long business = linkCustomerAndBusiness(t, "WON");
        jdbc.update("UPDATE biz_re_order SET signed_at=NOW() WHERE id=?",t);
        unit(t,second,"RESIDENTIAL","SIGNED","1100000");unit(t,third,"RESIDENTIAL","AVAILABLE","1200000");
        jdbc.update("INSERT INTO biz_re_order(id,tenant_id,order_no,opportunity_id,project_id,unit_id,quote_id,owner_user_id,sale_mode,buyer_info_json,payment_method,order_status,agreed_total_price,receiving_legal_entity,signed_at) VALUES(?,?,'二套房',?,?,?,?,11,'SELF','[]','ALL_CASH','SIGNED',1100000,'签约公司',NOW())",second,t,t,t,second,second);
        approvedQuote(t,third,"APPROVED","1200000");
        long thirdOrder,amend,partial;
        try(var ignored=as(t,11)) {
            tierCommission.publish(new com.saasbasics.platform.modules.real_estate.dto.CommissionTierRule(null,t,month,3,money("20"),"RETROACTIVE_MONTH"));
            finance.saveScheme(new CommissionSchemeCreateRequest(t,"成交顾问",money("10"),BigDecimal.ZERO,BigDecimal.ZERO,money("100"),BigDecimal.ZERO,BigDecimal.ZERO,"CASH_ONLY"));
            for(long order:new long[]{t,second}) {
                finance.recordReceipt(new ReceiptRecordRequest(order,null,"HOUSING_CASH","BANK_TRANSFER",money("10000"),"两套房实收"+order,null),"到账"+order);
                long ledger=id("SELECT id FROM biz_re_commission_ledger WHERE tenant_id=? AND order_id=? AND ledger_type='ACCRUAL'",t,order);
                work.pay(ledger,new Payment("已发基础佣金"+order));
            }
            assertThat(id("SELECT COUNT(*) FROM biz_re_commission_ledger WHERE tenant_id=? AND ledger_type='TIER_BONUS'",t)).isZero();
            thirdOrder=trade.subscribeOrder(subscribe(t,third)).id();
            trade.confirmSigning(thirdOrder, List.of());
            var receipt3=finance.recordReceipt(new ReceiptRecordRequest(thirdOrder,null,"HOUSING_CASH","BANK_TRANSFER",money("10000"),"三套房实收",null),"第三套到账");
            partial=work.financeDocument(new FinanceDocument(thirdOrder,"REFUND","第三套部分退款","原付款方",money("2000"),LocalDate.now(),receipt3.id(),"原付款方核对退款"));
            assertThat(id("SELECT SUM(commission_amount) FROM biz_re_commission_ledger WHERE tenant_id=? AND ledger_type='TIER_BONUS'",t)).isEqualTo(600);
            for(long order:new long[]{t,second}) {
                long award=id("SELECT id FROM biz_re_commission_ledger WHERE tenant_id=? AND order_id=? AND ledger_type='TIER_BONUS'",t,order);
                work.pay(award,new Payment("阶梯已发"+order));
            }
        }
        try(var ignored=as(t,12)) {work.reviewDocument(partial,true);}
        try(var ignored=as(t,11)) {
            work.settleDocument(partial,new Payment("部分退款真实流水"));
            assertThat(id("SELECT SUM(commission_amount) FROM biz_re_commission_ledger WHERE tenant_id=? AND ledger_type='TIER_REVERSAL'",t)).isEqualTo(-40);
            assertThat(id("SELECT COUNT(*) FROM biz_re_personal_deficit_ledger WHERE tenant_id=?",t)).isZero();
            amend=trade.handleBreach(thirdOrder,new OrderBreachRequest("MUTUAL_CANCEL","双方解除合同",null,"解除协议323")).pendingAmendmentId();
        }
        try(var ignored=as(t,12)) {
            trade.reviewAmendment(thirdOrder,amend,new AmendmentDecision(true,"法务核对已签解除协议"));
            assertThat(jdbc.queryForObject("SELECT stage FROM crm_business WHERE tenant_id=? AND id=?", String.class, t, business))
                    .isEqualTo("WON");
            var request=new com.saasbasics.platform.modules.real_estate.dto.ReV13Dtos.TierRollbackRecalcRequest(t,thirdOrder,11L,month);
            assertThat(tierCommission.rollback(request).remainingDeficitAmount()).isEqualByComparingTo("400");
            assertThat(tierCommission.rollback(request).deficitAmount()).isEqualByComparingTo("400");
            assertThat(id("SELECT COUNT(*) FROM biz_re_personal_deficit_ledger WHERE tenant_id=? AND triggering_order_id=?",t,thirdOrder)).isEqualTo(2);
            assertThat(id("SELECT SUM(commission_amount) FROM biz_re_commission_ledger WHERE tenant_id=? AND ledger_type='TIER_REVERSAL'",t)).isEqualTo(-600);
            assertThat(id("SELECT SUM(paid_commission_amount) FROM biz_re_commission_ledger WHERE tenant_id=? AND payment_voucher LIKE '阶梯已发%'",t)).isEqualTo(400);
            assertThat(id("SELECT SUM(paid_commission_amount) FROM biz_re_commission_ledger WHERE tenant_id=? AND payment_voucher LIKE '已发基础佣金%'",t)).isEqualTo(2000);
            long unpaid=id("SELECT id FROM biz_re_commission_ledger WHERE tenant_id=? AND order_id=? AND ledger_type='TIER_BONUS'",t,thirdOrder);
            assertThatThrownBy(()->work.pay(unpaid,new Payment("不可补发"))).isInstanceOf(BizException.class);
        }
    }

    @Test void houseAndParkingSubscribeAtomicallyWithSeparatePricesReceiptsAndCommissionPlansAndStandaloneParking() {
        long t=324,parking=534242,standalone=534243;seed(t,"AVAILABLE","SELF");
        jdbc.update("DELETE FROM biz_re_order WHERE tenant_id=? AND id=?",t,t);
        unit(t,parking,"PARKING","AVAILABLE","100000");unit(t,standalone,"PARKING","AVAILABLE","120000");
        approvedQuote(t,t,"APPROVED","2500000");approvedQuote(t,parking,"PENDING","100000");approvedQuote(t,standalone,"APPROVED","120000");
        try(var ignored=as(t,11)) {
            var req=new SaleBundleRequest("住宅车位一次签",subscribe(t,t),subscribe(t,parking));
            assertThatThrownBy(()->trade.subscribeBundle(req)).isInstanceOf(BizException.class).hasMessageContaining("尚未获批");
            assertThat(jdbc.queryForObject("SELECT unit_status FROM biz_re_unit WHERE id=?",String.class,t)).isEqualTo("AVAILABLE");
            assertThat(id("SELECT COUNT(*) FROM biz_re_order WHERE tenant_id=?",t)).isZero();
            jdbc.update("UPDATE biz_re_quote SET approval_status='APPROVED' WHERE id=?",parking);
            var linked=trade.subscribeBundle(req);assertThat(trade.subscribeBundle(req)).isEqualTo(linked);
            assertThatThrownBy(()->trade.subscribeBundle(new SaleBundleRequest(req.requestKey(),subscribe(t,t),subscribe(t,standalone)))).isInstanceOf(BizException.class);
            var single=trade.subscribeOrder(subscribe(t,standalone));assertThat(trade.saleBundle(single.id())).isNull();
            assertThat(trade.saleBundle(linked.parkingOrderId())).isEqualTo(linked);
            finance.saveScheme(new CommissionSchemeCreateRequest(t,"住宅房款",money("2"),BigDecimal.ZERO,BigDecimal.ZERO,money("100"),null,null,"CASH_ONLY","RESIDENTIAL"));
            finance.saveScheme(new CommissionSchemeCreateRequest(t,"车位价款",money("5"),BigDecimal.ZERO,BigDecimal.ZERO,money("100"),null,null,"CASH_ONLY","PARKING"));
            var amounts=List.of("2500000","100000","120000");int index=0;
            for(long order:List.of(linked.mainOrderId(),linked.parkingOrderId(),single.id())) {
                var signed=trade.confirmSigning(order, List.of());assertThat(signed.agreedTotalPrice()).isEqualByComparingTo(amounts.get(index));
                BigDecimal payment=money(amounts.get(index++));
                if(order==linked.mainOrderId()) payment=payment.divide(BigDecimal.valueOf(2));
                finance.recordReceipt(new ReceiptRecordRequest(order,null,"HOUSING_CASH","BANK_TRANSFER",payment,"独立实收"+order,null),"实收"+order);
            }
            finance.saveScheme(new CommissionSchemeCreateRequest(t,"后来发布的住宅方案",money("8"),BigDecimal.ZERO,BigDecimal.ZERO,money("100"),null,null,"CASH_ONLY","RESIDENTIAL"));
            finance.recordReceipt(new ReceiptRecordRequest(linked.mainOrderId(),null,"HOUSING_CASH","BANK_TRANSFER",money("1250000"),"住宅第二期",null),"住宅第二期");
            assertThat(jdbc.queryForList("SELECT SUM(commission_amount) total FROM biz_re_commission_ledger WHERE tenant_id=? GROUP BY order_id ORDER BY total",Long.class,t)).containsExactly(5000L,6000L,50000L);
            assertThat(id("SELECT COUNT(DISTINCT commission_scheme_id) FROM biz_re_commission_ledger WHERE tenant_id=? AND order_id=?",t,linked.mainOrderId())).isEqualTo(1);
            assertThat(id("SELECT COUNT(DISTINCT order_id) FROM biz_re_receipt_record WHERE tenant_id=?",t)).isEqualTo(3);
            assertThat(id("SELECT COUNT(DISTINCT crm_contract_id) FROM biz_re_order WHERE tenant_id=?",t)).isEqualTo(3);
        }
    }

    @Test void aFailedTargetAndARejectedSwapKeepTheOriginalAndAnApprovedSwapUsesTheTargetQuote() {
        long t=325,next=535251;seed(t,"SUBSCRIBED","SELF_MANAGED");
        unit(t,next,"RESIDENTIAL","OFF_SHELF","2200000");approvedQuote(t,next,"APPROVED","2100000");
        var request=new OrderSwapRequest(next,next);
        try(var ignored=as(t,11)) {
            assertThatThrownBy(()->trade.initiateSwap(t,request)).isInstanceOf(BizException.class).hasMessageContaining("不可锁定");
            assertThat(jdbc.queryForObject("SELECT unit_status FROM biz_re_unit WHERE id=?",String.class,t)).isEqualTo("SUBSCRIBED");
            jdbc.update("UPDATE biz_re_unit SET unit_status='AVAILABLE' WHERE id=?",next);
            assertThat(trade.initiateSwap(t,request).orderStatus()).isEqualTo("SWAP_PENDING");
            assertThat(jdbc.queryForObject("SELECT unit_status FROM biz_re_unit WHERE id=?",String.class,t)).isEqualTo("SUBSCRIBED");
        }
        try(var ignored=as(t,12)) {
            var restored=trade.decideSwap(t,new OrderSwapDecisionRequest(false,"买受人保留原房号"));
            assertThat(restored.unitId()).isEqualTo(t);assertThat(restored.orderStatus()).isEqualTo("SUBSCRIBED");
            assertThat(jdbc.queryForObject("SELECT unit_status FROM biz_re_unit WHERE id=?",String.class,next)).isEqualTo("AVAILABLE");
        }
        try(var ignored=as(t,11)){trade.initiateSwap(t,request);}
        try(var ignored=as(t,12)) {
            var swapped=trade.decideSwap(t,new OrderSwapDecisionRequest(true,"同意换房，双方确认目标报价"));
            assertThat(swapped.agreedTotalPrice()).isEqualByComparingTo("2100000");assertThat(swapped.unitId()).isEqualTo(next);
            assertThat(jdbc.queryForObject("SELECT unit_status FROM biz_re_unit WHERE id=?",String.class,t)).isEqualTo("AVAILABLE");
            assertThat(jdbc.queryForObject("SELECT unit_status FROM biz_re_unit WHERE id=?",String.class,next)).isEqualTo("SUBSCRIBED");
            assertThat(id("SELECT SUM(due_amount) FROM biz_re_payment_schedule WHERE tenant_id=? AND order_id=?",t,t)).isEqualTo(2100000);
        }
    }

    @Test void anAdvisorCannotOpenAnotherStoresQuoteOrContractAndCashierOnlyReadsHerOwnDepartment() {
        long t=326,east=32601,west=32602,self=32611,cashier=32612,other=32613,second=536268;
        seed(t,"SUBSCRIBED","SELF_MANAGED");approvedQuote(t,t,"APPROVED","2500000");
        jdbc.update("UPDATE biz_re_opportunity SET owner_user_id=?,dept_id=? WHERE id=?",self,east,t);
        jdbc.update("UPDATE biz_re_quote SET created_by=? WHERE id=?",self,t);
        jdbc.update("UPDATE biz_re_order SET owner_user_id=?,owner_dept_id=? WHERE id=?",self,east,t);
        for(long d:List.of(east,west)) jdbc.update("INSERT INTO iam_department(id,tenant_id,dept_code,dept_name) VALUES(?,?,?,'门店')",d,t,"D"+d);
        for(long user:List.of(self,cashier,other)) {
            jdbc.update("INSERT INTO iam_employee(id,tenant_id,employee_no,employee_name,dept_id) VALUES(?,?,?,'员工',?)",user,t,"E"+user,user==other?west:east);
            jdbc.update("INSERT INTO iam_user(id,tenant_id,user_code,username,nickname,employee_id) VALUES(?,?,?,?,?,?)",user,t,"U"+user,"S"+user,"员工"+user,user);
        }
        jdbc.update("INSERT INTO iam_role(id,tenant_id,role_code,role_name,data_scope_type) VALUES(32621,?,'cashier','门店出纳','DEPT_ONLY'),(32622,?,'advisor','销售顾问','SELF')",t,t);
        for(long user:List.of(self,cashier,other)) jdbc.update("INSERT INTO iam_user_role(tenant_id,user_id,role_id) VALUES(?,?,?)",t,user,user==cashier?32621:32622);
        unit(t,second,"PARKING","AVAILABLE","100000");
        jdbc.update("INSERT INTO biz_re_opportunity(id,tenant_id,opportunity_code,title,crm_business_id,primary_customer_id,owner_user_id,dept_id) VALUES(?,?,'W','西店家庭',2,2,?,?)",second,t,other,west);
        approvedQuote(t,second,"APPROVED","100000");
        jdbc.update("UPDATE biz_re_quote SET opportunity_id=?,created_by=? WHERE id=?",second,self,second);
        jdbc.update("INSERT INTO biz_re_order(id,tenant_id,order_no,opportunity_id,project_id,unit_id,quote_id,owner_user_id,owner_dept_id,sale_mode,buyer_info_json,payment_method,order_status,agreed_total_price,receiving_legal_entity) VALUES(?,?,'west',?,?,?,?,?,?,'SELF','[]','ALL_CASH','SUBSCRIBED',100000,'签约公司')",second,t,second,t,second,second,other,west);
        try(var ignored=as(t,self,List.of("biz_real_estate:query","biz_real_estate:trade"))) {
            assertThat(trade.listQuotes(t,null).stream().map(QuoteResponse::id)).containsExactly(t);
            assertThat(trade.listOrders(t,null).stream().map(OrderResponse::id)).containsExactly(t);
            assertThat(trade.listQuotes(null,null,second)).isEmpty();
            assertThatThrownBy(()->trade.approveQuote(second,true)).isInstanceOf(BizException.class);
            assertThatThrownBy(()->trade.saleBundle(second)).isInstanceOf(BizException.class);
        }
        try(var ignored=as(t,cashier,List.of("biz_real_estate:query","biz_real_estate:cashier"))) {
            assertThat(trade.listQuotes(t,null).stream().map(QuoteResponse::id)).containsExactly(t);
            assertThat(trade.listOrders(t,null).stream().map(OrderResponse::id)).containsExactly(t);
            assertThat(trade.listOrders(null,null,second)).isEmpty();
            assertThatThrownBy(()->finance.recordReceipt(new ReceiptRecordRequest(second,null,"HOUSING_CASH","BANK_TRANSFER",money("500"),"跨店收款",null),"外店回执"))
                    .isInstanceOf(BizException.class).hasMessageContaining("门店");
        }
    }

    @Test void independentCorporateCloseAndRepeatedVoucherDeliveryCannotDuplicatePostings() throws Exception {
        long t=322;seed(t,"SIGNED","AGENCY");long second=812322L;String month=YearMonth.now().minusMonths(1).toString();
        jdbc.update("INSERT INTO biz_re_order(id,tenant_id,order_no,opportunity_id,project_id,unit_id,quote_id,owner_user_id,sale_mode,buyer_info_json,payment_method,order_status,agreed_total_price,receiving_legal_entity) VALUES(?,?,'另一个法人',?,?,?,900,11,'AGENCY','[]','ALL_CASH','SIGNED',2000000,'乙公司')",second,t,t,t,t);
        try(var ignored=as(t,11)){
            var date=YearMonth.parse(month).atDay(10).atTime(12,0);
            var first=new ReceiptRecordRequest(t,null,"AGENCY_SERVICE_FEE","BANK_TRANSFER",money("20000"),"甲到账",date);
            finance.recordReceipt(first,"a");finance.recordReceipt(new ReceiptRecordRequest(second,null,"AGENCY_SERVICE_FEE","BANK_TRANSFER",money("7000"),"乙到账",date),"b");
            accounts.close(new RealEstateAccountingService.Close("签约公司",month,"核对银行对账单后结账"));
            assertThat(finance.recordReceipt(first,"回调补推").id()).isNotNull();
            var late=finance.recordReceipt(new ReceiptRecordRequest(t,null,"AGENCY_SERVICE_FEE","BANK_TRANSFER",money("2000"),"迟到的甲方法人流水",date),"a2");
            var stillOpen=finance.recordReceipt(new ReceiptRecordRequest(second,null,"AGENCY_SERVICE_FEE","BANK_TRANSFER",money("3000"),"乙当期第二次",date),"b2");
            assertThat(jdbc.queryForObject("SELECT accounting_month FROM biz_re_receipt_record WHERE id=?",String.class,late.id())).isEqualTo(YearMonth.now().toString());
            assertThat(jdbc.queryForObject("SELECT accounting_month FROM biz_re_receipt_record WHERE id=?",String.class,stillOpen.id())).isEqualTo(month);
            var req=new com.saasbasics.platform.modules.real_estate.dto.ReEnterpriseAndGroupDtos.LegalEntityBatchRequest("银行月结",month);
            var batches=accounts.generate(req);assertThat(batches).hasSize(2);
            var alpha=batches.stream().filter(r->r.getLegalEntityName().equals("签约公司")).findFirst().orElseThrow();
            var beta=batches.stream().filter(r->r.getLegalEntityName().equals("乙公司")).findFirst().orElseThrow();
            assertThat(alpha.getTotalReceiptAmount()).isEqualByComparingTo("20000");assertThat(beta.getTotalReceiptAmount()).isEqualByComparingTo("10000");
            assertThat(accounts.generate(req).stream().map(r->r.getVoucherKey()).toList()).containsExactlyElementsOf(batches.stream().map(r->r.getVoucherKey()).toList());
            assertThat(accounts.generate(new com.saasbasics.platform.modules.real_estate.dto.ReEnterpriseAndGroupDtos.LegalEntityBatchRequest("意外重开批",month))).isEmpty();
            var export=new java.io.StringWriter();accounts.export(alpha.getId(),"签约公司",export);assertThat(export.toString()).contains("甲到账","20000","CNY").doesNotContain("乙到账","迟到");
            assertThat(id("SELECT COUNT(*) FROM biz_re_audit_log WHERE tenant_id=? AND action_type='EXPORT_LEGAL_VOUCHER' AND target_id=?",t,String.valueOf(alpha.getId()))).isEqualTo(1);
            assertThatThrownBy(()->accounts.dispatch(alpha.getId(),new RealEstateAccountingService.Dispatch("乙公司","第一次"))).isInstanceOf(BizException.class);
            var firstAttempt=new RealEstateAccountingService.Dispatch("签约公司","第一次");
            accounts.dispatch(alpha.getId(),firstAttempt);accounts.dispatch(alpha.getId(),firstAttempt);
            accounts.acknowledge(alpha.getId(),new RealEstateAccountingService.Acknowledgement("签约公司",alpha.getVoucherKey(),"第一次",false,"F1","对方退回格式"));
            accounts.dispatch(alpha.getId(),new RealEstateAccountingService.Dispatch("签约公司","第二次"));
            var success=new RealEstateAccountingService.Acknowledgement("签约公司",alpha.getVoucherKey(),"第二次",true,"ERP-0322","成功入账");
            accounts.acknowledge(alpha.getId(),success);accounts.acknowledge(alpha.getId(),success);
            assertThatThrownBy(()->accounts.acknowledge(alpha.getId(),new RealEstateAccountingService.Acknowledgement("签约公司",alpha.getVoucherKey(),"第一次",true,"旧迟到回执",null))).isInstanceOf(BizException.class);
            assertThat(id("SELECT COUNT(*) FROM biz_re_voucher_line WHERE tenant_id=?",t)).isEqualTo(3);
            assertThat(id("SELECT COUNT(*) FROM biz_re_voucher_delivery WHERE tenant_id=? AND status='POSTED'",t)).isEqualTo(1);
            assertThat(id("SELECT COUNT(*) FROM biz_re_voucher_delivery WHERE tenant_id=? AND status='FAILED'",t)).isEqualTo(1);
            assertThat(accounts.recent("签约公司").getFirst().getExternalPostingRef()).isEqualTo("ERP-0322");
        }
    }

    @Test void thirdPartyRefundUsesActualPayerOrWrittenAuthorizationAndBarterNeverBooksCash() {
        long t=321;seed(t,"SIGNED","AGENCY");
        long original,authorized,barter;
        try(var ignored=as(t,11)) {
            var received=finance.recordReceipt(new ReceiptRecordRequest(t,null,"AGENCY_SERVICE_FEE","BANK_TRANSFER",money("30000"),
                    "A321",null,"代付人张某","bank-token-41"),"R321");
            assertThatThrownBy(()->work.financeDocument(new FinanceDocument(t,"REFUND","无授权","买受人李某",money("3000"),LocalDate.now(),received.id(),
                    "拟改收款人","ORIGINAL","bank-token-52",null))).isInstanceOf(BizException.class);
            assertThatThrownBy(()->work.financeDocument(new FinanceDocument(t,"REFUND","无授权2","买受人李某",money("3000"),LocalDate.now(),received.id(),
                    "拟改收款人","AUTHORIZED","bank-token-52",null))).isInstanceOf(BizException.class);
            original=work.financeDocument(new FinanceDocument(t,"REFUND","原路退","代付人张某",money("10000"),LocalDate.now(),received.id(),
                    "原回单核验","ORIGINAL","bank-token-41",null));
            authorized=work.financeDocument(new FinanceDocument(t,"REFUND","授权退","买受人李某",money("3000"),LocalDate.now(),received.id(),
                    "渠道核验","AUTHORIZED","bank-token-52","买受人与原代付人签署授权单321"));
            barter=work.financeDocument(new FinanceDocument(t,"OFFSET","工抵核销","开发商",money("8000"),LocalDate.now(),null,"代理费折抵确认书"));
        }
        try(var ignored=as(t,12)){for(long id:List.of(original,authorized,barter)) work.reviewDocument(id,true);}
        try(var ignored=as(t,11)){
            for(long id:List.of(original,authorized,barter)) work.settleDocument(id,new Payment("回执-"+id));
            assertThat(jdbc.queryForObject("SELECT refund_account_ref FROM biz_re_finance_document WHERE id=?",String.class,original)).isEqualTo("bank-token-41");
            assertThat(jdbc.queryForObject("SELECT refund_authorization_ref FROM biz_re_finance_document WHERE id=?",String.class,authorized)).contains("签署授权");
            assertThat(id("SELECT SUM(amount) FROM biz_re_receipt_record WHERE tenant_id=? AND settlement_channel='BARTER'",t)).isEqualTo(8000);
            assertThat(id("SELECT SUM(amount) FROM biz_re_receipt_record WHERE tenant_id=? AND settlement_channel NOT IN ('BARTER','OFFSET')",t)).isEqualTo(30000);
            var summary=work.rows("analytics/revenue",null,null,1,20).rows().getFirst();
            assertThat(new BigDecimal(summary.get("netReceived").toString())).isEqualByComparingTo("17000");
        }
    }

    @Test void publishedThirtyHouseholdDrawNeverChangesAndOnlyCalledChipsCanReserveOneRoom() {
        long t=319;seed(t,"AVAILABLE","SELF_MANAGED");
        try(var ignored=as(t,11)) {
            for(int i=0;i<30;i++) {
                long opp=t*100+i;
                jdbc.update("INSERT INTO biz_re_opportunity(id,tenant_id,opportunity_code,title,crm_business_id,primary_customer_id,owner_user_id) VALUES(?,?,?,'认筹家庭',?,101,11)",opp,t,"G"+i,opp);
                trade.registerLotteryChip(new LotteryChipCreateRequest(t,"一期",opp,"C"+i,"三房",BigDecimal.ZERO));
            }
            var order=trade.publishLotteryOrder(t,"一期");
            assertThat(order.size()).isEqualTo(30);assertThat(order.stream().map(LotteryChipResponse::lotteryRank).toList()).containsExactlyElementsOf(java.util.stream.IntStream.rangeClosed(1,30).boxed().toList());
            assertThat(trade.publishLotteryOrder(t,"一期").stream().map(LotteryChipResponse::id).toList()).isEqualTo(order.stream().map(LotteryChipResponse::id).toList());
            assertThatThrownBy(()->trade.registerLotteryChip(new LotteryChipCreateRequest(t,"一期",t,"新增","三房",BigDecimal.ZERO))).isInstanceOf(BizException.class);
            assertThatThrownBy(()->trade.selectLotteryUnit(order.get(1).id(),new LotterySelectUnitRequest(t))).isInstanceOf(BizException.class);
            jdbc.update("UPDATE biz_re_lottery_chip SET call_expires_at=NOW()-INTERVAL 1 MINUTE WHERE id=?",order.getFirst().id());
            deadlines.runOnce();
            assertThat(jdbc.queryForObject("SELECT selection_status FROM biz_re_lottery_chip WHERE id=?",String.class,order.getFirst().id())).isEqualTo("SKIPPED");
            trade.selectLotteryUnit(order.get(1).id(),new LotterySelectUnitRequest(t));
            assertThatThrownBy(()->trade.selectLotteryUnit(order.get(2).id(),new LotterySelectUnitRequest(t))).isInstanceOf(BizException.class);
            assertThat(id("SELECT COUNT(*) FROM biz_re_unit_hold_request WHERE tenant_id=? AND unit_id=? AND request_status='CONFIRMED'",t,t)).isEqualTo(1);
            assertThat(trade.publishLotteryOrder(t,"一期").get(1).selectionStatus()).isEqualTo("SELECTED");
        }
    }

    @Test void scheduledCollectionsBreachAndServiceEscalationHaveOneOwnerAndDoNotReleaseAUnitBeforeReview() {
        long t=320;seed(t,"SUBSCRIBED","AGENCY");
        long business = linkCustomerAndBusiness(t, "SUBSCRIBED");
        jdbc.update("INSERT INTO iam_department(id,tenant_id,dept_code,dept_name,leader_user_id) VALUES(?,?,'D','门店',12)",t,t);
        jdbc.update("INSERT INTO iam_employee(id,tenant_id,employee_no,employee_name,dept_id) VALUES(?,?,'E','客服',?)",t,t,t);
        jdbc.update("INSERT INTO iam_user(id,tenant_id,user_code,username,nickname,employee_id) VALUES(11,?,'U','agent','客服',?)",t,t);
        jdbc.update("UPDATE biz_re_order SET sign_deadline=CURDATE()-INTERVAL 1 DAY WHERE id=?",t);
        jdbc.update("INSERT INTO biz_re_payment_schedule(id,tenant_id,order_id,project_id,phase_no,phase_kind,due_amount,due_date) VALUES(?,?,?,?,2,'DOWN_PAYMENT',30000,CURDATE()+INTERVAL 1 DAY)",t,t,t,t);
        long pending,ticket;
        try(var ignored=as(t,11)) {
            ticket=aftersales.createTicket(new AfterSalesTicketCreateRequest(t,"COMPLAINT","交付问题","书面交付时间",11L,null,"HIGH",LocalDateTime.now().minusDays(1))).id();
            aftersales.updateTicket(ticket,new AfterSalesTicketUpdateRequest("WEB_FILED","DEVELOPER_FOLLOWUP",null,"开发商登记回执",null));
            deadlines.runOnce();deadlines.runOnce();
            assertThat(id("SELECT COUNT(*) FROM biz_re_work_plan WHERE tenant_id=? AND task_type IN ('PAYMENT_DUE','SUBSCRIPTION_OVERDUE') AND owner_user_id=11",t)).isEqualTo(2);
            assertThat(id("SELECT COUNT(*) FROM biz_re_work_plan WHERE tenant_id=? AND task_type='AFTERSALES_ESCALATION' AND owner_user_id=12",t)).isEqualTo(1);
            assertThat(aftersales.updateTicket(ticket,new AfterSalesTicketUpdateRequest("BANK_DISBURSED","CLOSED",null,"回访签收",null)).handlerUserId()).isEqualTo(11L);
            assertThat(aftersales.updateTicket(ticket,new AfterSalesTicketUpdateRequest("DEED_APPLIED","REOPENED",null,"客户回访仍未解决",null)).ticketStatus()).isEqualTo("REOPENED");
            var escrow=finance.recordReceipt(new ReceiptRecordRequest(t,t,"DEVELOPER_ESCROW","BANK_TRANSFER",money("30000"),"开发商监管户实际收取首付",null),"首付回执");
            assertThat(escrow.receiptKind()).isEqualTo("DEVELOPER_ESCROW");
            assertThat(id("SELECT external_reported_amount FROM biz_re_payment_schedule WHERE id=?",t)).isEqualTo(30000);
            assertThat(id("SELECT paid_amount FROM biz_re_payment_schedule WHERE id=?",t)).isZero();
            var request=trade.handleBreach(t,new OrderBreachRequest("FORFEIT_DEPOSIT","签约期限届满，客户签署违约定金处置"));
            pending=request.pendingAmendmentId();assertThat(request.orderStatus()).isEqualTo("SUBSCRIBED");
            assertThat(jdbc.queryForObject("SELECT unit_status FROM biz_re_unit WHERE id=?",String.class,t)).isEqualTo("SUBSCRIBED");
        }
        try(var ignored=as(t,12)) {
            assertThat(trade.reviewAmendment(t,pending,new AmendmentDecision(true,"已核对签署的处置单")).orderStatus()).isEqualTo("CANCELLED");
            assertThat(jdbc.queryForObject("SELECT stage FROM crm_business WHERE tenant_id=? AND id=?", String.class, t, business))
                    .isEqualTo("INITIAL");
            assertThat(jdbc.queryForObject("SELECT unit_status FROM biz_re_unit WHERE id=?",String.class,t)).isEqualTo("AVAILABLE");
        }
    }

    @Test void protectedWalkInNotifiesTheOriginalFilerAndOnlyTheLosingBeneficiaryIsFrozen() {
        long t=317;seed(t,"SIGNED","AGENCY");
        long original,contender;
        try(var ignored=as(t,11)) {
            var filing=inventory.submitFiling(new FilingSubmitRequest(t,t,"139****2222",LocalDateTime.now().plusHours(4),null));
            original=filing.id();inventory.verifyFiling(original,new FilingVerifyRequest(filing.verificationCode(),false,"报备首访",false));
        }
        jdbc.update("INSERT INTO biz_re_commission_ledger(tenant_id,order_id,project_id,beneficiary_user_id,contribution_role,ledger_type,base_amount,split_pct,commission_amount,settlement_month) VALUES(?,?,?,12,'DEVELOPER','ACCRUAL',1000,30,300,'2026-10'),(?,?,?,11,'CLOSER','ACCRUAL',1000,70,700,'2026-10')",t,t,t,t,t,t);
        try(var ignored=as(t,12)) {
            var duplicate=inventory.submitFiling(new FilingSubmitRequest(t,t,"139****2222",LocalDateTime.now().plusHours(5),null));
            contender=duplicate.id();assertThat(duplicate.filingStatus()).isEqualTo("COLLISION_PENDING");
            inventory.verifyFiling(contender,new FilingVerifyRequest(null,true,"现场门岗证据",true));
            inventory.verifyFiling(contender,new FilingVerifyRequest(null,true,"现场门岗证据",true));
        }
        try(var ignored=as(t,13)) {
            assertThat(id("SELECT COUNT(*) FROM biz_re_work_plan WHERE tenant_id=? AND owner_user_id=11 AND task_type='FILING_PROTECTION'",t)).isEqualTo(1);
            inventory.adjudicateFiling(contender,new FilingAdjudicateRequest("REJECTED","原报备及到场留痕有效"));
            assertThat(jdbc.queryForObject("SELECT filing_status FROM biz_re_project_filing WHERE id=?",String.class,original)).isEqualTo("VERIFIED");
            assertThat(jdbc.queryForObject("SELECT settlement_status FROM biz_re_commission_ledger WHERE tenant_id=? AND beneficiary_user_id=12",String.class,t)).isEqualTo("FROZEN_PROTECTION");
            work.pay(id("SELECT id FROM biz_re_commission_ledger WHERE tenant_id=? AND beneficiary_user_id=11",t),new Payment("胜方发放回执"));
            assertThat(id("SELECT owner_user_id FROM biz_re_opportunity WHERE id=?",t)).isEqualTo(11);
        }
    }

    @Test void sameAgencyRequestAndCallbackAreIdempotentAndStoppingAnotherScheduledRoomCreatesOneWorkItem() {
        long t=318;seed(t,"AVAILABLE","AGENCY");
        jdbc.update("INSERT INTO biz_re_visit_appointment(tenant_id,chain_id,opportunity_id,owner_user_id,host_user_id,project_code,scheduled_start_at,scheduled_end_at,unit_labels_json) VALUES(?,1,?,11,11,?,NOW()+INTERVAL 1 DAY,NOW()+INTERVAL 2 DAY,'[\"1-101\"]')",t,t,"P"+t);
        try(var ignored=as(t,11)) {
            var holdReq=new UnitHoldRequest(t,t,null,null);
            var first=inventory.requestHold(holdReq);assertThat(inventory.requestHold(holdReq).id()).isEqualTo(first.id());
            assertThat(first.requestStatus()).isEqualTo("PENDING_CONFIRMATION");
            inventory.changeUnitStatus(t,new UnitStatusChangeRequest("OFF_SHELF","案场停售"));
            inventory.changeUnitStatus(t,new UnitStatusChangeRequest("PAUSED","旧系统重复通知"));
            assertThat(id("SELECT COUNT(*) FROM biz_re_work_plan WHERE tenant_id=? AND task_type='RESCHEDULE_VISIT'",t)).isEqualTo(1);
            inventory.changeUnitStatus(t,new UnitStatusChangeRequest("AVAILABLE","重新开售"));
            assertThatThrownBy(()->inventory.confirmAgencyHold(first.id(),new UnitHoldConfirmRequest(true,null,"旧回执"))).isInstanceOf(BizException.class);
            var current=inventory.requestHold(holdReq);
            var response=new UnitHoldConfirmRequest(true,null,"案场新回执");
            assertThat(inventory.confirmAgencyHold(current.id(),response).requestStatus()).isEqualTo("CONFIRMED");
            assertThat(inventory.confirmAgencyHold(current.id(),response).id()).isEqualTo(current.id());
            assertThatThrownBy(()->inventory.confirmAgencyHold(first.id(),new UnitHoldConfirmRequest(false,null,"旧取消"))).isInstanceOf(BizException.class);
            assertThat(jdbc.queryForObject("SELECT unit_status FROM biz_re_unit WHERE id=?",String.class,t)).isEqualTo("HELD");
            jdbc.update("UPDATE biz_re_unit SET unit_status='AVAILABLE',last_verified_at=NOW()-INTERVAL 7 DAY WHERE id=?",t);
            int version=jdbc.queryForObject("SELECT version FROM biz_re_unit WHERE id=?",Integer.class,t);
            assertThat(inventory.resolveConflict(t,new ConflictResolution(version,"OFF_MARKET","台账复核停售")).unitStatus()).isEqualTo("OFF_SHELF");
        }
    }

    @Test void conflictingExternalInventoryFreezesSigningAndCreatesOneHighPriorityTaskEvenAfterFiftyOtherOrders() {
        long t=316;seed(t,"SUBSCRIBED","AGENCY");
        for(int i=0;i<55;i++) jdbc.update("""
            INSERT INTO biz_re_order(id,tenant_id,order_no,opportunity_id,project_id,unit_id,quote_id,owner_user_id,sale_mode,buyer_info_json,payment_method,order_status,agreed_total_price)
            VALUES(?,?,?,?,?,999,999,11,'AGENCY','[]','ALL_CASH','SUBSCRIBED',2500000)
            """,683000+i,t,"后来成交"+i,t,t);
        try(var ignored=as(t,11)) {
            var event=new ExternalConflictSyncRequest("EXTERNAL_SOLD","同房号外部台账已售");
            var frozen=inventory.reportExternalConflict(t,event);inventory.reportExternalConflict(t,event);
            assertThat(frozen.externalConflictFlag()).isTrue();assertThat(frozen.unitStatus()).isEqualTo("SUBSCRIBED");
            assertThatThrownBy(()->trade.confirmSigning(t, List.of())).isInstanceOf(BizException.class).extracting(e->((BizException)e).getCode()).isEqualTo("SIGNING_BLOCKED_CONFLICT");
            assertThat(id("SELECT COUNT(*) FROM biz_re_work_plan WHERE tenant_id=? AND task_type='ORDER_CONFLICT' AND priority='HIGH'",t)).isEqualTo(1);
            assertThatThrownBy(()->inventory.resolveConflict(t,new ConflictResolution(frozen.version(),"AVAILABLE","未解约"))).isInstanceOf(BizException.class);
            var resolved=inventory.resolveConflict(t,new ConflictResolution(frozen.version(),"SUBSCRIBED","开发商盖章核销旧回执"));
            assertThat(resolved.externalConflictFlag()).isFalse();assertThat(resolved.unitStatus()).isEqualTo("SUBSCRIBED");
            assertThatThrownBy(()->inventory.resolveConflict(t,new ConflictResolution(frozen.version(),"SUBSCRIBED","旧回执重发"))).isInstanceOf(BizException.class);
        }
    }
}
