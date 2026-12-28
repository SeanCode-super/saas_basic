package com.saasbasics.platform.modules.real_estate.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.crm.CustomerPrivacyExtension;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.common.tenant.TenantAccessContextHolder;
import com.saasbasics.platform.common.tenant.TenantFeatureProvider;
import com.saasbasics.platform.modules.real_estate.entity.ReAuditLogEntity;
import com.saasbasics.platform.modules.real_estate.entity.ReOpportunityEntity;
import com.saasbasics.platform.modules.real_estate.entity.ReTenantConfigEntity;
import com.saasbasics.platform.modules.real_estate.mapper.ReAuditLogMapper;
import com.saasbasics.platform.modules.real_estate.mapper.ReOpportunityMapper;
import com.saasbasics.platform.modules.real_estate.mapper.ReTenantConfigMapper;
import com.saasbasics.platform.security.vault.CredentialVaultService;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.LocalDateTime;
import java.util.HexFormat;
import java.util.List;
import java.util.Objects;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 房产安全基线服务（A05）：
 * 1. 手机号规范化、AES-GCM 加密与租户隔离的 HMAC-SHA256 查重索引；
 * 2. 明文查看频次限流与不可篡改审计日志；
 * 3. 向通用 CRM 提供机会级“仅摘要”与多机会退海防护 SPI。
 */
@Service
public class RealEstateSecurityService implements CustomerPrivacyExtension {

    public static final String ACTION_REVEAL_PHONE = "REVEAL_PLAIN_PHONE";

    private final ObjectProvider<CredentialVaultService> vaultProvider;
    private final ReOpportunityMapper opportunityMapper;
    @Autowired
    private com.saasbasics.platform.modules.real_estate.mapper.ReTeamProgressMapper teamProgress;
    private final ReAuditLogMapper auditLogMapper;
    private final ReTenantConfigMapper tenantConfigMapper;
    private final ObjectProvider<TenantFeatureProvider> featureProvider;
    @org.springframework.beans.factory.annotation.Autowired private com.saasbasics.platform.common.auth.SensitiveActionVerifier verifier;

    public RealEstateSecurityService(ObjectProvider<CredentialVaultService> vaultProvider,
                                     ReOpportunityMapper opportunityMapper,
                                     ReAuditLogMapper auditLogMapper,
                                     ReTenantConfigMapper tenantConfigMapper) {
        this(vaultProvider, opportunityMapper, auditLogMapper, tenantConfigMapper, null);
    }

    @Autowired
    public RealEstateSecurityService(ObjectProvider<CredentialVaultService> vaultProvider,
                                     ReOpportunityMapper opportunityMapper,
                                     ReAuditLogMapper auditLogMapper,
                                     ReTenantConfigMapper tenantConfigMapper,
                                     ObjectProvider<TenantFeatureProvider> featureProvider) {
        this.vaultProvider = vaultProvider;
        this.opportunityMapper = opportunityMapper;
        this.auditLogMapper = auditLogMapper;
        this.tenantConfigMapper = tenantConfigMapper;
        this.featureProvider = featureProvider;
    }

    public String normalizePhone(String raw) {
        if (raw == null) {
            return null;
        }
        String digits = raw.replaceAll("[^0-9+]", "").trim();
        return digits.isEmpty() ? null : digits;
    }

    public String maskPhone(String raw) {
        String normalized = normalizePhone(raw);
        if (normalized == null) {
            return null;
        }
        if (normalized.length() <= 4) {
            return "****";
        }
        if (normalized.length() <= 7) {
            return normalized.substring(0, 2) + "****";
        }
        return normalized.substring(0, 3) + "****" + normalized.substring(normalized.length() - 4);
    }

    public String hashPhoneForTenant(Long tenantId, String rawPhone) {
        String normalized = normalizePhone(rawPhone);
        if (normalized == null || tenantId == null) {
            return null;
        }
        return requireVault().blindIndexes("real-estate-phone:"+tenantId,normalized).getFirst();
    }

    public List<String> phoneLookupIndexes(Long tenantId,String phone) {
        String normalized=normalizePhone(phone);
        if (normalized==null || tenantId==null) return List.of();
        var result=new java.util.ArrayList<>(requireVault().blindIndexes("real-estate-phone:"+tenantId,normalized));
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] bytes = digest.digest(("re-phone-v1:" + tenantId + ":" + normalized).getBytes(StandardCharsets.UTF_8));
            result.add(HexFormat.of().formatHex(bytes));
            return result;
        } catch (NoSuchAlgorithmException ex) {
            throw new IllegalStateException("SHA-256 unavailable", ex);
        }
    }

    public String encryptSensitive(String plaintext) {
        if (plaintext == null || plaintext.isBlank()) {
            return null;
        }
        var vault=requireVault();
        String encrypted=vault.encrypt(plaintext);
        if(!vault.isEncrypted(encrypted)) throw new BizException("VAULT_DISABLED","请启用凭据加密后再保存联系方式");
        return encrypted;
    }

    public String decryptSensitive(String stored) {
        if (stored == null || stored.isBlank()) {
            return null;
        }
        return requireVault().decrypt(stored);
    }

    private CredentialVaultService requireVault() {
        var vault=vaultProvider!=null?vaultProvider.getIfAvailable():null;
        if (vault==null) throw new BizException("VAULT_UNAVAILABLE","敏感凭据服务不可用");
        return vault;
    }

    public boolean isManagerViewer(AuthPrincipal principal) {
        return RealEstateRoleAccess.managesOpportunities(principal);
    }

    private boolean pooledInTeam(ReOpportunityEntity opp) {
        // The previous owner's ID is retained as provenance, not an access grant.
        return Integer.valueOf(1).equals(opp.getInPool()) && teamProgress!=null && teamProgress.team(opp.getTenantId())==1;
    }

    public boolean isOwnerOrCreator(ReOpportunityEntity opp, Long viewerUserId) {
        return opp != null && viewerUserId != null && Objects.equals(opp.getOwnerUserId(), viewerUserId) && !pooledInTeam(opp);
    }

    public boolean isSummaryRestrictedFor(ReOpportunityEntity opp, Long viewerUserId) {
        if (opp == null || pooledInTeam(opp)) {
            return true;
        }
        if (isOwnerOrCreator(opp, viewerUserId)) {
            return false;
        }
        return "SUMMARY_ONLY".equalsIgnoreCase(opp.getVisibilityScope());
    }

    public boolean mayViewOpportunity(ReOpportunityEntity opportunity, AuthPrincipal actor) {
        if (opportunity == null || actor == null || !Objects.equals(opportunity.getTenantId(), actor.tenantId())) return false;
        if (pooledInTeam(opportunity)) return false;
        return isOwnerOrCreator(opportunity, actor.userId()) || actor.isSuperAdmin()
                || (isManagerViewer(actor) && opportunityMapper.countVisibleForManager(actor.tenantId(), opportunity.getId()) > 0);
    }

    public void requireOpportunityDetails(ReOpportunityEntity opportunity, AuthPrincipal actor) {
        if (!mayViewOpportunity(opportunity, actor)
                || isSummaryRestrictedFor(opportunity, actor.userId())) {
            throw new BizException("FORBIDDEN", "当前岗位无权查看该购房机会的详细资料");
        }
    }

    @org.springframework.transaction.annotation.Transactional(propagation=org.springframework.transaction.annotation.Propagation.REQUIRES_NEW, isolation=org.springframework.transaction.annotation.Isolation.READ_COMMITTED, noRollbackFor=BizException.class)
    public long enforcePhoneRevealQuotaAndAudit(Long tenantId, AuthPrincipal actor, Long memberId, String detailJson) {
        return enforceQuota(tenantId,actor,memberId,detailJson,null);
    }

    @org.springframework.transaction.annotation.Transactional(propagation=org.springframework.transaction.annotation.Propagation.REQUIRES_NEW, isolation=org.springframework.transaction.annotation.Isolation.READ_COMMITTED, noRollbackFor=BizException.class)
    public long verifyPhoneReveal(Long tenantId, AuthPrincipal actor, Long memberId, String detailJson,String totpCode) {
        return enforceQuota(tenantId,actor,memberId,detailJson,totpCode);
    }

    private long enforceQuota(Long tenantId, AuthPrincipal actor, Long memberId, String detailJson,String totpCode) {
        auditLogMapper.lockPhoneViewer(tenantId,actor.userId());
        ReTenantConfigEntity cfg = tenantConfigMapper.selectOne(new LambdaQueryWrapper<ReTenantConfigEntity>()
                .eq(ReTenantConfigEntity::getTenantId, tenantId)
                .eq(ReTenantConfigEntity::getDeleted, 0)
                .last("LIMIT 1"));

        int dailyLimit = cfg != null && cfg.getPlainPhoneDailyLimit() != null ? cfg.getPlainPhoneDailyLimit() : 50;
        int hourlyLimit = cfg != null && cfg.getPlainPhoneHourlyLimit() != null ? cfg.getPlainPhoneHourlyLimit() : 20;

        LocalDateTime now = LocalDateTime.now();
        long hourlyUsed = auditLogMapper.countActionsSince(tenantId, actor.userId(), ACTION_REVEAL_PHONE, now.minusHours(1));
        long dailyUsed = auditLogMapper.countActionsSince(tenantId, actor.userId(), ACTION_REVEAL_PHONE, now.minusDays(1));
        if (hourlyUsed >= hourlyLimit || dailyUsed >= dailyLimit) {
            recordAudit(tenantId, actor, "PLAIN_PHONE_RATE_ALERT", "FAMILY_MEMBER", String.valueOf(memberId),
                    "{\"hourlyUsed\":" + hourlyUsed + ",\"dailyUsed\":" + dailyUsed + "}");
            auditLogMapper.notifyPhoneRisk(tenantId,actor.userId());
            if (totpCode==null || totpCode.isBlank())
                throw new BizException("PLAIN_PHONE_RATE_LIMIT_EXCEEDED","查看明文号码频次已达上限，请用身份验证器核验本次查看");
            if (auditLogMapper.countActionsSince(tenantId,actor.userId(),"PHONE_STEPUP_FAILURE",now.minusMinutes(15))>=3 ||
                    auditLogMapper.countActionsSince(tenantId,actor.userId(),"PHONE_STEPUP_CONFIRMED",now.minusSeconds(90))>0)
                throw new BizException("PHONE_STEPUP_COOLDOWN","本次核验已达频次限制，请稍后再试");
            try {verifier.verifyTotp(totpCode);}
            catch(BizException error) {
                recordAudit(tenantId,actor,"PHONE_STEPUP_FAILURE","FAMILY_MEMBER",String.valueOf(memberId),null);
                throw error;
            }
            recordAudit(tenantId,actor,"PHONE_STEPUP_CONFIRMED","FAMILY_MEMBER",String.valueOf(memberId),null);
        }

        recordAudit(tenantId, actor, ACTION_REVEAL_PHONE, "FAMILY_MEMBER", String.valueOf(memberId), detailJson);
        return Math.max(0L, dailyLimit - dailyUsed - 1);
    }

    public void recordAudit(Long tenantId, AuthPrincipal actor, String actionType,
                            String targetType, String targetId, String detailJson) {
        ReAuditLogEntity log = new ReAuditLogEntity();
        log.setTenantId(tenantId);
        log.setActorUserId(actor != null && actor.userId() != null ? actor.userId() : 0L);
        log.setActorUserName(actor != null ? actor.username() : "system");
        log.setActionType(actionType);
        log.setTargetType(targetType);
        log.setTargetId(targetId);
        log.setDetailJson(detailJson);
        log.setCreatedAt(LocalDateTime.now());
        auditLogMapper.insert(log);
    }

    @Override
    public boolean blocksWholeCustomerReturnToPool(Long tenantId, Long customerId) {
        if (tenantId == null || customerId == null) {
            return false;
        }
        Long count = opportunityMapper.selectCount(new LambdaQueryWrapper<ReOpportunityEntity>()
                .eq(ReOpportunityEntity::getTenantId, tenantId)
                .eq(ReOpportunityEntity::getPrimaryCustomerId, customerId)
                .eq(ReOpportunityEntity::getInPool, 0)
                .eq(ReOpportunityEntity::getDeleted, 0)
                .notIn(ReOpportunityEntity::getStage, List.of("LOST")));
        return count != null && count > 0;
    }

    @Override
    public boolean isSummaryOnlyForViewer(Long tenantId, Long customerId, Long viewerUserId) {
        if (tenantId == null || customerId == null || viewerUserId == null) {
            return false;
        }
        return opportunityMapper.countSummaryOnlyOpportunities(tenantId, customerId, viewerUserId) > 0
                || (teamProgress!=null && teamProgress.pooledCustomer(tenantId,customerId,viewerUserId)>0);
    }

    @Override
    @Transactional(readOnly = true)
    public CustomerDirectory searchVisibleCustomers(Long tenantId, Long viewerUserId, String keyword, int limit) {
        requireCrmViewer(tenantId, viewerUserId);
        var rows = opportunityMapper.searchVisibleCustomers(tenantId, viewerUserId, keyword, Math.clamp(limit, 1, 25));
        var levels = opportunityMapper.visibleCustomerLevels(tenantId, viewerUserId);
        return new CustomerDirectory(rows, levels.stream().map(l -> new CustomerLevel(l.level(), l.cnt())).toList(),
                levels.stream().mapToLong(ReOpportunityMapper.VisibleCustomerLevel::cnt).sum(),
                levels.stream().mapToLong(ReOpportunityMapper.VisibleCustomerLevel::poolCount).sum());
    }

    @Override
    public long countVisiblePoolCustomers(Long tenantId, Long viewerUserId) {
        requireCrmViewer(tenantId, viewerUserId);
        return opportunityMapper.countVisiblePoolCustomers(tenantId, viewerUserId);
    }

    private void requireCrmViewer(Long tenantId, Long viewerUserId) {
        var actor = AuthContext.requirePrincipal();
        var features = featureProvider == null ? null : featureProvider.getIfAvailable();
        if (!actor.tenantId().equals(tenantId) || !actor.userId().equals(viewerUserId)
                || !actor.tenantId().equals(TenantAccessContextHolder.requiredTenantId())
                || !actor.userId().equals(TenantAccessContextHolder.current().actorId())
                || (!actor.isSuperAdmin() && (actor.permissions() == null
                    || !actor.permissions().contains("crm:customer:query")))
                || features == null || !features.hasFeature(tenantId, "crm")) {
            throw new BizException("FORBIDDEN", "无权查询当前客户资料");
        }
    }

    @Override
    public Long linkedOpportunityId(Long tenantId, Long businessId) {
        var opportunity = opportunityMapper.selectOne(new LambdaQueryWrapper<ReOpportunityEntity>()
                .eq(ReOpportunityEntity::getTenantId, tenantId).eq(ReOpportunityEntity::getCrmBusinessId, businessId)
                .eq(ReOpportunityEntity::getDeleted, 0).last("LIMIT 1"));
        return opportunity == null ? null : opportunity.getId();
    }

    @Override
    public boolean isBusinessSummaryOnlyForViewer(Long tenantId, Long businessId, Long viewerUserId) {
        if (tenantId == null || businessId == null || viewerUserId == null) {
            return false;
        }
        ReOpportunityEntity opp = opportunityMapper.selectOne(new LambdaQueryWrapper<ReOpportunityEntity>()
                .eq(ReOpportunityEntity::getTenantId, tenantId)
                .eq(ReOpportunityEntity::getCrmBusinessId, businessId)
                .eq(ReOpportunityEntity::getDeleted, 0)
                .last("LIMIT 1"));
        return opp != null && isSummaryRestrictedFor(opp, viewerUserId);
    }

    @org.springframework.beans.factory.annotation.Autowired
    private ObjectProvider<com.saasbasics.platform.common.tenant.TenantAppAccess> tenantAppAccess;

    private boolean canReadEstateActivities(AuthPrincipal actor) {
        if (!RealEstateRoleAccess.has(actor, "query")) return false;
        var installation = tenantAppAccess == null ? null : tenantAppAccess.getIfAvailable();
        return installation != null && installation.isInstalled(actor.tenantId(), "real_estate", 1);
    }

    @Override
    public boolean crmWorkspaceEnabled() {
        var actor = com.saasbasics.platform.common.auth.AuthContext.get();
        if (!RealEstateRoleAccess.has(actor, "query")) return false;
        var access = tenantAppAccess == null ? null : tenantAppAccess.getIfAvailable();
        return access != null && access.isInstalled(actor.tenantId(), "real_estate", 3);
    }

    @Override
    public List<Activity> customerActivities(long tenantId, List<Long> visibleBusinesses, long limit) {
        if (visibleBusinesses.isEmpty() || !crmWorkspaceEnabled()) return List.of();
        return opportunityMapper.customerActivities(tenantId, visibleBusinesses, limit);
    }

    @Override
    public boolean hidesFollowUpsForViewer(Long tenantId, String bizType, Long bizId, Long viewerUserId) {
        if ("CUSTOMER".equalsIgnoreCase(bizType)) {
            return isSummaryOnlyForViewer(tenantId, bizId, viewerUserId);
        }
        if ("BUSINESS".equalsIgnoreCase(bizType)) {
            var opportunity = opportunityMapper.selectOne(new LambdaQueryWrapper<ReOpportunityEntity>()
                    .eq(ReOpportunityEntity::getTenantId, tenantId).eq(ReOpportunityEntity::getCrmBusinessId, bizId)
                    .eq(ReOpportunityEntity::getDeleted, 0).last("LIMIT 1"));
            if (opportunity == null) return false;
            var actor = com.saasbasics.platform.common.auth.AuthContext.get();
            return !canReadEstateActivities(actor) || !mayViewOpportunity(opportunity, actor)
                    || isSummaryRestrictedFor(opportunity, viewerUserId);
        }
        return false;
    }
}
