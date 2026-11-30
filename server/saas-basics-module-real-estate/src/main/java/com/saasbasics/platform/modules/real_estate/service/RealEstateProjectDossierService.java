package com.saasbasics.platform.modules.real_estate.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.auth.AuthPrincipal;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.modules.real_estate.dto.ReProjectAndTradeDtos.*;
import com.saasbasics.platform.modules.real_estate.entity.ReSandtableEntity;
import com.saasbasics.platform.modules.real_estate.mapper.ReSandtableMapper;
import org.springframework.core.io.ClassPathResource;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.*;
import java.util.stream.Collectors;

@Service
public class RealEstateProjectDossierService {
    public record Field(String key, String label, String type, String unit, List<String> options) {}
    public record FieldGroup(String label, List<Field> fields) {}

    private final ReSandtableMapper assets;
    private final ObjectMapper json;
    private final Map<String, Field> fields;

    public RealEstateProjectDossierService(ReSandtableMapper assets, ObjectMapper json) throws IOException {
        this.assets = assets;
        this.json = json;
        try (var in = new ClassPathResource("real-estate-project-fields.json").getInputStream()) {
            List<FieldGroup> groups = json.readValue(in, new TypeReference<>() {});
            fields = groups.stream().flatMap(g -> g.fields().stream()).collect(Collectors.toUnmodifiableMap(Field::key, f -> f));
        }
    }

    public String validateDossier(ProjectDossier dossier) {
        Map<String, String> values = new LinkedHashMap<>();
        for (var item : Objects.requireNonNullElse(dossier.facts(), Map.<String,String>of()).entrySet()) {
            Field field = fields.get(item.getKey());
            if (field == null) throw invalid("项目资料字段不存在");
            String value = Objects.toString(item.getValue(), "").trim();
            if (value.isEmpty()) continue;
            try {
                switch (field.type()) {
                    case "select" -> { if (!field.options().contains(value)) throw invalid(field.label()+"选项无效"); }
                    case "date" -> LocalDate.parse(value);
                    case "number", "integer", "percent" -> {
                        BigDecimal n = new BigDecimal(value);
                        if (n.signum()<0 || n.scale()>6 || n.compareTo(new BigDecimal("1000000000000"))>0
                                || ("percent".equals(field.type()) && n.compareTo(BigDecimal.valueOf(100))>0)
                                || ("integer".equals(field.type()) && n.stripTrailingZeros().scale()>0)) throw invalid(field.label()+"数值超出范围");
                    }
                    default -> { if (value.length()>1000) throw invalid(field.label()+"最多填写 1000 字"); }
                }
            } catch (NumberFormatException | java.time.format.DateTimeParseException e) {
                throw invalid("请核对"+field.label()+"的格式");
            }
            values.put(item.getKey(), value);
        }
        if (values.containsKey("termStart") && values.containsKey("termEnd")
                && values.get("termEnd").compareTo(values.get("termStart"))<0) throw invalid("产权止日早于起日");
        var buildings = Objects.requireNonNullElse(dossier.buildings(), List.<BuildingProfile>of());
        Set<String> codes = new HashSet<>();
        for (var b : buildings) {
            if (!b.code().equals(b.code().trim()) || !codes.add(b.code().toLowerCase(Locale.ROOT))) throw invalid("楼栋编号应唯一且首尾无空格");
            if (b.status()!=null && !b.status().isBlank() && !Set.of("待售","在售","停售","售罄").contains(b.status())) throw invalid("楼栋销售状态无效");
        }
        return write(new ProjectDossier(values, buildings));
    }

    public ProjectDossier dossier(String value) {
        if (value == null || value.isBlank()) return new ProjectDossier(Map.of(), List.of());
        try { return json.readValue(value, ProjectDossier.class); }
        catch (IOException e) { throw new IllegalStateException("项目资料读取失败", e); }
    }

    @Transactional
    public SandtableView prepare(MultipartFile input) {
        AuthPrincipal actor = Objects.requireNonNull(AuthContext.get());
        if (input.isEmpty() || input.getSize() > 12L * 1024 * 1024) throw invalid("请上传 12 MB 以内的 JPG 或 PNG");
        ProjectPlanImage.Result decoded;
        try (var in = input.getInputStream()) { decoded=ProjectPlanImage.read(in); }
        catch (IOException e) { throw invalid("图片未能解码，请核对文件格式"); }
        ReSandtableEntity asset=new ReSandtableEntity();
        asset.setTenantId(actor.tenantId());
        asset.setCreatedBy(actor.userId());
        asset.setCreatedAt(LocalDateTime.now());
        asset.setImageWidth(decoded.width());
        asset.setImageHeight(decoded.height());
        asset.setNodesJson(write(decoded.nodes()));
        asset.setReferenceJpeg(decoded.jpeg());
        assets.insert(asset);
        return view(asset);
    }

    public String reference(Long id) {
        AuthPrincipal actor = Objects.requireNonNull(AuthContext.get());
        var query = new LambdaQueryWrapper<ReSandtableEntity>().select(ReSandtableEntity::getReferenceJpeg)
                .eq(ReSandtableEntity::getId,id).eq(ReSandtableEntity::getTenantId,actor.tenantId())
                .and(q -> q.exists("SELECT 1 FROM biz_re_project p WHERE p.tenant_id=biz_re_sandtable.tenant_id AND p.id=biz_re_sandtable.project_id AND p.sandtable_id=biz_re_sandtable.id AND p.deleted=0").or(draft -> draft.isNull(ReSandtableEntity::getProjectId)
                    .eq(ReSandtableEntity::getCreatedBy,actor.userId()).ge(ReSandtableEntity::getCreatedAt,LocalDateTime.now().minusDays(1))));
        ReSandtableEntity asset=assets.selectOne(query);
        if (asset==null) throw invalid("沙盘图片不存在或无权查看");
        return "data:image/jpeg;base64,"+Base64.getEncoder().encodeToString(asset.getReferenceJpeg());
    }

    public void bind(Long projectId, Long previousId, SandtableSave selection) {
        AuthPrincipal actor=Objects.requireNonNull(AuthContext.get());
        ReSandtableEntity asset=assets.selectOne(new LambdaQueryWrapper<ReSandtableEntity>()
                .eq(ReSandtableEntity::getId,selection.assetId()).eq(ReSandtableEntity::getTenantId,actor.tenantId()).last("FOR UPDATE"));
        if (asset==null || (asset.getProjectId()==null
                ? !actor.userId().equals(asset.getCreatedBy()) || asset.getCreatedAt().isBefore(LocalDateTime.now().minusDays(1))
                : !projectId.equals(asset.getProjectId()) || !asset.getId().equals(previousId))) throw invalid("沙盘草稿已过期或不属于该项目");
        HashSet<String> keys=new HashSet<>(), codes=new HashSet<>();
        for (ModelNode n:selection.nodes()) {
            if (!keys.add(n.key()) || !between(n.x(),0,1) || !between(n.z(),0,1)
                    || !between(n.width(),0.002,1) || !between(n.depth(),0.002,1) || !between(n.angle(),-180,180)) throw invalid("沙盘楼栋位置或尺寸无效");
            if (n.verified() && (n.buildingCode()==null || n.buildingCode().isBlank()
                    || !codes.add(n.buildingCode().trim().toLowerCase(Locale.ROOT)))) throw invalid("核对楼栋须填写唯一楼栋编号");
        }
        asset.setProjectId(projectId);
        asset.setNodesJson(write(selection.nodes()));
        assets.updateById(asset);
    }

    public SandtableView find(Long tenantId, Long id) {
        if (id==null) return null;
        ReSandtableEntity asset=assets.selectOne(new LambdaQueryWrapper<ReSandtableEntity>()
                .select(ReSandtableEntity::getId, ReSandtableEntity::getImageWidth, ReSandtableEntity::getImageHeight, ReSandtableEntity::getNodesJson)
                .eq(ReSandtableEntity::getTenantId,tenantId).eq(ReSandtableEntity::getId,id));
        if (asset==null) throw invalid("当前项目的沙盘资料缺失");
        return view(asset);
    }

    @Scheduled(fixedDelayString = "PT6H", initialDelayString = "PT6H")
    public void expireUnattachedDrafts() {
        assets.delete(new LambdaQueryWrapper<ReSandtableEntity>().isNull(ReSandtableEntity::getProjectId)
                .lt(ReSandtableEntity::getCreatedAt,LocalDateTime.now().minusDays(1)));
    }

    private SandtableView view(ReSandtableEntity e) {
        try {
            return new SandtableView(e.getId(),e.getImageWidth(),e.getImageHeight(),json.readValue(e.getNodesJson(),new TypeReference<List<ModelNode>>(){}));
        } catch (IOException ex) { throw new IllegalStateException("沙盘楼栋资料读取失败",ex); }
    }
    private String write(Object value) {
        try { return json.writeValueAsString(value); }
        catch (IOException e) { throw new IllegalStateException("项目资料序列化失败",e); }
    }
    private static boolean between(double value,double low,double high) { return Double.isFinite(value) && value>=low && value<=high; }
    private static BizException invalid(String message) { return new BizException("RE_PROJECT_DATA_INVALID",message); }
}
