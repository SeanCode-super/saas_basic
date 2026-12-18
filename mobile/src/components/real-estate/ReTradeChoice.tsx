import { useEffect, useMemo, useState } from "react";
import { Button, Input, Text, View } from "@tarojs/components";
import "./batch-a.scss";

export interface Choice {
  id: number;
  label: string;
  note?: string;
}

export interface ReTradeChoiceProps {
  label: string;
  value?: number;
  options: Choice[];
  disabled?: boolean;
  remote?: boolean;
  hasMore?: boolean;
  loading?: boolean;
  onChange: (id: number) => void;
  onSearch?: (keyword: string) => void;
  onMore?: () => void;
}

export function ReTradeChoice({
  label,
  value,
  options,
  disabled,
  remote,
  hasMore,
  loading,
  onChange,
  onSearch,
  onMore
}: ReTradeChoiceProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [applied, setApplied] = useState("");
  const [limit, setLimit] = useState(25);

  useEffect(() => {
    if (disabled) setOpen(false);
  }, [disabled]);

  const selected = useMemo(() => options.find((o) => o.id === value), [options, value]);

  const matches = useMemo(() => {
    const term = query.trim();
    if (!term || (remote && term === applied)) return options;
    return options.filter((o) => [o.label, o.note].join(" ").includes(term));
  }, [options, query, remote, applied]);

  const doSearch = () => {
    setLimit(25);
    const trimmed = query.trim();
    setApplied(trimmed);
    if (remote) onSearch?.(trimmed);
  };

  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (next && remote && !query && applied) {
      setApplied("");
      onSearch?.("");
    }
  };

  return (
    <View className="trade-choice">
      <Text className="tc-label">{label}</Text>
      <Button className="choice-value" disabled={disabled} onClick={toggle}>
        <Text className={`choice-text${!selected ? " placeholder" : ""}`}>
          {selected?.label || `选择${label}`}
        </Text>
        <Text className="choice-arrow">{open ? "▾" : "›"}</Text>
      </Button>

      {open && (
        <View className="choice-list">
          <View className="choice-search">
            <Input
              value={query}
              className="tc-input"
              placeholder={`搜索${label}`}
              confirmType="search"
              onInput={(e) => setQuery(e.detail.value)}
              onConfirm={doSearch}
            />
            {remote && (
              <Button className="tc-search-btn" onClick={doSearch}>
                搜索
              </Button>
            )}
          </View>
          {matches.slice(0, limit).map((option) => (
            <Button
              key={option.id}
              className={`choice-row${option.id === value ? " active" : ""}`}
              onClick={() => {
                onChange(option.id);
                setOpen(false);
                setQuery("");
              }}
            >
              <Text className="choice-row-title">{option.label}</Text>
              {option.note ? <Text className="choice-note">{option.note}</Text> : null}
            </Button>
          ))}
          {loading ? (
            <Text className="choice-note tc-empty">正在读取{label}…</Text>
          ) : !matches.length ? (
            <Text className="choice-note tc-empty">没有符合条件的{label}</Text>
          ) : null}
          {matches.length > limit ? (
            <Button className="tc-more-btn" onClick={() => setLimit((l) => l + 25)}>
              查看更多
            </Button>
          ) : hasMore ? (
            <Button className="tc-more-btn" disabled={loading} onClick={onMore}>
              载入更多
            </Button>
          ) : null}
        </View>
      )}
    </View>
  );
}

export default ReTradeChoice;
