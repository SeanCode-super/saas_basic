package com.saasbasics.platform.modules.real_estate.service;

import com.saasbasics.platform.common.tenant.TenantAccessContext;
import com.saasbasics.platform.common.tenant.TenantAccessContextHolder;
import com.saasbasics.platform.common.tenant.TenantAppAccess;
import com.saasbasics.platform.modules.real_estate.mapper.RePublicStudioMapper;
import com.saasbasics.platform.modules.real_estate.mapper.RePublicStudioMapper.Scope;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.PessimisticLockingFailureException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.StringJoiner;
import java.util.concurrent.ThreadLocalRandom;
import java.util.function.Function;

import static com.saasbasics.platform.modules.real_estate.service.RealEstateAcquisition.*;

@Service
@Transactional(isolation=org.springframework.transaction.annotation.Isolation.READ_COMMITTED)
public class RealEstatePublicStudio {
    @org.springframework.beans.factory.annotation.Autowired
    private com.saasbasics.platform.common.auth.WorkspacePublisherGuard publishers;

    public record Card(String token,String title,String published) {}
    public record Option(String key,String project,String district,String layout,String direction,
                         BigDecimal area,BigDecimal price,String verified) {}
    public record Page(String name,String intro,String store,List<Card> cards,String title,String body,
                       boolean changed,List<Option> rooms,boolean poll,Map<String,Integer> votes,String expires) {}
    public record Ballot(String key,String choice) {}
    public record Published(String token,Option room) {}
    private record Content(Scope scope,Page page,Map<String,Room> rooms,List<Published> selection) {}
    private final RePublicStudioMapper pages;
    private final RealEstateAcquisition studio;
    private final RealEstateStudioInbox inbox;
    private final TenantAppAccess access;
    private final TransactionTemplate inquiryTransaction;
    private static final Logger LOG=LoggerFactory.getLogger(RealEstatePublicStudio.class);
    private static final int MAX_INQUIRY_ATTEMPTS=3;
    private static final String UPDATED="房源信息有更新";
    private static final String CLOSED="该页面已暂停展示或已过期";

    public RealEstatePublicStudio(RePublicStudioMapper pages, RealEstateAcquisition studio, RealEstateStudioInbox inbox,
                                  TenantAppAccess access, PlatformTransactionManager transactions) {
        this.pages=pages;
        this.studio=studio;
        this.inbox=inbox;
        this.access=access;
        this.inquiryTransaction=new TransactionTemplate(transactions);
        this.inquiryTransaction.setIsolationLevel(TransactionTemplate.ISOLATION_READ_COMMITTED);
    }

    // Resolve only opaque public keys without tenant context. All subsequent reads and writes are scoped.
    private Scope resolve(String key) {
        check(key!=null && key.matches("[0-9a-f]{32}"),CLOSED);
        try (var ignored=TenantAccessContextHolder.openSystemBypass(
                TenantAccessContext.BypassOperation.PUBLIC_PORTAL_RESOLUTION,"re-studio-link")) {
            var rows=pages.resolve(key);
            check(rows.size()==1,CLOSED);
            return rows.getFirst();
        }
    }

    private <T> T withPage(String key,Function<Content,T> action) {
        Scope s=resolve(key);
        try (var ignored=TenantAccessContextHolder.openTenant(s.tenant(),"public_re_studio",0L)) {
            check(publishers.activePublisher(s.tenant(),s.advisor()),CLOSED);
            check(access.isInstalled(s.tenant(),RealEstateApplication.APP_CODE,1),CLOSED);
            // Match IAM's two grant sources and recheck role expiry on every guest request.
            var permissions=pages.advisorPermissions(s.tenant(),s.advisor());
            check(permissions.contains("*") || permissions.contains("*:*:*") ||
                    permissions.containsAll(List.of("biz_real_estate:query","biz_real_estate:create"))
                    && (permissions.contains("biz_real_estate:trade") || permissions.contains("biz_real_estate:share")),CLOSED);
            var profile=pages.lockActiveProfile(s.tenant(),s.advisor());
            check(profile!=null,CLOSED);
            if (s.work()==0) return action.apply(storefront(s,profile));
            var work=pages.lockPublication(s.tenant(),s.advisor(),s.work());
            check(work!=null,CLOSED);
            var snapshot=studio.readRooms(work.rooms());
            var live=studio.current(s.tenant(),snapshot,false);
            Map<String,Room> allowed=new LinkedHashMap<>();
            List<Option> rooms=new ArrayList<>();
            // A title describes the full publication, including rooms left out of a poll.
            boolean changed=changed(snapshot,live), poll=s.choices()!=null;
            for (int i=0;i<snapshot.size();i++) {
                String code="ABC".substring(i,i+1);
                if (poll && !s.choices().contains(code)) continue;
                var old=snapshot.get(i);
                var room=live.get(old.id());
                if (room==null || !Objects.equals(room.project(),old.project()) || !Objects.equals(room.label(),old.label())) continue;
                allowed.put(code,room);
                rooms.add(option(code,room));
            }
            Map<String,Integer> votes=new HashMap<>();
            String expiry="";
            if (poll) {
                expiry=pages.lockPollExpiry(s.tenant(),s.work(),key);
                check(expiry!=null,CLOSED);
                pages.votes(s.tenant(),key).forEach(v->votes.put(v.choice(),v.votes()));
            }
            var page=new Page(profile.name(),profile.intro(),poll?"":profile.token(),List.of(),
                    changed?UPDATED:work.title(),changed || poll?"":work.body(),
                    changed,rooms,poll,votes,expiry);
            return action.apply(new Content(s,page,allowed,List.of()));
        }
    }

    private static boolean changed(List<Room> snapshot,Map<Long,Room> live) {
        return snapshot.isEmpty() || snapshot.size()>3 || snapshot.stream().anyMatch(old->!old.matches(live.get(old.id())));
    }

    private static Option option(String code,Room room) {
        return new Option(code,room.project(),room.district(),room.layout(),room.direction(),room.area(),room.price(),room.verified());
    }

    private Content storefront(Scope s,Studio profile) {
        record Work(String token,String title,String published,List<Room> snapshot) {}
        var works=pages.lockSnapshots(s.tenant(),s.advisor()).stream()
                .sorted(Comparator.comparingLong(RePublicStudioMapper.Snapshot::id).reversed())
                .map(row->new Work(row.token(),row.title(),row.published(),studio.readRooms(row.rooms()))).toList();
        // Check up to 50 publications in one inventory read, sharing it between card and selection rendering.
        var ids=works.stream().flatMap(w->w.snapshot().stream()).map(Room::id).distinct().toList();
        var live=studio.currentPublished(s.tenant(),ids,false);
        List<Card> cards=new ArrayList<>();
        Map<Long,Published> choices=new LinkedHashMap<>();
        for (var w:works) {
            cards.add(new Card(w.token(),changed(w.snapshot(),live)?UPDATED:w.title(),w.published()));
            for (int i=0;i<w.snapshot().size() && i<3;i++) {
                var old=w.snapshot().get(i);
                var room=live.get(old.id());
                if (old.matches(room)) choices.putIfAbsent(old.id(),new Published(w.token(),option("ABC".substring(i,i+1),room)));
            }
        }
        var page=new Page(profile.name(),profile.intro(),profile.token(),List.copyOf(cards),
                "","",false,List.of(),false,Map.of(),"");
        return new Content(s,page,Map.of(),List.copyOf(choices.values()));
    }

    public List<Published> selection(String key) {
        return withPage(key,c->{
            check(c.scope().work()==0,CLOSED);
            return c.selection();
        });
    }

    public Page page(String key) { return withPage(key,Content::page); }

    static void validate(String choices,Set<String> allowed,int min) {
        check(choices!=null && choices.length()>=min && choices.matches("[ABC]{1,3}")
                && choices.chars().distinct().count()==choices.length()
                && allowed.containsAll(Arrays.asList(choices.split(""))),"房源已变动，请重新选择");
    }

    private void work(Content c) {
        check(c.scope().work()>0 && !c.page().poll(),CLOSED);
    }

    public boolean count(String key,String event) {
        return withPage(key,c->{
            work(c);
            check("open".equals(event) || "compare".equals(event) && c.rooms().size()>=2,"无法记录该操作");
            int compare="compare".equals(event)?1:0;
            pages.countEvent(c.scope().tenant(),c.scope().work(),1-compare,compare);
            return true;
        });
    }

    public String poll(String key,String choices) {
        return withPage(key,c->{
            work(c);
            validate(choices,c.rooms().keySet(),2);
            String poll=token();
            pages.createPoll(c.scope().tenant(),c.scope().work(),poll,choices);
            return poll;
        });
    }

    public boolean vote(String key,Ballot input) {
        return withPage(key,c->{
            check(c.page().poll() && input!=null && input.key()!=null && input.key().matches("[0-9a-f]{32}")
                    && c.rooms().containsKey(input.choice()),"请选择仍可查看的房源");
            pages.vote(c.scope().tenant(),key,input.key(),input.choice());
            return true;
        });
    }

    private static final class InquiryOutcome implements TransactionSynchronization {
        private boolean rolledBack;

        @Override public void afterCompletion(int status) {
            rolledBack=status==STATUS_ROLLED_BACK;
        }
    }

    // The phone gate and the request key may contend when two different phones replay the same key.
    // Retry only a transaction we own, after rollback, including token resolution and every grant check.
    @Transactional(propagation=Propagation.SUPPORTS)
    public boolean inquire(String key,RealEstateStudioInbox.Inquiry q) {
        return inquire(key,q,null);
    }

    @Transactional(propagation=Propagation.SUPPORTS)
    public boolean inquire(String key,RealEstateStudioInbox.Inquiry q,String device) {
        for (int attempt=1; ; attempt++) {
            var outcome=new InquiryOutcome();
            try {
                return inquiryTransaction.execute(status->{
                    if (status.isNewTransaction() && TransactionSynchronizationManager.isSynchronizationActive()) {
                        TransactionSynchronizationManager.registerSynchronization(outcome);
                    }
                    return submitInquiry(key,q,device);
                });
            } catch (PessimisticLockingFailureException conflict) {
                if (!outcome.rolledBack || attempt>=MAX_INQUIRY_ATTEMPTS) throw conflict;
                LOG.warn("顾问店铺留资事务发生锁冲突并已回滚，将执行第 {} 次尝试",attempt+1);
                try {
                    Thread.sleep(ThreadLocalRandom.current().nextLong(5, 20L*attempt));
                } catch (InterruptedException interrupted) {
                    Thread.currentThread().interrupt();
                    throw conflict;
                }
            }
        }
    }

    private boolean submitInquiry(String key,RealEstateStudioInbox.Inquiry q,String device) {
        return withPage(key,c->{
            work(c);
            check(q!=null,"请填写咨询信息");
            String digest=RealEstateShareFeedback.deviceKey(key+":"+q.requestKey(),device);
            if ("另找房源".equals(q.purpose())) {
                check("".equals(q.choices()) && !clean(q.question(),240,true).isBlank(),"请填写想找的房源条件");
                inbox.submit(c.scope().tenant(),c.scope().advisor(),c.scope().work(),q,"按客户填写的条件另找房源",digest);
                return true;
            }
            validate(q.choices(),c.rooms().keySet(),1);
            var selected=new StringJoiner("、");
            for (String code:q.choices().split("")) {
                var room=c.rooms().get(code);
                selected.add(code+" "+room.project()+" "+room.label());
            }
            inbox.submit(c.scope().tenant(),c.scope().advisor(),c.scope().work(),q,selected.toString(),digest);
            return true;
        });
    }

    public boolean cancel(String key,String requestKey) {
        return cancel(key,requestKey,null);
    }

    public boolean cancel(String key,String requestKey,String device) {
        // A withdrawn publication must not prevent a buyer from cancelling an outstanding request.
        check(key!=null && key.matches("[0-9a-f]{32}"),CLOSED);
        check(requestKey!=null && requestKey.matches("[0-9a-f]{32}"),"该申请已处理，无法再撤回");
        Scope s;
        try (var ignored=TenantAccessContextHolder.openSystemBypass(
                TenantAccessContext.BypassOperation.PUBLIC_PORTAL_RESOLUTION,"re-studio-cancel")) {
            s=pages.resolveCancellation(key);
            check(s!=null,CLOSED);
        }
        try (var ignored=TenantAccessContextHolder.openTenant(s.tenant(),"public_re_cancel",0L)) {
            inbox.cancel(s.tenant(),s.work(),requestKey,RealEstateShareFeedback.deviceKey(key+":"+requestKey,device));
            return true;
        }
    }
}
