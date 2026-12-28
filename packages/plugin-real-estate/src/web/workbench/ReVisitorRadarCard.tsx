import { forwardRef, useCallback, useEffect, useImperativeHandle, useState } from "react";
import { useNavigate } from "react-router-dom";
import { RefreshCw } from "lucide-react";
import { Button, SurfaceCard } from "@saas-basics/ui";
import { listRecentVisitorRadar, type VisitorRadarItem } from "../../api";
import { ReMicroMotionBadge } from "../components/ReMicroMotionBadge";
import "./workbench.css";

export interface ReVisitorRadarCardProps {
  opportunityId?: number;
  limit?: number;
}

export interface ReVisitorRadarCardRef {
  refresh: () => Promise<void>;
}

function eventLabel(ev: string): string {
  const map: Record<string, string> = {
    GUEST_FEEDBACK: "主动反馈",
    OPEN_SHARE: "打开选房单",
    VIEW_FLOOR_PLAN: "细看户型图",
    FAVORITE_UNIT: "收藏房源",
    DURATION_PING: "深度停留",
    ASK_AI: "查看房源问答"
  };
  return map[ev] || "浏览动态";
}

function shortTime(ts: string): string {
  if (!ts) return "";
  return ts.replace("T", " ").slice(5, 16);
}

export const ReVisitorRadarCard = forwardRef<ReVisitorRadarCardRef, ReVisitorRadarCardProps>(
  function ReVisitorRadarCard({ opportunityId, limit = 5 }, ref) {
    const navigate = useNavigate();
    const [loading, setLoading] = useState(false);
    const [items, setItems] = useState<Array<VisitorRadarItem & { repeatCount: number }>>([]);

    const load = useCallback(async () => {
      setLoading(true);
      try {
        const raw = await listRecentVisitorRadar(opportunityId, Math.max(limit * 4, 16));
        const grouped: Array<VisitorRadarItem & { repeatCount: number }> = [];
        const seen = new Map<string, number>();
        for (const row of raw) {
          const dedupeKey = `${row.opportunityId}:${row.eventType}`;
          const existingIdx = seen.get(dedupeKey);
          if (existingIdx !== undefined) {
            grouped[existingIdx].repeatCount += 1;
            continue;
          }
          seen.set(dedupeKey, grouped.length);
          grouped.push({ ...row, repeatCount: 1 });
          if (grouped.length >= limit) break;
        }
        setItems(grouped);
      } catch {
        setItems([]);
      } finally {
        setLoading(false);
      }
    }, [limit, opportunityId]);

    useImperativeHandle(ref, () => ({ refresh: load }), [load]);

    useEffect(() => {
      void load();
    }, [load]);

    const goCustomer = (item: VisitorRadarItem) => {
      navigate(`/apps/real_estate/customers/opportunities/${item.opportunityId}`);
    };

    return (
      <SurfaceCard padding="none" className="re-radar-card overflow-hidden">
        <div className="re-radar-head border-b border-line-subtle px-4 py-3">
          <div className="re-radar-title-wrap">
            <ReMicroMotionBadge variant={items.length ? "radar-pulse" : "live-dot"} />
            <strong>客户访客雷达</strong>
            {items.length > 0 && (
              <span className="re-radar-count re-tabular">近 {items.length} 条动态</span>
            )}
          </div>
          <Button size="xs" variant="outline" loading={loading} onClick={() => void load()}>
            <RefreshCw className="h-3 w-3" />
            刷新
          </Button>
        </div>

        <div className="px-3.5 py-2.5">
          {items.length === 0 ? (
            <div className="re-radar-empty">
              家庭选房单提交后可查看共享意见。查看与试算摘要仅在访客主动同意时展示。
            </div>
          ) : (
            <div className="re-radar-list">
              {items.map((item) => (
                <div
                  key={item.id}
                  className="re-radar-row"
                  onClick={() => goCustomer(item)}
                >
                  <div className="re-radar-row-top">
                    <span className={`re-radar-badge ${item.eventType === "FAVORITE_UNIT" ? "is-hot" : ""}`}>
                      {eventLabel(item.eventType)}
                      {item.repeatCount > 1 ? ` ×${item.repeatCount}` : ""}
                    </span>
                    <strong className="re-radar-opp">{item.opportunityTitle}</strong>
                    <span className="re-radar-time re-tabular">{shortTime(item.createdAt)}</span>
                  </div>
                  <p className="re-radar-detail">{item.detailText}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </SurfaceCard>
    );
  }
);

export default ReVisitorRadarCard;
