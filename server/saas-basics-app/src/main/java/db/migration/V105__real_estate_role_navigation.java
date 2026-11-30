package db.migration;

import com.saasbasics.platform.modules.real_estate.service.RealEstateNavigation;
import com.saasbasics.platform.modules.tenant.mapper.TenantAppMapper;
import com.saasbasics.platform.modules.tenant.service.ApplicationMenuProvisioner;
import java.sql.Connection;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Properties;
import org.apache.ibatis.builder.xml.XMLMapperBuilder;
import org.apache.ibatis.datasource.unpooled.UnpooledDataSource;
import org.apache.ibatis.mapping.Environment;
import org.apache.ibatis.session.Configuration;
import org.apache.ibatis.session.SqlSessionFactoryBuilder;
import org.apache.ibatis.transaction.managed.ManagedTransactionFactory;
import org.flywaydb.core.api.migration.BaseJavaMigration;
import org.flywaydb.core.api.migration.Context;

/** Migrates installed tenants using the same installer and permission manifest as a new subscription. */
public class V105__real_estate_role_navigation extends BaseJavaMigration {
    private record Site(long id, String code, boolean enabled) {}
    private static final Map<String, List<String>> OLD_DOMAINS = Map.of(
            "re_workbench", List.of("work", "visits"), "re_opportunities", List.of("customers"),
            "re_projects", List.of("projects"), "re_match", List.of("matching"),
            "re_trade", List.of("onsite", "contracts"), "re_opening", List.of("onsite", "contracts"),
            "re_finance", List.of("funds", "commissions"), "re_after_sales", List.of("aftersales"),
            "re_group", List.of("team", "oa", "analytics", "settings", "aftersales"));

    @Override
    public Integer getChecksum() {
        // Future navigation revisions must keep this version's catalog available for replay.
        try (var data = Objects.requireNonNull(RealEstateNavigation.class.getResourceAsStream("/real-estate-navigation-v2.json"))) {
            var checksum = new java.util.zip.CRC32();
            checksum.update(data.readAllBytes());
            return (int) checksum.getValue();
        } catch (java.io.IOException error) {
            throw new IllegalStateException("Cannot checksum navigation catalog", error);
        }
    }

    @Override
    public void migrate(Context context) throws Exception {
        Connection connection = context.getConnection();
        var transaction = new ManagedTransactionFactory();
        var properties = new Properties();
        properties.setProperty("closeConnection", "false");
        transaction.setProperties(properties);
        var config = new Configuration(new Environment("flyway", transaction, new UnpooledDataSource()));
        String resource = "mapper/TenantAppMapper.xml";
        try (var xml = Objects.requireNonNull(TenantAppMapper.class.getClassLoader().getResourceAsStream(resource))) {
            new XMLMapperBuilder(xml, config, resource, config.getSqlFragments()).parse();
        }
        try (var session = new SqlSessionFactoryBuilder().build(config).openSession(connection)) {
            var mapper = session.getMapper(TenantAppMapper.class);
            for (var site : sites(connection)) {
                for (var action : RealEstateNavigation.V2_ENDPOINTS) {
                    mapper.enableEndpoint(site.id(), "biz_real_estate:" + action.action(), action);
                }
                ApplicationMenuProvisioner.enable(mapper, site.id(), site.code(), 0, RealEstateNavigation.V2_ROOT);
                for (var old : OLD_DOMAINS.entrySet()) {
                    var pages = RealEstateNavigation.V2_ROOT.items().stream()
                            .filter(p -> p.parentCode() != null && old.getValue().contains(p.parentCode().substring("re_dir_".length())))
                            .map(p -> p.code()).toList();
                    mapper.migrateLegacyRoleMenu(site.id(), old.getKey(), pages);
                    mapper.migrateLegacySubjectMenu(site.id(), old.getKey(), pages);
                }
                if (!site.enabled()) {
                    mapper.disableAppMenus(site.id(), "real_estate");
                    mapper.disableExtensionResources(site.id(), "biz_real_estate:");
                }
            }
        }
        try (var stmt = connection.createStatement()) {
            stmt.executeUpdate("UPDATE plat_tenant_app SET installed_revision=2 WHERE app_code='real_estate' AND installed_revision=1 AND deleted=0");
        }
    }

    private List<Site> sites(Connection connection) throws SQLException {
        var sites = new ArrayList<Site>();
        try (var stmt = connection.createStatement(); var rows = stmt.executeQuery("""
                SELECT t.id,t.tenant_code, (a.status='ENABLED' AND (a.expired_at IS NULL OR a.expired_at>CURRENT_TIMESTAMP))
                FROM plat_tenant_app a JOIN plat_tenant t ON t.id=a.tenant_id AND t.deleted=0
                WHERE a.app_code='real_estate' AND a.deleted=0 AND a.installed_revision>0 ORDER BY t.id
                """)) {
            while (rows.next()) sites.add(new Site(rows.getLong(1), rows.getString(2), rows.getBoolean(3)));
        }
        return sites;
    }
}
