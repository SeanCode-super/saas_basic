package com.saasbasics.platform.modules.real_estate.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.time.LocalDateTime;
import java.util.List;

public final class ReIntakeDtos {
    private ReIntakeDtos() {}
    public record Parse(@NotNull @Pattern(regexp="[a-zA-Z0-9_-]{16,64}") String ref,
                        @Size(max=24000) String text, @Size(max=5600000) String image,
                        boolean authorized, boolean allowVision) {}
    public record Room(@NotNull @Size(max=40) String building, @NotNull @Size(max=24) String entrance,
                       @NotNull @Size(max=4) String floor, @NotNull @Size(max=24) String room,
                       @NotNull @Size(max=32) String layout, @NotNull @Size(max=14) String area,
                       @NotNull @Size(max=16) String price, @NotNull @Size(max=16) String fee,
                       @NotNull @Size(max=80) String feeNote, @NotNull @Size(max=12) String status,
                       boolean moneyChecked, boolean statusChecked) {}
    public record Form(@NotNull @Size(max=64) String code, @NotNull @Size(max=120) String name,
                       @NotNull @Size(max=50) String city, @NotNull @Size(max=120) String evidence,
                       @NotNull @Size(max=40) List<@Valid @NotNull Room> rooms) {}
    public record Change(@NotNull @Pattern(regexp="SAVE|PUBLISH|DISCARD") String action,
                         @Min(1) int revision, @Valid Form form, boolean approved) {}
    public record Data(Form form, String targetId, int targetVersion, List<String> unitIds, List<String> notices) {}
    public record Draft(String ref, int revision, String kind, String state, Data data, LocalDateTime updatedAt) {}
    public record Entry(String ref, String name, String code, int count, String state, LocalDateTime updatedAt) {}
}
