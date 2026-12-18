import { useMemo } from "react";
import type { ReProjectRow } from "../../api/real-estate";

export interface RePublishedBuildingModelsProps {
  bindings?: ReProjectRow["modelBindings"];
  summaryOnly?: boolean;
}

export function RePublishedBuildingModels({ bindings, summaryOnly }: RePublishedBuildingModelsProps) {
  const published = useMemo(
    () =>
      (bindings || []).filter(
        (model) =>
          model.published &&
          model.verifyStatus === "VERIFIED" &&
          model.modelUrl &&
          /^(https?:[/][/]|[/](?![/\\]))/.test(model.modelUrl)
      ),
    [bindings]
  );

  if (!published.length) return null;

  if (summaryOnly) {
    return (
      <div className="pt-3.5 text-[13px]">
        <b className="font-semibold text-fg">已核验的楼栋模型</b>
        <p className="my-1.5 break-words text-fg-secondary">
          {published.map((model) => model.buildingCode).join("、")}，可在详情中打开。
        </p>
      </div>
    );
  }

  return (
    <div className="my-2 flex flex-wrap gap-x-4 gap-y-2 text-[13px]" aria-label="已核验的楼栋模型">
      {published.map((model) => (
        <a
          key={model.id}
          href={model.modelUrl}
          rel="noopener noreferrer"
          target="_blank"
          className="text-brand-text break-words hover:underline"
        >
          打开 {model.buildingCode} 的已核验模型
        </a>
      ))}
    </div>
  );
}

export default RePublishedBuildingModels;
