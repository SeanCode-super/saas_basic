import { forwardRef, useId, useImperativeHandle, useRef } from "react";
import { Input, Select } from "@saas-basics/ui";
import { measurementFields, roomTypes, type OpeningRoom } from "../../../../../shared/real-estate/project";

export interface ReRoomFieldsHandle {
  focusRoom: () => void;
}

export interface ReRoomFieldsProps {
  value: OpeningRoom;
  onChange: (next: OpeningRoom) => void;
  buildings?: string[];
  lockIdentity?: boolean;
}

export const ReRoomFields = forwardRef<ReRoomFieldsHandle, ReRoomFieldsProps>(function ReRoomFields(
  { value, onChange, buildings = [], lockIdentity = false },
  ref
) {
  const buildingListId = useId();
  const roomInputRef = useRef<HTMLInputElement | null>(null);

  useImperativeHandle(ref, () => ({
    focusRoom: () => {
      setTimeout(() => roomInputRef.current?.focus(), 0);
    }
  }));

  const change = (values: Partial<OpeningRoom>) => {
    onChange({ ...value, ...values });
  };

  return (
    <div className="grid grid-cols-1 gap-x-4 gap-y-3 text-xs sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
      <label className="flex flex-col gap-1">
        <span className="font-medium text-fg-secondary">
          楼栋 <span className="text-danger">*</span>
        </span>
        <input
          aria-label="楼栋"
          list={buildingListId}
          value={value.buildingCode}
          disabled={lockIdentity}
          maxLength={64}
          aria-required="true"
          placeholder="选择或填写楼栋"
          onChange={(e) => change({ buildingCode: e.target.value })}
          className="h-8 w-full rounded-lg border border-line bg-surface px-2.5 text-xs text-fg focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15 disabled:cursor-not-allowed disabled:opacity-55"
        />
        <datalist id={buildingListId}>
          {buildings.map((code) => (
            <option key={code} value={code} />
          ))}
        </datalist>
      </label>

      <label className="flex flex-col gap-1">
        <span className="font-medium text-fg-secondary">单元</span>
        <Input
          className="h-8 text-xs"
          value={value.unitNo || ""}
          disabled={lockIdentity}
          maxLength={32}
          onChange={(e) => change({ unitNo: e.target.value })}
        />
      </label>

      <label className="flex flex-col gap-1">
        <span className="font-medium text-fg-secondary">
          房号 <span className="text-danger">*</span>
        </span>
        <Input
          ref={roomInputRef}
          aria-label="房号"
          className="h-8 text-xs"
          value={value.roomNo}
          disabled={lockIdentity}
          maxLength={32}
          placeholder="如 701"
          aria-required="true"
          onChange={(e) => change({ roomNo: e.target.value })}
        />
      </label>

      <label className="flex flex-col gap-1">
        <span className="font-medium text-fg-secondary">楼层</span>
        <Input
          type="number"
          className="h-8 text-xs"
          value={value.floorNo ?? ""}
          onChange={(e) => change({ floorNo: e.target.value === "" ? undefined : Number(e.target.value) })}
        />
      </label>

      <label className="flex flex-col gap-1">
        <span className="font-medium text-fg-secondary">
          总价（元） <span className="text-danger">*</span>
        </span>
        <Input
          type="number"
          aria-label="总价（元）"
          className="h-8 text-xs"
          min={0.01}
          step={0.01}
          aria-required="true"
          placeholder="填写整套房的价格"
          value={value.totalPrice ?? ""}
          onChange={(e) => change({ totalPrice: e.target.value === "" ? undefined : Number(e.target.value) })}
        />
      </label>

      <label className="flex flex-col gap-1">
        <span className="font-medium text-fg-secondary">户型</span>
        <Input
          className="h-8 text-xs"
          value={value.layoutText || ""}
          onChange={(e) => change({ layoutText: e.target.value })}
        />
      </label>

      <label className="flex flex-col gap-1">
        <span className="font-medium text-fg-secondary">建筑面积（㎡）</span>
        <Input
          type="number"
          className="h-8 text-xs"
          min={0.01}
          step={0.01}
          value={value.areaSqm ?? ""}
          onChange={(e) => change({ areaSqm: e.target.value === "" ? undefined : Number(e.target.value) })}
        />
      </label>

      <div className="flex flex-col gap-1">
        <span className="font-medium text-fg-secondary">初始房态</span>
        <Select
          size="sm"
          value={value.unitStatus || "AVAILABLE"}
          onValueChange={(v) => change({ unitStatus: v })}
          options={[
            { value: "AVAILABLE", label: "可售" },
            { value: "OFF_SHELF", label: "暂不销售" }
          ]}
        />
      </div>

      <details className="col-span-full rounded-lg border border-line-subtle bg-surface-subtle/50 p-3">
        <summary className="cursor-pointer text-xs font-medium text-brand-text">放盘批次、用途和面积</summary>
        <div className="mt-3 grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
          <label className="flex flex-col gap-1">
            <span className="font-medium text-fg-secondary">放盘批次</span>
            <Input
              className="h-8 text-xs"
              value={value.batchCode || ""}
              onChange={(e) => change({ batchCode: e.target.value })}
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="font-medium text-fg-secondary">所属分期</span>
            <Input
              className="h-8 text-xs"
              value={value.phaseCode || ""}
              onChange={(e) => change({ phaseCode: e.target.value })}
            />
          </label>

          <div className="flex flex-col gap-1">
            <span className="font-medium text-fg-secondary">用途</span>
            <Select
              size="sm"
              value={value.productType || "RESIDENTIAL"}
              onValueChange={(v) => change({ productType: v })}
              options={Object.entries(roomTypes).map(([k, label]) => ({ value: k, label }))}
            />
          </div>

          <label className="flex flex-col gap-1">
            <span className="font-medium text-fg-secondary">朝向</span>
            <Input
              className="h-8 text-xs"
              value={value.orientation || ""}
              onChange={(e) => change({ orientation: e.target.value })}
            />
          </label>

          {measurementFields.map((field) => (
            <label key={field.key} className="flex flex-col gap-1">
              <span className="font-medium text-fg-secondary">{field.label}</span>
              {field.numeric ? (
                <Input
                  type="number"
                  className="h-8 text-xs"
                  min={0}
                  step={0.01}
                  value={value.measurements?.[field.key] ?? ""}
                  onChange={(e) =>
                    change({
                      measurements: {
                        ...value.measurements,
                        [field.key]: e.target.value === "" ? undefined : Number(e.target.value)
                      }
                    })
                  }
                />
              ) : (
                <Input
                  className="h-8 text-xs"
                  value={String(value.measurements?.[field.key] || "")}
                  onChange={(e) =>
                    change({
                      measurements: {
                        ...value.measurements,
                        [field.key]: e.target.value
                      }
                    })
                  }
                />
              )}
            </label>
          ))}
        </div>
      </details>
    </div>
  );
});
