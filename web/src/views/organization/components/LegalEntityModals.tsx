import { useMemo, useState } from "react";
import { toast } from "sonner";
import { GitCompare, RefreshCw } from "lucide-react";
import type {
  OrgPositionRow,
  OrgUnitRow,
  OrganizationRow
} from "@saas-basics/core-sdk/api/organization";
import {
  Button,
  InlineAlert,
  Input,
  ModalDialog,
  Select,
  Switch,
  Textarea,
  type SelectOption
} from "@saas-basics/ui";
import {
  collectOrgUnitDescendantIds,
  dateInputToIsoTimestamp,
  toIsoDateInput
} from "../organizationMeta";

const ROOT_UNIT_SENTINEL = "__ROOT__";
const NONE_UNIT_SENTINEL = "__NONE__";

export interface LegalEntityFormValues {
  organizationCode: string;
  displayName: string;
  description: string;
  validFrom: string;
  validTo: string;
  remark: string;
  activateImmediately: boolean;
}

export interface OrgUnitFormValues {
  organizationPublicId: string;
  parentUnitPublicId?: string;
  unitCode: string;
  displayName: string;
  sortOrder: number;
  validFrom: string;
  validTo: string;
  remark: string;
  activateImmediately: boolean;
}

export interface OrgUnitMoveValues {
  parentUnitPublicId?: string;
}

export interface StdPositionFormValues {
  organizationPublicId: string;
  orgUnitPublicId?: string;
  positionCode: string;
  displayName: string;
  validFrom: string;
  validTo: string;
  remark: string;
}

export interface MigrationParamValues {
  organizationCode?: string;
  organizationName?: string;
}

function FieldLabel({ label, required }: { label: string; required?: boolean }) {
  return (
    <label className="mb-1.5 block text-xs font-medium text-fg-secondary">
      {label}
      {required && <span className="ml-0.5 text-danger">*</span>}
    </label>
  );
}

/* ==================== 1. Legal Entity Create / Edit Modal ==================== */

export interface LegalEntityFormModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: "create" | "edit";
  initialOrg: OrganizationRow | null;
  submitting: boolean;
  onSubmit: (values: LegalEntityFormValues) => void | Promise<void>;
}

function LegalEntityFormBody({
  mode,
  initialOrg,
  submitting,
  onClose,
  onSubmit
}: Omit<LegalEntityFormModalProps, "open" | "onOpenChange"> & { onClose: () => void }) {
  const [organizationCode, setOrganizationCode] = useState(
    mode === "edit" && initialOrg ? initialOrg.organizationCode : ""
  );
  const [displayName, setDisplayName] = useState(
    mode === "edit" && initialOrg ? initialOrg.displayName : ""
  );
  const [description, setDescription] = useState(
    mode === "edit" && initialOrg ? (initialOrg.description ?? "") : ""
  );
  const [validFrom, setValidFrom] = useState(
    mode === "edit" && initialOrg ? toIsoDateInput(initialOrg.validFrom) : toIsoDateInput()
  );
  const [validTo, setValidTo] = useState(
    mode === "edit" && initialOrg && initialOrg.validTo ? toIsoDateInput(initialOrg.validTo) : ""
  );
  const [remark, setRemark] = useState(
    mode === "edit" && initialOrg ? (initialOrg.remark ?? "") : ""
  );
  const [activateImmediately, setActivateImmediately] = useState(true);

  const handleSave = () => {
    const cleanCode = organizationCode.trim();
    const cleanName = displayName.trim();
    if (!cleanCode) {
      toast.warning("请输入法人实体编码");
      return;
    }
    if (!cleanName) {
      toast.warning("请输入法人实体全称");
      return;
    }
    void onSubmit({
      organizationCode: cleanCode,
      displayName: cleanName,
      description: description.trim(),
      validFrom: dateInputToIsoTimestamp(validFrom),
      validTo: validTo.trim() ? dateInputToIsoTimestamp(validTo) : "",
      remark: remark.trim(),
      activateImmediately: mode === "create" && activateImmediately
    });
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
        <div>
          <FieldLabel label="法人编码" required />
          <Input
            value={organizationCode}
            onChange={(e) => setOrganizationCode(e.target.value)}
            placeholder="例如：HQ_CORP 或 SH_BRANCH"
          />
        </div>
        <div>
          <FieldLabel label="法人全称" required />
          <Input
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="例如：天枢科技集团有限公司"
          />
        </div>
        <div>
          <FieldLabel label="生效日期" required />
          <Input
            type="date"
            value={validFrom}
            onChange={(e) => setValidFrom(e.target.value)}
          />
        </div>
        <div>
          <FieldLabel label="失效日期（可选）" />
          <Input
            type="date"
            value={validTo}
            onChange={(e) => setValidTo(e.target.value)}
          />
        </div>
      </div>

      <div>
        <FieldLabel label="主体简介" />
        <Textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="可选：描述该法人实体的主营业务、注册区域或核算边界"
          rows={2}
        />
      </div>

      <div>
        <FieldLabel label="治理备注" />
        <Input
          value={remark}
          onChange={(e) => setRemark(e.target.value)}
          placeholder="可选备注信息"
        />
      </div>

      {mode === "create" && (
        <div className="rounded-lg border border-line bg-surface-subtle px-3.5 py-2.5">
          <Switch
            checked={activateImmediately}
            onCheckedChange={setActivateImmediately}
            label="创建后立即流转至已启用 (ACTIVE) 状态"
          />
        </div>
      )}

      <div className="flex items-center justify-end gap-2 border-t border-line-subtle pt-3">
        <Button variant="outline" onClick={onClose} disabled={submitting}>
          取消
        </Button>
        <Button variant="primary" loading={submitting} onClick={handleSave}>
          {mode === "create" ? "创建法人实体" : "保存法人信息"}
        </Button>
      </div>
    </div>
  );
}

export function LegalEntityFormModal(props: LegalEntityFormModalProps) {
  const formKey = `${props.mode}-${props.initialOrg?.publicId ?? "new"}-${props.open ? "open" : "closed"}`;
  return (
    <ModalDialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={props.mode === "create" ? "新建法人实体 (Organization)" : "编辑法人实体"}
      description="双层标准组织模型顶层主体，支持独立乐观锁版本与生命周期管理"
      maxWidth="560px"
    >
      {props.open && (
        <LegalEntityFormBody
          key={formKey}
          mode={props.mode}
          initialOrg={props.initialOrg}
          submitting={props.submitting}
          onClose={() => props.onOpenChange(false)}
          onSubmit={props.onSubmit}
        />
      )}
    </ModalDialog>
  );
}

/* ==================== 2. Org Unit Create / Edit Modal ==================== */

export interface OrgUnitFormModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: "create" | "edit";
  organization: OrganizationRow | null;
  initialUnit: OrgUnitRow | null;
  defaultParentUnitPublicId: string;
  unitsInOrg: OrgUnitRow[];
  nextSortOrder: number;
  submitting: boolean;
  onSubmit: (values: OrgUnitFormValues) => void | Promise<void>;
}

function OrgUnitFormBody({
  mode,
  organization,
  initialUnit,
  defaultParentUnitPublicId,
  unitsInOrg,
  nextSortOrder,
  submitting,
  onClose,
  onSubmit
}: Omit<OrgUnitFormModalProps, "open" | "onOpenChange"> & {
  organization: OrganizationRow;
  onClose: () => void;
}) {
  const [parentValue, setParentValue] = useState<string>(
    mode === "edit" && initialUnit
      ? initialUnit.parentUnitPublicId || ROOT_UNIT_SENTINEL
      : defaultParentUnitPublicId || ROOT_UNIT_SENTINEL
  );
  const [unitCode, setUnitCode] = useState(
    mode === "edit" && initialUnit ? initialUnit.unitCode : ""
  );
  const [displayName, setDisplayName] = useState(
    mode === "edit" && initialUnit ? initialUnit.displayName : ""
  );
  const [sortOrder, setSortOrder] = useState(
    String(mode === "edit" && initialUnit ? initialUnit.sortOrder : nextSortOrder)
  );
  const [validFrom, setValidFrom] = useState(
    mode === "edit" && initialUnit ? toIsoDateInput(initialUnit.validFrom) : toIsoDateInput()
  );
  const [validTo, setValidTo] = useState(
    mode === "edit" && initialUnit && initialUnit.validTo ? toIsoDateInput(initialUnit.validTo) : ""
  );
  const [remark, setRemark] = useState(
    mode === "edit" && initialUnit ? (initialUnit.remark ?? "") : ""
  );
  const [activateImmediately, setActivateImmediately] = useState(true);

  const parentOptions = useMemo<SelectOption[]>(() => {
    const base: SelectOption[] = [
      { label: `法人直属一级部门（${organization.displayName}）`, value: ROOT_UNIT_SENTINEL }
    ];
    for (const u of unitsInOrg) {
      if (mode === "edit" && initialUnit && u.publicId === initialUnit.publicId) continue;
      base.push({
        label: `${u.displayName} (${u.unitCode})`,
        value: u.publicId
      });
    }
    return base;
  }, [organization.displayName, unitsInOrg, mode, initialUnit]);

  const handleSave = () => {
    const cleanCode = unitCode.trim();
    const cleanName = displayName.trim();
    if (!cleanCode) {
      toast.warning("请输入组织单元编码");
      return;
    }
    if (!cleanName) {
      toast.warning("请输入组织单元名称");
      return;
    }
    const parsedOrder = Number.parseInt(sortOrder, 10);
    void onSubmit({
      organizationPublicId: organization.publicId,
      parentUnitPublicId: parentValue === ROOT_UNIT_SENTINEL ? undefined : parentValue,
      unitCode: cleanCode,
      displayName: cleanName,
      sortOrder: Number.isFinite(parsedOrder) && parsedOrder >= 0 ? parsedOrder : 0,
      validFrom: dateInputToIsoTimestamp(validFrom),
      validTo: validTo.trim() ? dateInputToIsoTimestamp(validTo) : "",
      remark: remark.trim(),
      activateImmediately: mode === "create" && activateImmediately
    });
  };

  return (
    <div className="space-y-4">
      <InlineAlert tone="info" title={`所属法人实体：${organization.displayName} (${organization.organizationCode})`} />

      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
        {mode === "create" && (
          <div className="sm:col-span-2">
            <FieldLabel label="上级组织单元" />
            <Select
              value={parentValue}
              onValueChange={setParentValue}
              options={parentOptions}
            />
          </div>
        )}
        <div>
          <FieldLabel label="单元编码" required />
          <Input
            value={unitCode}
            onChange={(e) => setUnitCode(e.target.value)}
            placeholder="例如：RD_CENTER 或 SALES_EAST"
          />
        </div>
        <div>
          <FieldLabel label="单元名称" required />
          <Input
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="例如：技术研发中心 / 华东销售部"
          />
        </div>
        <div>
          <FieldLabel label="排序号" />
          <Input
            type="number"
            min={0}
            value={sortOrder}
            onChange={(e) => setSortOrder(e.target.value)}
          />
        </div>
        <div>
          <FieldLabel label="生效日期" required />
          <Input
            type="date"
            value={validFrom}
            onChange={(e) => setValidFrom(e.target.value)}
          />
        </div>
        <div className="sm:col-span-2">
          <FieldLabel label="失效日期（可选）" />
          <Input
            type="date"
            value={validTo}
            onChange={(e) => setValidTo(e.target.value)}
          />
        </div>
      </div>

      <div>
        <FieldLabel label="备注说明" />
        <Textarea
          value={remark}
          onChange={(e) => setRemark(e.target.value)}
          placeholder="可选备注"
          rows={2}
        />
      </div>

      {mode === "create" && (
        <div className="rounded-lg border border-line bg-surface-subtle px-3.5 py-2.5">
          <Switch
            checked={activateImmediately}
            onCheckedChange={setActivateImmediately}
            label="创建后立即流转至已启用 (ACTIVE) 状态"
          />
        </div>
      )}

      <div className="flex items-center justify-end gap-2 border-t border-line-subtle pt-3">
        <Button variant="outline" onClick={onClose} disabled={submitting}>
          取消
        </Button>
        <Button variant="primary" loading={submitting} onClick={handleSave}>
          {mode === "create" ? "创建组织单元" : "保存单元信息"}
        </Button>
      </div>
    </div>
  );
}

export function OrgUnitFormModal(props: OrgUnitFormModalProps) {
  const formKey = `${props.mode}-${props.initialUnit?.publicId ?? "new"}-${props.defaultParentUnitPublicId}-${props.open ? "open" : "closed"}`;
  return (
    <ModalDialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={props.mode === "create" ? "新建组织单元 (OrgUnit)" : "编辑组织单元"}
      description="在所选法人实体下维护多级标准部门树节点"
      maxWidth="540px"
    >
      {props.open && props.organization && (
        <OrgUnitFormBody
          key={formKey}
          mode={props.mode}
          organization={props.organization}
          initialUnit={props.initialUnit}
          defaultParentUnitPublicId={props.defaultParentUnitPublicId}
          unitsInOrg={props.unitsInOrg}
          nextSortOrder={props.nextSortOrder}
          submitting={props.submitting}
          onClose={() => props.onOpenChange(false)}
          onSubmit={props.onSubmit}
        />
      )}
    </ModalDialog>
  );
}

/* ==================== 3. Org Unit Move Parent Modal ==================== */

export interface OrgUnitMoveModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  unit: OrgUnitRow | null;
  unitsInOrg: OrgUnitRow[];
  submitting: boolean;
  onSubmit: (values: OrgUnitMoveValues) => void | Promise<void>;
}

function OrgUnitMoveBody({
  unit,
  unitsInOrg,
  submitting,
  onClose,
  onSubmit
}: Omit<OrgUnitMoveModalProps, "open" | "onOpenChange"> & {
  unit: OrgUnitRow;
  onClose: () => void;
}) {
  const [targetParent, setTargetParent] = useState<string>(
    unit.parentUnitPublicId || ROOT_UNIT_SENTINEL
  );

  const forbiddenIds = useMemo(
    () => collectOrgUnitDescendantIds(unitsInOrg, unit.publicId),
    [unitsInOrg, unit.publicId]
  );

  const options = useMemo<SelectOption[]>(() => {
    const base: SelectOption[] = [
      { label: "提升为法人直属一级组织单元", value: ROOT_UNIT_SENTINEL }
    ];
    for (const candidate of unitsInOrg) {
      if (forbiddenIds.has(candidate.publicId)) continue;
      base.push({
        label: `${candidate.displayName} (${candidate.unitCode})`,
        value: candidate.publicId
      });
    }
    return base;
  }, [unitsInOrg, forbiddenIds]);

  return (
    <div className="space-y-4">
      <InlineAlert tone="info" title={`调整「${unit.displayName} (${unit.unitCode})」的上级归属`}>
        系统已自动排除当前节点及其所有下级子节点，避免形成组织树循环依赖。
      </InlineAlert>

      <div>
        <FieldLabel label="新的上级组织单元" required />
        <Select
          value={targetParent}
          onValueChange={setTargetParent}
          options={options}
        />
      </div>

      <div className="flex items-center justify-end gap-2 border-t border-line-subtle pt-3">
        <Button variant="outline" onClick={onClose} disabled={submitting}>
          取消
        </Button>
        <Button
          variant="primary"
          loading={submitting}
          onClick={() =>
            void onSubmit({
              parentUnitPublicId: targetParent === ROOT_UNIT_SENTINEL ? undefined : targetParent
            })
          }
        >
          确认移动
        </Button>
      </div>
    </div>
  );
}

export function OrgUnitMoveModal(props: OrgUnitMoveModalProps) {
  return (
    <ModalDialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title="调整组织单元层级归属"
      description="将当前组织单元及其子树迁移至新的上级节点"
      maxWidth="480px"
    >
      {props.open && props.unit && (
        <OrgUnitMoveBody
          key={`${props.unit.publicId}-${props.open ? "open" : "closed"}`}
          unit={props.unit}
          unitsInOrg={props.unitsInOrg}
          submitting={props.submitting}
          onClose={() => props.onOpenChange(false)}
          onSubmit={props.onSubmit}
        />
      )}
    </ModalDialog>
  );
}

/* ==================== 4. Standard Position Modal ==================== */

export interface StdPositionFormModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: "create" | "edit";
  organization: OrganizationRow | null;
  initialPosition: OrgPositionRow | null;
  unitsInOrg: OrgUnitRow[];
  submitting: boolean;
  onSubmit: (values: StdPositionFormValues) => void | Promise<void>;
}

function StdPositionFormBody({
  mode,
  organization,
  initialPosition,
  unitsInOrg,
  submitting,
  onClose,
  onSubmit
}: Omit<StdPositionFormModalProps, "open" | "onOpenChange"> & {
  organization: OrganizationRow;
  onClose: () => void;
}) {
  const [unitValue, setUnitValue] = useState<string>(
    mode === "edit" && initialPosition?.orgUnitPublicId
      ? initialPosition.orgUnitPublicId
      : NONE_UNIT_SENTINEL
  );
  const [positionCode, setPositionCode] = useState(
    mode === "edit" && initialPosition ? initialPosition.positionCode : ""
  );
  const [displayName, setDisplayName] = useState(
    mode === "edit" && initialPosition ? initialPosition.displayName : ""
  );
  const [validFrom, setValidFrom] = useState(
    mode === "edit" && initialPosition ? toIsoDateInput(initialPosition.validFrom) : toIsoDateInput()
  );
  const [validTo, setValidTo] = useState(
    mode === "edit" && initialPosition?.validTo ? toIsoDateInput(initialPosition.validTo) : ""
  );
  const [remark, setRemark] = useState(
    mode === "edit" && initialPosition ? (initialPosition.remark ?? "") : ""
  );

  const unitOptions = useMemo<SelectOption[]>(() => {
    const base: SelectOption[] = [
      { label: "法人通用岗位（不限定组织单元）", value: NONE_UNIT_SENTINEL }
    ];
    for (const u of unitsInOrg) {
      base.push({ label: `${u.displayName} (${u.unitCode})`, value: u.publicId });
    }
    return base;
  }, [unitsInOrg]);

  const handleSave = () => {
    const cleanCode = positionCode.trim();
    const cleanName = displayName.trim();
    if (!cleanCode || !cleanName) {
      toast.warning("请填写岗位编码与岗位名称");
      return;
    }
    void onSubmit({
      organizationPublicId: organization.publicId,
      orgUnitPublicId: unitValue === NONE_UNIT_SENTINEL ? undefined : unitValue,
      positionCode: cleanCode,
      displayName: cleanName,
      validFrom: dateInputToIsoTimestamp(validFrom),
      validTo: validTo.trim() ? dateInputToIsoTimestamp(validTo) : "",
      remark: remark.trim()
    });
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
        <div>
          <FieldLabel label="标准岗位编码" required />
          <Input
            value={positionCode}
            onChange={(e) => setPositionCode(e.target.value)}
            placeholder="例如：STD_POS_CTO"
          />
        </div>
        <div>
          <FieldLabel label="标准岗位名称" required />
          <Input
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="例如：技术总监 / 高级后端工程师"
          />
        </div>
        <div className="sm:col-span-2">
          <FieldLabel label="归属组织单元" />
          <Select value={unitValue} onValueChange={setUnitValue} options={unitOptions} />
        </div>
        <div>
          <FieldLabel label="生效日期" required />
          <Input type="date" value={validFrom} onChange={(e) => setValidFrom(e.target.value)} />
        </div>
        <div>
          <FieldLabel label="失效日期（可选）" />
          <Input type="date" value={validTo} onChange={(e) => setValidTo(e.target.value)} />
        </div>
      </div>

      <div>
        <FieldLabel label="备注" />
        <Textarea
          value={remark}
          onChange={(e) => setRemark(e.target.value)}
          placeholder="可选岗位说明"
          rows={2}
        />
      </div>

      <div className="flex items-center justify-end gap-2 border-t border-line-subtle pt-3">
        <Button variant="outline" onClick={onClose} disabled={submitting}>
          取消
        </Button>
        <Button variant="primary" loading={submitting} onClick={handleSave}>
          {mode === "create" ? "创建标准岗位" : "保存岗位"}
        </Button>
      </div>
    </div>
  );
}

export function StdPositionFormModal(props: StdPositionFormModalProps) {
  const formKey = `${props.mode}-${props.initialPosition?.publicId ?? "new"}-${props.open ? "open" : "closed"}`;
  return (
    <ModalDialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={props.mode === "create" ? "新建标准岗位 (OrgPosition)" : "编辑标准岗位"}
      description="绑定至所选法人实体与组织单元的双层标准岗位编制"
      maxWidth="540px"
    >
      {props.open && props.organization && (
        <StdPositionFormBody
          key={formKey}
          mode={props.mode}
          organization={props.organization}
          initialPosition={props.initialPosition}
          unitsInOrg={props.unitsInOrg}
          submitting={props.submitting}
          onClose={() => props.onOpenChange(false)}
          onSubmit={props.onSubmit}
        />
      )}
    </ModalDialog>
  );
}

/* ==================== 5. Migration Sync / Verify Options Modal ==================== */

export interface MigrationSyncModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  action: "apply" | "verify";
  submitting: boolean;
  onSubmit: (values: MigrationParamValues) => void | Promise<void>;
}

function MigrationSyncBody({
  action,
  submitting,
  onClose,
  onSubmit
}: Omit<MigrationSyncModalProps, "open" | "onOpenChange"> & { onClose: () => void }) {
  const [organizationCode, setOrganizationCode] = useState("");
  const [organizationName, setOrganizationName] = useState("");

  const isApply = action === "apply";

  return (
    <div className="space-y-4">
      <InlineAlert
        tone={isApply ? "warning" : "info"}
        title={isApply ? "将传统 IAM 部门树同步迁移至标准双层组织模型" : "执行双读一致性核验（只读无副作用）"}
      >
        {isApply
          ? "将根据当前租户的传统部门树、岗位和员工档案幂等补建法人实体、组织单元与用户绑定关系。"
          : "校验传统部门/用户关系与双层标准组织模型之间的双读一致性，并返回差异统计报告。"}
      </InlineAlert>

      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
        <div>
          <FieldLabel label="指定目标法人编码（可选）" />
          <Input
            value={organizationCode}
            onChange={(e) => setOrganizationCode(e.target.value)}
            placeholder="留空则使用租户默认法人编码"
          />
        </div>
        <div>
          <FieldLabel label="指定目标法人名称（可选）" />
          <Input
            value={organizationName}
            onChange={(e) => setOrganizationName(e.target.value)}
            placeholder="留空则使用租户默认法人名称"
          />
        </div>
      </div>

      <div className="flex items-center justify-end gap-2 border-t border-line-subtle pt-3">
        <Button variant="outline" onClick={onClose} disabled={submitting}>
          取消
        </Button>
        <Button
          variant="primary"
          loading={submitting}
          onClick={() =>
            void onSubmit({
              organizationCode: organizationCode.trim() || undefined,
              organizationName: organizationName.trim() || undefined
            })
          }
        >
          {isApply ? (
            <>
              <RefreshCw className="h-3.5 w-3.5" />
              开始同步迁移
            </>
          ) : (
            <>
              <GitCompare className="h-3.5 w-3.5" />
              立即核验一致性
            </>
          )}
        </Button>
      </div>
    </div>
  );
}

export function MigrationSyncModal(props: MigrationSyncModalProps) {
  return (
    <ModalDialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={props.action === "apply" ? "同步传统部门树至双层模型" : "双层组织迁移一致性核验"}
      maxWidth="520px"
    >
      {props.open && (
        <MigrationSyncBody
          key={`${props.action}-${props.open ? "open" : "closed"}`}
          action={props.action}
          submitting={props.submitting}
          onClose={() => props.onOpenChange(false)}
          onSubmit={props.onSubmit}
        />
      )}
    </ModalDialog>
  );
}
