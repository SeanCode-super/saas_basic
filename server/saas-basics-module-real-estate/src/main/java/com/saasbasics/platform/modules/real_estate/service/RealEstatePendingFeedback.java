package com.saasbasics.platform.modules.real_estate.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.saasbasics.platform.modules.real_estate.dto.ReAdvisorAiDtos.FeedbackSignal;
import com.saasbasics.platform.modules.real_estate.entity.*;
import com.saasbasics.platform.modules.real_estate.mapper.ReShareGrantMapper.SharedRoom;

import java.time.LocalDateTime;
import java.time.format.DateTimeParseException;
import java.util.*;

final class RealEstatePendingFeedback {
    private final Map<Long,String> labels = new LinkedHashMap<>();
    private final Set<Long> likes = new LinkedHashSet<>(), rejects = new LinkedHashSet<>(), requests = new LinkedHashSet<>();
    private final List<String> notes = new ArrayList<>();
    private LocalDateTime received;
    private boolean revisit;

    static LocalDateTime cutoff(ReFollowUpEntity latest, ReVisitAppointmentEntity completed) {
        var at = latest == null ? null : latest.getOccurredAt();
        if (completed == null) return at;
        var end = completed.getActualEndAt() == null ? completed.getScheduledStartAt() : completed.getActualEndAt();
        return at == null || end != null && end.isAfter(at) ? end : at;
    }

    // Only server metadata on the public guest endpoint establishes time and room identity.
    static RealEstateSalesBriefService.Feedback collect(ObjectMapper json, List<ReShareGrantEntity> grants, LocalDateTime after) {
        return collect(json, grants, after, null);
    }

    record RoomVotes(Map<Long,LocalDateTime> positives, Set<Long> rejected) {}

    // Room IDs are from the server snapshot. A newer phone call does not undo a family exclusion.
    static RoomVotes roomVotes(ObjectMapper json, List<ReShareGrantEntity> grants) {
        var votes = new RoomVotes(new HashMap<>(), new HashSet<>());
        collect(json, grants, null, votes);
        votes.positives.keySet().removeAll(votes.rejected);
        return votes;
    }

    private static RealEstateSalesBriefService.Feedback collect(ObjectMapper json, List<ReShareGrantEntity> grants,
                                                                  LocalDateTime after, RoomVotes votes) {
        var pending = new RealEstatePendingFeedback();
        boolean legacyRevisit = false, legacyConflict = false;
        for (var grant : grants) {
            Set<String> oldLikes = new HashSet<>(), oldRejects = new HashSet<>();
            for (var entry : RealEstateShareFeedback.entries(json,grant).values()) {
                if (!"GROUP".equals(entry.get("scope")) && !"ADVISOR_ONLY".equals(entry.get("scope"))) continue;
                if (entry.get("payload") == null) continue;
                try {
                    var data = json.readTree(entry.get("payload"));
                    if (data == null || !data.isObject()) continue;
                    if (entry.get("receivedAt") == null || grant.getShareToken() == null || !grant.getShareToken().startsWith("PUB-")) {
                        legacyRevisit |= data.path("revisit").asBoolean(false);
                        data.path("reactions").fields().forEachRemaining(v -> {
                            if (v.getKey().isBlank()) return;
                            if ("FAVORITE".equals(v.getValue().asText())) oldLikes.add(v.getKey());
                            if ("EXCLUDE".equals(v.getValue().asText())) oldRejects.add(v.getKey());
                        });
                        continue;
                    }
                    var at = LocalDateTime.parse(entry.get("receivedAt"));
                    if (after != null && !at.isAfter(after)) continue;
                    var rooms = json.readValue(entry.getOrDefault("rooms","[]"), SharedRoom[].class);
                    var byLabel = new HashMap<String,SharedRoom>();
                    Set<String> ambiguous = new HashSet<>();
                    if (rooms == null) continue;
                    for (var room : rooms) {
                        if (room == null || room.id() == null || room.unitLabel() == null || room.unitLabel().isBlank()) continue;
                        if (byLabel.put(room.unitLabel(), room) != null) ambiguous.add(room.unitLabel());
                    }
                    ambiguous.forEach(byLabel::remove);
                    boolean wantsVisit = data.path("revisit").isBoolean() && data.path("revisit").asBoolean();
                    boolean actionable = wantsVisit;
                    pending.revisit |= wantsVisit;
                    var note = data.path("note").isTextual() ? data.path("note").asText().strip() : "";
                    if (!note.isEmpty()) {
                        actionable = true;
                        if (pending.notes.size() < 3)
                            pending.notes.add(note.length() > 200 ? note.substring(0,200) + "…" : note);
                    }
                    for (var room : byLabel.values()) {
                        var vote = data.path("reactions").path(room.unitLabel()).asText();
                        boolean requested = wantsVisit && room.unitLabel().equals(data.path("room").asText());
                        if (!requested && !"FAVORITE".equals(vote) && !"EXCLUDE".equals(vote)) continue;
                        pending.labels.put(room.id(),room.projectName() + " " + room.unitLabel());
                        if (votes != null) {
                            if ("EXCLUDE".equals(vote)) votes.rejected.add(room.id());
                            else votes.positives.merge(room.id(),at,(a,b) -> a.isBefore(b) ? a : b);
                        }
                        if (requested) pending.requests.add(room.id());
                        if ("FAVORITE".equals(vote)) pending.likes.add(room.id());
                        if ("EXCLUDE".equals(vote)) pending.rejects.add(room.id());
                        actionable = true;
                    }
                    if (actionable && (pending.received == null || at.isAfter(pending.received))) pending.received = at;
                } catch (JsonProcessingException | DateTimeParseException ignored) {
                    // Legacy plain text has no structured votes or trusted submission time.
                }
            }
            legacyConflict |= !Collections.disjoint(oldLikes,oldRejects);
        }
        if (pending.received == null) return new RealEstateSalesBriefService.Feedback(legacyConflict,legacyRevisit);
        var conflicts = new LinkedHashSet<>(pending.likes);
        conflicts.retainAll(pending.rejects);
        pending.likes.removeAll(conflicts);
        pending.rejects.removeAll(conflicts);
        var signal = new FeedbackSignal(pending.received,pending.revisit,pending.names(pending.likes),
                pending.names(pending.rejects),pending.names(conflicts),!pending.notes.isEmpty(),pending.names(pending.requests));
        return new RealEstateSalesBriefService.Feedback(!conflicts.isEmpty(),pending.revisit,signal,pending.notes);
    }

    private List<String> names(Set<Long> ids) {
        return ids.stream().map(labels::get).toList();
    }
}
