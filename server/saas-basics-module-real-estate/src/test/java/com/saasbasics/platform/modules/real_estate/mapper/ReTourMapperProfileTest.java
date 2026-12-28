package com.saasbasics.platform.modules.real_estate.mapper;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.UUID;
import org.apache.ibatis.builder.xml.XMLMapperBuilder;
import org.apache.ibatis.io.Resources;
import org.apache.ibatis.mapping.Environment;
import org.apache.ibatis.session.Configuration;
import org.apache.ibatis.session.SqlSessionFactoryBuilder;
import org.apache.ibatis.transaction.jdbc.JdbcTransactionFactory;
import org.h2.jdbcx.JdbcDataSource;
import org.junit.jupiter.api.Test;

class ReTourMapperProfileTest {
    @Test
    void projectRevisionAndPresentationUseTheSelectedTenant() throws Exception {
        var db = new JdbcDataSource();
        db.setURL("jdbc:h2:mem:" + UUID.randomUUID() + ";MODE=MySQL");
        var config = new Configuration(new Environment("tour-test", new JdbcTransactionFactory(), db));
        String path = "mapper/real_estate/ReTourMapper.xml";
        try (var xml = Resources.getResourceAsStream(path)) {
            new XMLMapperBuilder(xml, config, path, config.getSqlFragments()).parse();
        }
        try (var session = new SqlSessionFactoryBuilder().build(config).openSession(true);
             var stmt = session.getConnection().createStatement()) {
            stmt.execute("""
                    CREATE TABLE biz_re_tour_profile(tenant_id BIGINT, project_id BIGINT, revision INT,
                    profile_json VARCHAR(255), updated_by BIGINT, updated_at TIMESTAMP,
                    PRIMARY KEY(tenant_id, project_id))
                    """);
            stmt.execute("""
                    CREATE TABLE biz_re_tour_session(tenant_id BIGINT, project_id BIGINT, opportunity_id BIGINT,
                    advisor_id BIGINT, unit_id BIGINT, rival_id BIGINT, concern VARCHAR(200))
                    """);
            var mapper = session.getMapper(ReTourMapper.class);
            assertThat(mapper.create(1, 21, "{}", 5)).isOne();
            assertThat(mapper.profile(2, 21)).isNull();
            assertThat(mapper.create(2, 21, "{}", 9)).isOne();
            assertThat(mapper.update(1, 21, "{\"v\":2}", 5, 1)).isOne();
            assertThat(mapper.update(1, 21, "{}", 6, 1)).isZero();
            assertThat(mapper.profile(1, 21)).isEqualTo("{\"v\":2}");
            assertThat(mapper.profile(2, 21)).isEqualTo("{}");
            assertThat(mapper.present(2, 21, 12, 9, 7L, null, "采光")).isOne();
            try (var rs = stmt.executeQuery("SELECT * FROM biz_re_tour_session")) {
                assertThat(rs.next()).isTrue();
                assertThat(rs.getLong("tenant_id")).isEqualTo(2);
                assertThat(rs.getLong("advisor_id")).isEqualTo(9);
                assertThat(rs.getString("concern")).isEqualTo("采光");
                assertThat(rs.getObject("rival_id")).isNull();
                assertThat(rs.next()).isFalse();
            }
        }
    }
}
