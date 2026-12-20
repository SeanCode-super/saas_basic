package com.saasbasics.platform.modules.ai.application.dto;

import java.util.List;

public class AiChatRequest {

    private String model = "deepseek-chat";
    private String promptCode;
    private List<ChatMessage> messages;
    private Boolean stream = true;
    private Double temperature = 0.7;
    private Boolean enableTools = true;
    private Boolean enableRag = true;
    private String pageRoute;
    private String pageTitle;
    private String entityType;
    private String entityId;
    private String attachmentImageBase64;
    private String attachmentMimeType;

    public static class ChatMessage {
        private String role;
        private String content;

        public ChatMessage() {}
        public ChatMessage(String role, String content) {
            this.role = role;
            this.content = content;
        }
        public String getRole() { return role; }
        public void setRole(String role) { this.role = role; }
        public String getContent() { return content; }
        public void setContent(String content) { this.content = content; }
    }

    public String getModel() { return model; }
    public void setModel(String model) { this.model = model; }
    public String getPromptCode() { return promptCode; }
    public void setPromptCode(String promptCode) { this.promptCode = promptCode; }
    public List<ChatMessage> getMessages() { return messages; }
    public void setMessages(List<ChatMessage> messages) { this.messages = messages; }
    public Boolean getStream() { return stream; }
    public void setStream(Boolean stream) { this.stream = stream; }
    public Double getTemperature() { return temperature; }
    public void setTemperature(Double temperature) { this.temperature = temperature; }
    public Boolean getEnableTools() { return enableTools; }
    public void setEnableTools(Boolean enableTools) { this.enableTools = enableTools; }
    public Boolean getEnableRag() { return enableRag; }
    public void setEnableRag(Boolean enableRag) { this.enableRag = enableRag; }
    public String getPageRoute() { return pageRoute; }
    public void setPageRoute(String pageRoute) { this.pageRoute = pageRoute; }
    public String getPageTitle() { return pageTitle; }
    public void setPageTitle(String pageTitle) { this.pageTitle = pageTitle; }
    public String getEntityType() { return entityType; }
    public void setEntityType(String entityType) { this.entityType = entityType; }
    public String getEntityId() { return entityId; }
    public void setEntityId(String entityId) { this.entityId = entityId; }
    public String getAttachmentImageBase64() { return attachmentImageBase64; }
    public void setAttachmentImageBase64(String attachmentImageBase64) { this.attachmentImageBase64 = attachmentImageBase64; }
    public String getAttachmentMimeType() { return attachmentMimeType; }
    public void setAttachmentMimeType(String attachmentMimeType) { this.attachmentMimeType = attachmentMimeType; }
}
