package com.saasbasics.platform.modules.real_estate.service;

import com.saasbasics.platform.common.auth.AuthContext;
import com.saasbasics.platform.common.exception.BizException;
import com.saasbasics.platform.modules.real_estate.dto.ReEnterpriseAndGroupDtos.ShareGrantResponse;
import com.saasbasics.platform.modules.real_estate.dto.ReV13Dtos.PublicShareCreateRequest;
import com.saasbasics.platform.modules.real_estate.mapper.ReUnitMapper.RecapRoom;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.util.*;

@Service
public class RealEstateComparisonService {
    public record Selection(Long unitId, Integer priceVersion, BigDecimal totalPrice, String currency,
                            String projectName, String unitLabel, String layoutText, BigDecimal areaSqm) {}
    public record Request(String recipientPhoneLast4, List<Selection> rooms) {}

    private final RealEstateSalesBriefService briefs;
    private final RealEstateV13CompletionService shares;

    public RealEstateComparisonService(RealEstateSalesBriefService briefs, RealEstateV13CompletionService shares) {
        this.briefs = briefs;
        this.shares = shares;
    }

    @Transactional
    public ShareGrantResponse create(Long opportunityId, Request request) {
        var actor = AuthContext.get();
        RealEstateRoleAccess.require(actor,"query");
        RealEstateRoleAccess.require(actor,"share","trade");
        if (request == null || request.recipientPhoneLast4() == null || !request.recipientPhoneLast4().matches("[0-9]{4}"))
            throw new BizException("SHARE_RECIPIENT","请填写受邀人手机号后四位");
        // Re-evaluate visibility, DND, deferral, visit, preferences, availability and pricing at confirmation.
        var brief = briefs.read(opportunityId);
        var ids = verify(request.rooms(),brief.choices());
        return shares.createPublicShare(new PublicShareCreateRequest(opportunityId,ids,request.recipientPhoneLast4(),null));
    }

    static List<Long> verify(List<Selection> selected, List<RecapRoom> current) {
        if (selected == null || selected.isEmpty() || selected.size() > 3)
            throw new BizException("SHARE_SELECTION","请选择一至三套房源");
        Set<Long> ids = new LinkedHashSet<>();
        for (Selection s : selected) {
            if (s == null || s.unitId == null || !ids.add(s.unitId) || s.priceVersion == null || s.totalPrice == null
                    || current.stream().noneMatch(r -> s.unitId.equals(r.unitId()) && s.priceVersion.equals(r.priceVersion())
                    && s.totalPrice.compareTo(r.totalPrice()) == 0 && Objects.equals(s.currency,r.currency())
                    && Objects.equals(s.projectName,r.projectName()) && Objects.equals(s.unitLabel,r.unitLabel())
                    && Objects.equals(s.layoutText,r.layoutText())
                    && (s.areaSqm == null ? r.areaSqm() == null : r.areaSqm()!=null && s.areaSqm.compareTo(r.areaSqm())==0)))
                throw new BizException("COMPARISON_CHANGED","客户状态或房源信息已变化，请刷新客户档案后重新确认");
        }
        return List.copyOf(ids);
    }
}
