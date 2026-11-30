"use client";

import { authFetch } from "@/lib/firebase/authFetch";
import { useEffect, useMemo, useRef, useState } from "react";
import "leaflet/dist/leaflet.css";
import type LType from "leaflet";
import {
  AlertTriangle,
  Layers,
  Loader2,
  MapPin,
  Navigation,
  Upload,
} from "lucide-react";
import { useAuthContext } from "@/components/providers/AuthProvider";
import {
  getExtractedDataByProject,
  getProjectObservations,
} from "@/lib/firebase/firestore";
import {
  formatChainageKm,
  interpolateCoordAtKm,
  parseChainageKm,
  type ParsedAlignmentData,
} from "@/lib/map/kmzParser";
import {
  SEVERITY_CONFIG,
  type ExtractedDocumentData,
  type Observation,
} from "@/lib/types";

interface AlignmentMapProps {
  projectId: string;
}

type StructureKind = "bridge" | "culvert" | "intersection" | "other";

interface MapStructurePin {
  id: string;
  kind: StructureKind;
  typeLabel: string;
  chainage: string;
  km: number;
  lat: number;
  lng: number;
  spanArrangement?: string;
  width?: string;
  proposedWork?: string;
  sourceDoc: string;
  pageNumber: number;
  linkedObservations: Observation[];
}

function classifyStructureKind(typeStr: string): StructureKind {
  const s = typeStr.toLowerCase();
  if (s.includes("bridge") || s.includes("mjb") || s.includes("mnb") || s.includes("rob") || s.includes("flyover")) {
    return "bridge";
  }
  if (s.includes("culvert") || s.includes("hpc") || s.includes("box")) {
    return "culvert";
  }
  if (
    s.includes("intersection") ||
    s.includes("junction") ||
    s.includes("vup") ||
    s.includes("lvup") ||
    s.includes("underpass") ||
    s.includes("interchange")
  ) {
    return "intersection";
  }
  return "other";
}

const KIND_COLORS: Record<StructureKind, { hex: string; label: string }> = {
  bridge: { hex: "#2563EB", label: "Bridges" },
  culvert: { hex: "#0EA5E9", label: "Culverts" },
  intersection: { hex: "#8B5CF6", label: "Intersections / VUP" },
  other: { hex: "#10B981", label: "Other Structures" },
};

function findObservationKm(obs: Observation): number | null {
  return (
    parseChainageKm(obs.title) ??
    parseChainageKm(obs.description) ??
    parseChainageKm(obs.extractedValue) ??
    null
  );
}

export function AlignmentMap({ projectId }: AlignmentMapProps) {
  const { user } = useAuthContext();
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<LType.Map | null>(null);
  const tileLayerRef = useRef<LType.TileLayer | null>(null);
  const layersRef = useRef<LType.LayerGroup | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [basemap, setBasemap] = useState<"street" | "satellite">("street");

  const [alignment, setAlignment] = useState<ParsedAlignmentData | null>(null);
  const [extractedData, setExtractedData] = useState<ExtractedDocumentData[]>(
    []
  );
  const [observations, setObservations] = useState<Observation[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploadingKmz, setUploadingKmz] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [show5km, setShow5km] = useState(true);
  const [visibleKinds, setVisibleKinds] = useState<Record<StructureKind, boolean>>({
    bridge: true,
    culvert: true,
    intersection: true,
    other: true,
  });

  const [selectedPinId, setSelectedPinId] = useState<string | null>(null);

  // Load default KMZ alignment + Firestore extractedData & observations
  useEffect(() => {
    if (!user || !projectId) return;
    let active = true;
    setLoading(true);
    setError(null);

    Promise.all([
      authFetch("/api/map/alignment").then(async (r) => {
        if (!r.ok) {
          const j = (await r.json().catch(() => ({}))) as { error?: string };
          throw new Error(j.error ?? "Failed to load KMZ alignment");
        }
        return (await r.json()) as ParsedAlignmentData;
      }),
      getExtractedDataByProject(projectId, user.uid),
      getProjectObservations(projectId, user.uid),
    ])
      .then(([alignData, extData, obsData]) => {
        if (!active) return;
        setAlignment(alignData);
        setExtractedData(extData);
        setObservations(obsData);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Failed to load map");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [user, projectId]);

  // Build structure pins & link observations by chainage proximity (±1.5 km)
  const structurePins: MapStructurePin[] = useMemo(() => {
    if (!alignment || alignment.chainagePoints.length === 0) return [];

    const obsWithKm = observations.map((obs) => ({
      obs,
      km: findObservationKm(obs),
    }));

    const pins: MapStructurePin[] = [];
    const seenKeys = new Set<string>();

    for (const ext of extractedData) {
      for (const st of ext.structures) {
        const km = parseChainageKm(st.chainage);
        if (km === null) continue;
        const coord = interpolateCoordAtKm(alignment.chainagePoints, km);
        if (!coord) continue;

        const key = `${st.type}_${km.toFixed(2)}`;
        if (seenKeys.has(key)) continue;
        seenKeys.add(key);

        const linked = obsWithKm
          .filter(
            (o) =>
              (o.km !== null && Math.abs(o.km - km) <= 1.5) ||
              o.obs.description.includes(st.chainage) ||
              o.obs.title.includes(st.chainage)
          )
          .map((o) => o.obs);

        pins.push({
          id: `st_${pins.length}_${km}`,
          kind: classifyStructureKind(st.type),
          typeLabel: st.type,
          chainage: st.chainage,
          km,
          lat: coord[0],
          lng: coord[1],
          spanArrangement: st.spanArrangement,
          width: st.width,
          proposedWork: st.proposedWork,
          sourceDoc: ext.fileName,
          pageNumber: st.pageNumber,
          linkedObservations: linked,
        });
      }
    }

    // Also surface any chainage-specific observations within the alignment bounds
    for (const { obs, km } of obsWithKm) {
      if (km === null) continue;
      if (km < alignment.startKm - 1 || km > alignment.endKm + 1) continue;
      const alreadyNear = pins.some((p) => Math.abs(p.km - km) <= 0.4);
      if (alreadyNear) continue;
      const coord = interpolateCoordAtKm(alignment.chainagePoints, km);
      if (!coord) continue;

      pins.push({
        id: `obs_pin_${obs.id}`,
        kind: "intersection",
        typeLabel: "Validation Checkpoint",
        chainage: `Km ${formatChainageKm(km)}`,
        km,
        lat: coord[0],
        lng: coord[1],
        proposedWork: obs.title,
        sourceDoc: obs.sourceDoc,
        pageNumber: Number(obs.sourcePage ?? 1) || 1,
        linkedObservations: [obs],
      });
    }

    return pins.sort((a, b) => a.km - b.km);
  }, [alignment, extractedData, observations]);

  const selectedPin = useMemo(
    () => structurePins.find((p) => p.id === selectedPinId) ?? null,
    [structurePins, selectedPinId]
  );

  // Initialize Leaflet map once container & alignment are ready
  useEffect(() => {
    if (!alignment || !mapContainerRef.current) return;
    let cancelled = false;

    (async () => {
      const L = (await import("leaflet")).default;
      if (cancelled || !mapContainerRef.current) return;

      if (!mapInstanceRef.current) {
        const map = L.map(mapContainerRef.current, {
          zoomControl: true,
          scrollWheelZoom: true,
        });

        const tileUrl =
          basemap === "satellite"
            ? "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
            : "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
        const tileAttr =
          basemap === "satellite"
            ? "&copy; Esri World Imagery"
            : "&copy; OpenStreetMap contributors";

        tileLayerRef.current = L.tileLayer(tileUrl, {
          attribution: tileAttr,
          maxZoom: 19,
        }).addTo(map);

        const group = L.layerGroup().addTo(map);
        mapInstanceRef.current = map;
        layersRef.current = group;

        if (alignment.centerline.length > 0) {
          map.fitBounds(L.latLngBounds(alignment.centerline), {
            padding: [36, 36],
          });
        }
      } else if (tileLayerRef.current) {
        const tileUrl =
          basemap === "satellite"
            ? "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
            : "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
        tileLayerRef.current.setUrl(tileUrl);
      }

      const map = mapInstanceRef.current;
      const group = layersRef.current;
      if (!map || !group) return;

      group.clearLayers();

      // 1. Highway centerline polyline (casing + cobalt core)
      if (alignment.centerline.length >= 2) {
        L.polyline(alignment.centerline, {
          color: "#0F172A",
          weight: 7,
          opacity: 0.25,
        }).addTo(group);

        L.polyline(alignment.centerline, {
          color: "#2563EB",
          weight: 4,
          opacity: 0.92,
        }).addTo(group);
      }

      // 2. 5km Chainage Markers
      if (show5km) {
        for (const markerPt of alignment.chainageMarkers5km) {
          const icon = L.divIcon({
            className: "nhai-chainage-marker",
            html: `<div style="background:#0F172A;color:#F8FAFC;border:1.5px solid #60A5FA;border-radius:9999px;padding:2px 7px;font-size:10px;font-weight:700;font-family:monospace;white-space:nowrap;box-shadow:0 2px 6px rgba(0,0,0,0.28);transform:translate(-50%,-50%);">Km ${Math.round(markerPt.km)}</div>`,
            iconSize: [0, 0],
          });
          L.marker([markerPt.lat, markerPt.lng], { icon })
            .bindPopup(
              `<div style="font-size:12px;"><strong>Chainage ${markerPt.label}</strong><br/>Lat: ${markerPt.lat.toFixed(5)}, Lng: ${markerPt.lng.toFixed(5)}</div>`
            )
            .addTo(group);
        }
      }

      // 3. Structure Pins with Popups + Observation Counts
      for (const pin of structurePins) {
        if (!visibleKinds[pin.kind]) continue;
        const hasObs = pin.linkedObservations.length > 0;
        const hasCritical = pin.linkedObservations.some(
          (o) => o.severity === "critical"
        );
        const color = KIND_COLORS[pin.kind].hex;
        const ringColor = hasCritical
          ? "#EF4444"
          : hasObs
            ? "#F97316"
            : "#FFFFFF";

        const marker = L.circleMarker([pin.lat, pin.lng], {
          radius: hasObs ? 8 : 6.5,
          color: ringColor,
          weight: hasObs ? 3 : 2,
          fillColor: color,
          fillOpacity: 0.95,
        });

        const obsBadge = hasObs
          ? `<div style="margin-top:6px;padding:3px 6px;border-radius:6px;background:${hasCritical ? "#FEE2E2" : "#FFEDD5"};color:${hasCritical ? "#B91C1C" : "#C2410C"};font-weight:600;font-size:11px;">${pin.linkedObservations.length} linked observation${pin.linkedObservations.length > 1 ? "s" : ""}</div>`
          : `<div style="margin-top:6px;color:#059669;font-size:11px;font-weight:600;">No issues flagged at this chainage</div>`;

        marker.bindPopup(
          `<div style="min-width:190px;font-family:system-ui,sans-serif;font-size:12px;line-height:1.4;">
            <div style="font-weight:700;color:#0F172A;">${pin.typeLabel}</div>
            <div style="font-family:monospace;font-size:11px;color:#2563EB;margin-top:2px;">Chainage: ${pin.chainage}</div>
            ${pin.spanArrangement ? `<div style="margin-top:3px;color:#475569;">Span: ${pin.spanArrangement}</div>` : ""}
            ${pin.proposedWork ? `<div style="color:#475569;">Work: ${pin.proposedWork}</div>` : ""}
            <div style="color:#64748B;font-size:10px;margin-top:4px;">Source: ${pin.sourceDoc} (p.${pin.pageNumber})</div>
            ${obsBadge}
          </div>`
        );

        marker.on("click", () => {
          setSelectedPinId(pin.id);
        });

        marker.addTo(group);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [alignment, structurePins, show5km, visibleKinds, basemap]);

  // Cleanup map on unmount
  useEffect(() => {
    return () => {
      mapInstanceRef.current?.remove();
      mapInstanceRef.current = null;
    };
  }, []);

  async function handleCustomKmzUpload(file: File) {
    setUploadingKmz(true);
    setError(null);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await authFetch("/api/map/alignment", {
        method: "POST",
        body: formData,
      });
      const json = (await res.json()) as ParsedAlignmentData & { error?: string };
      if (!res.ok) throw new Error(json.error ?? "Failed to parse KMZ/KML");
      setAlignment(json);
      if (mapInstanceRef.current && json.centerline.length > 0) {
        const L = (await import("leaflet")).default;
        mapInstanceRef.current.fitBounds(L.latLngBounds(json.centerline), {
          padding: [36, 36],
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploadingKmz(false);
    }
  }

  function flyToPin(pin: MapStructurePin) {
    setSelectedPinId(pin.id);
    mapInstanceRef.current?.flyTo([pin.lat, pin.lng], 14, { duration: 0.75 });
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center rounded-2xl border border-border bg-surface py-24 text-muted">
        <Loader2 className="mr-2 h-5 w-5 animate-spin text-primary" />
        <span className="text-sm">Decompressing KMZ &amp; rendering alignment…</span>
      </div>
    );
  }

  if (error || !alignment) {
    return (
      <div className="rounded-2xl border border-red-500/30 bg-red-500/10 p-6 text-sm text-red-400">
        {error ?? "Alignment data unavailable."}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-surface p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <Navigation className="h-4 w-4 text-primary" />
            <span className="font-display text-sm font-semibold text-foreground">
              {alignment.name}
            </span>
          </div>
          <span className="rounded-md border border-border bg-surface-2 px-2 py-0.5 font-mono text-[11px] text-muted">
            Km {formatChainageKm(alignment.startKm)} → Km{" "}
            {formatChainageKm(alignment.endKm)} ({alignment.totalLengthKm} km)
          </span>
          <span className="rounded-md border border-border bg-surface-2 px-2 py-0.5 font-mono text-[11px] text-primary">
            {structurePins.length} structure pins
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              setBasemap((b) => (b === "street" ? "satellite" : "street"))
            }
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
              basemap === "satellite"
                ? "border-primary/40 bg-primary/10 text-primary"
                : "border-border bg-surface-2 text-foreground"
            }`}
          >
            {basemap === "satellite" ? "Satellite" : "Street Map"}
          </button>

          <button
            type="button"
            onClick={() => setShow5km((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
              show5km
                ? "border-primary/40 bg-primary/10 text-primary"
                : "border-border bg-surface-2 text-muted"
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            5km Markers
          </button>

          {(Object.keys(KIND_COLORS) as StructureKind[]).map((kind) => (
            <button
              key={kind}
              type="button"
              onClick={() =>
                setVisibleKinds((prev) => ({ ...prev, [kind]: !prev[kind] }))
              }
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                visibleKinds[kind]
                  ? "border-border bg-surface-2 text-foreground"
                  : "border-border/50 bg-surface text-muted opacity-50"
              }`}
            >
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: KIND_COLORS[kind].hex }}
              />
              {KIND_COLORS[kind].label}
            </button>
          ))}

          <input
            ref={fileInputRef}
            type="file"
            accept=".kmz,.kml"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleCustomKmzUpload(f);
            }}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={uploadingKmz}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface-2 px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-surface transition-colors cursor-pointer"
          >
            {uploadingKmz ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Upload className="h-3.5 w-3.5 text-primary" />
            )}
            Load KMZ
          </button>
        </div>
      </div>

      {/* Map + Linked Observations Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 overflow-hidden rounded-2xl border border-border bg-surface shadow-card">
          <div
            ref={mapContainerRef}
            className="h-[520px] w-full z-0"
            aria-label="Highway Alignment Leaflet Map"
          />
        </div>

        {/* Right Inspector Panel */}
        <div className="flex flex-col rounded-2xl border border-border bg-surface p-4 h-[520px]">
          <div className="flex items-center justify-between border-b border-border pb-3 shrink-0">
            <div>
              <h3 className="font-display text-sm font-semibold text-foreground">
                {selectedPin
                  ? `${selectedPin.typeLabel} (${selectedPin.chainage})`
                  : "Chainage & Structure Inspector"}
              </h3>
              <p className="text-[11px] text-muted">
                {selectedPin
                  ? `${selectedPin.linkedObservations.length} linked observation(s)`
                  : "Click any pin on the map or select below"}
              </p>
            </div>
            {selectedPin && (
              <button
                type="button"
                onClick={() => setSelectedPinId(null)}
                className="text-xs text-primary hover:underline cursor-pointer"
              >
                Show all
              </button>
            )}
          </div>

          <div className="flex-1 overflow-y-auto pt-3 space-y-2.5">
            {selectedPin ? (
              selectedPin.linkedObservations.length > 0 ? (
                selectedPin.linkedObservations.map((obs) => {
                  const cfg = SEVERITY_CONFIG[obs.severity];
                  return (
                    <div
                      key={obs.id}
                      className={`rounded-xl border ${cfg.border} ${cfg.bg} p-3 space-y-1.5`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`text-[10px] font-bold uppercase tracking-wider ${cfg.color}`}
                        >
                          {cfg.label} · {obs.checkType}
                        </span>
                        <span className="font-mono text-[10px] text-muted">
                          {obs.sourceDoc}
                          {obs.sourcePage ? ` p.${obs.sourcePage}` : ""}
                        </span>
                      </div>
                      <p className="text-xs font-semibold text-foreground">
                        {obs.title}
                      </p>
                      <p className="text-[11px] text-muted leading-relaxed">
                        {obs.description}
                      </p>
                      {(obs.extractedValue || obs.requiredValue) && (
                        <div className="rounded-lg bg-surface/80 px-2.5 py-1.5 font-mono text-[10px] text-foreground">
                          Found: {obs.extractedValue ?? "N/A"} | Required:{" "}
                          {obs.requiredValue ?? "N/A"}
                        </div>
                      )}
                      {obs.codeReference && (
                        <p className="text-[10px] font-medium text-primary">
                          Ref: {obs.codeReference}
                        </p>
                      )}
                    </div>
                  );
                })
              ) : (
                <div className="rounded-xl border border-border bg-surface-2/60 p-4 text-center text-xs text-muted">
                  No validation observations linked within ±1.5 km of{" "}
                  <span className="font-mono text-foreground">
                    {selectedPin.chainage}
                  </span>
                  .
                </div>
              )
            ) : structurePins.length === 0 ? (
              <div className="rounded-xl border border-border bg-surface-2/60 p-4 text-center text-xs text-muted">
                Run AI Extraction on project documents to overlay bridges,
                culverts, and intersections onto the KMZ route.
              </div>
            ) : (
              structurePins.map((pin) => (
                <button
                  key={pin.id}
                  type="button"
                  onClick={() => flyToPin(pin)}
                  className="w-full rounded-xl border border-border bg-surface-2/50 hover:bg-surface-2 hover:border-primary/40 p-3 text-left transition-colors cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
                      <MapPin
                        className="h-3.5 w-3.5 shrink-0"
                        style={{ color: KIND_COLORS[pin.kind].hex }}
                      />
                      {pin.typeLabel}
                    </span>
                    <span className="font-mono text-[11px] text-primary">
                      {pin.chainage}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[11px] text-muted">
                    <span className="truncate max-w-[180px]">
                      {pin.proposedWork ?? pin.sourceDoc}
                    </span>
                    {pin.linkedObservations.length > 0 && (
                      <span className="inline-flex items-center gap-1 text-orange-400 font-semibold shrink-0">
                        <AlertTriangle className="h-3 w-3" />
                        {pin.linkedObservations.length}
                      </span>
                    )}
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
