import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Blocks, Plus } from "lucide-react";
import { industryEntries } from "@saas-basics/core-sdk/api/industry";
import { Button, ControlSurface, EmptyState, StatusBadge, SurfaceCard } from "@saas-basics/ui";

export default function IndustryDirectory() {
  const navigate = useNavigate();
  const entriesQ = useQuery({ queryKey: ["industry", "entries"], queryFn: industryEntries });
  const entries = entriesQ.data ?? [];

  return (
    <ControlSurface
      title="我的行业应用目录"
      actions={
        <Button variant="primary" size="xs" onClick={() => navigate("/industry/register")}>
          <Plus className="h-3.5 w-3.5" />
          登记行业应用插件
        </Button>
      }
    >
      {entries.length > 0 ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {entries.map((app) => (
            <SurfaceCard
              key={app.code}
              className="flex flex-col justify-between gap-3 transition-colors hover:border-brand-border"
            >
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-soft text-brand">
                      <Blocks className="h-4 w-4" />
                    </span>
                    <span className="text-sm font-semibold text-fg">{app.name}</span>
                  </div>
                  <StatusBadge tone="primary">{app.kind}</StatusBadge>
                </div>
                <div className="font-mono text-xs text-fg-muted">{app.code} · rev.{app.revision}</div>
              </div>
              <div className="flex justify-end">
                <Button variant="soft" size="xs" onClick={() => navigate(`/industry/${app.code}`)}>
                  进入应用
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            </SurfaceCard>
          ))}
        </div>
      ) : (
        <SurfaceCard>
          <EmptyState
            title="当前租户尚未安装外部行业应用"
            description="可通过「登记行业应用插件」挂载原生模块或内嵌业务扩展"
          />
        </SurfaceCard>
      )}
    </ControlSurface>
  );
}
