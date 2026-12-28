package com.saasbasics.platform.modules.real_estate.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.common.tenant.TenantAccessContextHolder;
import com.saasbasics.platform.modules.ai.api.AiGatewayFacade.*;
import com.saasbasics.platform.modules.ai.api.WorkspaceAiMeter.Ticket;
import com.saasbasics.platform.modules.ai.api.WorkspaceAiRoute;
import com.saasbasics.platform.modules.real_estate.mapper.ReUsageMapper;
import java.io.IOException;
import java.net.URI;
import java.net.http.*;
import java.time.Duration;
import java.util.*;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Service;

/** Approved deployment routes are separate from the interactive platform model selector.
 * Endpoints, region, credential, model and workspace list must all be set explicitly. */
@Service
public class RealEstateModelRoute implements WorkspaceAiRoute {
    private static final String ROOT="saas.real-estate.inference.";
    private static final Set<String> EXPLICIT_KEY_SCENES=Set.of("RE_ADVISOR_DEEP","RE_ADVISOR_DESK","RE_STUDIO_COPY","REAL_ESTATE_RECAP");
    private static final Set<String> DEEP_SCENES=Set.of("RE_ADVISOR_DEEP");
    private static final Set<String> TEXT=Set.of(
            "RE_ADVISOR_DESK","RE_STUDIO_COPY","REAL_ESTATE_RECAP",
            "RE_SELECTION_NEEDS","RE_REPLY_COPILOT_STREAM","RE_OBJECTION_BATTLE",
            "REAL_ESTATE_MANAGER_INSIGHT","re-sales-brief-v1","re-call-deep-v2");
    private static boolean isAllowedTextPrompt(String code) {
        return code!=null && TEXT.contains(code);
    }
    private final Environment env;
    private final ReUsageMapper rows;
    private final RealEstateUsage usage;
    private final ObjectMapper json;
    private final HttpClient http=HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(8))
            .followRedirects(HttpClient.Redirect.NEVER).build();

    public RealEstateModelRoute(Environment env,ReUsageMapper rows,RealEstateUsage usage,ObjectMapper json) {
        this.env=env; this.rows=rows; this.usage=usage; this.json=json;
    }
    @Override public boolean applies() {
        var ctx=TenantAccessContextHolder.current();
        var actor=AuthContext.get();
        if(actor!=null && actor.tenantId()!=null && actor.tenantId()>1) return usage.managed(actor.tenantId());
        if(ctx!=null && ctx.tenantId()!=null && ctx.tenantId()>1 && usage.managed(ctx.tenantId()))
            throw denied();
        return false;
    }
    private static BizException denied() {
        return new BizException("AI_ROUTE_DENIED","当前工作区未授权此类模型调用，可继续手工办理");
    }
    private record Route(URI uri,String model,String key) {
        @Override public String toString() {return "Approved AI route";}
    }
    private Route route(String scene) {
        var actor=AuthContext.get();
        if (actor==null || !applies()) throw denied();
        var space=rows.space(actor.tenantId(),false);
        if (space==null) throw denied();
        String path=ROOT+scene.toLowerCase(Locale.ROOT)+".";
        String region=env.getProperty(ROOT+"region","").trim();
        String model=env.getProperty(path+"model","").trim();
        String key=env.getProperty(path+"token","").trim();
        String address=env.getProperty(path+"endpoint","").trim();
        if (region.isEmpty() || !region.equals(env.getProperty(path+"region")) || !model.matches("[a-zA-Z0-9_./:-]{1,100}")
                || key.isEmpty() || key.chars().anyMatch(Character::isISOControl)
                || Arrays.stream(env.getProperty(path+"workspaces","").split(",")).map(String::trim)
                          .noneMatch(space.workspace()::equals)) throw denied();
        URI uri;
        try {uri=URI.create(address);} catch(IllegalArgumentException malformed) {throw denied();}
        if (uri.getHost()==null || uri.getUserInfo()!=null || uri.getQuery()!=null || uri.getFragment()!=null
                || !("https".equals(uri.getScheme()) || ("http".equals(uri.getScheme())
                  && Set.of("127.0.0.1","[::1]").contains(uri.getHost())))) throw denied();
        return new Route(uri,model,key);
    }
    boolean enabled(String scene) {
        try {route(scene);return true;} catch(BizException unavailable) {return false;}
    }
    @Override public boolean ready() {return enabled("TEXT");}

    private record Reply(String text,String reference,Integer input,Integer output) {}
    private static Integer number(JsonNode node) {
        return node.isIntegralNumber() && node.canConvertToInt() && node.asInt()>0?node.asInt():null;
    }
    private Reply run(Route route,List<?> messages,int limit,String ref) {
        try {
            byte[] body=json.writeValueAsBytes(Map.of("model",route.model(),"messages",messages,
                    "temperature",0.2,"max_tokens",limit,"stream",false));
            var request=HttpRequest.newBuilder(route.uri()).timeout(Duration.ofSeconds(55))
                    .header("Content-Type","application/json").header("Authorization","Bearer "+route.key())
                    .header("X-Request-Id",ref).POST(HttpRequest.BodyPublishers.ofByteArray(body)).build();
            var response=http.send(request,HttpResponse.BodyHandlers.ofInputStream());
            try(var stream=response.body()) {
                int code=response.statusCode();
                if (code>=400 && code<500 && code!=408 && code!=409)
                    throw new BizException("AI_REJECTED","模型未受理本次请求");
                if (code<200 || code>=300) throw new IOException();
                byte[] bytes=stream.readNBytes(1_048_577);
                if (bytes.length>1_048_576) throw new IOException();
                var data=json.readTree(bytes);
                if (data==null || (data.has("model") && !route.model().equals(data.path("model").asText())))
                    throw new IOException();
                var choice=data.path("choices").path(0);
                var content=choice.path("message").path("content");
                if (!content.isTextual() || content.asText().isBlank() || choice.path("finish_reason").asText().equals("length"))
                    throw new BizException("AI_UNUSABLE","未获得完整可用结果");
                return new Reply(content.asText().trim(),data.path("id").asText(null),
                        number(data.path("usage").path("prompt_tokens")),number(data.path("usage").path("completion_tokens")));
            }
        } catch(InterruptedException interrupted) {
            Thread.currentThread().interrupt();
        } catch(IOException | IllegalArgumentException unavailable) {
            // Upstream bodies, prompts, credentials and URLs are intentionally omitted.
        }
        throw new BizException("USAGE_UNKNOWN","上游结果待核对，请勿重复提交");
    }
    @Override public ChatCompletionOutput text(ChatCompletionCommand request) {
        if (request==null || request.promptCode()==null || (!DEEP_SCENES.contains(request.promptCode()) && !isAllowedTextPrompt(request.promptCode())))
            throw denied();
        return textChecked(request,java.util.function.Function.identity());
    }
    String advisor(ChatCompletionCommand request,long opportunity,Runnable check) {
        String scene="RE_ADVISOR_DEEP".equals(request.promptCode())?"DEEP":"TEXT";
        String binding=request.promptCode()+"|"+opportunity;
        String existing=usage.previousResult(AuthContext.requirePrincipal(),scene,request.requestId(),binding,check);
        if (existing!=null) return existing;
        return textChecked(request,ChatCompletionOutput::reply,binding,check);
    }

    /** Structured business scenes must parse and validate before the customer allowance is consumed. */
    <T> T textChecked(ChatCompletionCommand request,java.util.function.Function<ChatCompletionOutput,T> accept) {
        return textChecked(request,accept,null,null);
    }
    private <T> T textChecked(ChatCompletionCommand request,java.util.function.Function<ChatCompletionOutput,T> accept,
                              String binding,Runnable validate) {
        if(request==null || request.promptCode()==null || request.messages()==null) throw denied();
        boolean deep=DEEP_SCENES.contains(request.promptCode());
        if ((!deep && !isAllowedTextPrompt(request.promptCode())) || (deep && request.requestId()==null)) throw denied();
        String scene=deep?"DEEP":"TEXT";
        var route=route(scene);
        var actor=AuthContext.requirePrincipal();
        if(request.messages().isEmpty() || request.messages().size()>8 ||
                request.messages().stream().anyMatch(m->m==null || m.content()==null || !Set.of("user","system","assistant").contains(m.role()))
                || request.messages().stream().mapToLong(m->m.content().length()).sum()>(deep?16000:12000)) throw denied();
        String key=request.requestId();
        if (key==null || key.isBlank()) {
            if (EXPLICIT_KEY_SCENES.contains(request.promptCode())) throw new BizException("USAGE_KEY","缺少任务号，请刷新后重试");
            key="det-"+RealEstateUsage.digest(actor.tenantId()+"|"+actor.userId()+"|"+request.promptCode()+"|"+request.messages()).substring(0,24);
        }
        var ticket=usage.begin(actor,scene,key,1,RealEstateUsage.digest(binding+"|"+request.promptCode()+"|"+request.messages()));
        long start=System.nanoTime();
        try {
            usage.verifyDispatch(actor,ticket.jobId(),scene);
            var reply=run(route,request.messages(),deep?1000:600,ticket.attemptId());
            usage.tokens(ticket,route.model(),reply.reference(),reply.input(),reply.output());
            if (reply.input()==null || reply.output()==null)
                throw new BizException("USAGE_UNKNOWN","模型未返回完整用量，任务待核对");
            usage.verifyDispatch(actor,ticket.jobId(),scene);
            if ("REAL_ESTATE_RECAP".equals(request.promptCode()) && !usage.recapAllowed(actor))
                throw new BizException("USAGE_REVOKED","复盘权限已变更，未采纳本次结果");
            T accepted;
            try {
                accepted=Objects.requireNonNull(accept.apply(new ChatCompletionOutput(ticket.jobId(),route.model(),
                        reply.text(),reply.input(),reply.output(),(System.nanoTime()-start)/1_000_000)));
            } catch (RuntimeException rejected) {
                throw new BizException("AI_UNUSABLE","结果未通过业务核验，本次已释放额度");
            }
            if (binding==null) usage.success(ticket,route.model());
            else usage.deliver(ticket,route.model(),binding,reply.text(),validate);
            return accepted;
        } catch(RuntimeException ex) {
            if (ex instanceof BizException b && Set.of("AI_REJECTED","AI_UNUSABLE","USAGE_REVOKED").contains(b.getCode())) usage.failure(ticket);
            else usage.unknown(ticket);
            throw ex;
        }
    }
    @Override public VisionExtractionOutput vision(VisionExtractionCommand request) {
        if (request==null || request.usageJobId()==null || request.imageBytes()==null || request.imageBytes().length==0
                || request.imageBytes().length>10*1024*1024 || request.prompt()==null || request.mimeType()==null
                || !Set.of("image/png","image/jpeg","image/webp").contains(request.mimeType()))
            return new VisionExtractionOutput(false,"","","需要已授权的房源识别任务");
        Route route;
        try {
            route=route("OCR");
            usage.verifyDispatch(AuthContext.requirePrincipal(),request.usageJobId(),"OCR");
        } catch(BizException denied) {
            return new VisionExtractionOutput(false,"","","识别通道未获批准");
        }
        var actor=AuthContext.requirePrincipal();
        var job=rows.job(actor.tenantId(),request.usageJobId(),false);
        var ticket=new Ticket(actor.tenantId(),actor.userId(),job.id(),job.attempt());
        try {
            String data="data:"+request.mimeType()+";base64,"+Base64.getEncoder().encodeToString(request.imageBytes());
            var parts=List.of(Map.of("type","image_url","image_url",Map.of("url",data)),
                    Map.of("type","text","text",request.prompt()));
            var reply=run(route,List.of(Map.of("role","user","content",parts)),4096,ticket.attemptId());
            usage.tokens(ticket,route.model(),reply.reference(),reply.input(),reply.output());
            if (reply.input()==null || reply.output()==null)
                return new VisionExtractionOutput(false,route.model(),"","USAGE_UNKNOWN 用量缺失");
            return new VisionExtractionOutput(true,route.model(),reply.text(),"");
        } catch(BizException ex) {
            return new VisionExtractionOutput(false,route.model(),"",ex.getCode()+" 识别未完成");
        }
    }
}
