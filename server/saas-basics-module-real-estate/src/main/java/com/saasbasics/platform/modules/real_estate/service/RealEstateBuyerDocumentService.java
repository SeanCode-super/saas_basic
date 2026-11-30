package com.saasbasics.platform.modules.real_estate.service;

import com.saasbasics.platform.modules.real_estate.dto.BuyerDocumentAccess;
import com.saasbasics.platform.common.auth.*;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.common.file.PlatformFileStorageGateway;
import com.saasbasics.platform.modules.real_estate.dto.ReOperationsDtos.Member;
import com.saasbasics.platform.modules.real_estate.entity.ReOrderEntity;
import com.saasbasics.platform.modules.real_estate.mapper.*;
import com.saasbasics.platform.modules.real_estate.mapper.ReBuyerDocumentMapper.*;
import com.saasbasics.platform.security.vault.CredentialVaultService;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.time.LocalDateTime;
import java.util.*;
import javax.crypto.Cipher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.*;

@Service
public class RealEstateBuyerDocumentService {
    private static final String CATEGORY="RE_BUYER_DOCUMENT_PRIVATE";
    private static final Set<String> KINDS=Set.of("IDENTITY","AUTHORIZATION","QUALIFICATION","MORTGAGE");
    public static final int MAX_BYTES=8*1024*1024;
    public record Item(Long id,String buyerRef,String kind,String mediaType,int bytes,String status,LocalDateTime uploadedAt,List<String> purposes,List<Grant> grants){}
    public record BuyerReview(String buyerRef,String qualification,String mortgageReview,String missing){}
    public record Panel(boolean canManage,List<RealEstateBuyerRoster.Buyer> buyers,List<Item> items,List<BuyerReview> reviews){}
    public record Download(byte[] bytes,String mime,String extension){}
    private final ReOrderMapper orders;
    private final ReBuyerDocumentMapper documents;
    private final RealEstateBuyerRoster roster;
    private final RealEstateOperationsService operations;
    private final ReOperationsMapper staff;
    private final RealEstateSecurityService audit;
    private final PlatformFileStorageGateway files;
    private final CredentialVaultService vault;
    private final SecureRandom random=new SecureRandom();
    public RealEstateBuyerDocumentService(ReOrderMapper orders,ReBuyerDocumentMapper documents,RealEstateBuyerRoster roster,RealEstateOperationsService operations,
            ReOperationsMapper staff,RealEstateSecurityService audit,PlatformFileStorageGateway files,CredentialVaultService vault){
        this.orders=orders;this.documents=documents;this.roster=roster;this.operations=operations;this.staff=staff;this.audit=audit;this.files=files;this.vault=vault;
    }
    private BizException denied(){return new BizException("BUYER_DOCUMENT_FORBIDDEN","当前岗位或授权范围不能办理此材料");}
    private AuthPrincipal actor(){
        var a=AuthContext.get();if(a==null || a.tenantId()==null || !documents.staffActive(a.tenantId(),a.userId())) throw denied();return a;
    }
    private ReOrderEntity order(AuthPrincipal a,long id){
        if(orders.lockForSettlement(a.tenantId(),id)==null)throw denied();
        var o=orders.selectById(id);
        if(o==null || !Objects.equals(o.getTenantId(),a.tenantId()) || Integer.valueOf(1).equals(o.getDeleted())
                || !Set.of("SUBSCRIBED","SIGN_PENDING","SIGNED","SWAP_PENDING").contains(o.getOrderStatus()))throw denied();
        if(!Objects.equals(a.userId(),o.getOwnerUserId())) {
            var scope=operations.scope(a);
            if(!scope.all() && (o.getOwnerDeptId()==null || !scope.departments().contains(o.getOwnerDeptId())))throw denied();
        }
        return o;
    }
    private boolean manager(AuthPrincipal a,ReOrderEntity o){return Objects.equals(a.userId(),o.getOwnerUserId()) && RealEstateRoleAccess.has(a,"trade");}
    private ReOrderEntity managed(AuthPrincipal a,long id){var o=order(a,id);if(!manager(a,o))throw denied();return o;}
    private static boolean role(AuthPrincipal a,String purpose){
        return switch(Objects.toString(purpose,"")) {
            case "TRADE" -> RealEstateRoleAccess.has(a,"trade");
            case "MORTGAGE" -> RealEstateRoleAccess.has(a,"cashier","cash_review");
            case "SERVICE" -> RealEstateRoleAccess.has(a,"service");
            default -> false;
        };
    }
    private void upgradeRoster(ReOrderEntity o){
        String upgraded=roster.sealLegacy(o.getOrderNo(),o.getBuyerInfoJson());
        if(!Objects.equals(upgraded,o.getBuyerInfoJson())){documents.updateLegacyBuyers(o.getTenantId(),o.getId(),upgraded);o.setBuyerInfoJson(upgraded);}
    }
    private void requireBuyer(ReOrderEntity o,String ref){
        if(roster.buyers(o.getOrderNo(),o.getBuyerInfoJson()).stream().noneMatch(b->b.ref().equals(ref)))throw new BizException("BUYER_CHANGED","该主体已不在当前合同中，请核对更名或加减名记录");
    }
    private Document doc(ReOrderEntity o,long id){
        return documents.documents(o.getTenantId(),o.getId()).stream().filter(d->d.id()==id).findFirst().orElseThrow(this::denied);
    }
    private List<String> purposes(AuthPrincipal a,ReOrderEntity o,Document d,List<Grant> grants){
        if(!"ACTIVE".equals(d.status()))return List.of();
        var set=new LinkedHashSet<String>();
        if(manager(a,o))set.add("TRADE");
        for(var g:grants)if(a.userId().equals(g.userId()) && role(a,g.purpose()))set.add(g.purpose());
        return List.copyOf(set);
    }
    @Transactional
    public void protectHistoricalContract(long tenant,long id) {
        if(orders.lockForSettlement(tenant,id)==null)return;
        var o=orders.selectById(id);if(o==null || !Objects.equals(o.getTenantId(),tenant))return;
        String current=roster.sealLegacy(o.getOrderNo(),o.getBuyerInfoJson());
        String review=roster.ensureReviewProtection(o.getComplianceMaterialsJson());
        if(!Objects.equals(current,o.getBuyerInfoJson()) || !Objects.equals(review,o.getComplianceMaterialsJson()))documents.updateLegacyDetails(tenant,id,current,review);
        for(var entry:documents.oldAmendments(tenant,id)){
            var proposal=roster.upgradeAmendment(o.getOrderNo(),entry.proposal());var previous=roster.upgradeAmendment(o.getOrderNo(),entry.previous());
            if(!Objects.equals(proposal,entry.proposal()) || !Objects.equals(previous,entry.previous()))documents.replaceAmendment(tenant,entry.id(),proposal,previous);
        }
    }

    @Transactional
    public Panel panel(long id){
        var a=actor();var o=order(a,id);boolean manage=manager(a,o);
        if(!manage && !RealEstateRoleAccess.has(a,"trade","cashier","cash_review","service"))throw denied();
        if(manage)upgradeRoster(o);
        var buyers=roster.buyers(o.getOrderNo(),o.getBuyerInfoJson());
        var refs=buyers.stream().map(RealEstateBuyerRoster.Buyer::ref).collect(java.util.stream.Collectors.toSet());
        var visible=new ArrayList<Item>();
        for(var d:documents.documents(a.tenantId(),id)){
            var grants=documents.grants(a.tenantId(),d.id());
            var available=refs.contains(d.buyerRef())?purposes(a,o,d,grants):List.<String>of();
            if(manage || !available.isEmpty())visible.add(new Item(d.id(),d.buyerRef(),d.documentKind(),d.mediaType(),d.fileBytes(),
                    refs.contains(d.buyerRef())?d.status():"BUYER_REMOVED",d.createdAt(),available,manage?grants:List.of()));
        }
        if(!manage)buyers=buyers.stream().filter(b->visible.stream().anyMatch(d->d.buyerRef().equals(b.ref()))).toList();
        var current=buyers.stream().map(RealEstateBuyerRoster.Buyer::ref).collect(java.util.stream.Collectors.toSet());
        var reviews=documents.reviews(a.tenantId(),id).stream().filter(r->current.contains(r.buyerRef()) && (manage ||
                visible.stream().anyMatch(d->d.buyerRef().equals(r.buyerRef()) && d.purposes().contains("MORTGAGE"))))
                .map(r->new BuyerReview(r.buyerRef(),r.qualification(),r.mortgageReview(),r.missingCipher()==null?"":vault.decrypt(r.missingCipher()))).toList();
        return new Panel(manage,buyers,visible,reviews);
    }
    @Transactional
    public void review(long id,BuyerReview r) {
        var a=actor();var o=order(a,id);requireBuyer(o,r.buyerRef());
        if(!manager(a,o)) {
            if(!role(a,"MORTGAGE") || documents.documents(a.tenantId(),id).stream().noneMatch(d->d.buyerRef().equals(r.buyerRef())
                    && purposes(a,o,d,documents.grants(a.tenantId(),d.id())).contains("MORTGAGE")))throw denied();
        }
        if(!Set.of("PENDING","PASSED","MISSING","REJECTED").contains(Objects.toString(r.qualification(),""))
                || !Set.of("NOT_APPLICABLE","PENDING","PASSED","MISSING","REJECTED").contains(Objects.toString(r.mortgageReview(),""))
                || r.missing()!=null && r.missing().length()>500)throw new BizException("BUYER_REVIEW","请核对购房资格、按揭预审与材料缺项");
        String missing=Objects.toString(r.missing(),"").trim();
        if((r.qualification().equals("MISSING") || r.mortgageReview().equals("MISSING")) && missing.isEmpty())throw new BizException("BUYER_REVIEW","请填写还需客户补交的材料");
        documents.saveReview(a.tenantId(),id,a.userId(),new Review(r.buyerRef(),r.qualification(),r.mortgageReview(),missing.isEmpty()?null:roster.seal(missing)));
        audit.recordAudit(a.tenantId(),a,"BUYER_REVIEW_UPDATE","RE_ORDER",String.valueOf(id),"{\"buyerRef\":\""+r.buyerRef()+"\"}");
    }
    @Transactional
    public List<Member> staff(long id,String keyword){
        var a=actor();var o=managed(a,id);
        return staff.members(a.tenantId(),a.userId(),o.getOwnerDeptId(),false,keyword,null).stream().filter(m->!m.id().equals(a.userId())).toList();
    }
    public List<BuyerDocumentAccess> inbox(){
        var a=actor();var uses=List.of("TRADE","MORTGAGE","SERVICE").stream().filter(use->role(a,use)).toList();
        return uses.isEmpty()?List.of():documents.inbox(a.tenantId(),a.userId(),uses,operations.scope(a));
    }
    private void log(AuthPrincipal a,long doc,String event,String purpose){
        audit.recordAudit(a.tenantId(),a,event,"BUYER_DOCUMENT",String.valueOf(doc),"{\"purpose\":\""+purpose+"\"}");
    }
    private static String type(byte[] b) {
        if(b==null || b.length<8 || b.length>MAX_BYTES)throw new BizException("BUYER_FILE_SIZE","请选择 8 MB 以内的 PDF、JPG 或 PNG 材料");
        if(b[0]==(byte)0xff && b[1]==(byte)0xd8 && b[2]==(byte)0xff) return "image/jpeg";
        if(Arrays.equals(Arrays.copyOf(b,8),new byte[]{(byte)137,80,78,71,13,10,26,10}))return "image/png";
        if(new String(b,0,5,StandardCharsets.US_ASCII).equals("%PDF-"))return "application/pdf";
        throw new BizException("BUYER_FILE_TYPE","请选择 PDF、JPG 或 PNG 材料");
    }
    private String associated(long tenant,long order,String buyer,String key){return "re-buyer/"+tenant+"/"+order+"/"+buyer+"/"+key;}
    @Transactional
    public long upload(long id,String buyer,String kind,String basis,String request,byte[] bytes){
        var a=actor();var o=managed(a,id);upgradeRoster(o);requireBuyer(o,buyer);
        if(kind==null || !KINDS.contains(kind) || basis==null || basis.isBlank() || basis.length()>256 || request==null || !request.matches("[A-Za-z0-9_-]{8,64}"))
            throw new BizException("BUYER_DOCUMENT_DATA","请选择材料类型并填写客户授权凭据");
        String mime=type(bytes),digest=RealEstateRecordingMedia.digest(bytes);
        var previous=documents.documents(a.tenantId(),id).stream().filter(d->request.equals(d.requestId())).findFirst();
        if(previous.isPresent()){
            var d=previous.get();
            if("ACTIVE".equals(d.status()) && d.buyerRef().equals(buyer) && kind.equals(d.documentKind()) && digest.equals(d.fileDigest()))return d.id();
            throw new BizException("BUYER_DOCUMENT_RETRY","此上传请求已处理，请刷新核对材料");
        }
        byte[] secret=new byte[32], iv=new byte[12];random.nextBytes(secret);random.nextBytes(iv);
        try {
            String sealed=roster.seal(Base64.getEncoder().encodeToString(secret));
            var cipher=RealEstateRecordingMedia.cipher(Cipher.ENCRYPT_MODE,secret,iv,associated(a.tenantId(),id,buyer,request));
            byte[] encrypted=cipher.doFinal(bytes);
            String objectKey=files.uploadBytes(a.tenantId(),CATEGORY,"document-"+UUID.randomUUID()+".bin","application/octet-stream",
                    ByteBuffer.allocate(12+encrypted.length).put(iv).put(encrypted).array()).objectKey();
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization(){
                @Override public void afterCompletion(int status){if(status==STATUS_ROLLED_BACK)files.deleteBusinessObject(a.tenantId(),objectKey,CATEGORY);}
            });
            var row=new HashMap<String,Object>();row.put("tenant",a.tenantId());row.put("order",id);row.put("buyer",buyer);row.put("kind",kind);
            row.put("mime",mime);row.put("bytes",bytes.length);row.put("objectKey",objectKey);row.put("sealedKey",sealed);row.put("digest",digest);
            row.put("request",request);row.put("basis",roster.seal(basis.trim()));row.put("actor",a.userId());
            documents.insert(row);long document=((Number)row.get("id")).longValue();log(a,document,"BUYER_FILE_UPLOAD","TRADE");return document;
        } catch(GeneralSecurityException ex){throw new IllegalStateException("材料加密失败",ex);}
        finally {Arrays.fill(secret,(byte)0);}
    }
    @Transactional(noRollbackFor=BizException.class)
    public Download download(long id,long docId,String purpose){
        var a=actor();
        try {
            var o=order(a,id);var d=doc(o,docId);
            if(!role(a,purpose) || !purposes(a,o,d,documents.grants(a.tenantId(),docId)).contains(purpose))throw denied();
            requireBuyer(o,d.buyerRef());
            byte[] secret=Base64.getDecoder().decode(vault.decrypt(d.sealedKey()));
            try{
                byte[] encrypted=files.downloadBusinessObject(a.tenantId(),d.objectKey(),CATEGORY);
                var cipher=RealEstateRecordingMedia.cipher(Cipher.DECRYPT_MODE,secret,Arrays.copyOf(encrypted,12),associated(a.tenantId(),id,d.buyerRef(),d.requestId()));
                byte[] result=cipher.doFinal(encrypted,12,encrypted.length-12);
                log(a,docId,"BUYER_FILE_DOWNLOAD",purpose);
                return new Download(result,d.mediaType(),switch(d.mediaType()){case "image/jpeg"->"jpg";case "image/png"->"png";default->"pdf";});
            }catch(GeneralSecurityException ex){throw new BizException("BUYER_FILE_CORRUPT","材料校验失败，请联系经办人员");}finally{Arrays.fill(secret,(byte)0);}
        }catch(BizException denied){
            log(a,docId,"BUYER_FILE_DENIED",Set.of("TRADE","MORTGAGE","SERVICE").contains(Objects.toString(purpose,""))?purpose:"UNKNOWN");throw denied;
        }
    }
    @Transactional
    public void grant(long id,long docId,long user,String purpose,LocalDateTime until){
        var a=actor();var o=managed(a,id);var d=doc(o,docId);requireBuyer(o,d.buyerRef());
        if(!"ACTIVE".equals(d.status()) || !Set.of("TRADE","MORTGAGE","SERVICE").contains(Objects.toString(purpose,"")) || until==null || !until.isAfter(LocalDateTime.now()) || until.isAfter(LocalDateTime.now().plusDays(90)))
            throw new BizException("BUYER_GRANT_DATA","请核对使用用途与有效期，有效期最长 90 天");
        if(user==a.userId() || staff.members(a.tenantId(),a.userId(),o.getOwnerDeptId(),false,null,user).isEmpty())throw denied();
        documents.grant(a.tenantId(),docId,a.userId(),user,purpose,until);
        audit.recordAudit(a.tenantId(),a,"BUYER_FILE_GRANT","BUYER_DOCUMENT",String.valueOf(docId),
                "{\"purpose\":\""+purpose+"\",\"granteeUserId\":"+user+",\"allowedUntil\":\""+until+"\"}");
    }
    @Transactional
    public void withdraw(long id,long docId,long grant){
        var a=actor();doc(managed(a,id),docId);
        var prior=documents.grants(a.tenantId(),docId).stream().filter(g->g.id()==grant).findFirst();
        if(documents.withdraw(a.tenantId(),docId,grant)>0){
            audit.recordAudit(a.tenantId(),a,"BUYER_GRANT_END","BUYER_DOCUMENT",String.valueOf(docId),
                    "{\"grantId\":"+grant+prior.map(g->",\"granteeUserId\":"+g.userId()+",\"purpose\":\""+g.purpose()+"\"").orElse("")+"}");
        }
    }
    @Transactional
    public void revoke(long id,long docId){var a=actor();var d=doc(managed(a,id),docId);if("ACTIVE".equals(d.status())){documents.revoke(a.tenantId(),docId,a.userId());log(a,docId,"BUYER_FILE_REVOKED","TRADE");}}
}
