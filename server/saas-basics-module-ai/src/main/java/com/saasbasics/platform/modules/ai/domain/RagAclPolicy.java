package com.saasbasics.platform.modules.ai.domain;

import java.util.Arrays;
import java.util.Locale;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * Pure domain document-level ACL & security-clearance pre-filtering policy for Enterprise RAG.
 * Enforces visibility_scope (ALL / DEPT / ROLE / MANAGEMENT_ONLY) and security_level
 * (PUBLIC < INTERNAL < CONFIDENTIAL < RESTRICTED) BEFORE chunks leave persistence.
 */
public final class RagAclPolicy {

    public static final String SCOPE_ALL = "ALL";
    public static final String SCOPE_DEPT = "DEPT";
    public static final String SCOPE_ROLE = "ROLE";
    public static final String SCOPE_MANAGEMENT_ONLY = "MANAGEMENT_ONLY";

    public static final String LEVEL_PUBLIC = "PUBLIC";
    public static final String LEVEL_INTERNAL = "INTERNAL";
    public static final String LEVEL_CONFIDENTIAL = "CONFIDENTIAL";
    public static final String LEVEL_RESTRICTED = "RESTRICTED";

    public record AclSubject(
            Long tenantId,
            Long userId,
            String userType,
            Set<String> roleCodes,
            Set<Long> deptIds,
            boolean superAdmin,
            boolean managementPrivilege,
            int clearanceRank
    ) {
        public String describeFilter() {
            String levelName = securityLevelLabel(clearanceRank);
            if (superAdmin) {
                return "租户#" + tenantId + " · 全量授权 · 密级≤" + levelName;
            }
            if (managementPrivilege) {
                return "租户#" + tenantId + " · 管理层视图 · 密级≤" + levelName
                        + (deptIds.isEmpty() ? "" : " · 部门(" + deptIds.size() + ")");
            }
            return "租户#" + tenantId + " · 顾问/员工视图 · 密级≤" + levelName + " · 拦截管理密级文档";
        }
    }

    public record DocAclDescriptor(
            String visibilityScope,
            String securityLevel,
            String allowedDeptIds,
            String allowedRoleCodes
    ) {}

    private RagAclPolicy() {
    }

    public static AclSubject resolveSubject(
            Long tenantId,
            Long userId,
            String userType,
            Set<String> roleCodes,
            Set<String> permissionCodes,
            Set<Long> deptIds
    ) {
        Set<String> safeRoles = roleCodes == null ? Set.of()
                : roleCodes.stream().filter(s -> s != null && !s.isBlank())
                .map(s -> s.trim().toLowerCase(Locale.ROOT))
                .collect(Collectors.toSet());
        Set<String> safePerms = permissionCodes == null ? Set.of()
                : permissionCodes.stream().filter(s -> s != null && !s.isBlank())
                .map(s -> s.trim().toLowerCase(Locale.ROOT))
                .collect(Collectors.toSet());
        Set<Long> safeDepts = deptIds == null ? Set.of() : Set.copyOf(deptIds);

        String typeUpper = userType == null ? "" : userType.trim().toUpperCase(Locale.ROOT);
        boolean isSuper = "SUPER_ADMIN".equals(typeUpper)
                || "PLATFORM".equals(typeUpper)
                || safePerms.contains("*")
                || safeRoles.stream().anyMatch(r -> r.contains("super_admin") || r.equals("platform_admin"));

        boolean isMgmt = isSuper
                || "TENANT_ADMIN".equals(typeUpper)
                || safePerms.contains("biz_real_estate:analytics")
                || safePerms.contains("system:config:write")
                || safeRoles.stream().anyMatch(r -> r.contains("admin") || r.contains("director") || r.contains("manager"));

        int clearance = isSuper ? 3 : (isMgmt ? 2 : 1);
        return new AclSubject(tenantId, userId, typeUpper, safeRoles, safeDepts, isSuper, isMgmt, clearance);
    }

    public static boolean canRead(AclSubject subject, DocAclDescriptor doc) {
        if (subject == null || doc == null) {
            return false;
        }
        int requiredRank = securityLevelRank(doc.securityLevel());
        if (subject.clearanceRank() < requiredRank) {
            return false;
        }
        if (subject.superAdmin()) {
            return true;
        }

        String scope = normalizeScope(doc.visibilityScope());
        return switch (scope) {
            case SCOPE_ALL -> true;
            case SCOPE_MANAGEMENT_ONLY -> subject.managementPrivilege();
            case SCOPE_DEPT -> {
                Set<Long> allowed = parseLongSet(doc.allowedDeptIds());
                yield allowed.isEmpty() || subject.deptIds().stream().anyMatch(allowed::contains);
            }
            case SCOPE_ROLE -> {
                Set<String> allowed = parseLowerStringSet(doc.allowedRoleCodes());
                yield allowed.isEmpty() || subject.roleCodes().stream().anyMatch(allowed::contains);
            }
            default -> true;
        };
    }

    public static String normalizeScope(String raw) {
        if (raw == null || raw.isBlank()) return SCOPE_ALL;
        String u = raw.trim().toUpperCase(Locale.ROOT);
        return switch (u) {
            case SCOPE_ALL, SCOPE_DEPT, SCOPE_ROLE, SCOPE_MANAGEMENT_ONLY -> u;
            default -> SCOPE_ALL;
        };
    }

    public static String normalizeSecurityLevel(String raw) {
        if (raw == null || raw.isBlank()) return LEVEL_INTERNAL;
        String u = raw.trim().toUpperCase(Locale.ROOT);
        return switch (u) {
            case LEVEL_PUBLIC, LEVEL_INTERNAL, LEVEL_CONFIDENTIAL, LEVEL_RESTRICTED -> u;
            default -> LEVEL_INTERNAL;
        };
    }

    public static int securityLevelRank(String level) {
        return switch (normalizeSecurityLevel(level)) {
            case LEVEL_PUBLIC -> 0;
            case LEVEL_INTERNAL -> 1;
            case LEVEL_CONFIDENTIAL -> 2;
            case LEVEL_RESTRICTED -> 3;
            default -> 1;
        };
    }

    public static String securityLevelLabel(int rank) {
        return switch (rank) {
            case 0 -> "公开";
            case 1 -> "内部";
            case 2 -> "机密";
            default -> "绝密";
        };
    }

    private static Set<Long> parseLongSet(String csv) {
        if (csv == null || csv.isBlank()) return Set.of();
        return Arrays.stream(csv.split("[,;\\s]+"))
                .map(String::trim)
                .filter(s -> !s.isEmpty())
                .map(s -> {
                    try { return Long.parseLong(s); } catch (NumberFormatException ignored) { return null; }
                })
                .filter(java.util.Objects::nonNull)
                .collect(Collectors.toSet());
    }

    private static Set<String> parseLowerStringSet(String csv) {
        if (csv == null || csv.isBlank()) return Set.of();
        return Arrays.stream(csv.split("[,;\\s]+"))
                .map(String::trim)
                .filter(s -> !s.isEmpty())
                .map(s -> s.toLowerCase(Locale.ROOT))
                .collect(Collectors.toSet());
    }
}
