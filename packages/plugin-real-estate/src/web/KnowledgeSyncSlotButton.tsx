import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Building2 } from "lucide-react";
import { extractApiErrorMessage, queryKeys } from "@saas-basics/core-sdk";
import { Button } from "@saas-basics/ui";
import { syncRealEstateKnowledgeBase } from "../api";

export function KnowledgeSyncSlotButton() {
  const qc = useQueryClient();
  const syncMut = useMutation({
    mutationFn: syncRealEstateKnowledgeBase,
    onSuccess: (res) => {
      toast.success(
        res.message || `已同步 ${res.docCount} 份实时房产楼盘与政策知识文档 (${res.chunkCount} 切片)`
      );
      void qc.invalidateQueries({ queryKey: queryKeys.ai.knowledgeBases() });
      void qc.invalidateQueries({ queryKey: ["ai", "knowledge", "docs"] });
    },
    onError: (e) => toast.error(extractApiErrorMessage(e, "同步实时房产数据失败"))
  });

  return (
    <Button
      variant="soft"
      size="xs"
      loading={syncMut.isPending}
      onClick={() => syncMut.mutate()}
    >
      <Building2 className="h-3.5 w-3.5" />
      同步实时房产数据
    </Button>
  );
}
