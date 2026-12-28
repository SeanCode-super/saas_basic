package com.saasbasics.platform.modules.real_estate.service;

import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.modules.real_estate.dto.ReOpportunityCreateRequest;
import com.saasbasics.platform.modules.real_estate.mapper.ReFamilyMemberMapper;
import com.saasbasics.platform.modules.real_estate.mapper.RePublicStudioMapper;
import com.saasbasics.platform.modules.real_estate.mapper.ReStudioInboxMapper;
import com.saasbasics.platform.modules.real_estate.mapper.ReStudioInboxMapper.Contact;
import com.saasbasics.platform.modules.real_estate.mapper.ReStudioInboxMapper.Match;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Objects;
import java.util.Set;

import static com.saasbasics.platform.modules.real_estate.service.RealEstateAcquisition.*;

@Service
public class RealEstateStudioInbox {
    @org.springframework.beans.factory.annotation.Autowired
    private com.saasbasics.platform.common.auth.WorkspacePublisherGuard publishers;

    private static final String REPLAY_CONFLICT="原申请已经变更，请刷新后重新提交";
    static final String CONSENT="studio-contact-v1";
    public record Inquiry(String requestKey,String name,String mobile,String purpose,String slot,
                          String choices,BigDecimal budget,String question,boolean consent) {}
    public record Row(long id,String title,String channel,String purpose,String slot,String selection,
                      String requested,String state,Long opportunityId,String name,String question,BigDecimal budget,
                      String selectionRef,String selectionUntil,int selectionRevision) {}
    public record Receipt(String state,Long opportunityId) {}

    private final ReStudioInboxMapper requests;
    private final RePublicStudioMapper pages;
    private final RealEstateSecurityService security;
    private final RealEstateOpportunityService crm;
    private final ReFamilyMemberMapper members;
    private final RealEstateSalesAccess access;

    public RealEstateStudioInbox(ReStudioInboxMapper requests, RePublicStudioMapper pages, RealEstateSecurityService security,
                                 RealEstateOpportunityService crm, ReFamilyMemberMapper members, RealEstateSalesAccess access) {
        this.requests=requests;
        this.pages=pages;
        this.security=security;
        this.crm=crm;
        this.members=members;
        this.access=access;
    }

    static void validate(Inquiry q) {
        check(q!=null && q.consent(),"请确认同意就本次需求联系");
        check(q.mobile()!=null && q.mobile().matches("1[3-9][0-9]{9}"),"请填写本人手机号");
        check(q.requestKey()!=null && q.requestKey().matches("[a-f0-9]{32}"),"请刷新后重试");
        clean(q.name(),24,true);
        clean(q.question(),240,false);
        check(q.purpose()!=null && Set.of("帮我选房","预约看房","解答问题","另找房源").contains(q.purpose()),"请选择咨询目的");
        check(q.slot()!=null && Set.of("上午","下午","晚上").contains(q.slot()),"请选择方便联系的时间");
        check(q.budget()==null || q.budget().signum()>0 && q.budget().compareTo(new BigDecimal("9999999999"))<=0
                && q.budget().scale()<=2,"请核对预算上限");
    }

    // null = no prior contact. Incomplete or ambiguous matches never authorize an automatic merge.
    private Match match(long tenant,String phone) {
        var found=members.findByMobileHash(tenant,security.phoneLookupIndexes(tenant,phone));
        if (found.isEmpty()) return null;
        var m=found.getFirst();
        if (found.size()!=1 || m.getOpportunityId()==null || !Integer.valueOf(1).equals(m.getIsPrimaryContact()))
            return new Match(null,null);
        var active=requests.activeMatch(tenant,m.getFamilyId(),m.getOpportunityId());
        return active==null ? new Match(null,null) : active;
    }

    private boolean canReceive(long tenant,long advisor) {
        if (!publishers.activePublisher(tenant,advisor)) return false;
        if (requests.lockActiveRecipient(tenant,advisor)==null) return false;
        var grants=pages.advisorPermissions(tenant,advisor);
        return grants.contains("*") || grants.contains("*:*:*") ||
                grants.containsAll(List.of("biz_real_estate:query","biz_real_estate:create","biz_real_estate:followup"));
    }

    // Called only under the resolved public tenant and transaction. No customer identity in the response.
    void submit(long tenant,long advisor,long publication,Inquiry q,String selection,String receiptDigest) {
        validate(q);
        String hash=security.hashPhoneForTenant(tenant,q.mobile());
        requests.lockPhone(tenant,hash);
        var existing=requests.lockReplay(tenant,q.requestKey(),publication,hash,receiptDigest);
        if (existing!=null) {
            check(existing==1,REPLAY_CONFLICT);
            return;
        }
        var match=match(tenant,q.mobile());
        long owner=match!=null && match.owner()!=null ? match.owner() : advisor;
        if (match==null) {
            var recent=requests.lockFirstAdvisor(tenant,hash);
            if (recent!=null) owner=recent;
        }
        boolean blocked=match!=null && match.id()==null;
        // A stale assignment cannot authorize disclosure to either the former advisor or the publisher.
        // Preserve the original record and expose only a protected handoff notice on the new publication.
        ReStudioInboxMapper.Request request;
        if (!blocked && !canReceive(tenant,owner)) {
            request=new ReStudioInboxMapper.Request(tenant,advisor,publication,q.requestKey(),hash,
                    null,"","待交接","待核实","原接待人不可用，待授权交接",null,"",CONSENT,"PROTECTED",receiptDigest);
        } else {
            request=new ReStudioInboxMapper.Request(tenant,owner,publication,q.requestKey(),hash,
                    blocked?null:security.encryptSensitive(q.mobile()),blocked?"":q.name().strip(),
                    q.purpose(),q.slot(),clean(selection,400,true),blocked?null:q.budget(),
                    blocked?"":clean(q.question(),240,false),CONSENT,blocked?"PROTECTED":"PENDING",receiptDigest);
        }
        try {
            requests.submit(request);
        } catch (DuplicateKeyException conflict) {
            // Different phones have different locking rows but can still contend for the same request key.
            throw new BizException("RE_STUDIO_INVALID",REPLAY_CONFLICT);
        }
    }

    void cancel(long tenant,long publication,String key,String digest) {
        check(requests.cancel(tenant,publication,key,digest)==1,"该申请已处理，无法再撤回");
        requests.cancelSelection(tenant,publication,key);
    }

    public int pending() {
        var a=actor();
        return requests.pending(a.tenantId(),a.userId());
    }

    public List<Row> inbox() {
        var a=actor();
        boolean canSelect=RealEstateRoleAccess.has(a,"ai") && RealEstateRoleAccess.has(a,"followup")
                && RealEstateRoleAccess.has(a,"share","trade");
        return requests.inbox(a.tenantId(),a.userId(),canSelect);
    }

    static LocalDateTime nextSlot(String slot,LocalDateTime now) {
        int start=switch(slot) { case "上午" -> 9; case "下午" -> 14; default -> 18; };
        LocalDateTime begin=now.toLocalDate().atTime(start,0);
        if (now.isBefore(begin)) return begin;
        if (now.plusMinutes(15).isBefore(begin.plusHours(3))) return now.plusMinutes(15);
        return begin.plusDays(1);
    }

    private long create(long id,Contact q,String phone) {
        var req=new ReOpportunityCreateRequest(null,null,q.name(),null,phone,"PHONE",q.slot(),
                q.name()+" · "+q.purpose(),"SELF_DEVELOPED","顾问获客 · "+q.channel(),"STUDIO-"+q.publication()+"-"+id,
                "SUMMARY_ONLY",null,null,"CNY",null,q.budget(),null,null,null,null,null,null,null,null,null,
                q.selection()+"\n"+q.question(),q.slot()+"回复"+q.purpose()+"需求",nextSlot(q.slot(),LocalDateTime.now()),
                null,CONSENT,"ELECTRONIC",null,null,null);
        return crm.createOpportunity(req,"studio-"+id).id();
    }

    @Transactional(isolation=org.springframework.transaction.annotation.Isolation.READ_COMMITTED)
    public Receipt claim(long id) {
        var a=actor();
        RealEstateRoleAccess.require(a,"followup");
        long tenant=a.tenantId(), owner=a.userId();
        var hash=requests.requestHash(tenant,owner,id);
        check(hash!=null,"咨询不可用");
        requests.lockPhone(tenant,hash);
        check(canReceive(tenant,owner),"当前接待权限已失效，请刷新后重试");
        var q=requests.lockRequest(tenant,owner,id);
        check(q!=null && !"CANCELLED".equals(q.state()),"客户已撤回");
        if (!"PENDING".equals(q.state())) {
            if (q.opportunity()!=null) access.lock(a,q.opportunity(),true);
            return new Receipt(q.state(),q.opportunity());
        }
        String phone=security.decryptSensitive(q.cipher());
        check(phone!=null && phone.matches("1[3-9][0-9]{9}"),"联系方式不可用，请刷新后重试");
        var match=match(tenant,phone);
        Long opportunity=null;
        String state="PROTECTED";
        if (match==null) {
            opportunity=create(id,q,phone);
            state="CREATED";
        } else if (Objects.equals(owner,match.owner())) {
            try {
                access.lock(a,match.id(),true);
                opportunity=match.id();
                state="LINKED";
            } catch (BizException unavailable) {
                // Preserve DND, hold and terminal states. Do not grant new contact rights.
            }
        }
        check(requests.handle(tenant,owner,id,state,opportunity,match==null)==1,"咨询已处理，请刷新后重试");
        // Keep channel evidence and each question, but only the first pending request gets acquisition credit.
        requests.handleRelated(tenant,owner,q.hash(),opportunity==null?"PROTECTED":"LINKED",opportunity);
        return new Receipt(state,opportunity);
    }
}
