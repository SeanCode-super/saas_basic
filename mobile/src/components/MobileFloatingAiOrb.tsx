import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Text, View } from "@tarojs/components";
import Taro from "@tarojs/taro";
import { AppIcon } from "@/components/AppIcon";
import { getMobileToken } from "@/services/request";

function readCurrentRoute(): string {
  if (typeof window === "undefined") return "";
  const hash = window.location.hash || "";
  const cleaned = hash.replace(/^#/, "").split("?")[0];
  return cleaned || window.location.pathname || "";
}

function getContextSuggestions(route: string): { title: string; prompts: string[] } {
  const r = route.toLowerCase();
  if (r.includes("/workflow")) {
    return {
      title: "当前页 · 审批中心",
      prompts: [
        "梳理我当前待审批单据的优先级与风险点",
        "按审批流程统计运行中与已办结实例数量"
      ]
    };
  }
  if (r.includes("/crm")) {
    return {
      title: "当前页 · 客户外勤",
      prompts: [
        "按等级统计 CRM 客户分布及公海池占比",
        "查看最近重点客户跟进建议与转化机会"
      ]
    };
  }
  if (r.includes("/real-estate/projects")) {
    return {
      title: "当前页 · 在售项目与销控",
      prompts: [
        "按在售楼盘汇总总货值(万元)、总套数与可售余量排行",
        "统计各城市在售项目数量与总可售房源分布"
      ]
    };
  }
  if (r.includes("/real-estate/opportunities") || r.includes("/real-estate/workbench")) {
    return {
      title: "当前页 · 客户跟进与机会",
      prompts: [
        "梳理高意向购房客户的预算、阻力与今日推进话术",
        "按意向等级统计房产购房客户分布及平均最高预算"
      ]
    };
  }
  return {
    title: "随时呼出 · 天枢 AI 2.0",
    prompts: [
      "汇总今日核心经营指标、待办审批与优先推进事项",
      "梳理当前待我审批的业务单据优先级"
    ]
  };
}

/**
 * 移动端全局悬浮 AI 语音球：
 * - 在除登录页和 AI 助手页外的任意业务页面常驻右下角，支持上下拖动贴边；
 * - 轻点弹出轻量快捷面板，自动感知当前所在业务页并支持一键进入语音对话或拍照自动识图。
 */
export function MobileFloatingAiOrb() {
  const [route, setRoute] = useState<string>(readCurrentRoute);
  const [hasToken, setHasToken] = useState<boolean>(() => Boolean(getMobileToken()));
  const [sheetOpen, setSheetOpen] = useState(false);
  const [bottomOffset, setBottomOffset] = useState(86);

  const draggingRef = useRef(false);
  const startYRef = useRef(0);
  const startBottomRef = useRef(86);
  const movedRef = useRef(false);

  useEffect(() => {
    if (process.env.TARO_ENV !== "h5" || typeof window === "undefined") return;
    const sync = () => {
      setRoute(readCurrentRoute());
      setHasToken(Boolean(getMobileToken()));
      setSheetOpen(false);
    };
    sync();
    window.addEventListener("hashchange", sync);
    window.addEventListener("popstate", sync);
    const timer = window.setInterval(() => {
      const nextRoute = readCurrentRoute();
      const nextToken = Boolean(getMobileToken());
      setRoute((prev) => (prev === nextRoute ? prev : nextRoute));
      setHasToken((prev) => (prev === nextToken ? prev : nextToken));
    }, 800);
    return () => {
      window.removeEventListener("hashchange", sync);
      window.removeEventListener("popstate", sync);
      window.clearInterval(timer);
    };
  }, []);

  if (process.env.TARO_ENV !== "h5") return null;
  if (!hasToken) return null;
  const rLower = route.toLowerCase();
  if (!rLower || rLower.includes("/pages/login/") || rLower.includes("/pages/ai/")) {
    return null;
  }

  const ctx = getContextSuggestions(route);

  const openAi = (query: string) => {
    setSheetOpen(false);
    const sep = query ? `?${query}` : "";
    void Taro.navigateTo({ url: `/pages/ai/index${sep}` });
  };

  const onTouchStart = (e: any) => {
    const touch = e?.touches?.[0];
    if (!touch) return;
    draggingRef.current = true;
    movedRef.current = false;
    startYRef.current = touch.clientY;
    startBottomRef.current = bottomOffset;
  };

  const onTouchMove = (e: any) => {
    if (!draggingRef.current) return;
    const touch = e?.touches?.[0];
    if (!touch) return;
    const dy = startYRef.current - touch.clientY;
    if (Math.abs(dy) > 6) movedRef.current = true;
    const maxBottom = Math.max(120, (typeof window !== "undefined" ? window.innerHeight : 700) - 130);
    setBottomOffset(Math.min(maxBottom, Math.max(76, startBottomRef.current + dy)));
  };

  const onTouchEnd = () => {
    draggingRef.current = false;
  };

  if (typeof document === "undefined" || !document.body) return null;

  return createPortal(
    <>
      {/* Draggable Floating AI Orb */}
      <View
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        onClick={() => {
          if (movedRef.current) {
            movedRef.current = false;
            return;
          }
          setSheetOpen(true);
        }}
        style={{
          position: "fixed",
          right: "14px",
          bottom: `${bottomOffset}px`,
          zIndex: 900,
          width: "48px",
          height: "48px",
          borderRadius: "999px",
          background: "linear-gradient(135deg, #3370ff 0%, #6366f1 100%)",
          boxShadow: "0 6px 18px rgba(51, 112, 255, 0.36)",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          color: "#ffffff",
          border: "2px solid rgba(255, 255, 255, 0.88)",
          cursor: "pointer",
          userSelect: "none"
        }}
      >
        <AppIcon name="sparkles" size={18} color="#ffffff" />
        <Text style={{ fontSize: "9.5px", fontWeight: 700, lineHeight: 1, marginTop: "1px" }}>AI</Text>
      </View>

      {/* Quick Contextual AI Sheet */}
      {sheetOpen && (
        <View
          onClick={() => setSheetOpen(false)}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 950,
            backgroundColor: "rgba(15, 23, 42, 0.38)",
            display: "flex",
            alignItems: "flex-end",
            justifyContent: "center"
          }}
        >
          <View
            onClick={(e) => e.stopPropagation()}
            style={{
              width: "100%",
              maxWidth: "480px",
              backgroundColor: "#ffffff",
              borderTopLeftRadius: "18px",
              borderTopRightRadius: "18px",
              padding: "16px 16px calc(18px + env(safe-area-inset-bottom))",
              boxShadow: "0 -8px 28px rgba(15, 23, 42, 0.16)"
            }}
          >
            <View className="m-row" style={{ justifyContent: "space-between", alignItems: "center", marginBottom: "12px" }}>
              <View className="m-row" style={{ gap: "8px", alignItems: "center" }}>
                <View
                  style={{
                    width: "26px",
                    height: "26px",
                    borderRadius: "8px",
                    background: "linear-gradient(135deg, #3370ff 0%, #6366f1 100%)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center"
                  }}
                >
                  <AppIcon name="sparkles" size={14} color="#ffffff" />
                </View>
                <View className="m-col">
                  <Text style={{ fontSize: "14.5px", fontWeight: 700, color: "#1f2329" }}>天枢 AI 随手助理</Text>
                  <Text style={{ fontSize: "11px", color: "#646a73" }}>{ctx.title}</Text>
                </View>
              </View>
              <Text style={{ fontSize: "12.5px", color: "#8f959e", padding: "4px 6px" }} onClick={() => setSheetOpen(false)}>
                关闭
              </Text>
            </View>

            {/* Primary Multimodal Entry Row */}
            <View className="m-row" style={{ gap: "8px", marginBottom: "12px" }}>
              <View
                onClick={() => openAi("mode=voice")}
                style={{
                  flex: 1,
                  padding: "11px 10px",
                  borderRadius: "12px",
                  background: "linear-gradient(135deg, #eef4ff 0%, #e8edff 100%)",
                  border: "1px solid rgba(51, 112, 255, 0.22)",
                  textAlign: "center"
                }}
              >
                <Text style={{ display: "block", fontSize: "13px", fontWeight: 700, color: "#3370ff" }}>按住说话</Text>
                <Text style={{ display: "block", fontSize: "10.5px", color: "#646a73", marginTop: "2px" }}>松手直发问 AI</Text>
              </View>
              <View
                onClick={() => openAi("mode=vision")}
                style={{
                  flex: 1,
                  padding: "11px 10px",
                  borderRadius: "12px",
                  background: "linear-gradient(135deg, #ecfdf5 0%, #e6f9f0 100%)",
                  border: "1px solid rgba(16, 185, 129, 0.22)",
                  textAlign: "center"
                }}
              >
                <Text style={{ display: "block", fontSize: "13px", fontWeight: 700, color: "#059669" }}>拍图自动识别</Text>
                <Text style={{ display: "block", fontSize: "10.5px", color: "#646a73", marginTop: "2px" }}>截图/名片/票据</Text>
              </View>
              <View
                onClick={() => openAi("")}
                style={{
                  flex: 1,
                  padding: "11px 10px",
                  borderRadius: "12px",
                  backgroundColor: "#f7f8fa",
                  border: "1px solid rgba(60, 60, 67, 0.1)",
                  textAlign: "center"
                }}
              >
                <Text style={{ display: "block", fontSize: "13px", fontWeight: 700, color: "#1f2329" }}>进入对话</Text>
                <Text style={{ display: "block", fontSize: "10.5px", color: "#646a73", marginTop: "2px" }}>查数据与知识库</Text>
              </View>
            </View>

            {/* Contextual 1-tap questions */}
            <Text style={{ display: "block", fontSize: "11.5px", color: "#8f959e", marginBottom: "6px" }}>
              结合当前页面快速提问：
            </Text>
            <View className="m-col" style={{ gap: "6px" }}>
              {ctx.prompts.map((p) => (
                <View
                  key={p}
                  onClick={() => openAi(`prompt=${encodeURIComponent(p)}`)}
                  style={{
                    padding: "10px 12px",
                    borderRadius: "10px",
                    backgroundColor: "#f7f9fc",
                    border: "0.5px solid rgba(51, 112, 255, 0.14)",
                    fontSize: "12.5px",
                    color: "#1f2329",
                    fontWeight: 500
                  }}
                >
                  <Text>{p} →</Text>
                </View>
              ))}
            </View>
          </View>
        </View>
      )}
    </>,
    document.body
  );
}
