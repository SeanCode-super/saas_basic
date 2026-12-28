package com.saasbasics.platform.modules.real_estate.controller;

import com.saasbasics.platform.common.api.ApiResponse;
import com.saasbasics.platform.common.auth.RequirePermission;
import com.saasbasics.platform.common.auth.RequireTenantFeature;
import com.saasbasics.platform.modules.real_estate.service.RealEstateApplication;
import com.saasbasics.platform.modules.real_estate.service.RealEstateSmartReminderEngine;
import com.saasbasics.platform.modules.real_estate.service.RealEstateSmartReminderEngine.ActionCenterResponse;
import com.saasbasics.platform.modules.real_estate.service.RealEstateSmartReminderEngine.MenuBadgesResponse;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/real-estate/workbench")
@RequireTenantFeature(value = RealEstateApplication.APP_CODE, installedRevision = 1,
        message = "当前租户尚未开通房地产销售平台或已被停用")
public class RealEstateSmartReminderController {

    private final RealEstateSmartReminderEngine reminderEngine;

    public RealEstateSmartReminderController(RealEstateSmartReminderEngine reminderEngine) {
        this.reminderEngine = reminderEngine;
    }

    @GetMapping("/action-center")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<ActionCenterResponse> actionCenter(@RequestParam(defaultValue = "false") boolean team) {
        return ApiResponse.success(reminderEngine.getActionCenter(team));
    }

    @GetMapping("/menu-badges")
    @RequirePermission("biz_real_estate:query")
    public ApiResponse<MenuBadgesResponse> menuBadges() {
        return ApiResponse.success(reminderEngine.getMenuBadgesAndReminders());
    }
}
