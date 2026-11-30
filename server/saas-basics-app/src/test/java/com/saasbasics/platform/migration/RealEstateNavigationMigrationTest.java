package com.saasbasics.platform.migration;

import static org.assertj.core.api.Assertions.assertThat;

import com.saasbasics.platform.modules.real_estate.service.RealEstateNavigation;
import com.saasbasics.platform.modules.iam.dto.AccessSubjectProfile;
import com.saasbasics.platform.modules.iam.mapper.MenuPermissionMapper;
import com.saasbasics.platform.modules.tenant.mapper.TenantAppMapper;
import com.saasbasics.platform.modules.tenant.service.ApplicationMenuProvisioner;
import java.sql.Connection;
import java.util.List;
import java.util.Objects;
import org.apache.ibatis.builder.xml.XMLMapperBuilder;
import org.apache.ibatis.datasource.unpooled.UnpooledDataSource;
import org.apache.ibatis.mapping.Environment;
import org.apache.ibatis.session.Configuration;
import org.apache.ibatis.session.SqlSessionFactoryBuilder;
import org.apache.ibatis.transaction.jdbc.JdbcTransactionFactory;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.testcontainers.containers.MySQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

@Testcontainers(disabledWithoutDocker = true)
class RealEstateNavigationMigrationTest {
    @Container static final MySQLContainer<?> MYSQL = new MySQLContainer<>("mysql:8.3.0")
            .withDatabaseName("saas_basics").withUsername("root").withPassword("root");

    private Flyway through(String revision) {
        return Flyway.configure().callbacks(new PaymentRemarkCompatibility(), new MenuPermissionHistoryCapture())
                .dataSource(MYSQL.getJdbcUrl(), MYSQL.getUsername(), MYSQL.getPassword())
                .locations("classpath:db/migration").target(revision).load();
    }

    @Test
    void legacyGrantsNewInstallAndReenabledInstallHaveTheSameNavigation() throws Exception {
        through("103").migrate();
        var db = new JdbcTemplate(new DriverManagerDataSource(MYSQL.getJdbcUrl(), MYSQL.getUsername(), MYSQL.getPassword()));
        db.update("""
                INSERT INTO plat_tenant(id,tenant_code,tenant_name,package_id)
                VALUES (8901,'nav_old','旧租户',4),(8902,'nav_off','停用租户',4),(8903,'nav_new','新租户',4)
                """);
        db.update("""
                INSERT INTO plat_tenant_app(tenant_id,app_code,app_name,status,installed_revision)
                VALUES (8901,'real_estate','房产','ENABLED',1),(8902,'real_estate','房产','DISABLED',1)
                """);
        db.update("INSERT INTO iam_role(id,tenant_id,role_code,role_name) VALUES (8981,8901,'existing','原有岗位')");
        db.update("""
                INSERT INTO iam_menu(id,tenant_id,menu_code,app_code,menu_name,permission_code)
                VALUES (8981,8901,'re_projects','real_estate','项目','biz_real_estate:query')
                """);
        db.update("""
                INSERT INTO iam_api_resource(id,tenant_id,resource_code,resource_name,http_method,url_pattern)
                VALUES (8981,8901,'biz_real_estate:query','读取','GET','/api/real-estate/**')
                """);
        db.update("INSERT INTO iam_role_menu(tenant_id,role_id,menu_id) VALUES (8901,8981,8981)");
        db.update("INSERT INTO iam_role_api(tenant_id,role_id,api_resource_id) VALUES (8901,8981,8981)");
        db.update("""
                INSERT INTO iam_menu_permission(tenant_id,menu_id,menu_code,subject_type,subject_value)
                VALUES(8901,8981,'re_projects','USER','120')
                """);
        assertThat(through("105").migrate().success).isTrue();
        assertThat(through("105").migrate().migrationsExecuted).isZero();
        assertThat(db.queryForObject("SELECT installed_revision FROM plat_tenant_app WHERE tenant_id=8901 AND app_code='real_estate'", Integer.class)).isEqualTo(2);
        assertThat(db.queryForObject("SELECT COUNT(*) FROM iam_menu WHERE tenant_id=8902 AND app_code='real_estate' AND status='ENABLED'", Integer.class)).isZero();
        assertThat(db.queryForObject("SELECT status FROM iam_menu WHERE tenant_id=8901 AND menu_code='re_projects'", String.class)).isEqualTo("DISABLED");
        assertThat(db.queryForObject("SELECT JSON_UNQUOTE(JSON_EXTRACT(meta_json,'$.standalone')) FROM iam_menu WHERE tenant_id=8901 AND menu_code='ext_real_estate'", String.class)).isEqualTo("true");
        assertThat(roleMenus(db,8901,"existing")).contains("re_projects_list").doesNotContain("re_projects_pricing","re_funds_receipts","re_projects_checks");
        assertThat(roleMenus(db,8901,"re_cashier")).contains("re_funds_receipts","re_funds_invoices").doesNotContain("re_commissions_payments","re_funds_reconciliation");
        assertThat(roleMenus(db,8901,"re_commission_finance")).contains("re_commissions_payments").doesNotContain("re_funds_receipts");
        assertThat(db.queryForObject("SELECT COUNT(*) FROM iam_menu_permission WHERE tenant_id=8901 AND menu_code='re_projects_list' AND subject_value='120'", Integer.class)).isEqualTo(1);
        assertThat(roleMenus(db,8901,"re_advisor")).doesNotContain("re_team_cooperation");
        assertThat(through("111").migrate().success).isTrue();
        assertThat(through("111").migrate().migrationsExecuted).isZero();
        assertThat(roleMenus(db,8901,"re_advisor")).contains("re_team_cooperation").doesNotContain("re_team_roster");
        long mapId = db.queryForObject("SELECT id FROM iam_menu WHERE tenant_id=8901 AND menu_code='re_projects_map'",Long.class);
        long listId = db.queryForObject("SELECT id FROM iam_menu WHERE tenant_id=8901 AND menu_code='re_projects_list'",Long.class);
        db.update("INSERT INTO iam_role(tenant_id,role_code,role_name) VALUES(8901,'map_reader','地图查阅')");
        long mapRole = db.queryForObject("SELECT id FROM iam_role WHERE tenant_id=8901 AND role_code='map_reader'",Long.class);
        db.update("INSERT INTO iam_role_menu(tenant_id,role_id,menu_id) VALUES(8901,?,?)", mapRole, mapId);
        db.update("""
                INSERT INTO iam_menu_permission(tenant_id,menu_id,menu_code,subject_type,subject_value,button_codes_json)
                VALUES(8901,?,'re_projects_map','USER','202',JSON_ARRAY('mark','biz_real_estate:query')),
                      (8901,?,'re_projects_map','USER','203',JSON_ARRAY('mark','biz_real_estate:query')),
                      (8901,?,'re_projects_list','USER','203',JSON_ARRAY('export','biz_real_estate:query'))
                """, mapId, mapId, listId);
        db.update("INSERT INTO iam_menu_permission(tenant_id,menu_id,menu_code,subject_type,subject_value,status) VALUES(8901,?,'re_projects_map','USER','204','DISABLED')",mapId);
        assertThat(db.queryForObject("SELECT COUNT(*) FROM iam_menu WHERE tenant_id=8902 AND menu_code IN ('re_projects_map','re_projects_list') AND status='DISABLED'",Integer.class)).isEqualTo(2);
        db.update("INSERT INTO iam_role(tenant_id,role_code,role_name) VALUES(8902,'off_map_reader','地图查阅')");
        db.update("""
                INSERT INTO iam_role_menu(tenant_id,role_id,menu_id)
                SELECT r.tenant_id,r.id,m.id FROM iam_role r JOIN iam_menu m ON m.tenant_id=r.tenant_id
                WHERE r.tenant_id=8902 AND r.role_code='off_map_reader' AND m.menu_code='re_projects_map'
                """);
        assertThat(through("124").migrate().success).isTrue();
        assertThat(through("124").migrate().migrationsExecuted).isZero();
        assertThat(navigation(db,8902)).isEmpty();
        assertThat(roleMenus(db,8901,"map_reader")).containsExactly("re_projects_list");
        assertThat(db.queryForObject("SELECT COUNT(*) FROM iam_role_api WHERE tenant_id=8901 AND role_id=? AND deleted=0",Integer.class,mapRole)).isZero();
        assertThat(db.queryForObject("SELECT COUNT(*) FROM iam_menu WHERE tenant_id=8901 AND id=? AND status='DISABLED' AND visible=0",Integer.class,mapId)).isOne();
        for (String subject : List.of("202","203")) {
            String actions = db.queryForObject("SELECT button_codes_json FROM iam_menu_permission WHERE tenant_id=8901 AND menu_id=? AND subject_value=? AND deleted=0",
                    String.class,listId,subject);
            assertThat(actions).contains("re_projects_map:mark","biz_real_estate:query").doesNotContain("re_projects_list:mark");
            if (subject.equals("203")) assertThat(actions).contains("export");
        }
        assertThat(db.queryForObject("SELECT COUNT(*) FROM iam_menu_permission WHERE tenant_id=8901 AND menu_id=? AND subject_value='204' AND deleted=0",Integer.class,listId)).isZero();
        var expected = navigation(db,8901);
        assertThat(expected).hasSize(73).noneMatch(route->route.contains("/projects/map:"));
        assertThat(db.queryForObject("SELECT COUNT(*) FROM iam_menu WHERE tenant_id=8901 AND menu_type='DIRECTORY' AND app_code='real_estate' AND parent_id>0",Integer.class)).isEqualTo(14);

        // Same mapper and installer used by TenantAppService on application activation.
        // The ordinary tenant bootstrap clones the platform workflow resources before app installation.
        db.update("""
                INSERT INTO iam_api_resource(tenant_id,resource_code,resource_name,http_method,url_pattern)
                SELECT t.id,a.resource_code,a.resource_name,a.http_method,a.url_pattern FROM plat_tenant t
                CROSS JOIN iam_api_resource a WHERE t.id IN (8901,8902,8903) AND a.tenant_id=1
                AND a.resource_code LIKE 'workflow:%' AND a.deleted=0
                """);
        assertThat(through("128").migrate().success).isTrue();
        assertThat(through("128").migrate().migrationsExecuted).isZero();
        assertWorkflowInbox(db,8901);
        try (Connection connection = MYSQL.createConnection("")) {
            var config = new Configuration(new Environment("test", new JdbcTransactionFactory(), new UnpooledDataSource()));
            var path = "mapper/TenantAppMapper.xml";
            try (var in = Objects.requireNonNull(TenantAppMapper.class.getClassLoader().getResourceAsStream(path))) {
                new XMLMapperBuilder(in,config,path,config.getSqlFragments()).parse();
            }
            try(var session = new SqlSessionFactoryBuilder().build(config).openSession(connection)) {
                var mapper=session.getMapper(TenantAppMapper.class);
                for (long tenantId : List.of(8902L,8903L)) {
                    for (var endpoint : RealEstateNavigation.ENDPOINTS)
                        mapper.enableEndpoint(tenantId,"biz_real_estate:"+endpoint.action(),endpoint);
                    ApplicationMenuProvisioner.enable(mapper,tenantId,tenantId==8902 ? "nav_off" : "nav_new",1,RealEstateNavigation.ROOT);
                }
                session.commit();
            }
        }
        assertThat(navigation(db,8902)).isEqualTo(expected);
        assertThat(roleMenus(db,8902,"off_map_reader")).containsExactly("re_projects_list");
        assertThat(navigation(db,8903)).isEqualTo(expected);
        assertThat(roleMenus(db,8902,"re_cashier")).isEqualTo(roleMenus(db,8903,"re_cashier"));
        assertWorkflowInbox(db,8903);
        assertOnlyOwnGrantIsRead(db);
    }

    private void assertWorkflowInbox(JdbcTemplate db, long tenantId) {
        var sql = """
                SELECT a.resource_code FROM iam_role r
                JOIN iam_role_api g ON g.tenant_id=r.tenant_id AND g.role_id=r.id AND g.deleted=0
                JOIN iam_api_resource a ON a.tenant_id=r.tenant_id AND a.id=g.api_resource_id AND a.deleted=0
                WHERE r.tenant_id=? AND r.role_code=? AND a.resource_code LIKE 'workflow:%'
                """;
        assertThat(db.queryForList(sql,String.class,tenantId,"re_store_manager"))
                .containsExactlyInAnyOrder("workflow:task:query","workflow:task:write");
        assertThat(db.queryForList(sql,String.class,tenantId,"re_advisor")).containsExactly("workflow:task:query");
    }

    private void assertOnlyOwnGrantIsRead(JdbcTemplate db) throws Exception {
        // Ten thousand direct grants to the same menu exercise the per-user lookup used on each navigation load.
        db.update("""
                INSERT INTO iam_menu_permission(tenant_id,menu_id,menu_code,subject_type,subject_value,button_codes_json)
                WITH RECURSIVE digits(n) AS (SELECT 0 UNION ALL SELECT n+1 FROM digits WHERE n<99)
                SELECT m.tenant_id,m.id,m.menu_code,'USER',CAST(90000+a.n*100+b.n AS CHAR),JSON_ARRAY('export')
                FROM iam_menu m CROSS JOIN digits a CROSS JOIN digits b
                WHERE m.tenant_id=8903 AND m.menu_code='re_projects_list'
                """);
        db.execute("ANALYZE TABLE iam_menu_permission");
        String mapping="mapper/MenuPermissionMapper.xml";
        try (Connection connection=MYSQL.createConnection(""); var in=Objects.requireNonNull(
                MenuPermissionMapper.class.getClassLoader().getResourceAsStream(mapping))) {
            var config=new Configuration(new Environment("grants",new JdbcTransactionFactory(),new UnpooledDataSource()));
            new XMLMapperBuilder(in,config,mapping,config.getSqlFragments()).parse();
            var subject=new AccessSubjectProfile(8903L,94717L,null,null,null,null,List.of());
            var keys=subject.menuGrantKeys();
            try(var session=new SqlSessionFactoryBuilder().build(config).openSession(connection)) {
                var result=session.getMapper(MenuPermissionMapper.class).selectActiveSubjectGrants(8903L,keys);
                assertThat(result).singleElement().satisfies(grant -> {
                    assertThat(grant.getSubjectValue()).isEqualTo("94717");
                    assertThat(grant.getMenuCode()).isEqualTo("re_projects_list");
                    assertThat(grant.getButtonCodesJson()).contains("export");
                });
                var statement=config.getMappedStatement(MenuPermissionMapper.class.getName()+".selectActiveSubjectGrants");
                var params=java.util.Map.of("tenantId",8903L,"keys",keys);
                var bound=statement.getBoundSql(params);
                try(var explain=connection.prepareStatement("EXPLAIN "+bound.getSql())) {
                    config.newParameterHandler(statement,params,bound).setParameters(explain);
                    try(var scan=explain.executeQuery()) {
                        assertThat(scan.next()).isTrue();
                        assertThat(scan.getString("key")).isEqualTo("idx_iam_menu_permission_subject");
                        int estimated=scan.getInt("rows");
                        assertThat(estimated).isLessThan(100);
                        System.getLogger(getClass().getName()).log(System.Logger.Level.INFO,
                                "10,000 personal grants: {0} returned, {1} estimated rows using {2}",result.size(),estimated,scan.getString("key"));
                    }
                }
            }
        }
    }

    private List<String> navigation(JdbcTemplate db, long id) {
        return db.queryForList("""
                SELECT CONCAT(d.menu_code,':',p.route_path,':',p.permission_code) FROM iam_menu p
                JOIN iam_menu d ON p.parent_id=d.id JOIN iam_menu r ON d.parent_id=r.id
                WHERE p.tenant_id=? AND r.menu_code='ext_real_estate' AND p.status='ENABLED'
                ORDER BY d.sort_no,p.sort_no
                """,String.class,id);
    }
    private List<String> roleMenus(JdbcTemplate db,long id,String role) {
        return db.queryForList("""
                SELECT m.menu_code FROM iam_role_menu g JOIN iam_role r ON r.id=g.role_id JOIN iam_menu m ON m.id=g.menu_id
                WHERE g.tenant_id=? AND r.role_code=? AND g.deleted=0 AND m.status='ENABLED' ORDER BY m.menu_code
                """,String.class,id,role);
    }
}
