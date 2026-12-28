package com.saasbasics.platform.modules.real_estate.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.modules.real_estate.entity.*;
import com.saasbasics.platform.modules.real_estate.service.RealEstateSelection.*;
import java.math.BigDecimal;
import java.util.*;
import org.junit.jupiter.api.Test;
import static org.assertj.core.api.Assertions.assertThat;

class RealEstateSelectionTest {
    private final ObjectMapper json=new ObjectMapper();
    private final Map<Long,Integer> likes=new HashMap<>(),skips=new HashMap<>();

    private ReShareGrantEntity feedback(String scope,String rooms,String vote) throws Exception {
        var g=new ReShareGrantEntity();
        g.setShareToken("PUB-test");
        String data=json.writeValueAsString(Map.of("priority","通勤","reactions",Map.of("101",vote)));
        g.setMemberFeedbackJson(json.writeValueAsString(Map.of("device",Map.of("receivedAt","2026-12-01T12:00:00",
                "rooms",rooms,"payload",data,"scope",scope))));
        return g;
    }

    @Test void onlyAttributedVisibleVotesCanAffectMatching() throws Exception {
        String rooms="[{\"id\":8,\"unitLabel\":\"101\",\"projectName\":\"A\"}]";
        var family=RealEstateSelection.family(json,List.of(feedback("GROUP",rooms,"FAVORITE"),
                feedback("ADVISOR_ONLY",rooms,"EXCLUDE"), feedback("SELF_ONLY",rooms,"FAVORITE")),likes,skips);
        assertThat(family.members()).isEqualTo(2);
        assertThat(family.priorities()).containsExactly("通勤","通勤");
        assertThat(likes).containsExactlyEntriesOf(Map.of(8L,1));
        assertThat(skips).containsExactlyEntriesOf(Map.of(8L,1));
    }

    @Test void duplicateLabelsAndLegacyFeedbackNeverVoteForTheWrongRoom() throws Exception {
        String rooms="[{\"id\":8,\"unitLabel\":\"101\"},{\"id\":9,\"unitLabel\":\"101\"}]";
        var old=feedback("GROUP",rooms,"EXCLUDE");
        old.setShareToken("legacy");
        RealEstateSelection.family(json,List.of(old,feedback("GROUP",rooms,"EXCLUDE")),likes,skips);
        assertThat(skips).isEmpty();
    }

    @Test void activityRequiresConsentAdvisorScopeAndServerBoundUnit() throws Exception {
        for (String scope:List.of("ADVISOR_ONLY","GROUP","SELF_ONLY")) {
            for (boolean consent:List.of(true,false)) {
                var grant=new ReShareGrantEntity();
                grant.setShareToken("PUB-test");
                var counts=Map.of("opens",3,"seconds",50000,"calculations",2);
                var data=json.writeValueAsString(Map.of("shareActivity",consent,"interest",Map.of("8",counts,"91",counts)));
                var rooms=json.writeValueAsString(List.of(Map.of("id",8,"unitLabel","101","projectName","A")));
                grant.setMemberFeedbackJson(json.writeValueAsString(Map.of("device",Map.of(
                        "receivedAt","2026-12-01T12:00:00","rooms",rooms,"payload",data,"scope",scope))));
                var household=RealEstateSelection.family(json,List.of(grant),likes,skips);
                if (scope.equals("ADVISOR_ONLY") && consent) {
                    assertThat(household.signals()).hasSize(1);
                    var signal=household.signals().getFirst();
                    assertThat(signal.unitId()).isEqualTo(8L);
                    assertThat(signal.calculations()).isEqualTo(2);
                    assertThat(signal.opens()).isEqualTo(3);
                    assertThat(signal.seconds()).isEqualTo(3600);
                    assertThat(RealEstateShareFeedback.visible(json,grant,false,"another")).isEmpty();
                    assertThat(RealEstateShareFeedback.staffView(json,grant)).doesNotContain("calculations","shareActivity");
                    assertThat(RealEstateShareFeedback.visible(json,grant,false,"device").getFirst().get("payload")).contains("shareActivity");
                } else assertThat(household.signals()).isEmpty();
                assertThat(likes).isEmpty();
            }
        }
    }

    @Test void reverseRespectsBudgetUnitsFloorAndExplicitPass() {
        var p=new ReProjectEntity(); p.setCity("北京");p.setDistrict("朝阳");
        var u=new ReUnitEntity();u.setId(12L);u.setAreaSqm(new BigDecimal("90.00"));u.setFloorNo(6);
        u.setLayoutText("三室两厅");u.setOrientation("南北");u.setTotalPrice(new BigDecimal("5500000"));
        var n=new Needs("北京","朝阳",550,90,3,6,0,"南","",Map.of());
        var plan=new Plan(1,n,List.of(),Map.of());
        assertThat(RealEstateSelection.accepts(plan,u,p)).isTrue();
        assertThat(RealEstateSelection.accepts(new Plan(1,n,List.of(),Map.of(12L,new Note("PASS",""))),u,p)).isFalse();
        u.setTotalPrice(new BigDecimal("5500000.01"));
        assertThat(RealEstateSelection.accepts(plan,u,p)).isFalse();
        u.setTotalPrice(new BigDecimal("5490000"));u.setFloorNo(5);
        assertThat(RealEstateSelection.accepts(plan,u,p)).isFalse();
        u.setFloorNo(7);u.setLayoutText("2房");
        assertThat(RealEstateSelection.accepts(plan,u,p)).isFalse();
    }

    @Test void optionalAndUnconfirmedCriteriaNeverOverrideAHardConstraint() {
        var pref=new RePreferenceEntity();pref.setCategory("DISTRICT");pref.setContent("朝阳区");
        var p=new ReProjectEntity();p.setDistrict("丰台区");
        var u=new ReUnitEntity();
        pref.setRequirementLevel("PREFERRED");
        assertThat(RealEstateSelection.extraConstraint(List.of(pref),u,p)).isEmpty();
        pref.setRequirementLevel("HARD");
        assertThat(RealEstateSelection.extraConstraint(List.of(pref),u,p)).isNotEmpty();
        pref.setSourceKind("UNCONFIRMED");
        assertThat(RealEstateSelection.extraConstraint(List.of(pref),u,p)).isEmpty();
    }

    @Test void privateAddressesAreOutsideSavedPlanSchema() throws Exception {
        var n=new Needs("北京","",500,90,3,0,45,"","",Map.of("cost",3));
        var p=new Plan(2,n,List.of(12L),Map.of(12L,new Note("ASK","核实交付")));
        var raw=json.writeValueAsString(p);
        assertThat(raw).doesNotContain("address","destinations","transcript","phone","routes");
        assertThat(json.readValue(raw,Plan.class)).isEqualTo(p);
    }
}
