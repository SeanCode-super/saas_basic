package com.saasbasics.platform.modules.real_estate.dto;

import jakarta.validation.constraints.*;
import java.time.LocalDateTime;
import java.util.List;

public final class ReAdvisorMemoDtos {
    private ReAdvisorMemoDtos() {}

    public record Submit(@NotBlank @Pattern(regexp="[a-zA-Z0-9_-]{16,64}") String requestId,
                         @Size(max=2000) String note, @Size(max=3840044) byte[] wav, boolean selfOnly,
                         boolean approvedTranscription) {}
    public record Review(@NotBlank @Size(max=64) String version, @NotBlank @Size(max=1000) String summary,
                         @NotNull @Size(max=20) List<@NotNull Integer> accepted,
                         @NotNull @Size(max=20) List<@NotNull Integer> checkedSeparately,
                         @Size(max=120) String action, LocalDateTime due, boolean reviewed, boolean replaceNext) {}
    public record Quote(int id, String text, String reason, String hint) {}
    public record Memo(long id,String kind,String state,int seconds,LocalDateTime created,String text,
                       List<Quote> quotes,String version,Long followUp,String summary,String action,LocalDateTime due) {}
    public record Context(boolean allowAudio,boolean dnd,String previousAction,LocalDateTime previousDue,
                          List<Memo> recent) {}
}
