import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import { Upload } from "lucide-react";
import {
  publishIndustry,
  registeredIndustryApps,
  type IndustryManifest
} from "@saas-basics/core-sdk/api/industry";
import { extractApiErrorMessage } from "@saas-basics/core-sdk";
import {
  Button,
  ControlSurface,
  Input,
  ProDataTable,
  StatusBadge,
  SurfaceCard,
  Textarea
} from "@saas-basics/ui";

export default function RegisterIndustry() {
  const qc = useQueryClient();
  const [manifestJson, setManifestJson] = useState(
    JSON.stringify(
      {
        code: "custom_erp_ext",
        name: "自定义行业扩展应用",
        revision: 1,
        kind: "EMBED",
        description: "外部行业扩展包声明清单",
        pc: true,
        mobile: false,
        pcUrl: "https://example.com",
        columns: [],
        actions: []
      },
      null,
      2
    )
  );
  const [secret, setSecret] = useState("");

  const appsQ = useQuery({ queryKey: ["industry", "registry"], queryFn: registeredIndustryApps });

  const publishMut = useMutation({
    mutationFn: async () => {
      const parsed: unknown = JSON.parse(manifestJson);
      await publishIndustry(parsed, secret || undefined);
    },
    onSuccess: () => {
      toast.success("行业插件 Manifest 已登记发布");
      void qc.invalidateQueries({ queryKey: ["industry", "registry"] });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "登记清单失败，请检查 JSON 格式"))
  });

  const cols: ColumnDef<IndustryManifest, unknown>[] = [
    {
      accessorKey: "name",
      header: "插件名称 / 编码",
      cell: ({ row }) => (
        <div>
          <div className="font-medium text-fg">{row.original.name}</div>
          <div className="font-mono text-[11px] text-fg-muted">{row.original.code}</div>
        </div>
      )
    },
    { accessorKey: "kind", header: "集成类型", size: 96, cell: ({ row }) => <StatusBadge tone="primary">{row.original.kind}</StatusBadge> },
    { accessorKey: "revision", header: "版本", size: 78, meta: { align: "center" } },
    { accessorKey: "description", header: "说明" }
  ];

  return (
    <ControlSurface title="行业扩展插件登记中心">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_420px]">
        <SurfaceCard>
          <ProDataTable tableId="industry-registry" data={appsQ.data ?? []} columns={cols} loading={appsQ.isLoading} />
        </SurfaceCard>
        <SurfaceCard className="flex flex-col gap-3">
          <div className="text-sm font-semibold text-fg">发布 Manifest JSON</div>
          <Textarea rows={12} className="font-mono text-xs" value={manifestJson} onChange={(e) => setManifestJson(e.target.value)} />
          <Input value={secret} onChange={(e) => setSecret(e.target.value)} placeholder="签名密钥 Secret（可选）" />
          <Button variant="primary" loading={publishMut.isPending} onClick={() => publishMut.mutate()}>
            <Upload className="h-3.5 w-3.5" />
            登记并发布插件
          </Button>
        </SurfaceCard>
      </div>
    </ControlSurface>
  );
}
