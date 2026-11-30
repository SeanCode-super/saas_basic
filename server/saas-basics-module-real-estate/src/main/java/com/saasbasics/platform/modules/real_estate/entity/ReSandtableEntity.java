package com.saasbasics.platform.modules.real_estate.entity;

import com.baomidou.mybatisplus.annotation.*;
import java.time.LocalDateTime;

@TableName("biz_re_sandtable")
public class ReSandtableEntity {
    @TableId(type = IdType.AUTO)
    private Long id;
    private Long tenantId;
    private Long projectId;
    private Long createdBy;
    private Integer imageWidth;
    private Integer imageHeight;
    @TableField(select = false)
    private byte[] referenceJpeg;
    private String nodesJson;
    private LocalDateTime createdAt;
    public Long getId() { return id; }
    public void setId(Long value) { id = value; }
    public Long getTenantId() { return tenantId; }
    public void setTenantId(Long value) { tenantId = value; }
    public Long getProjectId() { return projectId; }
    public void setProjectId(Long value) { projectId = value; }
    public Long getCreatedBy() { return createdBy; }
    public void setCreatedBy(Long value) { createdBy = value; }
    public Integer getImageWidth() { return imageWidth; }
    public void setImageWidth(Integer value) { imageWidth = value; }
    public Integer getImageHeight() { return imageHeight; }
    public void setImageHeight(Integer value) { imageHeight = value; }
    public byte[] getReferenceJpeg() { return referenceJpeg; }
    public void setReferenceJpeg(byte[] value) { referenceJpeg = value; }
    public String getNodesJson() { return nodesJson; }
    public void setNodesJson(String value) { nodesJson = value; }
    public LocalDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(LocalDateTime value) { createdAt = value; }
}
