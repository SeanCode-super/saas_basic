package com.saasbasics.platform.modules.real_estate.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.*;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.security.vault.CredentialVaultService;
import java.nio.charset.StandardCharsets;
import java.util.*;
import org.springframework.stereotype.Component;

@Component
public class RealEstateBuyerRoster {
    private final ObjectMapper json;
    private final CredentialVaultService vault;
    public record Buyer(String ref,String name,String role) {}
    public RealEstateBuyerRoster(ObjectMapper json,CredentialVaultService vault) {this.json=json;this.vault=vault;}

    private ArrayNode rows(String input) {
        if(input==null || input.isBlank()) return json.createArrayNode();
        try {
            var root=json.readTree(input);
            if(root instanceof ArrayNode a && a.size()<=64) return a;
        } catch(com.fasterxml.jackson.core.JsonProcessingException ignored) {}
        return json.createArrayNode();
    }
    private String reference(String orderNo,int i,JsonNode row) {
        String id=row.path("buyerRef").asText("");
        return id.isBlank()?UUID.nameUUIDFromBytes((orderNo+"/"+i+"/"+row.path("name").asText()).getBytes(StandardCharsets.UTF_8)).toString():id;
    }
    public List<Buyer> buyers(String orderNo,String stored) {
        var list=new ArrayList<Buyer>();
        var entries=rows(stored);
        for(int i=0;i<entries.size();i++){
            var e=entries.get(i);String name=e.path("name").asText("").trim();
            if(!name.isEmpty()) list.add(new Buyer(reference(orderNo,i,e),name,e.path("role").asText(i==0?"PRIMARY":"CO_BUYER")));
        }
        return List.copyOf(list);
    }

    /** Expose last four characters even to the contract owner on ordinary order screens. */
    public String masked(String orderNo,String stored) {
        var arr=rows(stored);var output=json.createArrayNode();
        for(int i=0;i<arr.size();i++){
            var row=arr.get(i);if(!row.hasNonNull("name")) continue;
            var clean=output.addObject().put("buyerRef",reference(orderNo,i,row)).put("name",row.get("name").asText()).put("role",row.path("role").asText(i==0?"PRIMARY":"CO_BUYER"));
            if(row.has("sharePct")) clean.set("sharePct",row.get("sharePct"));
            for(var field:List.of("idNo","phone")) {
                String last=row.path(field+"Last4").asText("");
                if(last.isEmpty() && row.hasNonNull(field)) last=last4(row.path(field).asText());
                if(!last.isEmpty()) clean.put(field,"****"+last);
            }
        }
        return output.toString();
    }
    public String protectInput(String orderNo,String input,String previous) {
        var incoming=rows(input);
        if(incoming.isEmpty()) throw new BizException("BUYERS_REQUIRED","请填写合同买受人的姓名");
        var previousByRef=new HashMap<String,JsonNode>();var original=rows(previous);
        for(int i=0;i<original.size();i++) previousByRef.put(reference(orderNo,i,original.get(i)),original.get(i));
        var result=json.createArrayNode();var seen=new HashSet<String>();
        for(int i=0;i<incoming.size();i++) {
            var row=incoming.get(i);String name=row.path("name").asText("").trim();
            if(name.isEmpty() || name.length()>100) throw new BizException("BUYERS_REQUIRED","请核对买受人姓名");
            String givenRef=row.path("buyerRef").asText("");JsonNode old=previousByRef.get(givenRef);
            if(!givenRef.isBlank() && (old==null || !seen.add(givenRef))) throw new BizException("BUYER_CHANGED","合同主体已发生变化，请刷新后核对");
            String role=row.path("role").asText(i==0?"PRIMARY":"CO_BUYER");
            if(!Set.of("PRIMARY","CO_BUYER","AGENT").contains(role)) throw new BizException("BUYER_ROLE","请选择主买受人、共有人或委托代理人");
            boolean same=old!=null && name.equals(old.path("name").asText());
            String actualId=row.path("idNo").asText("").trim();
            if(same && !actualId.isBlank() && !actualId.startsWith("****") && !storedValue(old,"idNo").isBlank() && !actualId.equals(storedValue(old,"idNo"))) same=false;
            var entry=result.addObject().put("name",name).put("role",role).put("buyerRef",same?givenRef:UUID.randomUUID().toString());
            if(row.has("sharePct")) entry.set("sharePct",row.path("sharePct"));
            for(String field:List.of("idNo","phone")) {
                String raw=row.path(field).asText("").trim();
                if(raw.startsWith("****")) {
                    String saved=same?storedValue(old,field):"";
                    if(saved.isEmpty() || !raw.equals("****"+last4(saved))) throw new BizException("BUYER_IDENTITY","更换买受人时请重新核对证件与联系方式");
                    raw=saved;
                }
                if(!raw.isBlank()) {
                    if(raw.length()>80 || vault.isEncrypted(raw)) throw new BizException("BUYER_IDENTITY","证件或联系方式格式有误");
                    String ciphertext=same && old.hasNonNull(field+"Cipher") && raw.equals(storedValue(old,field))?old.get(field+"Cipher").asText():seal(raw);
                    entry.put(field+"Cipher",ciphertext).put(field+"Last4",last4(raw));
                }
            }
        }
        return result.toString();
    }
    private String last4(String value){return value.substring(Math.max(0,value.length()-4));}
    private String storedValue(JsonNode row,String field){
        if(row==null) return "";
        return row.hasNonNull(field+"Cipher")?vault.decrypt(row.path(field+"Cipher").asText()):row.path(field).asText("");
    }
    String seal(String value){
        String encrypted=vault.encrypt(value);
        if(!vault.isEncrypted(encrypted)) throw new BizException("BUYER_VAULT_REQUIRED","请先启用平台凭据加密，再保存买受人材料");
        return encrypted;
    }
    public String protectReview(String jsonString){
        if(jsonString==null || jsonString.isBlank())return null;
        return json.createObjectNode().put("sealedReview",seal(jsonString)).toString();
    }
    public String readReview(String jsonString){
        if(jsonString==null || jsonString.isBlank())return null;
        try{var n=json.readTree(jsonString);return n.hasNonNull("sealedReview")?vault.decrypt(n.path("sealedReview").asText()):jsonString;}
        catch(com.fasterxml.jackson.core.JsonProcessingException e){throw new BizException("BUYER_REVIEW","买受人核验资料格式有误");}
    }
    public String upgradeAmendment(String orderNo,String jsonString){
        if(jsonString==null)return null;
        try {
            var obj=(ObjectNode)json.readTree(jsonString);boolean changed=false;
            if(obj.hasNonNull("buyerInfoJson")){
                String old=obj.path("buyerInfoJson").asText();String sealed=sealLegacy(orderNo,old);
                if(!Objects.equals(old,sealed)){obj.put("buyerInfoJson",sealed);changed=true;}
            }
            if(obj.hasNonNull("complianceMaterialsJson")){
                String old=obj.path("complianceMaterialsJson").asText();String sealed=ensureReviewProtection(old);
                if(!Objects.equals(old,sealed)){obj.put("complianceMaterialsJson",sealed);changed=true;}
            }
            return changed?obj.toString():jsonString;
        }catch(com.fasterxml.jackson.core.JsonProcessingException e){throw new BizException("BUYER_REVIEW","原合同更名记录格式有误");}
    }
    public String sealPrevious(String orderNo,String snapshot,String rosterJson,String materialsJson){
        try{
            var result=(ObjectNode)json.readTree(snapshot);
            if(rosterJson!=null)result.put("buyerInfoJson",sealLegacy(orderNo,rosterJson));
            if(materialsJson!=null)result.put("complianceMaterialsJson",ensureReviewProtection(materialsJson));
            return result.toString();
        }catch(com.fasterxml.jackson.core.JsonProcessingException e){throw new IllegalStateException(e);}
    }
    public String ensureReviewProtection(String input){
        if(input==null)return null;
        try{var value=json.readTree(input);if(value.hasNonNull("sealedReview") && vault.isEncrypted(value.path("sealedReview").asText()))return input;}
        catch(com.fasterxml.jackson.core.JsonProcessingException e){throw new BizException("BUYER_REVIEW","买受人核验资料格式有误");}
        return protectReview(input);
    }
    public String sealLegacy(String orderNo,String stored) {
        var entries=rows(stored);boolean changed=false;
        for(int i=0;i<entries.size();i++) {
            if(!(entries.get(i) instanceof ObjectNode row) || !row.hasNonNull("name"))continue;
            if(!row.hasNonNull("buyerRef")){row.put("buyerRef",reference(orderNo,i,row));changed=true;}
            for(String field:List.of("idNo","phone")){
                if(!row.has(field))continue;
                String value=row.path(field).asText("").trim();
                if(!value.isBlank())row.put(field+"Cipher",seal(value)).put(field+"Last4",last4(value));
                row.remove(field);changed=true;
            }
        }
        return changed?entries.toString():stored;
    }
}
