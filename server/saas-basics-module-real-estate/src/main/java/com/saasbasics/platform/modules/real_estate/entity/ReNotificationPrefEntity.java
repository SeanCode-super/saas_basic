package com.saasbasics.platform.modules.real_estate.entity;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import java.time.LocalDateTime;

@TableName("biz_re_notification_pref")
public class ReNotificationPrefEntity {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Long tenantId;
    private Long userId;
    private String mutedCategoriesJson;
    private String dndQuietHours;
    private LocalDateTime updatedAt;

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }
    public Long getTenantId() { return tenantId; }
    public void setTenantId(Long tenantId) { this.tenantId = tenantId; }
    public Long getUserId() { return userId; }
    public void setUserId(Long userId) { this.userId = userId; }
    public String getMutedCategoriesJson() { return mutedCategoriesJson; }
    public void setMutedCategoriesJson(String mutedCategoriesJson) { this.mutedCategoriesJson = mutedCategoriesJson; }
    public String getDndQuietHours() { return dndQuietHours; }
    public void setDndQuietHours(String dndQuietHours) { this.dndQuietHours = dndQuietHours; }
    public LocalDateTime getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(LocalDateTime updatedAt) { this.updatedAt = updatedAt; }
}
