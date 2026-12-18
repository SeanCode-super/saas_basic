import { useMemo, useState } from "react";
import { Button, Input, ScrollView, Text, View } from "@tarojs/components";
import { AppIcon } from "@/components/AppIcon";
import "./batch-a.scss";

export interface StaffOption {
  userId: number;
  userName: string;
  deptName?: string;
}

export interface ReStaffPickerProps {
  value: number | null | undefined;
  options: StaffOption[];
  placeholder?: string;
  title?: string;
  clearable?: boolean;
  onChange: (value: number | null, option?: StaffOption | null) => void;
}

export function ReStaffPicker({
  value,
  options,
  placeholder = "选择或搜索人员",
  title = "选择人员",
  clearable = false,
  onChange
}: ReStaffPickerProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");

  const selectedOption = useMemo(
    () => options.find((o) => Number(o.userId) === Number(value)) || null,
    [options, value]
  );

  const filteredOptions = useMemo(() => {
    const kw = query.trim().toLowerCase();
    if (!kw) return options;
    return options.filter((o) => `${o.userName || ""} ${o.deptName || ""}`.toLowerCase().includes(kw));
  }, [options, query]);

  return (
    <View className="sp-wrap">
      <View
        className="sp-trigger"
        onClick={() => {
          setQuery("");
          setOpen(true);
        }}
      >
        {selectedOption ? (
          <View className="sp-selected">
            <View className="sp-mini-avatar">{(selectedOption.userName || "人").slice(0, 1)}</View>
            <Text className="sp-sel-name">{selectedOption.userName}</Text>
            {selectedOption.deptName ? <Text className="sp-sel-dept">{selectedOption.deptName}</Text> : null}
          </View>
        ) : (
          <Text className="sp-placeholder">{placeholder}</Text>
        )}
        <View className="sp-right">
          {clearable && selectedOption && (
            <View
              className="sp-clear"
              onClick={(e) => {
                e.stopPropagation();
                onChange(null, null);
              }}
            >
              ×
            </View>
          )}
          <Text className="sp-chevron">›</Text>
        </View>
      </View>

      {open && (
        <View className="modal-overlay sp-mask" onClick={() => setOpen(false)}>
          <View className="sp-sheet" onClick={(e) => e.stopPropagation()}>
            <View className="sp-sheet-head">
              <Text className="sp-sheet-title">{title}</Text>
              <Button className="sp-close-btn" onClick={() => setOpen(false)}>
                关闭
              </Button>
            </View>
            <View className="sp-search-box">
              <AppIcon name="search" size={15} color="#94a3b8" />
              <Input
                value={query}
                className="sp-search-input"
                placeholder="输入姓名或部门关键字搜索..."
                confirmType="search"
                onInput={(e) => setQuery(e.detail.value)}
              />
              {query ? (
                <View className="sp-clear" onClick={() => setQuery("")}>
                  ×
                </View>
              ) : null}
            </View>
            <ScrollView scrollY className="sp-list">
              {!filteredOptions.length && <View className="sp-empty">未找到匹配人员</View>}
              {filteredOptions.map((opt) => (
                <View
                  key={opt.userId}
                  className={`sp-row${Number(value) === Number(opt.userId) ? " active" : ""}`}
                  onClick={() => {
                    onChange(opt.userId, opt);
                    setOpen(false);
                  }}
                >
                  <View className="sp-avatar">{(opt.userName || "人").slice(0, 1)}</View>
                  <View className="sp-row-info">
                    <Text className="sp-row-name">{opt.userName}</Text>
                    {opt.deptName ? <Text className="sp-row-dept">{opt.deptName}</Text> : null}
                  </View>
                  {Number(value) === Number(opt.userId) && <Text className="sp-check">✓</Text>}
                </View>
              ))}
            </ScrollView>
          </View>
        </View>
      )}
    </View>
  );
}

export default ReStaffPicker;
