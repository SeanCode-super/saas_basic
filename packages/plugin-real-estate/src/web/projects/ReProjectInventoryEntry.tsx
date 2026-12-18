import { useMemo, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button, ModalDialog } from "@saas-basics/ui";
import {
  addReProjectBuilding,
  addReProjectRoom,
  type ReProjectRow,
  type ReUnitRow
} from "../../api/real-estate";
import type { OpeningRoom, ProjectDossier } from "../../../../../shared/real-estate/project";
import { ReRoomFields, type ReRoomFieldsHandle } from "../trade-governance/ReRoomFields";
import { ReProjectDossier } from "./ReProjectDossier";
import { extractErrorMessage } from "./_projectsHelpers";

export interface ReProjectInventoryEntryProps {
  project: ReProjectRow;
  kind: "building" | "room";
  building?: string;
  roomBuildings: string[];
  onClose: () => void;
  onBuildingSaved: (project: ReProjectRow) => void;
  onRoomSaved: (room: ReUnitRow) => void;
}

export function ReProjectInventoryEntry({
  project,
  kind,
  building,
  roomBuildings,
  onClose,
  onBuildingSaved,
  onRoomSaved
}: ReProjectInventoryEntryProps) {
  const [mode, setMode] = useState<"building" | "room">(kind);
  const [registered, setRegistered] = useState<string[]>(
    () => project.dossier?.buildings.map((b) => b.code) || []
  );
  const choices = useMemo(
    () => [...new Set([...registered, ...roomBuildings])].filter(Boolean),
    [registered, roomBuildings]
  );

  const [buildingForm, setBuildingForm] = useState<ProjectDossier>({ facts: {}, buildings: [{ code: "" }] });
  const [room, setRoom] = useState<OpeningRoom>(() => ({
    buildingCode: building || (choices.length === 1 ? choices[0] : ""),
    unitNo: "1",
    roomNo: ""
  }));
  const roomFieldsRef = useRef<ReRoomFieldsHandle>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const save = async (another = false) => {
    if (saving) return;
    setError("");
    const code = (mode === "building" ? buildingForm.buildings[0].code : room.buildingCode).trim();
    if (!code) {
      setError("请填写楼栋编号。");
      return;
    }
    if (mode === "room" && (!room.roomNo.trim() || !(Number(room.totalPrice) > 0))) {
      setError("请填写房号和大于零的总价。");
      return;
    }
    setSaving(true);
    try {
      if (mode === "building") {
        const updated = await addReProjectBuilding(project.id, { ...buildingForm.buildings[0], code });
        setRegistered(updated.dossier?.buildings.map((b) => b.code) || [code]);
        onBuildingSaved(updated);
        toast.success(`已在${project.projectName}添加${code}`);
        if (another) {
          setRoom({ buildingCode: code, unitNo: "1", roomNo: "" });
          setMode("room");
        }
      } else {
        const item = await addReProjectRoom(project.id, {
          ...room,
          buildingCode: code,
          unitNo: room.unitNo.trim() || "1",
          roomNo: room.roomNo.trim()
        });
        onRoomSaved(item);
        toast.success(`${code} ${item.roomNo || room.roomNo} 已录入`);
        if (another) {
          setRoom({ buildingCode: code, unitNo: item.unitNo || room.unitNo || "1", roomNo: "" });
        }
      }
      if (another) {
        requestAnimationFrame(() => roomFieldsRef.current?.focusRoom());
      } else {
        onClose();
      }
    } catch (cause) {
      setError(extractErrorMessage(cause, "保存失败，请核对后重试。"));
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void save(false);
  };

  return (
    <ModalDialog
      open
      onOpenChange={(open) => {
        if (!open && !saving) onClose();
      }}
      title={mode === "building" ? "新增楼栋" : "录入房号"}
      maxWidth="660px"
      footer={
        <>
          <Button variant="outline" disabled={saving} onClick={onClose}>
            取消
          </Button>
          <Button variant="outline" disabled={saving} onClick={() => void save(true)}>
            {mode === "building" ? "保存并录房号" : "保存并继续录入"}
          </Button>
          <Button variant="primary" loading={saving} onClick={() => void save(false)}>
            {mode === "building" ? "保存楼栋" : "保存房号"}
          </Button>
        </>
      }
    >
      <p className="mb-4 text-xs text-fg-muted">
        所属项目 <strong className="ml-1.5 text-fg font-semibold">{project.projectName}</strong>
      </p>
      <form onSubmit={handleSubmit}>
        {mode === "building" ? (
          <ReProjectDossier
            value={buildingForm}
            onChange={setBuildingForm}
            mode="buildings"
            editable
            singleBuilding
          />
        ) : (
          <ReRoomFields ref={roomFieldsRef} value={room} onChange={setRoom} buildings={choices} />
        )}
        {error && (
          <p role="alert" className="mt-3 text-xs text-danger">
            {error}
          </p>
        )}
        <button type="submit" hidden />
      </form>
    </ModalDialog>
  );
}

export default ReProjectInventoryEntry;
