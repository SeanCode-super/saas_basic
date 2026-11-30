package com.saasbasics.platform.migration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.sql.Connection;
import java.sql.SQLException;
import java.util.UUID;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.testcontainers.containers.MySQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

@Testcontainers(disabledWithoutDocker=true)
class RealEstateV114RecoveryTest {
    private static final String TARGET="saas_basics", APP="estate_app_fixture";
    private static final String APPLICATION_PASSWORD=UUID.randomUUID().toString();
    @Container static final MySQLContainer<?> MYSQL=new MySQLContainer<>("mysql:9.7.2").withDatabaseName(TARGET)
            .withUsername("root").withPassword(UUID.randomUUID().toString())
            .withCommand("--log-bin=mysql-bin","--log-bin-trust-function-creators=OFF");

    private RealEstateV114Recovery.Database database(String name) {
        return new RealEstateV114Recovery.Database(MYSQL.getJdbcUrl().replace("/"+TARGET,"/"+name),MYSQL.getUsername(),MYSQL.getPassword());
    }
    private static void execute(Connection c,String sql) throws SQLException {try(var statement=c.createStatement()){statement.execute(sql);}}
    private static String value(Connection c,String sql) throws SQLException {
        try(var statement=c.createStatement();var rs=statement.executeQuery(sql)){assertThat(rs.next()).isTrue();return rs.getString(1);}
    }
    private static boolean hasFailure(Throwable error,int code) {
        for(Throwable current=error;current!=null;current=current.getCause()) if(current instanceof SQLException sql && sql.getErrorCode()==code) return true;
        return false;
    }
    private void snapshot(String name,Connection c) throws Exception {
        execute(c,"CREATE DATABASE "+name+" CHARACTER SET utf8mb4");
        var result=MYSQL.execInContainer("bash","-eo","pipefail","-c",
                "export MYSQL_PWD=\"$MYSQL_ROOT_PASSWORD\"; mysqldump --user=root --single-transaction --no-tablespaces --set-gtid-purged=OFF saas_basics | mysql --user=root "+name);
        assertThat(result.getExitCode()).as("isolated logical backup and restore to "+name).isZero();
    }
    @Test void replaysThe1419BreakpointWithoutChangingHistoricalGrantsOrCustomerFields() throws Exception {
        var target=database(TARGET); var before=database("v113_reference"); var failed=database("v114_snapshot");
        try(var dba=target.connect()) {
            assertThat(value(dba,"SELECT VERSION()")).startsWith("9.7.2");
            execute(dba,"CREATE USER '"+APP+"'@'%' IDENTIFIED BY '"+APPLICATION_PASSWORD+"'");
            execute(dba,"GRANT ALL PRIVILEGES ON saas_basics.* TO '"+APP+"'@'%'");
            var grants=RealEstateV114Recovery.grantsFingerprint(dba,APP,"%");
            var runtime=new RealEstateV114Recovery.Database(target.url(),APP,APPLICATION_PASSWORD);
            var through103=Flyway.configure().callbacks(new PaymentRemarkCompatibility(),new MenuPermissionHistoryCapture())
                    .dataSource(target.url(),target.user(),target.password()).locations("classpath:db/migration").target("103").load();
            through103.migrate();
            execute(dba,"INSERT INTO biz_re_opportunity(id,tenant_id,opportunity_code,title,crm_business_id,primary_customer_id,owner_user_id,dept_id) VALUES(8411401,84114,'restore-opportunity','临时恢复样本',8411401,8411401,84114,210)");
            execute(dba,"""
                    INSERT INTO biz_re_visit_appointment(tenant_id,chain_id,opportunity_id,owner_user_id,host_user_id,scheduled_start_at,scheduled_end_at,status,updated_at) VALUES
                    (84114,1,8411401,84114,84114,'2026-01-01','2026-01-02','CANCELLED','2026-01-03'),
                    (84114,2,8411499,84114,84114,'2026-01-01','2026-01-02','CANCELLED','2026-01-04')
                    """);
            execute(dba,"""
                    INSERT INTO biz_re_order(tenant_id,order_no,opportunity_id,project_id,unit_id,quote_id,owner_user_id,sale_mode,buyer_info_json,payment_method,agreed_total_price,order_status,signed_at,updated_at) VALUES
                    (84114,'S-114',8411401,1,1,1,84114,'SELF','[]','CASH',104,'CANCELLED','2026-01-01','2026-01-05'),
                    (84114,'U-114',8411401,1,2,2,84114,'SELF','[]','CASH',114,'CANCELLED',NULL,'2026-01-06')
                    """);
            snapshot("v113_reference",dba);
            Flyway.configure().callbacks(new PaymentRemarkCompatibility(),new MenuPermissionHistoryCapture())
                    .dataSource(runtime.url(),runtime.user(),runtime.password()).locations("classpath:db/migration").target("113").load().migrate();
            var appAttempt=Flyway.configure().callbacks(new PaymentRemarkCompatibility(),new MenuPermissionHistoryCapture())
                    .dataSource(runtime.url(),runtime.user(),runtime.password()).locations("classpath:db/migration").target("123").load();
            assertThatThrownBy(appAttempt::migrate).satisfies(f->assertThat(hasFailure(f,1419)).as("binary log rejects first trigger for a schema-only user").isTrue());
            assertThat(value(dba,"SELECT checksum FROM flyway_schema_history WHERE version='114' AND success=0")).isEqualTo("-895776660");
            assertThat(value(dba,"SELECT COUNT(*) FROM information_schema.triggers WHERE trigger_schema=DATABASE() AND event_object_table IN ('biz_re_visit_appointment','biz_re_order','biz_re_audit_log')")).isEqualTo("0");
            snapshot("v114_snapshot",dba);
            snapshot("resume_after_visit_ddl",dba);
            execute(dba,"SET GLOBAL read_only=ON");
            RealEstateV114Recovery.run("prepare-reference",target,before,failed,APP,"%",grants);
            RealEstateV114Recovery.run("check",target,before,failed,APP,"%",grants);
            execute(dba,"UPDATE biz_re_visit_appointment SET owner_dept_id=99,updated_at=updated_at WHERE chain_id=1");
            assertThatThrownBy(()->RealEstateV114Recovery.run("rewind",target,before,failed,APP,"%",grants)).hasMessageContaining("无法逐行重建");
            execute(dba,"UPDATE biz_re_visit_appointment SET owner_dept_id=210,updated_at=updated_at WHERE chain_id=1");
            execute(dba,"UPDATE biz_re_order SET agreed_total_price=105,updated_at=updated_at WHERE order_no='S-114'");
            assertThatThrownBy(()->RealEstateV114Recovery.run("rewind",target,before,failed,APP,"%",grants)).hasMessageContaining("原业务数据");
            execute(dba,"UPDATE biz_re_order SET agreed_total_price=104,updated_at=updated_at WHERE order_no='S-114'");
            execute(dba,"UPDATE flyway_schema_history SET checksum=701 WHERE version='114' AND success=0");
            assertThatThrownBy(()->RealEstateV114Recovery.run("rewind",target,before,failed,APP,"%",grants)).hasMessageContaining("校验值");
            execute(dba,"UPDATE flyway_schema_history SET checksum=-895776660 WHERE version='114' AND success=0");
            assertThatThrownBy(()->RealEstateV114Recovery.run("rewind",target,before,failed,APP,"%","0".repeat(64))).hasMessageContaining("授权");
            assertThat(value(dba,"SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND column_name='cancelled_at' AND table_name IN ('biz_re_visit_appointment','biz_re_order')")).isEqualTo("2");
            var interrupted=database("resume_after_visit_ddl");
            try(var partial=interrupted.connect()) {
                execute(partial,"ALTER TABLE biz_re_visit_appointment DROP INDEX ix_re_visit_period, DROP INDEX ix_re_visit_feedback_period, DROP COLUMN owner_dept_id, DROP COLUMN cancelled_at");
                RealEstateV114Recovery.run("rewind",interrupted,before,failed,APP,"%",grants);
                assertThat(value(partial,"SELECT COUNT(*) FROM flyway_schema_history WHERE version='114'")).isEqualTo("0");
                assertThat(value(partial,"SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='biz_re_order' AND column_name='cancelled_at'")).isEqualTo("0");
            }
            RealEstateV114Recovery.run("rewind",target,before,failed,APP,"%",grants);
            RealEstateV114Recovery.run("rewind",target,before,failed,APP,"%",grants);
            RealEstateV114Recovery.run("migrate",target,before,failed,APP,"%",grants);
            RealEstateV114Recovery.run("verify",target,before,failed,APP,"%",grants);
            assertThat(value(dba,"SELECT CONCAT(owner_dept_id,'/',DATE(cancelled_at)) FROM biz_re_visit_appointment WHERE chain_id=1")).isEqualTo("210/2026-01-03");
            assertThat(value(dba,"SELECT COUNT(*) FROM biz_re_visit_appointment WHERE chain_id=2 AND owner_dept_id IS NULL AND cancelled_at IS NULL")).isEqualTo("1");
            assertThat(value(dba,"SELECT CONCAT(DATE(cancelled_at),'/',agreed_total_price) FROM biz_re_order WHERE order_no='S-114'")).isEqualTo("2026-01-05/104.00");
            assertThat(value(dba,"SELECT COUNT(*) FROM biz_re_order WHERE order_no='U-114' AND cancelled_at IS NULL")).isEqualTo("1");
            assertThat(value(dba,"SELECT COUNT(*) FROM information_schema.triggers WHERE trigger_schema=DATABASE() AND event_object_table IN ('biz_re_visit_appointment','biz_re_order','biz_re_audit_log') AND definer=CURRENT_USER()")).isEqualTo("5");
            assertThat(RealEstateV114Recovery.grantsFingerprint(dba,APP,"%")).isEqualTo(grants);
            assertThat(value(dba,"SELECT @@GLOBAL.log_bin_trust_function_creators")).isEqualTo("0");
            execute(dba,"SET GLOBAL read_only=OFF");
            try(var app=runtime.connect()) {
                execute(app,"INSERT INTO biz_re_visit_appointment(tenant_id,chain_id,opportunity_id,owner_user_id,host_user_id,scheduled_start_at,scheduled_end_at) VALUES(84114,3,8411401,84114,84114,NOW(),NOW())");
                execute(app,"UPDATE biz_re_visit_appointment SET status='CANCELLED' WHERE tenant_id=84114 AND chain_id=3");
                assertThat(value(app,"SELECT COUNT(*) FROM biz_re_visit_appointment WHERE chain_id=3 AND owner_dept_id=210 AND cancelled_at IS NOT NULL")).isEqualTo("1");
                execute(app,"UPDATE biz_re_order SET order_status='SIGNED' WHERE order_no='U-114'");
                execute(app,"UPDATE biz_re_order SET order_status='CANCELLED' WHERE order_no='U-114'");
                assertThat(value(app,"SELECT COUNT(*) FROM biz_re_order WHERE order_no='U-114' AND cancelled_at IS NOT NULL")).isEqualTo("1");
                execute(app,"INSERT INTO biz_re_audit_log(tenant_id,actor_user_id,action_type,target_type,target_id) VALUES(84114,84114,'REHEARSAL','HOUSE','SAMPLE')");
                for(String sql:new String[]{"UPDATE biz_re_audit_log SET action_type='EDIT' WHERE tenant_id=84114","DELETE FROM biz_re_audit_log WHERE tenant_id=84114"})
                    assertThatThrownBy(()->execute(app,sql)).isInstanceOfSatisfying(SQLException.class,e->assertThat(e.getSQLState()).isEqualTo("45000"));
            }
        }
    }
}
