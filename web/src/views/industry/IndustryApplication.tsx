import { useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import { ArrowLeft, Plus, Trash2 } from "lucide-react";
import {
  industryAction,
  industryEntries,
  industryRequestId,
  moduleRecords,
  saveModuleRecord
} from "@saas-basics/core-sdk/api/industry";
import { extractApiErrorMessage } from "@saas-basics/core-sdk";
import {
  Button,
  ControlSurface,
  EmptyState,
  Input,
  ModalDialog,
  ProDataTable,
  StatusBadge,
  SurfaceCard
} from "@saas-basics/ui";

export default function IndustryApplication() {
  const { appCode = "" } = useParams<{ appCode: string }>();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [modalOpen, setModalOpen] = useState(false);
  const [formInput, setFormInput] = useState<Record<string, string>>({});

  const entriesQ = useQuery({ queryKey: ["industry", "entries"], queryFn: industryEntries });
  const app = useMemo(
    () => (entriesQ.data ?? []).find((e) => e.code === appCode) ?? null,
    [entriesQ.data, appCode]
  );

  const appKind = app?.kind ?? "";
  const queryActionKey = app?.pages?.[0]?.query || app?.actions?.[0]?.key || "list";

  const recordsQ = useQuery({
    queryKey: ["industry", "records", appCode, appKind, queryActionKey],
    queryFn: async () => {
      if (!appCode) return [];
      if (appKind === "MODULE") {
        const res = await moduleRecords(appCode, 1);
        return res.records ?? [];
      }
      if (appKind === "NATIVE") {
        return industryAction(appCode, queryActionKey, industryRequestId(), {});
      }
      return [];
    },
    enabled: Boolean(appCode && appKind && appKind !== "EMBED")
  });

  const createMut = useMutation({
    mutationFn: async () => {
      if (!app) return;
      if (app.kind === "MODULE") {
        await saveModuleRecord(app.code, "create", formInput);
      } else {
        await industryAction(app.code, "create", industryRequestId(), formInput);
      }
    },
    onSuccess: () => {
      toast.success("业务记录已提交");
      setModalOpen(false);
      setFormInput({});
      void qc.invalidateQueries({ queryKey: ["industry", "records", appCode] });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "提交记录失败"))
  });

  const cols = useMemo<ColumnDef<Record<string, string>, unknown>[]>(() => {
    const base: ColumnDef<Record<string, string>, unknown>[] = (app?.columns ?? []).map((c) => ({
      id: c.key,
      header: c.label,
      cell: ({ row }) => <span className="text-xs text-fg">{row.original[c.key] || "-"}</span>
    }));
    if (app?.kind === "MODULE") {
      base.push({
        id: "ops",
        header: "操作",
        size: 74,
        meta: { align: "right" },
        cell: ({ row }) => (
          <Button
            variant="ghost"
            size="iconSm"
            onClick={() =>
              void saveModuleRecord(app.code, "delete", { id: row.original.id }).then(() => {
                toast.success("已删除");
                void qc.invalidateQueries({ queryKey: ["industry", "records", appCode] });
              })
            }
          >
            <Trash2 className="h-3.5 w-3.5 text-danger" />
          </Button>
        )
      });
    }
    return base;
  }, [app, appCode, qc]);

  return (
    <ControlSurface
      title={app?.name || `行业应用 · ${appCode}`}
      badge={app ? <StatusBadge tone="primary">{app.kind}</StatusBadge> : undefined}
      actions={
        <Button variant="outline" size="xs" onClick={() => navigate("/industry")}>
          <ArrowLeft className="h-3.5 w-3.5" />
          返回应用目录
        </Button>
      }
    >
      {!app ? (
        <SurfaceCard>
          <EmptyState title="未找到已授权的行业应用" description={`应用编码 ${appCode} 未在当前租户激活`} />
        </SurfaceCard>
      ) : app.kind === "EMBED" && app.url ? (
        <SurfaceCard padding="none" className="overflow-hidden">
          <iframe src={app.url} title={app.name} className="h-[720px] w-full border-0" />
        </SurfaceCard>
      ) : (
        <SurfaceCard>
          <ProDataTable
            tableId={`industry-${app.code}`}
            data={recordsQ.data ?? []}
            columns={cols}
            loading={recordsQ.isLoading}
            toolbarRight={
              <Button variant="primary" size="xs" onClick={() => setModalOpen(true)}>
                <Plus className="h-3.5 w-3.5" />
                新增业务记录
              </Button>
            }
          />
        </SurfaceCard>
      )}

      <ModalDialog
        open={modalOpen}
        onOpenChange={setModalOpen}
        title={`新增 ${app?.name || ""} 记录`}
        footer={
          <>
            <Button variant="outline" onClick={() => setModalOpen(false)}>取消</Button>
            <Button variant="primary" loading={createMut.isPending} onClick={() => createMut.mutate()}>提交</Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          {(app?.columns ?? []).map((f) => (
            <Input
              key={f.key}
              type={f.type === "number" ? "number" : f.type === "date" ? "date" : "text"}
              value={formInput[f.key] ?? ""}
              onChange={(e) => setFormInput({ ...formInput, [f.key]: e.target.value })}
              placeholder={f.label}
            />
          ))}
        </div>
      </ModalDialog>
    </ControlSurface>
  );
}
