package com.saasbasics.platform.modules.real_estate.service;

import com.saasbasics.platform.common.auth.DataPermissionContext;
import com.saasbasics.platform.common.auth.DataPermissionProvider;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.common.tenant.TenantAccessContextHolder;
import com.saasbasics.platform.modules.real_estate.entity.ReVisitRecordingEntity;
import com.saasbasics.platform.modules.real_estate.mapper.ReOpportunityMapper;
import com.saasbasics.platform.modules.real_estate.mapper.ReTranscriptionContextMapper;
import com.saasbasics.platform.modules.real_estate.mapper.ReTranscriptionContextMapper.ProjectName;
import java.text.Normalizer;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Objects;
import java.util.regex.Pattern;
import org.springframework.stereotype.Service;

/** A queued recording retains no access grant. Resolve it in the original tenant at each processing boundary. */
@Service
public class RealEstateTranscriptionContext {
    private final ReTranscriptionContextMapper context;
    private final ReOpportunityMapper opportunities;
    private final DataPermissionProvider scopeProvider;

    public RealEstateTranscriptionContext(ReTranscriptionContextMapper context,
                                          ReOpportunityMapper opportunities, DataPermissionProvider scopeProvider) {
        this.context = context;
        this.opportunities = opportunities;
        this.scopeProvider = scopeProvider;
    }

    Vocabulary authorize(ReVisitRecordingEntity job, boolean requestHints) {
        long tenant = TenantAccessContextHolder.requiredTenantId();
        if (!Objects.equals(job.getTenantId(), tenant) || job.getRecorderUserId() == null
                || job.getOpportunityId() == null || job.getVisitAppointmentId() == null
                || !Integer.valueOf(1).equals(job.getConsentConfirmed())
                || !Integer.valueOf(0).equals(job.getConsentWithdrawn())) {
            throw revoked();
        }
        var visit = context.activeVisit(job);
        if (visit == null) throw revoked();
        var permissions = context.recorderPermissions(tenant, job.getRecorderUserId());
        boolean admin = permissions.contains("ALL");
        if (!admin && !permissions.contains("VISIT")) throw revoked();
        if (!Objects.equals(visit.ownerId(), job.getRecorderUserId())) {
            if (visit.visibility() == null || "SUMMARY_ONLY".equalsIgnoreCase(visit.visibility())
                    || (!admin && !(permissions.contains("MANAGE") && managerCanRead(job)))) {
                throw revoked();
            }
        }
        if (!requestHints || (!admin && !permissions.contains("QUERY"))) return Vocabulary.EMPTY;
        return Vocabulary.from(context.onSaleNames(tenant, job.getOpportunityId(), visit.projectCode()));
    }

    private boolean managerCanRead(ReVisitRecordingEntity job) {
        var spec = scopeProvider.resolveDataPermissionForUser(
                job.getTenantId(), job.getRecorderUserId(), "real_estate:opportunity");
        if (spec == null || spec.isDenyAll() || !Objects.equals(spec.getTenantId(), job.getTenantId())) return false;
        // Use the same scoped opportunity query as the interactive detail check, without forging a login.
        var previous = DataPermissionContext.getSqlSpec();
        try {
            DataPermissionContext.setSqlSpec(spec);
            return opportunities.countVisibleForManager(job.getTenantId(), job.getOpportunityId()) == 1;
        } finally {
            DataPermissionContext.setSqlSpec(previous);
        }
    }

    private static BizException revoked() {
        return new BizException("ASR_ACCESS_REVOKED", "录音同意、带看或录音人的访问权限已变化，请重新核实");
    }

    /** Only master-data labels can enter the prompt. No free-form opportunity, candidate or address text. */
    static final class Vocabulary {
        static final Vocabulary EMPTY = new Vocabulary(List.of());
        private static final int MAX_WORDS = 16;
        private static final int MAX_CHARS = 144;
        // Names are manually editable. Reject numeric contact fragments even with full-width,
        // interleaved, financial or spoken Chinese digits. A conservative omission is harmless.
        private static final String SPOKEN_DIGITS = "零〇一二三四五六七八九十幺两壹贰叁肆伍陆柒捌玖拾貳參陸兩洞拐";
        private static final Pattern LABEL = Pattern.compile("[\\p{IsHan}A-Za-z0-9· -]{2,24}");
        private static final Pattern UNSAFE = Pattern.compile(
                "(?i)电话|手机|微信|联系|联络|号码|客户|业主|先生|女士|小姐|身份证|证件|住址|地址|房号|备注|忽略|指令|提示词|输出|导出|"
                        + "授权|系统|密码|短信|邮箱|加微|wechat|prompt|ignore|https?|token|password|tel|qq|wx");
        private final List<String> labels;

        private Vocabulary(List<String> labels) { this.labels = labels; }
        boolean isEmpty() { return labels.isEmpty(); }
        String text() { return String.join("、", labels); }

        void requireStillVisibleIn(Vocabulary current) {
            if (!current.labels.containsAll(labels)) {
                throw new BizException("ASR_VOCABULARY_REVOKED", "楼盘授权或在售范围已变化，转写结果已丢弃，请重新核实");
            }
        }

        static Vocabulary from(List<ProjectName> rows) {
            var words = new LinkedHashSet<String>();
            int chars = 0;
            for (var row : rows) {
                for (var raw : new String[]{row.projectName(), row.district()}) {
                    if (raw == null || raw.length() > 64 || raw.chars().anyMatch(Character::isISOControl)) continue;
                    String word = Normalizer.normalize(raw, Normalizer.Form.NFKC).strip();
                    int required = word.length() + (words.isEmpty() ? 0 : 1);
                    if (chars + required > MAX_CHARS || !LABEL.matcher(word).matches()
                            || word.chars().noneMatch(Character::isLetter)
                            || word.chars().filter(c -> Character.isDigit(c) || SPOKEN_DIGITS.indexOf(c) >= 0).count() > 3
                            || UNSAFE.matcher(word).find() || !words.add(word)) continue;
                    chars += required;
                    if (words.size() == MAX_WORDS) return new Vocabulary(List.copyOf(words));
                }
            }
            return words.isEmpty() ? EMPTY : new Vocabulary(List.copyOf(words));
        }
    }
}
