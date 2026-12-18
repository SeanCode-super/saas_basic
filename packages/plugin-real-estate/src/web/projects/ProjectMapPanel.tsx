import { forwardRef, useImperativeHandle, useRef } from "react";
import type { ReProjectMapMarker, ReProjectPoiRow, ReTenantMapConfig } from "../../api/real-estate";
import type { ProjectDirectoryItem } from "../../../../../shared/real-estate/project-directory";
import type { MapPick } from "../../../../../shared/real-estate/project-nearby";
import { ReCityProjectMap, type ReCityProjectMapHandle } from "./ReCityProjectMap";
import { ReProjectSurroundingsMap } from "./ReProjectSurroundingsMap";

export interface ProjectMapPanelProps {
  mode?: "surroundings" | "city";
  markers?: ReProjectMapMarker[];
  cityMarkers?: ProjectDirectoryItem[];
  city?: string;
  config: ReTenantMapConfig;
  selectedId?: number | null;
  pickingMode?: boolean;
  nearby?: boolean;
  pois?: ReProjectPoiRow[];
  poiId?: number;
  onSelect?: (project: ReProjectMapMarker) => void;
  onSelectProject?: (id: number) => void;
  onPickCoordinate?: (coordinate: { lng: number; lat: number }) => void;
  onRefresh?: () => void;
  onSelectPoi?: (id: number) => void;
  onPickNearby?: (value: MapPick) => void;
}

export interface ProjectMapPanelHandle {
  focusNearby: () => boolean | undefined;
  focusPoi: (id: number) => void;
  resetView: () => void;
  focusProject: (id: number) => boolean | undefined;
}

export const ProjectMapPanel = forwardRef<ProjectMapPanelHandle, ProjectMapPanelProps>(function ProjectMapPanel(
  {
    mode = "surroundings",
    markers = [],
    cityMarkers = [],
    city = "",
    config,
    selectedId,
    pickingMode,
    nearby,
    pois,
    poiId,
    onSelect,
    onSelectProject,
    onPickCoordinate,
    onRefresh,
    onSelectPoi,
    onPickNearby
  },
  ref
) {
  const cityMapRef = useRef<ReCityProjectMapHandle>(null);

  useImperativeHandle(
    ref,
    () => ({
      focusNearby: () => cityMapRef.current?.focusNearby(),
      focusPoi: (id: number) => cityMapRef.current?.focusPoi(id),
      resetView: () => cityMapRef.current?.resetView(),
      focusProject: (id: number) => cityMapRef.current?.focusProject(id)
    }),
    []
  );

  if (mode === "city") {
    return (
      <ReCityProjectMap
        ref={cityMapRef}
        items={cityMarkers}
        city={city}
        config={config}
        nearby={nearby}
        pois={pois}
        poiId={poiId}
        picking={pickingMode}
        selectedId={selectedId}
        onSelect={(id) => onSelectProject?.(id)}
        onSelectPoi={onSelectPoi}
        onPickNearby={onPickNearby}
      />
    );
  }

  return (
    <ReProjectSurroundingsMap
      markers={markers}
      config={config}
      selectedId={selectedId ?? undefined}
      pickingMode={pickingMode}
      onSelect={onSelect}
      onPickCoordinate={onPickCoordinate}
      onRefresh={onRefresh}
    />
  );
});

export default ProjectMapPanel;
