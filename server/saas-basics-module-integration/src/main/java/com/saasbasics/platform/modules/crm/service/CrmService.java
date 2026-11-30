package com.saasbasics.platform.modules.crm.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.auth.CurrentDepartmentResolver;
import com.saasbasics.platform.common.auth.DataPermissionContext;
import com.saasbasics.platform.common.auth.DataScope;
import com.saasbasics.platform.common.crm.CustomerPrivacyExtension;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.modules.crm.dto.*;
import com.saasbasics.platform.modules.crm.entity.*;
import com.saasbasics.platform.modules.crm.mapper.*;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.UUID;
import java.util.function.Supplier;
import java.util.stream.Collectors;

@Service
public class CrmService {

    @DataScope(ignore = true)
    private static final class PoolBypassMarker {}

    private static final DataScope POOL_BYPASS_SCOPE = PoolBypassMarker.class.getAnnotation(DataScope.class);

    private final CrmClueMapper clueMapper;
    private final CrmCustomerMapper customerMapper;
    private final CrmBusinessMapper businessMapper;
    private final CrmContractMapper contractMapper;
    private final CrmReceivableMapper receivableMapper;
    private final CrmFollowUpRecordMapper followUpRecordMapper;
    private final ObjectProvider<CurrentDepartmentResolver> departmentResolverProvider;
    private final ObjectProvider<CustomerPrivacyExtension> privacyExtensionProvider;

    private static final int DEFAULT_LIST_LIMIT = 100;
    private static final int MAX_LIST_LIMIT = 200;

    private static final List<String> DEFAULT_QUICK_PHRASES = List.of(
            "完成现场产品功能演示，信息化负责人对多部门协同流程评价良好",
            "已同步二期项目方案及商务报价单，待采购委员会例会审核",
            "拜访业务部门主管，就日常物资申领与审批流转完成需求调研",
            "系统上线试运行回访，各部门操作顺畅，无异常工单留存"
    );

    private final java.util.concurrent.ConcurrentHashMap<Long, List<String>> tenantQuickPhrases = new java.util.concurrent.ConcurrentHashMap<>();

    public List<String> getQuickPhrases() {
        Long tenantId = getCurrentTenantId();
        return tenantQuickPhrases.computeIfAbsent(tenantId, tid -> new java.util.concurrent.CopyOnWriteArrayList<>(DEFAULT_QUICK_PHRASES));
    }

    public List<String> updateQuickPhrases(List<String> phrases) {
        Long tenantId = getCurrentTenantId();
        if (phrases == null || phrases.isEmpty()) {
            tenantQuickPhrases.put(tenantId, new java.util.concurrent.CopyOnWriteArrayList<>(DEFAULT_QUICK_PHRASES));
        } else {
            List<String> cleaned = phrases.stream()
                    .filter(s -> s != null && !s.trim().isEmpty())
                    .map(String::trim)
                    .collect(Collectors.toList());
            tenantQuickPhrases.put(tenantId, new java.util.concurrent.CopyOnWriteArrayList<>(cleaned.isEmpty() ? DEFAULT_QUICK_PHRASES : cleaned));
        }
        return getQuickPhrases();
    }

    public CrmService(
            CrmClueMapper clueMapper,
            CrmCustomerMapper customerMapper,
            CrmBusinessMapper businessMapper,
            CrmContractMapper contractMapper,
            CrmReceivableMapper receivableMapper,
            CrmFollowUpRecordMapper followUpRecordMapper
    ) {
        this(clueMapper, customerMapper, businessMapper, contractMapper, receivableMapper, followUpRecordMapper, null, null);
    }

    public CrmService(
            CrmClueMapper clueMapper,
            CrmCustomerMapper customerMapper,
            CrmBusinessMapper businessMapper,
            CrmContractMapper contractMapper,
            CrmReceivableMapper receivableMapper,
            CrmFollowUpRecordMapper followUpRecordMapper,
            ObjectProvider<CurrentDepartmentResolver> departmentResolverProvider
    ) {
        this(clueMapper, customerMapper, businessMapper, contractMapper, receivableMapper, followUpRecordMapper,
                departmentResolverProvider, null);
    }

    @Autowired
    public CrmService(
            CrmClueMapper clueMapper,
            CrmCustomerMapper customerMapper,
            CrmBusinessMapper businessMapper,
            CrmContractMapper contractMapper,
            CrmReceivableMapper receivableMapper,
            CrmFollowUpRecordMapper followUpRecordMapper,
            ObjectProvider<CurrentDepartmentResolver> departmentResolverProvider,
            ObjectProvider<CustomerPrivacyExtension> privacyExtensionProvider
    ) {
        this.clueMapper = clueMapper;
        this.customerMapper = customerMapper;
        this.businessMapper = businessMapper;
        this.contractMapper = contractMapper;
        this.receivableMapper = receivableMapper;
        this.followUpRecordMapper = followUpRecordMapper;
        this.departmentResolverProvider = departmentResolverProvider;
        this.privacyExtensionProvider = privacyExtensionProvider;
    }

    private Long getCurrentTenantId() {
        AuthPrincipal principal = AuthContext.get();
        return (principal != null && principal.tenantId() != null) ? principal.tenantId() : 1L;
    }

    private Long getCurrentUserId() {
        AuthPrincipal principal = AuthContext.get();
        return (principal != null && principal.userId() != null) ? principal.userId() : 1L;
    }

    private String getCurrentUserName() {
        AuthPrincipal principal = AuthContext.get();
        return (principal != null && principal.username() != null) ? principal.username() : "超级管理员";
    }

    private Long resolveCurrentDeptId() {
        CurrentDepartmentResolver resolver = departmentResolverProvider != null
                ? departmentResolverProvider.getIfAvailable()
                : null;
        return resolver != null ? resolver.resolveDepartmentId(getCurrentTenantId(), getCurrentUserId()) : null;
    }

    private <T> T withPoolScopeBypass(Supplier<T> action) {
        DataScope previousScope = DataPermissionContext.getDataScope();
        DataPermissionContext.setDataScope(POOL_BYPASS_SCOPE);
        try {
            return action.get();
        } finally {
            DataPermissionContext.setDataScope(previousScope);
        }
    }

    private String maskMobile(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }
        String trimmed = value.trim();
        if (trimmed.length() <= 4) {
            return "****";
        }
        if (trimmed.length() <= 7) {
            return trimmed.substring(0, 2) + "****";
        }
        return trimmed.substring(0, 3) + "****" + trimmed.substring(trimmed.length() - 4);
    }

    private String maskEmail(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }
        int at = value.indexOf('@');
        if (at <= 1) {
            return "***";
        }
        return value.charAt(0) + "***" + value.substring(at);
    }

    private String buildLimitClause(Integer page, Integer size) {
        int safeSize = (size == null || size < 1) ? DEFAULT_LIST_LIMIT : Math.min(size, MAX_LIST_LIMIT);
        int safePage = (page == null || page < 1) ? 1 : page;
        int offset = (safePage - 1) * safeSize;
        return offset > 0 ? ("LIMIT " + offset + ", " + safeSize) : ("LIMIT " + safeSize);
    }

    private CustomerPrivacyExtension privacyExtension() {
        return privacyExtensionProvider != null ? privacyExtensionProvider.getIfAvailable() : null;
    }

    // ==================== 1. 核心看板与数据统计 ====================
    public CrmStatisticsResponse getStatistics() {
        Long tenantId = getCurrentTenantId();

        Long totalCustomers = customerMapper.selectCount(new LambdaQueryWrapper<CrmCustomerEntity>()
                .eq(CrmCustomerEntity::getTenantId, tenantId)
                .eq(CrmCustomerEntity::getDeleted, 0));

        long poolCustomers = poolCustomerCount();

        Long totalClues = clueMapper.selectCount(new LambdaQueryWrapper<CrmClueEntity>()
                .eq(CrmClueEntity::getTenantId, tenantId)
                .ne(CrmClueEntity::getStatus, "CONVERTED")
                .eq(CrmClueEntity::getDeleted, 0));

        List<CrmBusinessEntity> businesses = businessMapper.selectList(new LambdaQueryWrapper<CrmBusinessEntity>()
                .eq(CrmBusinessEntity::getTenantId, tenantId)
                .eq(CrmBusinessEntity::getDeleted, 0));
        BigDecimal totalBusinessAmount = businesses.stream()
                .map(b -> b.getTotalPrice() != null ? b.getTotalPrice() : BigDecimal.ZERO)
                .reduce(BigDecimal.ZERO, BigDecimal::add);

        List<CrmContractEntity> contracts = contractMapper.selectList(new LambdaQueryWrapper<CrmContractEntity>()
                .eq(CrmContractEntity::getTenantId, tenantId)
                .eq(CrmContractEntity::getStatus, "APPROVED")
                .eq(CrmContractEntity::getDeleted, 0));
        BigDecimal contractWonAmount = contracts.stream()
                .map(c -> c.getTotalPrice() != null ? c.getTotalPrice() : BigDecimal.ZERO)
                .reduce(BigDecimal.ZERO, BigDecimal::add);

        List<CrmReceivableEntity> receivables = receivableMapper.selectList(new LambdaQueryWrapper<CrmReceivableEntity>()
                .eq(CrmReceivableEntity::getTenantId, tenantId)
                .eq(CrmReceivableEntity::getDeleted, 0));
        BigDecimal receivableReceived = receivables.stream()
                .filter(r -> "APPROVED".equalsIgnoreCase(r.getStatus()))
                .map(r -> r.getPrice() != null ? r.getPrice() : BigDecimal.ZERO)
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        BigDecimal receivablePending = receivables.stream()
                .filter(r -> "PENDING".equalsIgnoreCase(r.getStatus()))
                .map(r -> r.getPrice() != null ? r.getPrice() : BigDecimal.ZERO)
                .reduce(BigDecimal.ZERO, BigDecimal::add);

        return new CrmStatisticsResponse(
                totalCustomers,
                poolCustomers,
                totalClues,
                totalBusinessAmount,
                contractWonAmount,
                receivableReceived,
                receivablePending
        );
    }

    // ==================== 2. 线索管理 (Clue) ====================
    public List<CrmClueResponse> listClues(String status, String keyword) {
        return listClues(status, keyword, 1, DEFAULT_LIST_LIMIT);
    }

    public List<CrmClueResponse> listClues(String status, String keyword, Integer page, Integer size) {
        Long tenantId = getCurrentTenantId();
        LambdaQueryWrapper<CrmClueEntity> wrapper = new LambdaQueryWrapper<CrmClueEntity>()
                .eq(CrmClueEntity::getTenantId, tenantId)
                .eq(CrmClueEntity::getDeleted, 0)
                .orderByDesc(CrmClueEntity::getId);

        if (status != null && !status.isBlank()) {
            wrapper.eq(CrmClueEntity::getStatus, status);
        }
        if (keyword != null && !keyword.isBlank()) {
            wrapper.and(w -> w.like(CrmClueEntity::getName, keyword)
                    .or().like(CrmClueEntity::getContactName, keyword)
                    .or().like(CrmClueEntity::getMobile, keyword));
        }
        wrapper.last(buildLimitClause(page, size));

        return clueMapper.selectList(wrapper).stream().map(c -> new CrmClueResponse(
                c.getId(), c.getName(), c.getContactName(), c.getMobile(), c.getTelephone(),
                c.getEmail(), c.getAddress(), c.getSource(), c.getStatus(), c.getOwnerUserId(),
                c.getOwnerUserName(), c.getNextContactTime(), c.getConvertedCustomerId(),
                c.getRemark(), c.getCreatedAt()
        )).collect(Collectors.toList());
    }

    public CrmClueResponse createClue(CrmClueSaveRequest req) {
        Long tenantId = getCurrentTenantId();
        CrmClueEntity entity = new CrmClueEntity();
        entity.setTenantId(tenantId);
        entity.setName(req.getName());
        entity.setContactName(req.getContactName());
        entity.setMobile(req.getMobile());
        entity.setTelephone(req.getTelephone());
        entity.setEmail(req.getEmail());
        entity.setAddress(req.getAddress());
        entity.setSource(req.getSource() != null ? req.getSource() : "ONLINE");
        entity.setStatus(req.getStatus() != null ? req.getStatus() : "UNFOLLOWED");
        entity.setOwnerUserId(getCurrentUserId());
        entity.setDeptId(resolveCurrentDeptId());
        entity.setOwnerUserName(getCurrentUserName());
        entity.setNextContactTime(req.getNextContactTime());
        entity.setRemark(req.getRemark());
        entity.setCreatedAt(LocalDateTime.now());
        entity.setCreatedBy(getCurrentUserId());
        entity.setUpdatedAt(LocalDateTime.now());
        entity.setUpdatedBy(getCurrentUserId());
        entity.setDeleted(0);

        clueMapper.insert(entity);

        return new CrmClueResponse(
                entity.getId(), entity.getName(), entity.getContactName(), entity.getMobile(),
                entity.getTelephone(), entity.getEmail(), entity.getAddress(), entity.getSource(),
                entity.getStatus(), entity.getOwnerUserId(), entity.getOwnerUserName(),
                entity.getNextContactTime(), null, entity.getRemark(), entity.getCreatedAt()
        );
    }

    @Transactional
    public CrmCustomerResponse convertClueToCustomer(Long clueId) {
        Long tenantId = getCurrentTenantId();
        CrmClueEntity clue = clueMapper.selectById(clueId);
        if (clue == null || clue.getDeleted() == 1 || !tenantId.equals(clue.getTenantId())) {
            throw new BizException("CLUE_NOT_FOUND", "指定的销售线索不存在");
        }
        if ("CONVERTED".equalsIgnoreCase(clue.getStatus())) {
            throw new BizException("CLUE_ALREADY_CONVERTED", "该线索已被转化为客户，无需重复转化");
        }

        CrmCustomerEntity customer = new CrmCustomerEntity();
        customer.setTenantId(tenantId);
        customer.setCustomerCode("CUST-" + DateTimeFormatter.ofPattern("yyyyMMdd").format(LocalDateTime.now()) + "-" + UUID.randomUUID().toString().replace("-", ""));
        customer.setName(clue.getName());
        customer.setIndustry("DEFAULT");
        customer.setLevel("B");
        customer.setSource(clue.getSource());
        customer.setMobile(clue.getMobile());
        customer.setTelephone(clue.getTelephone());
        customer.setEmail(clue.getEmail());
        customer.setAddress(clue.getAddress());
        customer.setDealStatus(0);
        customer.setIsPool(0);
        customer.setLockStatus(0);
        customer.setOwnerUserId(getCurrentUserId());
        customer.setDeptId(resolveCurrentDeptId());
        customer.setOwnerUserName(getCurrentUserName());
        customer.setLastContactTime(LocalDateTime.now());
        customer.setNextContactTime(clue.getNextContactTime());
        customer.setRemark("由销售线索 [" + clue.getName() + "] 转化生成");
        customer.setCreatedAt(LocalDateTime.now());
        customer.setCreatedBy(getCurrentUserId());
        customer.setUpdatedAt(LocalDateTime.now());
        customer.setUpdatedBy(getCurrentUserId());
        customer.setDeleted(0);

        customerMapper.insert(customer);

        clue.setStatus("CONVERTED");
        clue.setConvertedCustomerId(customer.getId());
        clue.setUpdatedAt(LocalDateTime.now());
        clueMapper.updateById(clue);

        CrmFollowUpRecordEntity record = new CrmFollowUpRecordEntity();
        record.setTenantId(tenantId);
        record.setBizType("CUSTOMER");
        record.setBizId(customer.getId());
        record.setFollowType("OTHER");
        record.setContent("线索一键转化为企业正式客户，由销售人员 [" + getCurrentUserName() + "] 承接推进");
        record.setContactUserName(getCurrentUserName());
        record.setCreatedAt(LocalDateTime.now());
        record.setCreatedBy(getCurrentUserId());
        record.setUpdatedAt(LocalDateTime.now());
        record.setUpdatedBy(getCurrentUserId());
        record.setDeleted(0);
        followUpRecordMapper.insert(record);

        return new CrmCustomerResponse(
                customer.getId(), customer.getCustomerCode(), customer.getName(), customer.getIndustry(),
                customer.getLevel(), customer.getSource(), customer.getMobile(), customer.getTelephone(),
                customer.getEmail(), customer.getAddress(), customer.getDealStatus(), customer.getIsPool(),
                customer.getLockStatus(), customer.getOwnerUserId(), customer.getOwnerUserName(),
                customer.getLastContactTime(), customer.getNextContactTime(), customer.getRemark(),
                customer.getCreatedAt()
        );
    }

    public void deleteClue(Long clueId) {
        Long tenantId = getCurrentTenantId();
        CrmClueEntity entity = clueMapper.selectById(clueId);
        if (entity == null || (entity.getDeleted() != null && entity.getDeleted() == 1) || !tenantId.equals(entity.getTenantId())) {
            throw new BizException("CLUE_NOT_FOUND", "指定的销售线索不存在或已被删除");
        }
        entity.setDeleted(1);
        entity.setDeletedAt(LocalDateTime.now());
        entity.setUpdatedAt(LocalDateTime.now());
        entity.setUpdatedBy(getCurrentUserId());
        clueMapper.updateById(entity);
    }

    // ==================== 3. 客户与公海池管理 (Customer & Pool) ====================
    public List<CrmCustomerResponse> listCustomers(Integer isPool, String keyword, String level) {
        return listCustomers(isPool, keyword, level, 1, DEFAULT_LIST_LIMIT);
    }

    public List<CrmCustomerResponse> listCustomers(Integer isPool, String keyword, String level, Integer page, Integer size) {
        return listCustomers(isPool, keyword, level, page, size, false, null);
    }

    private void restrictPool(LambdaQueryWrapper<CrmCustomerEntity> query, Long department) {
        var actor = AuthContext.get();
        if (actor != null && actor.isSuperAdmin()) return;
        // Historical tenant pools have no department. New entries keep their originating store.
        query.and(w -> {
            w.isNull(CrmCustomerEntity::getDeptId);
            if (department != null) w.or().eq(CrmCustomerEntity::getDeptId, department);
        });
    }

    public boolean estateWorkspaceEnabled() {
        var extension = privacyExtension();
        return extension != null && extension.crmWorkspaceEnabled();
    }

    public long poolCustomerCount() {
        var query = new LambdaQueryWrapper<CrmCustomerEntity>().eq(CrmCustomerEntity::getTenantId, getCurrentTenantId())
                .eq(CrmCustomerEntity::getDeleted, 0).eq(CrmCustomerEntity::getIsPool, 1);
        restrictPool(query, resolveCurrentDeptId());
        return withPoolScopeBypass(() -> customerMapper.selectCount(query));
    }

    public List<CrmCustomerResponse> listCustomers(Integer isPool, String keyword, String level, Integer page,
                                                   Integer size, boolean mine, Long id) {
        Long tenantId = getCurrentTenantId();
        Long viewerUserId = getCurrentUserId();
        boolean queryingPool = Integer.valueOf(1).equals(isPool);
        String trimmedKeyword = keyword != null ? keyword.trim() : null;
        boolean hasKeyword = trimmedKeyword != null && !trimmedKeyword.isBlank();

        LambdaQueryWrapper<CrmCustomerEntity> wrapper = new LambdaQueryWrapper<CrmCustomerEntity>()
                .eq(CrmCustomerEntity::getTenantId, tenantId)
                .eq(CrmCustomerEntity::getDeleted, 0)
                .orderByDesc(CrmCustomerEntity::getId);

        if (queryingPool) restrictPool(wrapper, resolveCurrentDeptId());
        wrapper.eq(mine, CrmCustomerEntity::getOwnerUserId, viewerUserId)
                .eq(id != null, CrmCustomerEntity::getId, id);
        if (isPool != null) {
            wrapper.eq(CrmCustomerEntity::getIsPool, isPool);
        }
        if (level != null && !level.isBlank()) {
            wrapper.eq(CrmCustomerEntity::getLevel, level);
        }
        if (hasKeyword) {
            if (queryingPool) {
                // 公海池待认领仅允许按脱敏名称或客户编号筛选，禁止按手机号模糊反查
                wrapper.and(w -> w.like(CrmCustomerEntity::getName, trimmedKeyword)
                        .or().like(CrmCustomerEntity::getCustomerCode, trimmedKeyword));
            } else {
                wrapper.and(w -> w.like(CrmCustomerEntity::getName, trimmedKeyword)
                        .or().like(CrmCustomerEntity::getCustomerCode, trimmedKeyword)
                        .or(wp -> wp.eq(CrmCustomerEntity::getIsPool, 0).like(CrmCustomerEntity::getMobile, trimmedKeyword)));
            }
        }
        wrapper.last(buildLimitClause(page, size));

        List<CrmCustomerEntity> customerEntities = queryingPool
                ? withPoolScopeBypass(() -> customerMapper.selectList(wrapper))
                : customerMapper.selectList(wrapper);

        CustomerPrivacyExtension ext = privacyExtension();
        return customerEntities.stream()
                .filter(c -> !(hasKeyword && ext != null && ext.isSummaryOnlyForViewer(tenantId, c.getId(), viewerUserId)))
                .map(c -> {
                    boolean poolRecord = Integer.valueOf(1).equals(c.getIsPool());
                    boolean summaryOnly = !poolRecord && ext != null && ext.isSummaryOnlyForViewer(tenantId, c.getId(), viewerUserId);
                    boolean maskSensitive = poolRecord || summaryOnly;
                    var response = new CrmCustomerResponse(
                            c.getId(),
                            c.getCustomerCode(),
                            summaryOnly ? "私密客户(" + c.getCustomerCode() + ")" : c.getName(),
                            c.getIndustry(),
                            c.getLevel(),
                            c.getSource(),
                            maskSensitive ? maskMobile(c.getMobile()) : c.getMobile(),
                            maskSensitive ? maskMobile(c.getTelephone()) : c.getTelephone(),
                            maskSensitive ? maskEmail(c.getEmail()) : c.getEmail(),
                            summaryOnly ? null : c.getAddress(),
                            c.getDealStatus(),
                            c.getIsPool(),
                            c.getLockStatus(),
                            c.getOwnerUserId(),
                            c.getOwnerUserName(),
                            c.getLastContactTime(),
                            c.getNextContactTime(),
                            summaryOnly ? "[仅共享摘要]" : c.getRemark(),
                            c.getCreatedAt()
                    );
                    response.setCustomerType(c.getCustomerType());
                    return response;
                })
                .collect(Collectors.toList());
    }

    public CrmCustomerResponse createCustomer(CrmCustomerSaveRequest req) {
        if (req == null || req.getName() == null || req.getName().trim().isEmpty()) {
            throw new BizException("PARAM_ERROR", "客户名称不能为空");
        }
        Long tenantId = getCurrentTenantId();
        CrmCustomerEntity entity = new CrmCustomerEntity();
        entity.setTenantId(tenantId);
        entity.setCustomerCode("CUST-" + DateTimeFormatter.ofPattern("yyyyMMdd").format(LocalDateTime.now()) + "-" + UUID.randomUUID().toString().replace("-", ""));
        String kind = req.getCustomerType() == null ? "ENTERPRISE" : req.getCustomerType();
        if (!java.util.Set.of("PERSON", "ENTERPRISE").contains(kind)) throw new BizException("PARAM_ERROR", "客户类型无效");
        entity.setCustomerType(kind);
        entity.setName(req.getName().trim());
        entity.setIndustry("PERSON".equals(kind) ? "" : java.util.Objects.toString(req.getIndustry(), ""));
        entity.setLevel(req.getLevel() != null ? req.getLevel() : "B");
        entity.setSource(req.getSource() != null ? req.getSource() : "UNKNOWN");
        entity.setMobile(req.getMobile());
        entity.setTelephone(req.getTelephone());
        entity.setEmail(req.getEmail());
        entity.setAddress(req.getAddress());
        entity.setDealStatus(req.getDealStatus() != null ? req.getDealStatus() : 0);
        entity.setIsPool(0);
        entity.setLockStatus(req.getLockStatus() != null ? req.getLockStatus() : 0);
        entity.setOwnerUserId(getCurrentUserId());
        entity.setDeptId(resolveCurrentDeptId());
        entity.setOwnerUserName(getCurrentUserName());
        entity.setLastContactTime(LocalDateTime.now());
        entity.setNextContactTime(req.getNextContactTime());
        entity.setRemark(req.getRemark());
        entity.setCreatedAt(LocalDateTime.now());
        entity.setCreatedBy(getCurrentUserId());
        entity.setUpdatedAt(LocalDateTime.now());
        entity.setUpdatedBy(getCurrentUserId());
        entity.setDeleted(0);

        customerMapper.insert(entity);

        var response = new CrmCustomerResponse(
                entity.getId(), entity.getCustomerCode(), entity.getName(), entity.getIndustry(),
                entity.getLevel(), entity.getSource(), entity.getMobile(), entity.getTelephone(),
                entity.getEmail(), entity.getAddress(), entity.getDealStatus(), entity.getIsPool(),
                entity.getLockStatus(), entity.getOwnerUserId(), entity.getOwnerUserName(),
                entity.getLastContactTime(), entity.getNextContactTime(), entity.getRemark(),
                entity.getCreatedAt()
        );
        response.setCustomerType(kind);
        return response;
    }

    @Transactional
    public void claimCustomer(Long customerId) {
        Long tenantId = getCurrentTenantId();
        Long userId = getCurrentUserId();
        String userName = getCurrentUserName();
        Long deptId = resolveCurrentDeptId();
        withPoolScopeBypass(() -> {
            CrmCustomerEntity customer = customerMapper.selectById(customerId);
            if (customer == null || Integer.valueOf(1).equals(customer.getDeleted()) || !tenantId.equals(customer.getTenantId())) {
                throw new BizException("CUSTOMER_NOT_FOUND", "指定的客户档案不存在");
            }
            if (customer.getDeptId() != null && !customer.getDeptId().equals(deptId)
                    && (AuthContext.get() == null || !AuthContext.get().isSuperAdmin())) {
                throw new BizException("CUSTOMER_NOT_FOUND", "指定的客户档案不存在");
            }
            if (!Integer.valueOf(1).equals(customer.getIsPool())) {
                throw new BizException("ALREADY_CLAIMED", "该客户已被其他销售人员领取");
            }

            LocalDateTime now = LocalDateTime.now();
            LambdaUpdateWrapper<CrmCustomerEntity> claimWrapper = new LambdaUpdateWrapper<CrmCustomerEntity>()
                    .eq(CrmCustomerEntity::getId, customerId)
                    .eq(CrmCustomerEntity::getTenantId, tenantId)
                    .eq(CrmCustomerEntity::getIsPool, 1)
                    .eq(CrmCustomerEntity::getDeleted, 0)
                    .set(CrmCustomerEntity::getIsPool, 0)
                    .set(CrmCustomerEntity::getOwnerUserId, userId)
                    .set(CrmCustomerEntity::getDeptId, deptId)
                    .set(CrmCustomerEntity::getOwnerUserName, userName)
                    .set(CrmCustomerEntity::getLastContactTime, now)
                    .set(CrmCustomerEntity::getUpdatedAt, now)
                    .set(CrmCustomerEntity::getUpdatedBy, userId);
            int affected = customerMapper.update(null, claimWrapper);
            if (affected == 0) {
                throw new BizException("ALREADY_CLAIMED", "该客户已被其他销售人员领取");
            }
            return null;
        });

        addInternalFollowUp("CUSTOMER", customerId, "销售员 [" + userName + "] 从公海池成功抢单认领该客户");
    }

    @Transactional
    public void returnCustomerToPool(Long customerId) { returnCustomerToPool(customerId, null); }

    @Transactional
    public void returnCustomerToPool(Long customerId, String reason) {
        String note = reason == null ? "" : reason.strip();
        if (note.length() > 256) throw new BizException("PARAM_ERROR", "交接原因最多 256 字");
        Long tenantId = getCurrentTenantId();
        CrmCustomerEntity customer = customerMapper.selectOne(new LambdaQueryWrapper<CrmCustomerEntity>()
                .eq(CrmCustomerEntity::getTenantId,tenantId).eq(CrmCustomerEntity::getId,customerId)
                .eq(CrmCustomerEntity::getDeleted,0).last("FOR UPDATE"));
        if (customer == null || Integer.valueOf(1).equals(customer.getDeleted()) || !tenantId.equals(customer.getTenantId())) {
            throw new BizException("CUSTOMER_NOT_FOUND", "指定的客户档案不存在");
        }
        if (Integer.valueOf(1).equals(customer.getLockStatus())) {
            throw new BizException("CUSTOMER_LOCKED", "该客户处于锁定保护状态，严禁退回公海");
        }
        CustomerPrivacyExtension ext = privacyExtension();
        if (ext != null && ext.blocksWholeCustomerReturnToPool(tenantId, customerId)) {
            throw new BizException("MULTI_OPPORTUNITY_POOL_CONFLICT",
                    "该客户存在活跃房产购房机会，请在房产工作台选择具体机会投海，禁止整户退海");
        }

        LambdaUpdateWrapper<CrmCustomerEntity> clearPoolWrapper = new LambdaUpdateWrapper<CrmCustomerEntity>()
                .eq(CrmCustomerEntity::getId, customerId)
                .eq(CrmCustomerEntity::getTenantId, tenantId)
                .eq(CrmCustomerEntity::getIsPool, 0)
                .eq(CrmCustomerEntity::getLockStatus, 0)
                .eq(CrmCustomerEntity::getOwnerUserId, customer.getOwnerUserId())
                .set(CrmCustomerEntity::getIsPool, 1)
                .set(CrmCustomerEntity::getOwnerUserId, null)
                .set(CrmCustomerEntity::getOwnerUserName, "公海池")
                .set(CrmCustomerEntity::getUpdatedAt, LocalDateTime.now())
                .set(CrmCustomerEntity::getUpdatedBy, getCurrentUserId());
        if (customerMapper.update(null, clearPoolWrapper) != 1) {
            throw new BizException("CUSTOMER_CHANGED", "该客户状态已变更，请刷新客户列表");
        }
        addInternalFollowUp("CUSTOMER", customerId, "整位客户已转入公海" + (note.isEmpty() ? "" : " · " + note));
    }

    public void toggleCustomerLock(Long customerId) {
        Long tenantId = getCurrentTenantId();
        CrmCustomerEntity customer = customerMapper.selectById(customerId);
        if (customer == null || customer.getDeleted() == 1 || !tenantId.equals(customer.getTenantId())) {
            throw new BizException("CUSTOMER_NOT_FOUND", "指定的客户档案不存在");
        }

        customer.setLockStatus(customer.getLockStatus() == 1 ? 0 : 1);
        customer.setUpdatedAt(LocalDateTime.now());
        customerMapper.updateById(customer);
    }

    public void deleteCustomer(Long customerId) {
        Long tenantId = getCurrentTenantId();
        CrmCustomerEntity customer = customerMapper.selectById(customerId);
        if (customer == null || (customer.getDeleted() != null && customer.getDeleted() == 1) || !tenantId.equals(customer.getTenantId())) {
            throw new BizException("CUSTOMER_NOT_FOUND", "指定的客户档案不存在或已被删除");
        }
        customer.setDeleted(1);
        customer.setDeletedAt(LocalDateTime.now());
        customer.setUpdatedAt(LocalDateTime.now());
        customer.setUpdatedBy(getCurrentUserId());
        customerMapper.updateById(customer);
    }

    // ==================== 4. 商机漏斗 (Business Opportunity) ====================
    public List<CrmBusinessResponse> listBusinesses(String stage, String keyword) {
        return listBusinesses(stage, keyword, 1, DEFAULT_LIST_LIMIT);
    }

    public List<CrmBusinessResponse> listBusinesses(String stage, String keyword, Integer page, Integer size) {
        Long tenantId = getCurrentTenantId();
        Long viewerUserId = getCurrentUserId();
        String trimmedKeyword = keyword != null ? keyword.trim() : null;
        boolean hasKeyword = trimmedKeyword != null && !trimmedKeyword.isBlank();

        LambdaQueryWrapper<CrmBusinessEntity> wrapper = new LambdaQueryWrapper<CrmBusinessEntity>()
                .eq(CrmBusinessEntity::getTenantId, tenantId)
                .eq(CrmBusinessEntity::getDeleted, 0)
                .orderByDesc(CrmBusinessEntity::getId);

        if (stage != null && !stage.isBlank()) {
            wrapper.eq(CrmBusinessEntity::getStage, stage);
        }
        if (hasKeyword) {
            wrapper.and(w -> w.like(CrmBusinessEntity::getName, trimmedKeyword)
                    .or().like(CrmBusinessEntity::getCustomerName, trimmedKeyword)
                    .or().like(CrmBusinessEntity::getBusinessCode, trimmedKeyword));
        }
        wrapper.last(buildLimitClause(page, size));

        CustomerPrivacyExtension ext = privacyExtension();
        return businessMapper.selectList(wrapper).stream()
                .filter(b -> !(hasKeyword && ext != null && ext.isBusinessSummaryOnlyForViewer(tenantId, b.getId(), viewerUserId)))
                .map(b -> {
                    boolean summaryOnly = ext != null && ext.isBusinessSummaryOnlyForViewer(tenantId, b.getId(), viewerUserId);
                    var response = new CrmBusinessResponse(
                            b.getId(),
                            b.getBusinessCode(),
                            summaryOnly ? "私密购房机会(" + b.getBusinessCode() + ")" : b.getName(),
                            b.getCustomerId(),
                            summaryOnly ? "私密客户" : b.getCustomerName(),
                            summaryOnly ? null : b.getTotalPrice(),
                            b.getDealDate(),
                            b.getStage(),
                            b.getWinRate(),
                            summaryOnly ? null : b.getLossReason(),
                            b.getOwnerUserId(),
                            b.getOwnerUserName(),
                            summaryOnly ? "[仅共享摘要]" : b.getRemark(),
                            b.getCreatedAt()
                    );
                    if (ext != null && ext.crmWorkspaceEnabled() && !summaryOnly && !ext.hidesFollowUpsForViewer(tenantId,"BUSINESS",b.getId(),viewerUserId)) response.setOpportunityId(ext.linkedOpportunityId(tenantId, b.getId()));
                    return response;
                })
                .collect(Collectors.toList());
    }

    public CrmBusinessResponse createBusiness(CrmBusinessSaveRequest req) {
        Long tenantId = getCurrentTenantId();
        if (req.getCustomerId() == null) {
            throw new BizException("CUSTOMER_NOT_FOUND", "关联客户不能为空");
        }
        CrmCustomerEntity customer = customerMapper.selectById(req.getCustomerId());
        if (customer == null || Integer.valueOf(1).equals(customer.getDeleted()) || !tenantId.equals(customer.getTenantId())) {
            throw new BizException("CUSTOMER_NOT_FOUND", "指定的客户档案不存在");
        }
        String customerName = customer.getName();

        CrmBusinessEntity entity = new CrmBusinessEntity();
        entity.setTenantId(tenantId);
        entity.setBusinessCode("BIZ-" + DateTimeFormatter.ofPattern("yyyyMMdd").format(LocalDateTime.now()) + "-" + UUID.randomUUID().toString().replace("-", ""));
        entity.setName(req.getName());
        entity.setCustomerId(req.getCustomerId());
        entity.setCustomerName(customerName);
        entity.setTotalPrice(req.getTotalPrice() != null ? req.getTotalPrice() : BigDecimal.ZERO);
        entity.setDealDate(req.getDealDate());
        entity.setStage(req.getStage() != null ? req.getStage() : "INITIAL");
        entity.setWinRate(req.getWinRate() != null ? req.getWinRate() : 20);
        entity.setLossReason(req.getLossReason());
        entity.setOwnerUserId(getCurrentUserId());
        entity.setDeptId(resolveCurrentDeptId());
        entity.setOwnerUserName(getCurrentUserName());
        entity.setRemark(req.getRemark());
        entity.setCreatedAt(LocalDateTime.now());
        entity.setCreatedBy(getCurrentUserId());
        entity.setUpdatedAt(LocalDateTime.now());
        entity.setUpdatedBy(getCurrentUserId());
        entity.setDeleted(0);

        businessMapper.insert(entity);

        return new CrmBusinessResponse(
                entity.getId(), entity.getBusinessCode(), entity.getName(), entity.getCustomerId(),
                entity.getCustomerName(), entity.getTotalPrice(), entity.getDealDate(), entity.getStage(),
                entity.getWinRate(), entity.getLossReason(), entity.getOwnerUserId(), entity.getOwnerUserName(),
                entity.getRemark(), entity.getCreatedAt()
        );
    }

    @Transactional
    public void updateBusinessStage(Long businessId, String stage, Integer winRate, String lossReason) {
        Long tenantId = getCurrentTenantId();
        CrmBusinessEntity business = businessMapper.selectById(businessId);
        if (business == null || business.getDeleted() == 1 || !tenantId.equals(business.getTenantId())) {
            throw new BizException("BUSINESS_NOT_FOUND", "指定的销售商机不存在");
        }

        var extension = privacyExtension();
        if (extension != null && extension.linkedOpportunityId(tenantId, businessId) != null) {
            throw new BizException("ESTATE_TRADE_REQUIRED", "请从关联购房需求办理认购或签约");
        }
        business.setStage(stage);
        if (winRate != null) {
            business.setWinRate(winRate);
        }
        if (lossReason != null) {
            business.setLossReason(lossReason);
        }
        business.setUpdatedAt(LocalDateTime.now());
        businessMapper.updateById(business);

        if ("WON".equalsIgnoreCase(stage)) {
            CrmCustomerEntity customer = customerMapper.selectById(business.getCustomerId());
            if (customer != null) {
                customer.setDealStatus(1);
                customer.setUpdatedAt(LocalDateTime.now());
                customerMapper.updateById(customer);
            }
        }

        addInternalFollowUp("BUSINESS", businessId, "商机推进至阶段: [" + stage + "], 预测赢率: " + business.getWinRate() + "%");
    }

    public void deleteBusiness(Long businessId) {
        Long tenantId = getCurrentTenantId();
        CrmBusinessEntity entity = businessMapper.selectById(businessId);
        if (entity == null || (entity.getDeleted() != null && entity.getDeleted() == 1) || !tenantId.equals(entity.getTenantId())) {
            throw new BizException("BUSINESS_NOT_FOUND", "指定的销售商机不存在或已被删除");
        }
        entity.setDeleted(1);
        entity.setDeletedAt(LocalDateTime.now());
        entity.setUpdatedAt(LocalDateTime.now());
        entity.setUpdatedBy(getCurrentUserId());
        businessMapper.updateById(entity);
    }

    // ==================== 5. 商务合同 (Contract) ====================
    public List<CrmContractResponse> listContracts(String status, String keyword) {
        return listContracts(status, keyword, 1, DEFAULT_LIST_LIMIT);
    }

    public List<CrmContractResponse> listContracts(String status, String keyword, Integer page, Integer size) {
        Long tenantId = getCurrentTenantId();
        LambdaQueryWrapper<CrmContractEntity> wrapper = new LambdaQueryWrapper<CrmContractEntity>()
                .eq(CrmContractEntity::getTenantId, tenantId)
                .eq(CrmContractEntity::getDeleted, 0)
                .orderByDesc(CrmContractEntity::getId);

        if (status != null && !status.isBlank()) {
            wrapper.eq(CrmContractEntity::getStatus, status);
        }
        if (keyword != null && !keyword.isBlank()) {
            wrapper.and(w -> w.like(CrmContractEntity::getName, keyword)
                    .or().like(CrmContractEntity::getContractNo, keyword)
                    .or().like(CrmContractEntity::getCustomerName, keyword));
        }
        wrapper.last(buildLimitClause(page, size));

        return contractMapper.selectList(wrapper).stream().map(c -> new CrmContractResponse(
                c.getId(), c.getContractNo(), c.getName(), c.getCustomerId(), c.getCustomerName(),
                c.getBusinessId(), c.getBusinessName(), c.getTotalPrice(), c.getStartTime(),
                c.getEndTime(), c.getSignerUserName(), c.getStatus(), c.getRemark(), c.getCreatedAt()
        )).collect(Collectors.toList());
    }

    public CrmContractResponse createContract(CrmContractSaveRequest req) {
        Long tenantId = getCurrentTenantId();
        if (req.getCustomerId() == null) {
            throw new BizException("CUSTOMER_NOT_FOUND", "关联合同客户不能为空");
        }
        CrmCustomerEntity customer = customerMapper.selectById(req.getCustomerId());
        if (customer == null || Integer.valueOf(1).equals(customer.getDeleted()) || !tenantId.equals(customer.getTenantId())) {
            throw new BizException("CUSTOMER_NOT_FOUND", "关联合同客户不存在");
        }
        String customerName = customer.getName();

        String businessName = "";
        if (req.getBusinessId() != null) {
            CrmBusinessEntity biz = businessMapper.selectById(req.getBusinessId());
            if (biz == null || Integer.valueOf(1).equals(biz.getDeleted()) || !tenantId.equals(biz.getTenantId())) {
                throw new BizException("BUSINESS_NOT_FOUND", "关联合同商机不存在");
            }
            businessName = biz.getName();
        }

        CrmContractEntity entity = new CrmContractEntity();
        entity.setTenantId(tenantId);
        entity.setContractNo("CT-" + DateTimeFormatter.ofPattern("yyyyMMdd").format(LocalDateTime.now()) + "-" + UUID.randomUUID().toString().replace("-", ""));
        entity.setName(req.getName());
        entity.setCustomerId(req.getCustomerId());
        entity.setCustomerName(customerName);
        entity.setBusinessId(req.getBusinessId());
        entity.setBusinessName(businessName);
        entity.setTotalPrice(req.getTotalPrice() != null ? req.getTotalPrice() : BigDecimal.ZERO);
        entity.setStartTime(req.getStartTime());
        entity.setEndTime(req.getEndTime());
        entity.setSignerUserName(req.getSignerUserName() != null ? req.getSignerUserName() : getCurrentUserName());
        entity.setStatus("APPROVING");
        entity.setDeptId(resolveCurrentDeptId());
        entity.setRemark(req.getRemark());
        entity.setCreatedAt(LocalDateTime.now());
        entity.setCreatedBy(getCurrentUserId());
        entity.setUpdatedAt(LocalDateTime.now());
        entity.setUpdatedBy(getCurrentUserId());
        entity.setDeleted(0);

        contractMapper.insert(entity);

        return new CrmContractResponse(
                entity.getId(), entity.getContractNo(), entity.getName(), entity.getCustomerId(),
                entity.getCustomerName(), entity.getBusinessId(), entity.getBusinessName(),
                entity.getTotalPrice(), entity.getStartTime(), entity.getEndTime(),
                entity.getSignerUserName(), entity.getStatus(), entity.getRemark(), entity.getCreatedAt()
        );
    }

    @Transactional
    public void approveContract(Long contractId, boolean approve) {
        Long tenantId = getCurrentTenantId();
        CrmContractEntity contract = contractMapper.selectById(contractId);
        if (contract == null || contract.getDeleted() == 1 || !tenantId.equals(contract.getTenantId())) {
            throw new BizException("CONTRACT_NOT_FOUND", "指定的商务合同不存在");
        }

        contract.setStatus(approve ? "APPROVED" : "REJECTED");
        contract.setUpdatedAt(LocalDateTime.now());
        contractMapper.updateById(contract);

        addInternalFollowUp("CONTRACT", contractId, "合同审批节点裁决: [" + (approve ? "审批通过并生效" : "驳回并终止") + "], 审批人: " + getCurrentUserName());
    }

    public void deleteContract(Long contractId) {
        Long tenantId = getCurrentTenantId();
        CrmContractEntity entity = contractMapper.selectById(contractId);
        if (entity == null || (entity.getDeleted() != null && entity.getDeleted() == 1) || !tenantId.equals(entity.getTenantId())) {
            throw new BizException("CONTRACT_NOT_FOUND", "指定的商务合同不存在或已被删除");
        }
        entity.setDeleted(1);
        entity.setDeletedAt(LocalDateTime.now());
        entity.setUpdatedAt(LocalDateTime.now());
        entity.setUpdatedBy(getCurrentUserId());
        contractMapper.updateById(entity);
    }

    // ==================== 6. 财务回款 (Receivable) ====================
    public List<CrmReceivableResponse> listReceivables(String status) {
        return listReceivables(status, 1, DEFAULT_LIST_LIMIT);
    }

    public List<CrmReceivableResponse> listReceivables(String status, Integer page, Integer size) {
        Long tenantId = getCurrentTenantId();
        LambdaQueryWrapper<CrmReceivableEntity> wrapper = new LambdaQueryWrapper<CrmReceivableEntity>()
                .eq(CrmReceivableEntity::getTenantId, tenantId)
                .eq(CrmReceivableEntity::getDeleted, 0)
                .orderByDesc(CrmReceivableEntity::getId);

        if (status != null && !status.isBlank()) {
            wrapper.eq(CrmReceivableEntity::getStatus, status);
        }
        wrapper.last(buildLimitClause(page, size));

        return receivableMapper.selectList(wrapper).stream().map(r -> new CrmReceivableResponse(
                r.getId(), r.getReceivableNo(), r.getContractId(), r.getContractName(),
                r.getCustomerId(), r.getCustomerName(), r.getPrice(), r.getReturnTime(),
                r.getPayType(), r.getStatus(), r.getRemark(), r.getCreatedAt()
        )).collect(Collectors.toList());
    }

    public CrmReceivableResponse createReceivable(CrmReceivableSaveRequest req) {
        Long tenantId = getCurrentTenantId();
        if (req.getContractId() == null) {
            throw new BizException("CONTRACT_NOT_FOUND", "关联合同不存在");
        }
        CrmContractEntity contract = contractMapper.selectById(req.getContractId());
        if (contract == null || Integer.valueOf(1).equals(contract.getDeleted()) || !tenantId.equals(contract.getTenantId())) {
            throw new BizException("CONTRACT_NOT_FOUND", "关联合同不存在");
        }

        CrmReceivableEntity entity = new CrmReceivableEntity();
        entity.setTenantId(tenantId);
        entity.setReceivableNo("REC-" + DateTimeFormatter.ofPattern("yyyyMMdd").format(LocalDateTime.now()) + "-" + UUID.randomUUID().toString().replace("-", ""));
        entity.setContractId(contract.getId());
        entity.setContractName(contract.getName());
        entity.setCustomerId(contract.getCustomerId());
        entity.setCustomerName(contract.getCustomerName());
        entity.setPrice(req.getPrice());
        entity.setReturnTime(req.getReturnTime());
        entity.setPayType(req.getPayType() != null ? req.getPayType() : "BANK_TRANSFER");
        entity.setStatus("PENDING");
        entity.setDeptId(resolveCurrentDeptId());
        entity.setRemark(req.getRemark());
        entity.setCreatedAt(LocalDateTime.now());
        entity.setCreatedBy(getCurrentUserId());
        entity.setUpdatedAt(LocalDateTime.now());
        entity.setUpdatedBy(getCurrentUserId());
        entity.setDeleted(0);

        receivableMapper.insert(entity);

        return new CrmReceivableResponse(
                entity.getId(), entity.getReceivableNo(), entity.getContractId(), entity.getContractName(),
                entity.getCustomerId(), entity.getCustomerName(), entity.getPrice(), entity.getReturnTime(),
                entity.getPayType(), entity.getStatus(), entity.getRemark(), entity.getCreatedAt()
        );
    }

    @Transactional
    public void approveReceivable(Long receivableId) {
        Long tenantId = getCurrentTenantId();
        CrmReceivableEntity entity = receivableMapper.selectById(receivableId);
        if (entity == null || Integer.valueOf(1).equals(entity.getDeleted()) || !tenantId.equals(entity.getTenantId())) {
            throw new BizException("RECEIVABLE_NOT_FOUND", "指定的回款单据不存在");
        }
        if ("APPROVED".equalsIgnoreCase(entity.getStatus())) {
            return;
        }
        if (!"PENDING".equalsIgnoreCase(entity.getStatus())) {
            throw new BizException("RECEIVABLE_STATUS_INVALID", "当前回款状态不允许核准: " + entity.getStatus());
        }

        LocalDateTime now = LocalDateTime.now();
        LambdaUpdateWrapper<CrmReceivableEntity> updateWrapper = new LambdaUpdateWrapper<CrmReceivableEntity>()
                .eq(CrmReceivableEntity::getId, receivableId)
                .eq(CrmReceivableEntity::getTenantId, tenantId)
                .eq(CrmReceivableEntity::getStatus, "PENDING")
                .eq(CrmReceivableEntity::getDeleted, 0)
                .set(CrmReceivableEntity::getStatus, "APPROVED")
                .set(CrmReceivableEntity::getUpdatedAt, now)
                .set(CrmReceivableEntity::getUpdatedBy, getCurrentUserId());
        int affected = receivableMapper.update(null, updateWrapper);
        if (affected == 0) {
            CrmReceivableEntity latest = receivableMapper.selectById(receivableId);
            if (latest != null && "APPROVED".equalsIgnoreCase(latest.getStatus())) {
                return;
            }
            throw new BizException("RECEIVABLE_STATUS_CONFLICT", "回款单状态已变更，请刷新后重试");
        }
    }

    public void deleteReceivable(Long receivableId) {
        Long tenantId = getCurrentTenantId();
        CrmReceivableEntity entity = receivableMapper.selectById(receivableId);
        if (entity == null || (entity.getDeleted() != null && entity.getDeleted() == 1) || !tenantId.equals(entity.getTenantId())) {
            throw new BizException("RECEIVABLE_NOT_FOUND", "指定的回款单据不存在或已被删除");
        }
        entity.setDeleted(1);
        entity.setDeletedAt(LocalDateTime.now());
        entity.setUpdatedAt(LocalDateTime.now());
        entity.setUpdatedBy(getCurrentUserId());
        receivableMapper.updateById(entity);
    }

    // ==================== 7. 全链路跟进记录 (Follow-Up Records) ====================
    public List<CrmFollowUpRecordResponse> listFollowUpRecords(String bizType, Long bizId) {
        return listFollowUpRecords(bizType, bizId, 1, DEFAULT_LIST_LIMIT);
    }

    public List<CrmFollowUpRecordResponse> listFollowUpRecords(String bizType, Long bizId, Integer page, Integer size) {
        Long tenantId = getCurrentTenantId();
        Long viewerUserId = getCurrentUserId();
        CustomerPrivacyExtension ext = privacyExtension();
        if (ext != null && bizType != null && bizId != null
                && ext.hidesFollowUpsForViewer(tenantId, bizType, bizId, viewerUserId)) {
            return List.of();
        }
        LambdaQueryWrapper<CrmFollowUpRecordEntity> wrapper = new LambdaQueryWrapper<CrmFollowUpRecordEntity>()
                .eq(CrmFollowUpRecordEntity::getTenantId, tenantId)
                .eq(CrmFollowUpRecordEntity::getDeleted, 0);
        java.util.Map<Long,String> businessNames = new java.util.HashMap<>();
        if ("CUSTOMER".equalsIgnoreCase(bizType) && bizId != null) {
            var customer = customerMapper.selectById(bizId);
            if (customer == null || !tenantId.equals(customer.getTenantId()) || Integer.valueOf(1).equals(customer.getDeleted())) return List.of();
            var visibleBusinesses = businessMapper.selectList(new LambdaQueryWrapper<CrmBusinessEntity>()
                    .eq(CrmBusinessEntity::getTenantId, tenantId).eq(CrmBusinessEntity::getCustomerId, bizId)
                    .eq(CrmBusinessEntity::getDeleted, 0)).stream()
                    .filter(b -> ext == null || !ext.hidesFollowUpsForViewer(tenantId, "BUSINESS", b.getId(), viewerUserId))
                    .peek(b -> businessNames.put(b.getId(), b.getName()))
                    .map(CrmBusinessEntity::getId).toList();
            wrapper.and(w -> {
                w.eq(CrmFollowUpRecordEntity::getBizType, "CUSTOMER").eq(CrmFollowUpRecordEntity::getBizId, bizId);
                if (!visibleBusinesses.isEmpty()) w.or(branch -> branch.eq(CrmFollowUpRecordEntity::getBizType, "BUSINESS")
                        .in(CrmFollowUpRecordEntity::getBizId, visibleBusinesses));
            });
        } else {
            wrapper.eq(bizType != null && !bizType.isBlank(), CrmFollowUpRecordEntity::getBizType, bizType)
                    .eq(bizId != null, CrmFollowUpRecordEntity::getBizId, bizId);
        }
        int limit = size == null || size < 1 ? DEFAULT_LIST_LIMIT : Math.min(size, MAX_LIST_LIMIT);
        long offset = (Math.max(1, page == null ? 1 : page) - 1L) * limit;
        boolean aggregate = ext != null && !businessNames.isEmpty() && ext.crmWorkspaceEnabled();
        wrapper.orderByDesc(CrmFollowUpRecordEntity::getCreatedAt, CrmFollowUpRecordEntity::getId)
                .last(aggregate ? "LIMIT " + (offset + limit) : "LIMIT " + offset + ", " + limit);
        var records = followUpRecordMapper.selectList(wrapper).stream()
                .filter(r -> ext == null || !ext.hidesFollowUpsForViewer(tenantId, r.getBizType(), r.getBizId(), viewerUserId))
                .map(r -> {
                    var row = new CrmFollowUpRecordResponse(r.getId(), r.getBizType(), r.getBizId(), r.getFollowType(),
                            r.getContent(), r.getNextContactTime(), r.getContactUserName(), r.getCreatedAt());
                    if ("BUSINESS".equals(r.getBizType())) row.setBusinessName(businessNames.get(r.getBizId()));
                    return row;
                }).collect(Collectors.toCollection(java.util.ArrayList::new));
        if (!aggregate) return records;
        for (var event : ext.customerActivities(tenantId, List.copyOf(businessNames.keySet()), offset + limit)) {
            var row = new CrmFollowUpRecordResponse(event.id(), "BUSINESS", event.businessId(), event.source(),
                    event.content(), null, event.actor(), event.occurredAt());
            row.setBusinessName(businessNames.get(event.businessId()));
            row.setEventSource(event.source());
            records.add(row);
        }
        return records.stream().sorted(java.util.Comparator
                .comparing(CrmFollowUpRecordResponse::getCreatedAt, java.util.Comparator.nullsLast(java.util.Comparator.reverseOrder()))
                .thenComparing(CrmFollowUpRecordResponse::getEventSource)
                .thenComparing(CrmFollowUpRecordResponse::getId, java.util.Comparator.reverseOrder()))
                .skip(offset).limit(limit).toList();
    }

    public CrmFollowUpRecordResponse addFollowUpRecord(CrmFollowUpRecordSaveRequest req) {
        Long tenantId = getCurrentTenantId();
        if ("CUSTOMER".equalsIgnoreCase(req.getBizType())) {
            CrmCustomerEntity customer = customerMapper.selectById(req.getBizId());
            if (customer == null || Integer.valueOf(1).equals(customer.getDeleted()) || !tenantId.equals(customer.getTenantId())) {
                throw new BizException("CUSTOMER_NOT_FOUND", "指定的客户档案不存在");
            }
        } else if ("BUSINESS".equalsIgnoreCase(req.getBizType())) {
            CrmBusinessEntity biz = businessMapper.selectById(req.getBizId());
            if (biz == null || Integer.valueOf(1).equals(biz.getDeleted()) || !tenantId.equals(biz.getTenantId())) {
                throw new BizException("BUSINESS_NOT_FOUND", "指定的销售商机不存在");
            }
        }
        CrmFollowUpRecordEntity entity = new CrmFollowUpRecordEntity();
        entity.setTenantId(tenantId);
        entity.setBizType(req.getBizType());
        entity.setBizId(req.getBizId());
        entity.setFollowType(req.getFollowType() != null ? req.getFollowType() : "CALL");
        entity.setContent(req.getContent());
        entity.setNextContactTime(req.getNextContactTime());
        entity.setContactUserName(getCurrentUserName());
        entity.setDeptId(resolveCurrentDeptId());
        entity.setCreatedAt(LocalDateTime.now());
        entity.setCreatedBy(getCurrentUserId());
        entity.setUpdatedAt(LocalDateTime.now());
        entity.setUpdatedBy(getCurrentUserId());
        entity.setDeleted(0);

        followUpRecordMapper.insert(entity);

        if ("CUSTOMER".equalsIgnoreCase(req.getBizType())) {
            CrmCustomerEntity customer = customerMapper.selectById(req.getBizId());
            if (customer != null && tenantId.equals(customer.getTenantId())) {
                customer.setLastContactTime(LocalDateTime.now());
                if (req.getNextContactTime() != null) {
                    customer.setNextContactTime(req.getNextContactTime());
                }
                customer.setUpdatedAt(LocalDateTime.now());
                customerMapper.updateById(customer);
            }
        }

        return new CrmFollowUpRecordResponse(
                entity.getId(), entity.getBizType(), entity.getBizId(), entity.getFollowType(),
                entity.getContent(), entity.getNextContactTime(), entity.getContactUserName(),
                entity.getCreatedAt()
        );
    }

    private void addInternalFollowUp(String bizType, Long bizId, String content) {
        CrmFollowUpRecordEntity entity = new CrmFollowUpRecordEntity();
        entity.setTenantId(getCurrentTenantId());
        entity.setBizType(bizType);
        entity.setBizId(bizId);
        entity.setFollowType("OTHER");
        entity.setContent(content);
        entity.setContactUserName(getCurrentUserName());
        entity.setDeptId(resolveCurrentDeptId());
        entity.setCreatedAt(LocalDateTime.now());
        entity.setCreatedBy(getCurrentUserId());
        entity.setUpdatedAt(LocalDateTime.now());
        entity.setUpdatedBy(getCurrentUserId());
        entity.setDeleted(0);
        followUpRecordMapper.insert(entity);
    }
}
