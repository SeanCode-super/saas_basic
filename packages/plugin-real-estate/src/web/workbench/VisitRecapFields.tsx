import { useId } from "react";
import {
  MAX_RECAP_TEXT_LENGTH,
  PASS_REASON_OPTIONS,
  ROOM_DECISION_OPTIONS,
  recapSuggestions,
  setRoomPassReason,
  toggleRoomDecision,
  type VisitRecap,
} from "../../../../../shared/real-estate/visit-recap";

export interface VisitRecapFieldsProps {
  value: VisitRecap;
  onChange: (next: VisitRecap) => void;
  canPlan: boolean;
}

type TextFieldKey = "likes" | "concerns" | "family" | "question" | "promise";

const INPUT_CLASS =
  "w-full rounded border border-line bg-surface px-2 py-1.5 text-xs text-fg focus-visible:outline focus-visible:outline-1 focus-visible:outline-current";

export default function VisitRecapFields({
  value,
  onChange,
  canPlan,
}: VisitRecapFieldsProps) {
  const baseId = useId();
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
    <div className="space-y-3 text-xs text-fg">
      {value.rooms.length > 0 && (
        <fieldset className="space-y-2 border-0 p-0">
          <legend className="mb-1 font-medium text-fg">
            房源意向
            <span className="ml-1 font-normal text-fg-secondary">
              （仅提交已选房源）
            </span>
          </legend>
          <div className="space-y-2">
            {value.rooms.map((room) => {
              const activeReason = room.reason || "UNKNOWN";
              return (
                <div
                  key={room.unitLabel}
                  className="space-y-1.5 rounded border border-line bg-surface p-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium text-fg">{room.unitLabel}</span>
                    <div
                      role="group"
                      aria-label={`${room.unitLabel}意向选择`}
                      className="flex flex-wrap gap-1.5"
                    >
                      {ROOM_DECISION_OPTIONS.map((option) => {
                        const selected = room.decision === option.value;
                        return (
                          <button
                            key={option.value}
                            type="button"
                            aria-pressed={selected}
                            onClick={() =>
                              onChange(
                                toggleRoomDecision(
                                  value,
                                  room.unitLabel,
                                  option.value,
                                ),
                              )
                            }
                            className={
                              selected
                                ? "rounded border border-blue-500 bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-800 focus-visible:outline focus-visible:outline-1 focus-visible:outline-current"
                                : "rounded border border-line bg-surface px-2 py-0.5 text-xs text-fg-secondary hover:text-fg focus-visible:outline focus-visible:outline-1 focus-visible:outline-current"
                            }
                          >
                            {option.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {room.decision === "PASS" && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                      <span className="text-fg-secondary">排除原因：</span>
                      <div
                        role="group"
                        aria-label={`${room.unitLabel}排除原因`}
                        className="flex flex-wrap gap-1"
                      >
                        {PASS_REASON_OPTIONS.map((reasonOption) => {
                          const selected = activeReason === reasonOption.value;
                          return (
                            <button
                              key={reasonOption.value}
                              type="button"
                              aria-pressed={selected}
                              onClick={() =>
                                onChange(
                                  setRoomPassReason(
                                    value,
                                    room.unitLabel,
                                    reasonOption.value,
                                  ),
                                )
                              }
                              className={
                                selected
                                  ? "rounded border border-blue-500 bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-800 focus-visible:outline focus-visible:outline-1 focus-visible:outline-current"
                                  : "rounded border border-line bg-surface px-2 py-0.5 text-xs text-fg-secondary hover:text-fg focus-visible:outline focus-visible:outline-1 focus-visible:outline-current"
                              }
                            >
                              {reasonOption.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </fieldset>
      )}

      <div className="space-y-1">
        <div className="flex items-center justify-between">
          <label htmlFor={`${baseId}-likes`} className="font-medium text-fg">
            喜欢
          </label>
          <span className="text-fg-secondary">
            {value.likes.length}/{MAX_RECAP_TEXT_LENGTH}
          </span>
        </div>
        <textarea
          id={`${baseId}-likes`}
          rows={2}
          maxLength={MAX_RECAP_TEXT_LENGTH}
          value={value.likes}
          onChange={(e) => updateField("likes", e.target.value)}
          placeholder="记录客户明确认可的点"
          className={`${INPUT_CLASS} resize-none`}
        />
      </div>

      <div className="space-y-1">
        <div className="flex items-center justify-between">
          <label htmlFor={`${baseId}-concerns`} className="font-medium text-fg">
            顾虑
          </label>
          <span className="text-fg-secondary">
            {value.concerns.length}/{MAX_RECAP_TEXT_LENGTH}
          </span>
        </div>
        <textarea
          id={`${baseId}-concerns`}
          rows={2}
          maxLength={MAX_RECAP_TEXT_LENGTH}
          value={value.concerns}
          onChange={(e) => updateField("concerns", e.target.value)}
          placeholder="记录客户提出的价格、户型、周边等顾虑"
          className={`${INPUT_CLASS} resize-none`}
        />
      </div>

      <div className="space-y-1">
        <div className="flex items-center justify-between">
          <label htmlFor={`${baseId}-family`} className="font-medium text-fg">
            家人意见
          </label>
          <span className="text-fg-secondary">
            {value.family.length}/{MAX_RECAP_TEXT_LENGTH}
          </span>
        </div>
        <textarea
          id={`${baseId}-family`}
          rows={2}
          maxLength={MAX_RECAP_TEXT_LENGTH}
          value={value.family}
          onChange={(e) => updateField("family", e.target.value)}
          placeholder="记录同行或未到场家人的反馈与关注点"
          className={`${INPUT_CLASS} resize-none`}
        />
      </div>

      <div className="space-y-1">
        <div className="flex items-center justify-between">
          <label htmlFor={`${baseId}-question`} className="font-medium text-fg">
            待核实问题
          </label>
          <span className="text-fg-secondary">
            {value.question.length}/{MAX_RECAP_TEXT_LENGTH}
          </span>
        </div>
        <input
          id={`${baseId}-question`}
          type="text"
          maxLength={MAX_RECAP_TEXT_LENGTH}
          value={value.question}
          onChange={(e) => updateField("question", e.target.value)}
          placeholder="记录需要向业主、物业或内部核实的问题"
          className={INPUT_CLASS}
        />
      </div>

      <div className="space-y-1">
        <div className="flex items-center justify-between">
          <label htmlFor={`${baseId}-promise`} className="font-medium text-fg">
            下一步承诺
            {hasScheduleInput && (
              <span className="ml-1 font-normal text-fg-secondary">
                （安排回访时必填）
              </span>
            )}
          </label>
          <span className="text-fg-secondary">
            {value.promise.length}/{MAX_RECAP_TEXT_LENGTH}
          </span>
        </div>
        <input
          id={`${baseId}-promise`}
          type="text"
          maxLength={MAX_RECAP_TEXT_LENGTH}
          aria-required={hasScheduleInput}
          value={value.promise}
          onChange={(e) => updateField("promise", e.target.value)}
          placeholder="记录承诺给客户的资料、核实项或跟进动作"
          className={INPUT_CLASS}
        />
      </div>

      {canPlan && (
        <fieldset className="space-y-1.5 border-0 p-0">
          <div className="flex items-center justify-between">
            <legend className="font-medium text-fg">
              计划回访时间
              <span className="ml-1 font-normal text-fg-secondary">（可选）</span>
            </legend>
            {(value.date || value.time) && (
              <button
                type="button"
                onClick={clearSchedule}
                className="text-xs text-fg-secondary underline hover:text-fg focus-visible:outline focus-visible:outline-1 focus-visible:outline-current"
              >
                清除日期时间
              </button>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <label
                htmlFor={`${baseId}-date`}
                className="block text-fg-secondary"
              >
                回访日期
              </label>
              <input
                id={`${baseId}-date`}
                type="date"
                value={value.date}
                onChange={(e) => updateField("date", e.target.value)}
                className={INPUT_CLASS}
              />
            </div>
            <div className="space-y-1">
              <label
                htmlFor={`${baseId}-time`}
                className="block text-fg-secondary"
              >
                回访时间
              </label>
              <input
                id={`${baseId}-time`}
                type="time"
                value={value.time}
                onChange={(e) => updateField("time", e.target.value)}
                className={INPUT_CLASS}
              />
            </div>
          </div>
        </fieldset>
      )}

      {suggestions.length > 0 && (
        <section
          aria-label="回访准备建议"
          className="space-y-1 rounded border border-line bg-surface p-2"
        >
          <p className="font-medium text-fg">准备建议</p>
          <ul className="list-disc space-y-0.5 pl-4 text-fg-secondary">
            {suggestions.map((suggestion) => (
              <li key={suggestion}>{suggestion}</li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
