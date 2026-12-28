package com.saasbasics.platform.modules.real_estate.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.util.List;
import com.saasbasics.platform.modules.real_estate.dto.ReProjectAndTradeDtos.ModelNode;

public final class ReTourDtos {
    private ReTourDtos() {}
    /** Coordinates are GCJ-02, dimensions in metres, rotation counterclockwise from east. */
    public record Point(double lng, double lat) {}
    public record Tower(@NotBlank @Size(max=64) String code, @NotNull Point center,
                        double width, double depth, double angle, double storey, int floors) {}
    public record Place(@NotBlank @Size(max=60) String name, @NotBlank String kind, @NotNull Point point,
                        @NotBlank String state, @Size(max=160) String source, @Size(max=10) String checked,
                        @Size(max=500) String photo) {}
    public record Review(@Positive long poiId, @NotBlank String state, @NotBlank @Size(max=160) String source,
                         @NotBlank @Size(max=10) String checked, @Size(max=500) String photo) {}
    public record Profile(@PositiveOrZero int revision, String updated, @Size(max=160) String source,
                          @NotNull @Size(max=80) List<@NotNull Point> outline,
                          @NotNull @Size(max=200) List<@NotNull @Valid Tower> towers,
                          @NotNull @Size(max=100) List<@NotNull @Valid Place> places,
                          @NotNull @Size(max=300) List<@NotNull @Valid Review> reviews) {
        public static Profile empty() { return new Profile(0,null,"",List.of(),List.of(),List.of(),List.of()); }
    }
    public record Presentation(@NotNull @Positive Long opportunityId, Long unitId, Long rivalId, @NotBlank String concern) {}
    public record Totals(String label,int presentations,long customers,long booked,long visited,long revisited,long signed,long rejected) {}
    public record Report(Totals total,List<Totals> advisors,List<Totals> buildings,List<Totals> rooms,List<Totals> concerns,
                         List<Totals> competitors,List<Totals> rejections,boolean limited) {}
    public record GuestPlace(String name,String kind,Point point,int distance,String state) {}
    public record GuestScene(String projectName,List<Long> unitIds,Point center,int width,int height,List<ModelNode> nodes,
                             List<GuestPlace> places) {}
}
