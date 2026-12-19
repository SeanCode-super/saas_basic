import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button, Input, Picker, Text, View } from "@tarojs/components";
import {
  roomAreaLabel,
  roomAvailabilityLabel,
  roomNumberLabel,
  roomPriceLabel,
  type ProjectInventoryPage,
  type ProjectInventoryRoom
} from "../../../../shared/real-estate/project-inventory";
import { roomTypes } from "../../../../shared/real-estate/project";
import { apiMapInventory } from "@/services/real-estate";
import type { MapProjectPreview } from "@/utils/re-city-map";
import AppIcon from "@/components/AppIcon";
import "./mobile-maps.scss";

function formatCompactRoomPrice(room: Pick<ProjectInventoryRoom, "totalPrice" | "currency">): string {
  if (room.totalPrice == null || !Number.isFinite(room.totalPrice)) return "待录价";
  if (room.totalPrice <= 0) return "待核价";
  if ((!room.currency || room.currency === "CNY") && room.totalPrice >= 10000) {
    const wan = Math.round((room.totalPrice / 10000) * 100) / 100;
    const text = Number.isInteger(wan) ? String(wan) : String(wan).replace(/\.?0+$/, "");
    return `${text} 万`;
  }
  return roomPriceLabel(room);
}

export interface ReMapProjectRoomsProps {
  projectId: number;
  state: MapProjectPreview;
  stockRevision: string;
  visible: boolean;
  onState: (patch: Partial<MapProjectPreview>) => void;
}

function roomDescription(room: ProjectInventoryRoom) {
  return [
    roomTypes[room.productType || ""] || room.productType,
    room.layoutText,
    room.orientation,
    room.areaSqm != null ? roomAreaLabel(room) : null
  ]
    .filter(Boolean)
    .join(" · ");
}

function selectedFacts(room: ProjectInventoryRoom) {
  return [
    ["楼栋", room.buildingCode],
    ["单元", room.unitNo],
    ["楼层", room.floorNo == null ? "" : `${room.floorNo} 层`],
    ["房号", room.roomNo],
    ["分期 / 批次", [room.phaseCode, room.batchCode].filter(Boolean).join(" / ")],
    ["房态核验", room.lastVerifiedAt?.replace("T", " ").slice(0, 16)]
  ].filter(([, value]) => value != null && value !== "");
}

export function ReMapProjectRooms({
  projectId,
  state,
  stockRevision,
  visible,
  onState
}: ReMapProjectRoomsProps) {
  const [summary, setSummary] = useState<ProjectInventoryPage | undefined>(undefined);
  const [rooms, setRooms] = useState<ProjectInventoryRoom[]>([]);
  const [pinned, setPinned] = useState<ProjectInventoryRoom | undefined>(undefined);
  const [draft, setDraft] = useState(state.roomKeyword);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [issue, setIssue] = useState("");
  const generationRef = useRef(0);
  const roomsRef = useRef(rooms);
  roomsRef.current = rooms;
  const summaryRef = useRef(summary);
  summaryRef.current = summary;

  const options = useMemo(
    () => [{ buildingCode: "", availableUnits: summary?.availableUnits || 0 }, ...(summary?.buildings || [])],
    [summary]
  );
  const labels = useMemo(
    () => options.map((row) => `${row.buildingCode || "全部楼栋"} · ${row.availableUnits}套可售`),
    [options]
  );
  const buildingIndex = useMemo(
    () => Math.max(0, options.findIndex((row) => row.buildingCode === state.building)),
    [options, state.building]
  );
  const displayed = useMemo(
    () =>
      pinned && pinned.id === state.roomId && !rooms.some((row) => row.id === pinned.id)
        ? [pinned, ...rooms]
        : rooms,
    [pinned, rooms, state.roomId]
  );
  const checkedRoom = useMemo(() => displayed.find((row) => row.id === state.roomId), [displayed, state.roomId]);

  const load = useCallback(
    async (mode: "first" | "more" | "refresh" = "first") => {
      if (!visible || (mode === "more" && !summaryRef.current?.hasMore)) return;
      const sequence = ++generationRef.current;
      const keepCount = mode === "refresh" ? Math.max(roomsRef.current.length, 20) : 20;
      let cursor = mode === "more" ? summaryRef.current?.nextBeforeId || undefined : undefined;
      if (mode === "first") {
        setRooms([]);
        setPinned(undefined);
        setSummary(undefined);
      }
      if (mode === "more") setLoadingMore(true);
      else setLoading(mode === "first" || !roomsRef.current.length);
      setIssue("");
      try {
        const results = new Map<number, ProjectInventoryRoom>(
          mode === "more" ? roomsRef.current.map((room) => [room.id, room]) : []
        );
        let page: ProjectInventoryPage;
        do {
          const before = cursor;
          page = await apiMapInventory(projectId, {
            buildingCode: state.building || undefined,
            keyword: state.roomKeyword || undefined,
            saleableOnly: state.saleableOnly,
            beforeId: before,
            size: 20
          });
          if (sequence !== generationRef.current || !visible) return;
          if (page.projectId !== projectId) throw new Error("房源所属楼盘发生变化，请重试。");
          for (const room of page.items) results.set(room.id, room);
          cursor = page.nextBeforeId || undefined;
          if (page.hasMore && (!cursor || (before != null && cursor >= before))) {
            throw new Error("房源页未能继续，请重新读取。");
          }
        } while (mode === "refresh" && page.hasMore && results.size < keepCount);

        const target = state.roomId;
        if (target && !results.has(target) && Number.isSafeInteger(target + 1)) {
          const lookup = await apiMapInventory(projectId, {
            buildingCode: state.building || undefined,
            keyword: state.roomKeyword || undefined,
            saleableOnly: state.saleableOnly,
            beforeId: target + 1,
            size: 1
          });
          if (sequence !== generationRef.current || !visible) return;
          const found = lookup.projectId === projectId ? lookup.items.find((room) => room.id === target) : undefined;
          setPinned(found);
          if (!found && state.roomId === target) onState({ roomId: undefined });
        } else {
          setPinned(undefined);
        }
        setSummary(page);
        setRooms([...results.values()]);
      } catch (error: any) {
        if (sequence !== generationRef.current || !visible) return;
        if (error?.statusCode === 401 || error?.statusCode === 403) {
          setRooms([]);
          setPinned(undefined);
          setSummary(undefined);
        }
        setIssue(
          roomsRef.current.length
            ? "房态更新中断，当前为上次读取的房源。"
            : error?.statusCode === 404
              ? "当前服务尚未提供项目房源页，请联系管理员更新。"
              : "房源暂未读取，请重试。"
        );
      } finally {
        if (sequence === generationRef.current) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [projectId, state.building, state.roomKeyword, state.saleableOnly, state.roomId, visible, onState]
  );

  useEffect(() => {
    generationRef.current++;
    setDraft(state.roomKeyword);
    if (visible) void load("first");
    return () => {
      generationRef.current++;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId, state.building, state.roomKeyword, state.saleableOnly, visible]);

  const prevStockRef = useRef(stockRevision);
  useEffect(() => {
    if (stockRevision && stockRevision !== prevStockRef.current && !loading && visible) {
      void load("refresh");
    }
    prevStockRef.current = stockRevision;
  }, [stockRevision, loading, visible, load]);

  return (
    <View className="map-room-panel">
      <View className="room-filters">
        <Picker
          mode="selector"
          range={labels}
          value={buildingIndex}
          onChange={(e) => {
            const row = options[Number(e.detail.value)];
            if (row) onState({ building: row.buildingCode, roomId: undefined });
          }}
        >
          <View className="building-filter">
            <Text>{state.building || "全部楼栋"}</Text>
            <AppIcon name="chevron-down" size={12} />
          </View>
        </Picker>
        <View
          className={`stock-filter${state.saleableOnly ? " active" : ""}`}
          onClick={() => onState({ saleableOnly: !state.saleableOnly, roomId: undefined })}
        >
          <Text>{state.saleableOnly ? "✓ 仅看可售" : "全部房态"}</Text>
        </View>
      </View>

      <View className="room-keyword">
        <View className="room-keyword-icon">
          <AppIcon name="search" size={13} />
        </View>
        <Input
          value={draft}
          onInput={(e) => setDraft(e.detail.value)}
          placeholder="输入房号、户型或单元"
          confirmType="search"
          onConfirm={() => onState({ roomKeyword: draft.trim(), roomId: undefined })}
        />
        {(draft || state.roomKeyword) && (
          <View
            className="room-keyword-clear"
            onClick={() => {
              setDraft("");
              onState({ roomKeyword: "", roomId: undefined });
            }}
          >
            <AppIcon name="close" size={12} />
          </View>
        )}
        <View
          className="room-keyword-submit"
          onClick={() => onState({ roomKeyword: draft.trim(), roomId: undefined })}
        >
          <Text>查找</Text>
        </View>
      </View>

      {issue && (
        <View className="room-message">
          <Text>{issue}</Text>
          <Button onClick={() => void load("refresh")}>重新读取</Button>
        </View>
      )}

      {loading ? (
        <Text className="room-message">正在读取房源…</Text>
      ) : summary ? (
        <>
          {!rooms.length && (
            <Text className="room-message">
              {summary.totalUnits === 0
                ? "本项目尚未登记房号。"
                : state.building || state.roomKeyword
                  ? "当前条件下没有匹配房号。"
                  : state.saleableOnly
                    ? "本项目当前没有已核实可售的房号。"
                    : "暂无房号。"}
            </Text>
          )}
          {displayed.map((room, idx) => (
            <View key={`room-${room.id}-${idx}`} className={`map-room-row${room.id === state.roomId ? " selected" : ""}`}>
              <View
                className="room-choice"
                onClick={() => onState({ roomId: room.id === state.roomId ? undefined : room.id })}
              >
                <View className="room-caption">
                  <Text className="room-number">{roomNumberLabel(room)}</Text>
                  <Text
                    className={`room-state${
                      room.availability === "SALEABLE"
                        ? " saleable"
                        : room.availability === "CONFLICT"
                          ? " conflict"
                          : room.availability === "STALE"
                            ? " stale"
                            : ""
                    }`}
                  >
                    {roomAvailabilityLabel(room)}
                  </Text>
                </View>
                <View className="room-caption secondary">
                  <Text className="room-spec">{roomDescription(room)}</Text>
                  <Text className="room-price">{formatCompactRoomPrice(room)}</Text>
                </View>
              </View>
              {checkedRoom?.id === room.id && (
                <View className="room-facts">
                  {selectedFacts(room).map(([k, v], factIdx) => (
                    <View key={`fact-${String(k)}-${factIdx}`} className="room-fact">
                      <Text>{k}</Text>
                      <Text>{v}</Text>
                    </View>
                  ))}
                </View>
              )}
            </View>
          ))}
          {summary.hasMore && (
            <Button className="more-rooms" disabled={loadingMore} onClick={() => void load("more")}>
              {loadingMore ? "读取中…" : "更多房号"}
            </Button>
          )}
        </>
      ) : null}
    </View>
  );
}

export default ReMapProjectRooms;
