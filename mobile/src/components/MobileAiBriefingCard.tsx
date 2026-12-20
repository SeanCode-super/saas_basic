import { useEffect, useState } from "react";
import { Text, View } from "@tarojs/components";
import { AppIcon } from "@/components/AppIcon";
import { mobileApi, type MobileAiBriefing } from "@/services/api";
import { getMobileToken } from "@/services/request";

interface MobileAiBriefingCardProps {
  onNavigate: (url: string) => void;
  revision?: number;
}

function priorityStyle(priority: string): { label: string; bg: string; color: string } {
  const p = (priority || "").toUpperCase();
  if (p === "URGENT") return { label: "紧急", bg: "#fff1f0", color: "#f54a45" };
  if (p === "HIGH") return { label: "高优", bg: "#fff7e6", color: "#d46b08" };
  return { label: "建议", bg: "#eef4ff", color: "#3370ff" };
}

export function MobileAiBriefingCard({ onNavigate, revision = 0 }: MobileAiBriefingCardProps) {
  const [briefing, setBriefing] = useState<MobileAiBriefing | null>(null);
  const [expanded, setExpanded] = useState(true);

  useEffect(() => {
    if (!getMobileToken()) return;
    let active = true;
    mobileApi
      .todayAiBriefing()
      .then((res) => {
        if (active && res) setBriefing(res);
      })
      .catch(() => {
        // non-blocking optional widget
      });
    return () => {
      active = false;
    };
  }, [revision]);

  if (!briefing) return null;

  return (
    <View
      style={{
        margin: "12px 14px 0",
        borderRadius: "14px",
        background: "linear-gradient(135deg, #f3f7ff 0%, #ffffff 55%, #f6f4ff 100%)",
        border: "1px solid rgba(51, 112, 255, 0.16)",
        padding: "13px 14px",
        boxShadow: "0 2px 10px rgba(31, 35, 41, 0.04)"
      }}
    >
      <View
        className="m-row"
        style={{ justifyContent: "space-between", alignItems: "center", gap: "8px" }}
        onClick={() => setExpanded((v) => !v)}
      >
        <View className="m-row" style={{ gap: "8px", alignItems: "center", flex: 1, minWidth: 0 }}>
          <View
            style={{
              width: "26px",
              height: "26px",
              borderRadius: "8px",
              background: "linear-gradient(135deg, #3370ff 0%, #6366f1 100%)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0
            }}
          >
            <AppIcon name="sparkles" size={14} color="#ffffff" />
          </View>
          <View className="m-col" style={{ minWidth: 0, flex: 1 }}>
            <Text style={{ fontSize: "14px", fontWeight: 700, color: "#1f2329" }}>今日 AI 行动简报</Text>
            <Text style={{ fontSize: "11px", color: "#646a73" }}>{briefing.roleLabel}</Text>
          </View>
        </View>
        <View
          style={{
            padding: "4px 10px",
            borderRadius: "999px",
            backgroundColor: "#3370ff",
            color: "#ffffff",
            fontSize: "11.5px",
            fontWeight: 600,
            flexShrink: 0
          }}
          onClick={(e) => {
            e.stopPropagation();
            onNavigate("/pages/ai/index");
          }}
        >
          <Text>语音问 AI</Text>
        </View>
      </View>

      <Text
        style={{
          display: "block",
          marginTop: "8px",
          fontSize: "12.5px",
          lineHeight: 1.5,
          color: "#4e5969",
          whiteSpace: "normal"
        }}
      >
        {briefing.executiveSummary}
      </Text>

      {expanded && briefing.actionCards.length > 0 && (
        <View className="m-col" style={{ gap: "8px", marginTop: "10px" }}>
          {briefing.actionCards.slice(0, 3).map((card) => {
            const badge = priorityStyle(card.priority);
            return (
              <View
                key={card.id}
                style={{
                  backgroundColor: "rgba(255, 255, 255, 0.92)",
                  border: "0.5px solid rgba(60, 60, 67, 0.1)",
                  borderRadius: "10px",
                  padding: "10px 11px"
                }}
              >
                <View className="m-row" style={{ justifyContent: "space-between", alignItems: "center", gap: "6px" }}>
                  <View className="m-row" style={{ gap: "6px", alignItems: "center", minWidth: 0, flex: 1 }}>
                    <Text
                      style={{
                        fontSize: "10.5px",
                        fontWeight: 600,
                        padding: "1px 6px",
                        borderRadius: "999px",
                        backgroundColor: badge.bg,
                        color: badge.color,
                        flexShrink: 0
                      }}
                    >
                      {badge.label}
                    </Text>
                    <Text
                      style={{
                        fontSize: "13px",
                        fontWeight: 600,
                        color: "#1f2329",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap"
                      }}
                    >
                      {card.title}
                    </Text>
                  </View>
                </View>
                <Text
                  style={{
                    display: "block",
                    marginTop: "4px",
                    fontSize: "11.5px",
                    color: "#646a73",
                    lineHeight: 1.45,
                    whiteSpace: "normal"
                  }}
                >
                  {card.reason}
                </Text>
                <View className="m-row" style={{ justifyContent: "space-between", marginTop: "8px", alignItems: "center" }}>
                  <Text
                    style={{ fontSize: "12px", fontWeight: 600, color: "#3370ff" }}
                    onClick={() => {
                      if (card.mobileRoutePath) {
                        onNavigate(card.mobileRoutePath);
                      } else if (card.aiPrompt) {
                        onNavigate(`/pages/ai/index?prompt=${encodeURIComponent(card.aiPrompt)}`);
                      }
                    }}
                  >
                    {card.primaryActionLabel} →
                  </Text>
                  {card.aiPrompt ? (
                    <Text
                      style={{
                        fontSize: "11px",
                        fontWeight: 500,
                        color: "#4f46e5",
                        backgroundColor: "#eef2ff",
                        padding: "2px 8px",
                        borderRadius: "999px"
                      }}
                      onClick={() =>
                        onNavigate(`/pages/ai/index?prompt=${encodeURIComponent(card.aiPrompt || "")}`)
                      }
                    >
                      AI 拆解
                    </Text>
                  ) : null}
                </View>
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
}
