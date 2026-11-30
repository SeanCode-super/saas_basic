package com.saasbasics.platform.migration;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.Properties;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.zip.CRC32;
import org.flywaydb.core.Flyway;

/** Offline, DBA-invoked recovery for the failed first trigger in the published V114. */
public final class RealEstateV114Recovery {
    private static final String VISIT = "biz_re_visit_appointment", ORDER = "biz_re_order", OPP = "biz_re_opportunity";
    private static final String HISTORY = "flyway_schema_history";
    private static final String V114 = "V114__estate_reporting_review_and_policy.sql";
    private static final int CHECKSUM = -895776660;
    private static final Set<String> VISIT_COLUMNS = Set.of("owner_dept_id", "cancelled_at");
    private static final Set<String> VISIT_INDEXES = Set.of("ix_re_visit_period", "ix_re_visit_feedback_period");
    private static final List<String> AFFECTED = List.of(VISIT, ORDER, OPP);
    private static final Set<String> EXPECTED_TRIGGERS = Set.of(
            "re_visit_dept_on_create:"+VISIT+":BEFORE:INSERT", "re_visit_cancellation_time:"+VISIT+":BEFORE:UPDATE",
            "re_order_cancellation_time:"+ORDER+":BEFORE:UPDATE", "re_audit_block_update:biz_re_audit_log:BEFORE:UPDATE",
            "re_audit_block_delete:biz_re_audit_log:BEFORE:DELETE");

    private RealEstateV114Recovery() {}

    record Database(String url, String user, String password) {
        @Override public String toString() { return "Database[credentials redacted]"; }
        Connection connect() throws SQLException {
            var properties = new Properties();
            properties.setProperty("user",user);
            properties.setProperty("password",password);
            properties.setProperty("autoReconnect","false");
            Connection connection = DriverManager.getConnection(url,properties);
            try { execute(connection,"SET SESSION time_zone='+00:00', SESSION lock_wait_timeout=15"); }
            catch (SQLException error) { connection.close(); throw error; }
            return connection;
        }
        static Database fromEnvironment(String prefix) {
            String url=environment(prefix+"_URL");
            require(url.matches("jdbc:mysql://[^@?#/]+/[A-Za-z0-9_]+(?:\\?(?:sslMode=(?:VERIFY_IDENTITY|VERIFY_CA|REQUIRED)|allowPublicKeyRetrieval=true|sslMode=DISABLED)(?:&(?:sslMode=(?:VERIFY_IDENTITY|VERIFY_CA|REQUIRED|DISABLED)|allowPublicKeyRetrieval=true))*)?"),
                    prefix+"_URL 须明确指定数据库；凭据只能由单独的用户及密码变量提供");
            return new Database(url,environment(prefix+"_USER"),environment(prefix+"_PASSWORD"));
        }
    }

    record Fingerprint(long rows, String sha256) {}
    record Marker(long rank, boolean failed) {}
    record Shape(boolean visit, boolean order) {}
    record Column(String name,String type,String nullable,String defaultValue,String extra,String generation,String collation) {}
    record Index(String name,String sequence,String column,String direction,String unique,String length,String kind,String visible,String expression) {}

    public static void main(String[] args) {
        try {
            require(args.length==1 && List.of("grants","prepare-reference","check","rewind","migrate","verify").contains(args[0]),"用法：grants | prepare-reference | check | rewind | migrate | verify");
            var target=Database.fromEnvironment("RE_V114_TARGET");
            String user=environment("RE_V114_APP_USER"), host=environment("RE_V114_APP_HOST");
            if(args[0].equals("grants")) {
                try (var connection=target.connect()) { System.out.println(grantsFingerprint(connection,user,host)); }
                return;
            }
            var before=Database.fromEnvironment("RE_V114_BEFORE");
            var failed=Database.fromEnvironment("RE_V114_FAILED");
            run(args[0],target,before,failed,user,host,environment("RE_V114_GRANTS_SHA256"));
        } catch(Exception error) {
            // No SQL text, connection string, record content or password goes to the terminal.
            System.err.println(error instanceof IllegalStateException ? error.getMessage() : "恢复未执行完，请保留两份参照。错误类别："+error.getClass().getSimpleName()
                    +(error instanceof SQLException sql ? "，MySQL 错误码 "+sql.getErrorCode() : ""));
            System.exit(1);
        }
    }

    static void run(String mode, Database target, Database before, Database failed, String appUser, String appHost, String originalGrants) throws Exception {
        require(localChecksum("V113__real_estate_import_offline_and_replacement.sql")==-2007327186 && localChecksum(V114)==CHECKSUM
                && localChecksum("V123__real_estate_append_only_audit.sql")==-387040919,"程序包内 V113、V114 或 V123 与发布版本不一致");
        try (var dest=target.connect(); var clean=before.connect(); var snapshot=failed.connect()) {
            require(List.of(identity(dest),identity(clean),identity(snapshot)).stream().distinct().count()==3,"目标、V113 参照和故障参照必须是三个不同数据库");
            String lock="estate_v114_"+scalar(dest,"SELECT LEFT(SHA2(DATABASE(),256),48)");
            require("1".equals(scalar(dest,"SELECT GET_LOCK('"+lock+"',2)")),"另一场恢复正在运行");
            if (mode.equals("migrate") || mode.equals("rewind")) {
                require("1".equals(scalar(dest,"SELECT @@GLOBAL.read_only OR @@GLOBAL.offline_mode")),"目标需处于 DBA 维护窗口（read_only 或 offline_mode）");
            }
            require(originalGrants.matches("[a-f0-9]{64}") && originalGrants.equals(grantsFingerprint(dest,appUser,appHost)),"业务账号授权与留存的故障快照摘要不一致");
            require("1".equals(scalar(dest,"SELECT @@GLOBAL.log_bin=1 AND @@GLOBAL.log_bin_trust_function_creators=0")),"目标二进制日志或触发器信任开关不符合本次故障");
            if (mode.equals("verify") || mode.equals("migrate") && "123".equals(scalar(dest,"SELECT version FROM flyway_schema_history ORDER BY installed_rank DESC LIMIT 1"))) {
                flyway(target,"123").validate();
                verify(dest,clean,snapshot);
                return;
            }

            if(mode.equals("prepare-reference")) {
                require(history(snapshot).failed() && history(dest).failed(),"制备参照前须有准确的 V114 故障快照");
                var revisions=rows(clean,"SELECT version,success FROM flyway_schema_history ORDER BY installed_rank");
                require(!revisions.isEmpty() && revisions.getLast().equals(List.of("103","1")) &&
                        revisions.stream().allMatch(r->numericBefore114(r.get(0)) && Integer.parseInt(r.get(0))<=103 && "1".equals(r.get(1))),"只可将已恢复的 V103 参照推进至 V113");
                var sql="SELECT version,type,script,checksum,success FROM flyway_schema_history WHERE CAST(version AS UNSIGNED)<=103 ORDER BY installed_rank";
                require(rows(clean,sql).equals(rows(snapshot,sql)),"备份中 V103 及以前的版本序列或校验值不同");
                migrate(before,"113");
                require(!history(clean).failed(),"V113 参照制备失败");
                System.out.println("备份参照已从 V103 推至 V113");
                return;
            }

            require(!history(clean).failed(),"V113 参照带有失败迁移");
            Marker initial=history(snapshot);
            require(initial.failed(),"故障参照缺少指定失败标记");
            Shape original=shape(snapshot,clean);
            require(original.visit() && original.order(),"故障参照不符合前三列、两索引已落盘的初始断点");
            checkDerived(snapshot,original);
            compareBase(clean,snapshot);
            Marker current=history(dest);
            require(!current.failed() || current.rank()==initial.rank(),"目标失败记录的安装序号与故障参照不一致");
            compareHistory(dest,clean,snapshot,current.failed());
            Shape remaining=shape(dest,clean);
            require(!remaining.visit() || remaining.order(),"目标不是工具定义的恢复顺序");
            require(current.failed() || (!remaining.visit() && !remaining.order()),"无失败标记但尚有半迁移对象");
            compareBase(clean,dest);
            checkDerived(dest,remaining);
            System.out.println("V114 前后参照、原业务字段和剩余派生数据核对一致；带看残留="+remaining.visit()+"，订单残留="+remaining.order()+"，失败标记="+current.failed());
            if (mode.equals("check")) return;
            if (mode.equals("rewind")) {
                if (remaining.visit()) execute(dest,"ALTER TABLE "+VISIT+" DROP INDEX ix_re_visit_period, DROP INDEX ix_re_visit_feedback_period, DROP COLUMN owner_dept_id, DROP COLUMN cancelled_at");
                if (remaining.order()) execute(dest,"ALTER TABLE "+ORDER+" DROP COLUMN cancelled_at");
                require(shape(dest,clean).equals(new Shape(false,false)),"恢复后结构未回到 V113");
                compareBase(clean,dest);
                compareHistory(dest,clean,snapshot,current.failed());
                if (current.failed()) {
                    try (var deletion=dest.prepareStatement("DELETE FROM flyway_schema_history WHERE installed_rank=? AND version='114' AND script=? AND type='SQL' AND checksum=? AND success=0")) {
                        deletion.setLong(1,current.rank()); deletion.setString(2,V114); deletion.setInt(3,CHECKSUM);
                        require(deletion.executeUpdate()==1,"失败标记数量异常");
                    }
                }
                require(!history(dest).failed(),"目标未回到 V113");
                compareHistory(dest,clean,snapshot,false);
                System.out.println("V113 已可由 DBA 使用标准 Flyway 迁移");
            } else if (mode.equals("migrate")) {
                require(!current.failed(),"先执行 rewind，使 V113 处于可重跑状态");
                migrate(target,"123"); verify(dest,clean,snapshot);
            } else throw new IllegalStateException("未知恢复命令");
            require(originalGrants.equals(grantsFingerprint(dest,appUser,appHost)),"业务账号原授权发生变化");
        }
    }

    private static String environment(String name) {
        String value=System.getenv(name); require(value!=null && !value.isBlank(),"未提供 "+name); return value;
    }
    private static void migrate(Database database,String version) {
        var runner=flyway(database,version);
        runner.migrate(); runner.validate();
    }
    private static Flyway flyway(Database database,String version) {
        return Flyway.configure().dataSource(database.url(),database.user(),database.password())
                .callbacks(new PaymentRemarkCompatibility(),new MenuPermissionHistoryCapture())
                .locations("classpath:db/migration").target(version).validateOnMigrate(true).load();
    }
    private static int localChecksum(String script) throws IOException {
        var checksum=new CRC32();
        try(var stream=RealEstateV114Recovery.class.getResourceAsStream("/db/migration/"+script)) {
            require(stream!=null,"程序包缺少 "+script);
            try(var reader=new BufferedReader(new InputStreamReader(stream,StandardCharsets.UTF_8))) {
                String line; while((line=reader.readLine())!=null) checksum.update(line.getBytes(StandardCharsets.UTF_8));
            }
        }
        return (int)checksum.getValue();
    }
    private static String identity(Connection db) throws SQLException {
        return scalar(db,"SELECT CONCAT(@@server_uuid,'/',DATABASE())");
    }
    static String grantsFingerprint(Connection db,String user,String host) throws Exception {
        require(user.matches("[A-Za-z0-9_.-]+") && host.matches("[A-Za-z0-9.:%_-]+"),"授权账号名称或来源地址格式无效");
        String grants=rows(db,"SHOW GRANTS FOR '"+user+"'@'"+host+"'").stream().map(r->r.getFirst()).sorted().collect(Collectors.joining("\n"));
        return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(grants.getBytes(StandardCharsets.UTF_8)));
    }
    private static Marker history(Connection db) throws SQLException {
        var list=rows(db,"SELECT installed_rank,version,type,script,checksum,success FROM flyway_schema_history ORDER BY installed_rank");
        require(!list.isEmpty(),"缺少迁移历史");
        var last=list.getLast(); boolean failed="114".equals(last.get(1));
        if(failed) require(last.subList(2,6).equals(List.of("SQL",V114,Integer.toString(CHECKSUM),"0")),"V114 失败行的脚本、校验值或状态不符");
        var earlier=failed ? list.subList(0,list.size()-1) : list;
        require(!earlier.isEmpty() && earlier.stream().allMatch(r->"1".equals(r.get(5)) && numericBefore114(r.get(1))),"有额外失败行或更新的历史版本");
        var previous=earlier.getLast();
        require(previous.subList(1,6).equals(List.of("113","SQL","V113__real_estate_import_offline_and_replacement.sql","-2007327186","1")),"上一条不是已核对的 V113");
        return new Marker(Long.parseLong(last.getFirst()),failed);
    }
    private static boolean numericBefore114(String version) {
        return version!=null && version.matches("[0-9]{1,3}") && Integer.parseInt(version)<=113;
    }
    private static void compareHistory(Connection dest,Connection clean,Connection failed,boolean includesFailed) throws SQLException {
        var stable="SELECT version,type,script,checksum,success FROM flyway_schema_history WHERE version<>'114' ORDER BY installed_rank";
        require(rows(dest,stable).equals(rows(clean,stable)),"原迁移序列、脚本或校验值与 V113 参照不一致");
        String sql="SELECT * FROM flyway_schema_history"+(includesFailed?"":" WHERE version<>'114'")+" ORDER BY installed_rank";
        require(rows(dest,sql).equals(rows(failed,sql)),"已安装迁移历史与原故障快照有差异");
    }

    private static Shape shape(Connection db,Connection clean) throws SQLException {
        require(scalar(db,"""
                SELECT (SELECT COUNT(*) FROM information_schema.triggers WHERE trigger_schema=DATABASE() AND
                    (event_object_table IN ('biz_re_visit_appointment','biz_re_order','biz_re_audit_log') OR trigger_name IN ('re_visit_dept_on_create','re_visit_cancellation_time','re_order_cancellation_time','re_audit_block_update','re_audit_block_delete')))
                 +(SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name IN ('biz_re_policy_period_lock','biz_re_price_proposal','biz_re_visit_unit_decision'))
                 +(SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND
                     ((table_name='biz_re_group_policy' AND column_name IN ('effective_until','approval_status','reason','reviewed_by','reviewed_at')) OR
                      (table_name='biz_re_legal_entity_ledger' AND column_name='applied_policies_json') OR
                      (table_name='biz_re_project_filing' AND column_name IN ('protection_days','applied_policy_id'))))
                 +(SELECT COUNT(*) FROM information_schema.statistics WHERE table_schema=DATABASE() AND
                     ((table_name='biz_re_group_policy' AND index_name='ix_re_policy_effective') OR (table_name='biz_re_notification_route' AND index_name='ix_re_due_reminder')))
                """).equals("0"),"存在首个触发器之后的对象或自定义触发器，停止恢复");
        var visit=columns(db,VISIT); var order=columns(db,ORDER);
        var visitExtra=visit.stream().filter(c->VISIT_COLUMNS.contains(c.name())).toList();
        var orderExtra=order.stream().filter(c->c.name().equals("cancelled_at")).toList();
        var visitIx=indexes(db,VISIT);
        var extraIx=visitIx.stream().filter(i->VISIT_INDEXES.contains(i.name())).toList();
        require(visit.stream().filter(c->!VISIT_COLUMNS.contains(c.name())).toList().equals(columns(clean,VISIT)) &&
                order.stream().filter(c->!c.name().equals("cancelled_at")).toList().equals(columns(clean,ORDER)) &&
                visitIx.stream().filter(i->!VISIT_INDEXES.contains(i.name())).toList().equals(indexes(clean,VISIT)) && indexes(db,ORDER).equals(indexes(clean,ORDER)),"原表字段或索引定义与 V113 备份不同");
        var nullableDate=new Column("cancelled_at","datetime","YES",null,"","",null);
        boolean withVisit=!visitExtra.isEmpty() || !extraIx.isEmpty();
        if(withVisit) {
            require(visitExtra.equals(List.of(new Column("owner_dept_id","bigint","YES",null,"","",null),nullableDate)),"带看遗留字段结构不匹配");
            var expected=new ArrayList<Index>();
            for (var entry:List.of(Map.entry("ix_re_visit_feedback_period",List.of("tenant_id","actual_start_at","project_code")),
                    Map.entry("ix_re_visit_period",List.of("tenant_id","scheduled_start_at","chain_id")))) {
                int n=0; for (var col:entry.getValue()) expected.add(new Index(entry.getKey(),Integer.toString(++n),col,"A","1",null,"BTREE","YES",null));
            }
            require(extraIx.equals(expected),"带看遗留索引定义不匹配");
        }
        require(orderExtra.isEmpty() || orderExtra.equals(List.of(nullableDate)),"订单遗留字段结构不匹配");
        return new Shape(withVisit,!orderExtra.isEmpty());
    }

    private static List<Column> columns(Connection db,String table) throws SQLException {
        var sql="SELECT column_name,column_type,is_nullable,column_default,extra,generation_expression,collation_name FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='"+table+"' ORDER BY ordinal_position";
        var result=rows(db,sql).stream().map(r->new Column(r.get(0),r.get(1),r.get(2),r.get(3),r.get(4),r.get(5),r.get(6))).toList();
        require(!result.isEmpty(),"缺少原表 "+table); return result;
    }
    private static List<Index> indexes(Connection db,String table) throws SQLException {
        var sql="SELECT index_name,seq_in_index,column_name,collation,non_unique,sub_part,index_type,is_visible,expression FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='"+table+"' ORDER BY index_name,seq_in_index";
        return rows(db,sql).stream().map(r->new Index(r.get(0),r.get(1),r.get(2),r.get(3),r.get(4),r.get(5),r.get(6),r.get(7),r.get(8))).toList();
    }
    private static void checkDerived(Connection db,Shape shape) throws SQLException {
        if(shape.visit()) require("0".equals(scalar(db,"""
                SELECT COUNT(*) FROM biz_re_visit_appointment a LEFT JOIN biz_re_opportunity o ON o.id=a.opportunity_id AND o.tenant_id=a.tenant_id
                WHERE NOT (a.owner_dept_id <=> o.dept_id) OR NOT (a.cancelled_at <=> IF(o.id IS NOT NULL AND a.status='CANCELLED',a.updated_at,NULL))
                """)),"带看归属或取消时间无法逐行重建");
        if(shape.order()) require("0".equals(scalar(db,"""
                SELECT COUNT(*) FROM biz_re_order WHERE NOT (cancelled_at <=> IF(order_status='CANCELLED' AND signed_at IS NOT NULL,updated_at,NULL))
                """)),"订单取消时间无法逐行重建");
    }
    private static void compareBase(Connection clean,Connection db) throws Exception {
        for(String table:AFFECTED) {
            var fields=columns(clean,table);
            require(fingerprint(clean,table,fields).equals(fingerprint(db,table,fields)),"原业务数据与 V113 备份不同："+table);
        }
    }
    private static Fingerprint fingerprint(Connection db,String table,List<Column> fields) throws Exception {
        String values=fields.stream().map(Column::name).map(name->{require(name.matches("[A-Za-z0-9_]+"),"原字段名异常");return "HEX(CAST(`"+name+"` AS BINARY))";}).collect(Collectors.joining(","));
        var digest=MessageDigest.getInstance("SHA-256"); long count=0;
        try(var stmt=db.createStatement()) {
            stmt.setFetchSize(Integer.MIN_VALUE);
            try(var rs=stmt.executeQuery("SELECT SHA2(JSON_ARRAY("+values+"),256) FROM `"+table+"` ORDER BY id")) {
                while(rs.next()) {String hash=rs.getString(1);require(hash!=null && hash.length()==64,"数据行摘要生成失败");digest.update(hash.getBytes(StandardCharsets.US_ASCII));count++;}
            }
        }
        return new Fingerprint(count,HexFormat.of().formatHex(digest.digest()));
    }
    private static void verify(Connection db,Connection clean,Connection failed) throws Exception {
        require(!history(clean).failed() && history(failed).failed(),"收尾核验需要原始 V113 和 V114 故障备份");
        var applied=rows(db,"SELECT version,success,checksum FROM flyway_schema_history WHERE CAST(version AS UNSIGNED)>=114 ORDER BY installed_rank");
        require(applied.size()==10,"V114 至 V123 未完整迁移");
        for(int n=0;n<10;n++) require(applied.get(n).get(0).equals(Integer.toString(114+n)) && "1".equals(applied.get(n).get(1)),"V114 至 V123 含失败或异常顺序");
        require(applied.getFirst().get(2).equals(Integer.toString(CHECKSUM)) && applied.getLast().get(2).equals("-387040919"),"V114/V123 发布校验值不符");
        var old="SELECT * FROM flyway_schema_history WHERE CAST(version AS UNSIGNED)<114 ORDER BY installed_rank";
        require(rows(db,old).equals(rows(failed,old)),"历史 V113 及以前的安装凭据发生变化");
        var triggers=rows(db,"SELECT CONCAT(trigger_name,':',event_object_table,':',action_timing,':',event_manipulation) FROM information_schema.triggers WHERE trigger_schema=DATABASE() AND trigger_name IN ('re_visit_dept_on_create','re_visit_cancellation_time','re_order_cancellation_time','re_audit_block_update','re_audit_block_delete')");
        require(triggers.stream().map(List::getFirst).collect(Collectors.toSet()).equals(EXPECTED_TRIGGERS),"五个触发器的名称、用途或事件时机不符");
        for(String table:AFFECTED) {
            var fields=columns(clean,table).stream().filter(c->!table.equals(OPP) || !c.name().equals("updated_at")).toList();
            // V121 initializes origin_channel and can legitimately advance the opportunity's ON UPDATE timestamp.
            require(fingerprint(clean,table,fields).equals(fingerprint(db,table,fields)),"完成迁移后原业务字段发生变化："+table);
        }
        checkDerived(db,new Shape(true,true));
        System.out.println("已核验 V114–V123、五个触发器及 V113 以前安装历史；业务账号授权与故障快照一致");
    }
    private static List<List<String>> rows(Connection db,String sql) throws SQLException {
        var result=new ArrayList<List<String>>();
        try(var stmt=db.createStatement();var rs=stmt.executeQuery(sql)) {
            int count=rs.getMetaData().getColumnCount();
            while(rs.next()){var row=new ArrayList<String>();for(int i=1;i<=count;i++)row.add(rs.getString(i));result.add(row);}
        }
        return result;
    }
    private static String scalar(Connection db,String sql) throws SQLException {return rows(db,sql).getFirst().getFirst();}
    private static void execute(Connection db,String sql) throws SQLException {try(var stmt=db.createStatement()){stmt.execute(sql);}}
    private static void require(boolean ok,String message) {if(!ok) throw new IllegalStateException(message);}
}
