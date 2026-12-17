package com.saasbasics.platform.modules.ai.infrastructure.persistence.entity;

import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableName;
import com.saasbasics.platform.common.model.BaseTenantEntity;

@TableName("ai_rag_eval_case")
public class AiRagEvalCaseEntity extends BaseTenantEntity {

    @TableField("kb_id")
    private Long kbId;
    @TableField("case_name")
    private String caseName;
    @TableField("question")
    private String question;
    @TableField("expected_doc_ids")
    private String expectedDocIds;
    @TableField("expected_keywords")
    private String expectedKeywords;
    @TableField("reference_answer")
    private String referenceAnswer;
    @TableField("category")
    private String category;
    @TableField("enabled")
    private Integer enabled;

    public Long getKbId() { return kbId; }
    public void setKbId(Long kbId) { this.kbId = kbId; }
    public String getCaseName() { return caseName; }
    public void setCaseName(String caseName) { this.caseName = caseName; }
    public String getQuestion() { return question; }
    public void setQuestion(String question) { this.question = question; }
    public String getExpectedDocIds() { return expectedDocIds; }
    public void setExpectedDocIds(String expectedDocIds) { this.expectedDocIds = expectedDocIds; }
    public String getExpectedKeywords() { return expectedKeywords; }
    public void setExpectedKeywords(String expectedKeywords) { this.expectedKeywords = expectedKeywords; }
    public String getReferenceAnswer() { return referenceAnswer; }
    public void setReferenceAnswer(String referenceAnswer) { this.referenceAnswer = referenceAnswer; }
    public String getCategory() { return category; }
    public void setCategory(String category) { this.category = category; }
    public Integer getEnabled() { return enabled; }
    public void setEnabled(Integer enabled) { this.enabled = enabled; }
}
