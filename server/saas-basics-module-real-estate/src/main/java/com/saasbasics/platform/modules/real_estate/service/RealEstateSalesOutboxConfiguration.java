package com.saasbasics.platform.modules.real_estate.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.modules.real_estate.mapper.ReSalesOutboxMapper;
import com.saasbasics.platform.outbox.OutboxEventHandler;
import com.saasbasics.platform.outbox.OutboxEventPayload;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration(proxyBeanMethods=false)
public class RealEstateSalesOutboxConfiguration {
    @FunctionalInterface interface Consumer {void deliver(OutboxEventPayload event,long id) throws Exception;}
    private static OutboxEventHandler subscription(String type,Consumer consumer) {
        return new OutboxEventHandler() {
            public String supportedEventType() {return type;}
            public void handle(OutboxEventPayload event) throws Exception {
                if(event.tenantId()==null || event.tenantId()<=0)throw new IllegalArgumentException("缺少业务租户");
                consumer.deliver(event,Long.parseLong(event.aggregateId()));
            }
        };
    }
    @Bean OutboxEventHandler reOpportunityCreated(ReSalesOutboxMapper inbox) {
        return subscription("RE_OPPORTUNITY_CREATED",(event,id)->inbox.customer(event.tenantId(),id,null,1,"RE_OPPORTUNITY_CREATED","购房机会已建档","可以补充客户需求，查看推荐和待确认事项。"));
    }
    @Bean OutboxEventHandler rePoolClaimed(ReSalesOutboxMapper inbox,ObjectMapper json) {
        return subscription("RE_POOL_CLAIMED",(event,id)->{
            var payload=json.readTree(event.payloadJson());
            inbox.customer(event.tenantId(),id,payload.required("claimerUserId").asLong(),payload.path("revision").asInt(1),
                    "RE_POOL_CLAIMED","客户认领已生效","请核对现有跟进记录并联系客户。");
        });
    }
    @Bean OutboxEventHandler reAssignmentIssued(ReSalesOutboxMapper inbox,ObjectMapper json) {
        return subscription("RE_ASSIGNMENT_CREATED",(event,id)->inbox.assignment(event.tenantId(),id,json.readTree(event.payloadJson()).required("assignmentId").asLong()));
    }
    @Bean OutboxEventHandler reUnitAlert(ReSalesOutboxMapper inbox,ObjectMapper json) {
        return subscription("RE_UNIT_ALERT",(event,id)->{
            var revision=json.readTree(event.payloadJson()).get("revision");
            inbox.inventory(event.tenantId(),id,revision==null?null:revision.asInt());
        });
    }
}
