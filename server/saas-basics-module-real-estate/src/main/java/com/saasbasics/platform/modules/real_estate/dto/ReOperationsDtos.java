package com.saasbasics.platform.modules.real_estate.dto;

import jakarta.validation.constraints.*;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;

public final class ReOperationsDtos {
    private ReOperationsDtos() {}
    public record PageData(List<Map<String,Object>> rows,boolean hasMore,Long total) {
        public PageData(List<Map<String,Object>> rows,boolean hasMore){
            this(rows,hasMore,null);
        }
    }
    public record Member(Long id,String label,Long deptId,String deptName) {}
    public record Budget(@NotNull Long projectId,@NotBlank @Pattern(regexp="[0-9]{4}-(0[1-9]|1[0-2])") String month,
                         @NotNull @PositiveOrZero BigDecimal amount) {}
    public record Coaching(@NotNull Long ownerUserId,Long opportunityId,@NotBlank @Size(max=150) String title,@NotNull LocalDate dueDate) {}
    public record Target(@NotNull Long ownerUserId,@Pattern(regexp="[0-9]{4}-(0[1-9]|1[0-2])") @NotBlank String month,
                         @NotNull @PositiveOrZero BigDecimal signedAmount,@NotNull @PositiveOrZero Integer signedUnits) {}
    public record StoreAssignment(@Positive @NotNull Long deptId,@NotBlank @Size(max=300) String evidence) {}
    public record FinanceDocument(@NotNull Long orderId,@NotBlank String kind,@NotBlank @Size(max=100) String reference,
                                  @NotBlank @Size(max=128) String counterparty,@Positive @NotNull BigDecimal amount,
                                  @NotNull LocalDate date,Long sourceReceiptId,@NotBlank @Size(max=450) String evidence,
                                  String refundRoute,@Size(max=128) String recipientAccountRef,@Size(max=200) String authorizationRef) {
        public FinanceDocument(Long order,String kind,String reference,String counterparty,BigDecimal amount,LocalDate date,Long receipt,String evidence){
            this(order,kind,reference,counterparty,amount,date,receipt,evidence,null,null,null);
        }
    }
    public record Notice(@NotBlank String kind,@NotBlank @Size(max=160) String title,@NotBlank @Size(max=4000) String body,
                         @NotNull LocalDate dueDate,@NotEmpty @Size(max=500) List<@NotNull Long> recipients) {}
    public record Payment(@NotBlank @Size(max=128) String voucher) {}
    public record HomePlan(@NotNull Long opportunityId,@NotBlank String kind,@NotBlank @Size(max=180) String title,@NotNull LocalDate dueDate,
                           LocalDate oldHomeFundsDate,Long holdRequestId,@Size(max=450) String timelineEvidence,
                           String fundsDateCertainty,Long targetProjectId,Long targetUnitId,@Size(max=120) String targetUnitLabel) {
        public HomePlan(Long opportunityId,String kind,String title,LocalDate dueDate,LocalDate oldHomeFundsDate,Long holdRequestId,String timelineEvidence){
            this(opportunityId,kind,title,dueDate,oldHomeFundsDate,holdRequestId,timelineEvidence,null,null,null,null);
        }
    }
}
