import type { CSSProperties } from "react";
import { Button, Input, Picker, Text, View } from "@tarojs/components";
import {
  MAX_RECAP_TEXT_LENGTH,
  PASS_REASON_OPTIONS,
  ROOM_DECISION_OPTIONS,
  recapSuggestions,
  setRoomPassReason,
  toggleRoomDecision,
  type VisitRecap,
} from "../../../../shared/real-estate/visit-recap";

export interface MobileVisitRecapFieldsProps {
  value: VisitRecap;
  onChange: (next: VisitRecap) => void;
  canPlan: boolean;
}

type TextFieldKey = "likes" | "concerns" | "family" | "question" | "promise";

const LABEL_HEADER_STYLE: CSSProperties = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
};

const COUNT_STYLE: CSSProperties = {
  fontSize: "11px",
  opacity: 0.65,
};

const CHIP_STYLE: CSSProperties = {
  margin: 0,
  lineHeight: 1.5,
  opacity: 0.78,
};

const ACTIVE_CHIP_STYLE: CSSProperties = {
  margin: 0,
  lineHeight: 1.5,
  fontWeight: 600,
  background: "#e9f1ff",
  color: "#174fb9",
  borderColor: "#82a9ec",
  opacity: 1,
};

const ROOM_CARD_STYLE: CSSProperties = {
  marginBottom: "8px",
};

const ROOM_TITLE_STYLE: CSSProperties = {
  display: "block",
  marginBottom: "4px",
  fontWeight: 600,
};

const PICKER_GRID_STYLE: CSSProperties = {
  display: "flex",
  gap: "8px",
  alignItems: "center",
};

const PICKER_ITEM_STYLE: CSSProperties = {
  flex: 1,
};

const SUGGESTION_TEXT_STYLE: CSSProperties = {
  display: "block",
  fontSize: "12px",
  opacity: 0.82,
  lineHeight: 1.5,
};

export default function MobileVisitRecapFields({
  value,
  onChange,
  canPlan,
}: MobileVisitRecapFieldsProps) {
  const hasScheduleInput =
    canPlan && (value.date.trim().length > 0 || value.time.trim().length > 0);
  const suggestions = recapSuggestions(value);

  const updateField = (key: TextFieldKey | "date" | "time", next: string) => {
    onChange({ ...value, [key]: next });
  };

  const clearSchedule = () => {
    onChange({ ...value, date: "", time: "" });
  };

  return (
    <View className="re-visit-recap">
      {value.rooms.length > 0 && (
        <View className="re-sheet-row">
          <Text className="re-sheet-label">房源意向（仅提交已选房源）</Text>
          {value.rooms.map((room) => {
            const activeReason = room.reason || "UNKNOWN";
            return (
              <View key={room.unitLabel} style={ROOM_CARD_STYLE}>
                <Text style={ROOM_TITLE_STYLE}>{room.unitLabel}</Text>
                <View className="re-recap-options">
                  {ROOM_DECISION_OPTIONS.map((option) => {
                    const selected = room.decision === option.value;
                    return (
                      <Button
                        key={option.value}
                        size="mini"
                        className="re-sheet-chip"
                        style={selected ? ACTIVE_CHIP_STYLE : CHIP_STYLE}
                        onClick={() =>
                          onChange(
                            toggleRoomDecision(
                              value,
                              room.unitLabel,
                              option.value,
                            ),
                          )
                        }
                      >
                        {option.label}
                      </Button>
                    );
                  })}
                </View>

                {room.decision === "PASS" && (
                  <View style={{ marginTop: "4px" }}>
                    <Text
                      className="re-sheet-label"
                      style={{ fontSize: "12px", opacity: 0.78 }}
                    >
                      排除原因
                    </Text>
                    <View className="re-recap-options">
                      {PASS_REASON_OPTIONS.map((reasonOption) => {
                        const selected = activeReason === reasonOption.value;
                        return (
                          <Button
                            key={reasonOption.value}
                            size="mini"
                            className="re-sheet-chip"
                            style={selected ? ACTIVE_CHIP_STYLE : CHIP_STYLE}
                            onClick={() =>
                              onChange(
                                setRoomPassReason(
                                  value,
                                  room.unitLabel,
                                  reasonOption.value,
                                ),
                              )
                            }
                          >
                            {reasonOption.label}
                          </Button>
                        );
                      })}
                    </View>
                  </View>
                )}
              </View>
            );
          })}
        </View>
      )}

      <View className="re-sheet-row">
        <View style={LABEL_HEADER_STYLE}>
          <Text className="re-sheet-label">喜欢</Text>
          <Text style={COUNT_STYLE}>
            {value.likes.length}/{MAX_RECAP_TEXT_LENGTH}
          </Text>
        </View>
        <Input
          className="re-sheet-input"
          value={value.likes}
          maxlength={MAX_RECAP_TEXT_LENGTH}
          placeholder="记录客户明确认可的点"
          onInput={(e) => updateField("likes", e.detail.value)}
        />
      </View>

      <View className="re-sheet-row">
        <View style={LABEL_HEADER_STYLE}>
          <Text className="re-sheet-label">顾虑</Text>
          <Text style={COUNT_STYLE}>
            {value.concerns.length}/{MAX_RECAP_TEXT_LENGTH}
          </Text>
        </View>
        <Input
          className="re-sheet-input"
          value={value.concerns}
          maxlength={MAX_RECAP_TEXT_LENGTH}
          placeholder="记录价格、户型、周边等顾虑"
          onInput={(e) => updateField("concerns", e.detail.value)}
        />
      </View>

      <View className="re-sheet-row">
        <View style={LABEL_HEADER_STYLE}>
          <Text className="re-sheet-label">家人意见</Text>
          <Text style={COUNT_STYLE}>
            {value.family.length}/{MAX_RECAP_TEXT_LENGTH}
          </Text>
        </View>
        <Input
          className="re-sheet-input"
          value={value.family}
          maxlength={MAX_RECAP_TEXT_LENGTH}
          placeholder="记录家人的反馈与关注点"
          onInput={(e) => updateField("family", e.detail.value)}
        />
      </View>

      <View className="re-sheet-row">
        <View style={LABEL_HEADER_STYLE}>
          <Text className="re-sheet-label">待核实问题</Text>
          <Text style={COUNT_STYLE}>
            {value.question.length}/{MAX_RECAP_TEXT_LENGTH}
          </Text>
        </View>
        <Input
          className="re-sheet-input"
          value={value.question}
          maxlength={MAX_RECAP_TEXT_LENGTH}
          placeholder="记录需要核实的问题"
          onInput={(e) => updateField("question", e.detail.value)}
        />
      </View>

      <View className="re-sheet-row">
        <View style={LABEL_HEADER_STYLE}>
          <Text className="re-sheet-label">
            {hasScheduleInput ? "下一步承诺（安排回访必填）" : "下一步承诺"}
          </Text>
          <Text style={COUNT_STYLE}>
            {value.promise.length}/{MAX_RECAP_TEXT_LENGTH}
          </Text>
        </View>
        <Input
          className="re-sheet-input"
          value={value.promise}
          maxlength={MAX_RECAP_TEXT_LENGTH}
          placeholder="记录承诺给客户的资料或跟进动作"
          onInput={(e) => updateField("promise", e.detail.value)}
        />
      </View>

      {canPlan && (
        <View className="re-sheet-row">
          <View style={LABEL_HEADER_STYLE}>
            <Text className="re-sheet-label">计划回访时间（可选）</Text>
            <Button
              size="mini"
              className="re-sheet-chip"
              disabled={!value.date && !value.time}
              style={{
                margin: 0,
                lineHeight: 1.5,
                opacity: value.date || value.time ? 1 : 0.45,
              }}
              onClick={clearSchedule}
            >
              清除日期时间
            </Button>
          </View>
          <View className="re-recap-options" style={PICKER_GRID_STYLE}>
            <View style={PICKER_ITEM_STYLE}>
              <Picker
                mode="date"
                value={value.date}
                onChange={(e) => updateField("date", String(e.detail.value))}
              >
                <View className="re-sheet-input">
                  <Text>{value.date || "选择回访日期"}</Text>
                </View>
              </Picker>
            </View>
            <View style={PICKER_ITEM_STYLE}>
              <Picker
                mode="time"
                value={value.time}
                onChange={(e) => updateField("time", String(e.detail.value))}
              >
                <View className="re-sheet-input">
                  <Text>{value.time || "选择回访时间"}</Text>
                </View>
              </Picker>
            </View>
          </View>
        </View>
      )}

      {suggestions.length > 0 && (
        <View className="re-sheet-row">
          <Text className="re-sheet-label">准备建议</Text>
          <View>
            {suggestions.map((suggestion) => (
              <Text key={suggestion} style={SUGGESTION_TEXT_STYLE}>
                · {suggestion}
              </Text>
            ))}
          </View>
        </View>
      )}
    </View>
  );
}
