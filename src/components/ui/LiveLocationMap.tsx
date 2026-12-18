import React, { useEffect, useRef, useCallback } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useReverseGeocode } from '../../services/reverse-geocoding.service';
import { CONSTANTS } from '../../config/constants';

export interface LiveLocationMapProps {
  userLat?: number | null;
  userLng?: number | null;
  schoolLat?: number;
  schoolLng?: number;
  allowedRadius?: number;
  /** Optional pre-calculated/compensated distance to keep map HUD aligned with scanner HUD */
  effectiveDistanceMeters?: number | null;
  accuracy?: number | null;
  interactive?: boolean;
  onSelectLocation?: (coords: { lat: number; lng: number }) => void;
  height?: string;
  className?: string;
  showAddressBanner?: boolean;
  userName?: string;
  userAvatar?: string | null;
  showRouteLine?: boolean;
  gojekAnimation?: boolean;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Calculate Haversine distance in meters
function calculateHaversineDistance(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371000; // Earth radius in meters
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

export const LiveLocationMap: React.FC<LiveLocationMapProps> = ({
  userLat,
  userLng,
  schoolLat = CONSTANTS.DEFAULTS.GEOFENCE_LAT,
  schoolLng = CONSTANTS.DEFAULTS.GEOFENCE_LNG,
  allowedRadius = CONSTANTS.DEFAULTS.GEOFENCE_RADIUS_METERS,
  effectiveDistanceMeters,
  accuracy,
  interactive = false,
  onSelectLocation,
  height = '280px',
  className = '',
  showAddressBanner = true,
  userName = 'Anda',
  userAvatar = null,
  showRouteLine = true,
  gojekAnimation = true,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const userMarkerRef = useRef<L.Marker | null>(null);
  const accuracyCircleRef = useRef<L.Circle | null>(null);
  const schoolMarkerRef = useRef<L.Marker | null>(null);
  const geofenceCircleRef = useRef<L.Circle | null>(null);
  const routeLineRef = useRef<L.Polyline | null>(null);
  const interactiveRef = useRef(interactive);
  const onSelectLocationRef = useRef(onSelectLocation);
  const hasCenteredOnUserRef = useRef(false);
  const lastSchoolKeyRef = useRef('');

  interactiveRef.current = interactive;
  onSelectLocationRef.current = onSelectLocation;

  // Hook for user location physical address
  const { address: userAddress, shortAddress: userShortAddress, isLoading: isUserAddressLoading } = useReverseGeocode(userLat, userLng);

  // School Destination Marker in Gojek Style
  const createSchoolIcon = useCallback(
    () =>
      L.divIcon({
        className: 'custom-school-icon',
        html: `
          <div style="position: relative; display: flex; flex-direction: column; align-items: center; justify-content: center; width: 56px; height: 56px; pointer-events: none;">
            <div style="position: absolute; top: -14px; left: 50%; transform: translateX(-50%); background: #023246; color: white; padding: 2px 8px; border-radius: 9999px; font-size: 10px; font-weight: 700; white-space: nowrap; box-shadow: 0 4px 6px rgba(0,0,0,0.25); border: 1.5px solid rgba(56, 189, 248, 0.5); z-index: 20;">
              🏫 Pintu Kantor
            </div>
            <div style="position: relative; width: 34px; height: 34px; border-radius: 12px; background: #023246; border: 2.5px solid #FFFFFF; box-shadow: 0 4px 10px rgba(0,0,0,0.3); display: flex; align-items: center; justify-content: center; z-index: 10;">
              <svg style="width: 18px; height: 18px; color: #34D399;" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5m0 0h4m-4 0V11m0 0h4m-4 0H9m4 0V7m0 0h4m-4 0H9" />
              </svg>
            </div>
            <div style="position: absolute; bottom: 6px; width: 22px; height: 6px; border-radius: 9999px; background: rgba(0,0,0,0.25); filter: blur(1.5px);"></div>
          </div>
        `,
        iconSize: [56, 56],
        iconAnchor: [28, 28],
      }),
    []
  );

  // Animated Gojek Person Marker
  const createGojekPersonIcon = useCallback(
    (isInside: boolean, distance?: number | null) => {
      const safeFirstName = escapeHtml(userName ? userName.split(' ')[0] : 'Anda');
      const safeAvatar = userAvatar ? escapeHtml(userAvatar) : null;
      const borderColor = isInside ? '#10B981' : '#F43F5E';
      const bgColor = isInside ? '#0D5C46' : '#991B1B';

      return L.divIcon({
        className: 'gojek-user-marker-icon',
        html: `
          <div style="position: relative; display: flex; flex-direction: column; align-items: center; justify-content: center; width: 64px; height: 64px; pointer-events: none;">
            <!-- Floating Label Pill above head -->
            <div style="position: absolute; top: -16px; left: 50%; transform: translateX(-50%); background: rgba(15, 23, 42, 0.94); color: white; padding: 2.5px 8px; border-radius: 9999px; font-size: 10px; font-weight: 700; white-space: nowrap; box-shadow: 0 4px 8px rgba(0,0,0,0.35); border: 1.5px solid ${borderColor}; display: flex; align-items: center; gap: 5px; z-index: 30;">
              <span style="width: 6px; height: 6px; border-radius: 9999px; background: ${isInside ? '#34D399' : '#FB7185'};"></span>
              <span>${safeFirstName}</span>
              ${distance !== null && distance !== undefined ? `<span style="color: ${isInside ? '#6EE7B7' : '#FDA4AF'}; font-family: monospace;">${distance}m</span>` : ''}
            </div>

            <!-- Radar Outer Ripple Wave -->
            <div class="animate-gojek-radar" style="position: absolute; width: 56px; height: 56px; border-radius: 9999px; background: ${isInside ? 'rgba(16, 185, 129, 0.28)' : 'rgba(244, 63, 94, 0.28)'}; pointer-events: none;"></div>

            <!-- Radar Inner Halo Wave -->
            <div style="position: absolute; width: 42px; height: 42px; border-radius: 9999px; background: ${isInside ? 'rgba(5, 150, 105, 0.35)' : 'rgba(225, 29, 72, 0.35)'}; animation: pulse 2s cubic-bezier(0.4, 0, 0.6, 1) infinite; pointer-events: none;"></div>

            <!-- Person Circle with Walking Bob -->
            <div class="animate-gojek-person" style="position: relative; width: 34px; height: 34px; border-radius: 9999px; background: ${bgColor}; border: 2.5px solid #FFFFFF; box-shadow: 0 4px 12px rgba(0,0,0,0.35); display: flex; align-items: center; justify-content: center; z-index: 20; overflow: hidden;">
              ${safeAvatar ? `
                <img src="${safeAvatar}" alt="${safeFirstName}" style="width: 100%; height: 100%; object-fit: cover;" onerror="this.style.display='none'" />
              ` : `
                <svg style="width: 18px; height: 18px; color: #FFFFFF;" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M12 2a2.5 2.5 0 100 5 2.5 2.5 0 000-5zm2 7.5h-4c-.8 0-1.5.7-1.5 1.5v4.5c0 .6.4 1 1 1s1-.4 1-1V13h.5v7.5c0 .8.7 1.5 1.5 1.5s1.5-.7 1.5-1.5V13h.5v2.5c0 .6.4 1 1 1s1-.4 1-1V11c0-.8-.7-1.5-1.5-1.5z"/>
                </svg>
              `}
              <!-- Small Status Badge at Top-Right Corner -->
              <span style="position: absolute; top: -1px; right: -1px; width: 9px; height: 9px; border-radius: 9999px; background: ${isInside ? '#10B981' : '#F43F5E'}; border: 1.5px solid #FFFFFF;"></span>
            </div>

            <!-- Ground Contact Shadow -->
            <div style="position: absolute; bottom: 8px; width: 22px; height: 6px; border-radius: 9999px; background: rgba(0,0,0,0.28); filter: blur(1.5px);"></div>
          </div>
        `,
        iconSize: [64, 64],
        iconAnchor: [32, 32],
      });
    },
    [userName, userAvatar]
  );

  // Destroy Leaflet instance cleanly on component unmount
  useEffect(() => {
    return () => {
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
      userMarkerRef.current = null;
      accuracyCircleRef.current = null;
      schoolMarkerRef.current = null;
      geofenceCircleRef.current = null;
      routeLineRef.current = null;
      hasCenteredOnUserRef.current = false;
      lastSchoolKeyRef.current = '';
    };
  }, []);

  useEffect(() => {
    if (!containerRef.current) return;

    // Initialize Map if not already initialized
    if (!mapRef.current) {
      const initialLat = userLat || schoolLat;
      const initialLng = userLng || schoolLng;

      const map = L.map(containerRef.current, {
        center: [initialLat, initialLng],
        zoom: 17,
        zoomControl: false,
        attributionControl: false,
      });

      // Add Zoom Control at top-right corner
      L.control.zoom({ position: 'topright' }).addTo(map);

      // OpenStreetMap Tile Layer
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        subdomains: ['a', 'b', 'c'],
      }).addTo(map);

      mapRef.current = map;

      // Always delegate to latest ref so location picker never hits a stale closure
      map.on('click', (e: L.LeafletMouseEvent) => {
        if (interactiveRef.current && onSelectLocationRef.current) {
          onSelectLocationRef.current({ lat: e.latlng.lat, lng: e.latlng.lng });
        }
      });
    }

    const map = mapRef.current;

    // Update School Marker
    if (schoolMarkerRef.current) {
      schoolMarkerRef.current.setLatLng([schoolLat, schoolLng]);
    } else {
      const schoolMarker = L.marker([schoolLat, schoolLng], { icon: createSchoolIcon() }).addTo(map);
      schoolMarker.bindPopup('<b>🏫 Pintu Kantor Sekolah</b><br/><span style="font-size:11px;color:#64748b;">Lokasi Barcode & Geofence</span>');
      schoolMarkerRef.current = schoolMarker;
    }

    const hasValidCoords =
      typeof userLat === 'number' && Number.isFinite(userLat) && userLat !== 0 &&
      typeof userLng === 'number' && Number.isFinite(userLng) && userLng !== 0;

    // Check if user is inside radius (prefer compensated distance when provided)
    let isInside = true;
    let dist: number | null = null;
    if (hasValidCoords) {
      const rawMapDist = Math.round(map.distance([userLat, userLng], [schoolLat, schoolLng]));
      dist =
        typeof effectiveDistanceMeters === 'number' && Number.isFinite(effectiveDistanceMeters)
          ? Math.round(effectiveDistanceMeters)
          : rawMapDist;
      isInside = dist <= allowedRadius;
    }

    // Update Geofence Circle
    if (geofenceCircleRef.current) {
      geofenceCircleRef.current.setLatLng([schoolLat, schoolLng]);
      geofenceCircleRef.current.setRadius(allowedRadius);
      geofenceCircleRef.current.setStyle({
        color: isInside ? '#10B981' : '#F43F5E',
        fillColor: isInside ? '#10B981' : '#F43F5E',
        fillOpacity: 0.12,
        weight: 2,
        dashArray: '6, 6',
      });
    } else {
      const circle = L.circle([schoolLat, schoolLng], {
        radius: allowedRadius,
        color: isInside ? '#10B981' : '#F43F5E',
        fillColor: isInside ? '#10B981' : '#F43F5E',
        fillOpacity: 0.12,
        weight: 2,
        dashArray: '6, 6',
      }).addTo(map);
      geofenceCircleRef.current = circle;
    }

    // Update Route Line (Gojek Animated Dashed Tracking Path)
    if (showRouteLine && hasValidCoords) {
      if (routeLineRef.current) {
        routeLineRef.current.setLatLngs([[userLat, userLng], [schoolLat, schoolLng]]);
        routeLineRef.current.setStyle({
          color: isInside ? '#10B981' : '#F43F5E',
        });
      } else {
        const polyline = L.polyline([[userLat, userLng], [schoolLat, schoolLng]], {
          color: isInside ? '#10B981' : '#F43F5E',
          weight: 3.5,
          opacity: 0.85,
          dashArray: '8, 8',
          className: 'gojek-tracking-polyline',
        }).addTo(map);
        routeLineRef.current = polyline;
      }
    } else if (routeLineRef.current) {
      map.removeLayer(routeLineRef.current);
      routeLineRef.current = null;
    }

    // Update User Marker & Accuracy Circle
    const schoolKey = `${schoolLat.toFixed(6)},${schoolLng.toFixed(6)}`;
    const schoolChanged = lastSchoolKeyRef.current !== schoolKey;
    lastSchoolKeyRef.current = schoolKey;

    if (hasValidCoords) {
      const userIcon = createGojekPersonIcon(isInside, dist);
      const safeAddress = userAddress ? escapeHtml(userAddress) : '';

      const popupHtml = `
        <div style="font-family:inherit;min-width:180px;">
          <b style="color:#023246;font-size:12px;">📍 Posisi Presensi Guru</b><br/>
          <span style="font-size:11px;color:${isInside ? '#166534' : '#991b1b'};font-weight:700;">
            ${isInside ? '🟢 Dalam Radius Aman' : '🔴 Di Luar Radius Sekolah'}
          </span>
          ${dist !== null ? `<div style="font-size:11px;color:#334155;margin-top:2px;">Jarak: <b>${dist} meter</b> ke gerbang</div>` : ''}
          ${safeAddress ? `<div style="margin-top:4px;font-size:10px;color:#475569;border-top:1px solid #e2e8f0;padding-top:3px;">📍 ${safeAddress}</div>` : ''}
        </div>
      `;

      if (userMarkerRef.current) {
        userMarkerRef.current.setLatLng([userLat, userLng]);
        userMarkerRef.current.setIcon(userIcon);
        userMarkerRef.current.setPopupContent(popupHtml);
      } else {
        const userMarker = L.marker([userLat, userLng], { icon: userIcon }).addTo(map);
        userMarker.bindPopup(popupHtml);
        userMarkerRef.current = userMarker;
      }

      if (accuracy && accuracy > 0) {
        if (accuracyCircleRef.current) {
          accuracyCircleRef.current.setLatLng([userLat, userLng]);
          accuracyCircleRef.current.setRadius(accuracy);
        } else {
          const accCircle = L.circle([userLat, userLng], {
            radius: accuracy,
            color: '#10B981',
            fillColor: '#10B981',
            fillOpacity: 0.08,
            weight: 1,
          }).addTo(map);
          accuracyCircleRef.current = accCircle;
        }
      }

      // Fit bounds only on first GPS lock or school coordinate change so user panning isn't overridden
      if (!hasCenteredOnUserRef.current || schoolChanged) {
        const bounds = L.latLngBounds([[schoolLat, schoolLng]]);
        bounds.extend([userLat, userLng]);
        map.fitBounds(bounds, { padding: [45, 45], maxZoom: 18 });
        hasCenteredOnUserRef.current = true;
      }
    } else {
      if (userMarkerRef.current) {
        map.removeLayer(userMarkerRef.current);
        userMarkerRef.current = null;
      }
      if (accuracyCircleRef.current) {
        map.removeLayer(accuracyCircleRef.current);
        accuracyCircleRef.current = null;
      }
      hasCenteredOnUserRef.current = false;
      if (schoolChanged) {
        map.setView([schoolLat, schoolLng], 17);
      }
    }

    // Invalidate map size after render to fix Leaflet container sizing
    const timer = setTimeout(() => {
      map.invalidateSize();
    }, 250);

    return () => {
      clearTimeout(timer);
    };
  }, [
    userLat,
    userLng,
    schoolLat,
    schoolLng,
    allowedRadius,
    effectiveDistanceMeters,
    accuracy,
    userAddress,
    showRouteLine,
    gojekAnimation,
    createSchoolIcon,
    createGojekPersonIcon,
  ]);

  const handleRecenter = () => {
    if (mapRef.current) {
      if (userLat && userLng) {
        const bounds = L.latLngBounds([[schoolLat, schoolLng]]);
        bounds.extend([userLat, userLng]);
        mapRef.current.fitBounds(bounds, { padding: [40, 40], maxZoom: 18 });
      } else {
        mapRef.current.setView([schoolLat, schoolLng], 17, { animate: true });
      }
    }
  };

  const hasValidUserCoords =
    typeof userLat === 'number' && Number.isFinite(userLat) && userLat !== 0 &&
    typeof userLng === 'number' && Number.isFinite(userLng) && userLng !== 0;
  const calculatedDistance = hasValidUserCoords
    ? typeof effectiveDistanceMeters === 'number' && Number.isFinite(effectiveDistanceMeters)
      ? Math.round(effectiveDistanceMeters)
      : calculateHaversineDistance(userLat, userLng, schoolLat, schoolLng)
    : null;
  const hasDistance = calculatedDistance !== null;
  const isInsideSafeZone = hasDistance ? calculatedDistance <= allowedRadius : false;

  return (
    <div className={`relative isolate z-0 rounded-2xl overflow-hidden border border-slate-700/50 shadow-md ${className}`}>
      <div ref={containerRef} style={{ height, width: '100%' }} className="relative isolate z-0 bg-slate-900" />

      {/* Gojek Style Top Floating HUD */}
      <div className="absolute top-2.5 inset-x-2.5 z-10 flex items-center justify-between pointer-events-none gap-2">
        <div className="px-3 py-1.5 bg-slate-950/85 backdrop-blur-md text-white text-xs font-bold rounded-xl shadow-md border border-white/15 flex items-center gap-2 pointer-events-auto">
          <span className="flex h-2.5 w-2.5 relative">
            <span
              className={`animate-ping absolute inline-flex h-full w-full rounded-full ${
                !hasDistance ? 'bg-amber-400' : isInsideSafeZone ? 'bg-emerald-400' : 'bg-rose-400'
              } opacity-75`}
            ></span>
            <span
              className={`relative inline-flex rounded-full h-2.5 w-2.5 ${
                !hasDistance ? 'bg-amber-500' : isInsideSafeZone ? 'bg-emerald-500' : 'bg-rose-500'
              }`}
            ></span>
          </span>
          <span className="tabular-nums font-mono">
            {hasDistance ? `${calculatedDistance}m ke Sekolah` : 'Menghubungkan GPS...'}
          </span>
          <span className="text-slate-500">|</span>
          <span
            className={`text-[11px] font-semibold ${
              !hasDistance ? 'text-amber-300' : isInsideSafeZone ? 'text-emerald-300' : 'text-rose-300'
            }`}
          >
            {!hasDistance ? '⏳ Mencari Sinyal' : isInsideSafeZone ? '🟢 Area Aman' : '🔴 Luar Area'}
          </span>
        </div>

        <button
          type="button"
          onClick={handleRecenter}
          className="p-2 bg-slate-950/85 backdrop-blur-md hover:bg-slate-900 text-white rounded-xl shadow-md border border-white/15 pointer-events-auto transition-transform active:scale-95 cursor-pointer shrink-0"
          title="Pusatkan Peta ke Posisi Anda & Sekolah"
        >
          <svg className="w-4 h-4 text-emerald-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8c-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4-1.79-4-4-4zm8 4c0 4.42-3.58 8-8 8s-8-3.58-8-8 3.58-8 8-8 8 3.58 8 8z" />
          </svg>
        </button>
      </div>

      {/* Human-Readable Physical Address Bottom Banner */}
      {showAddressBanner && (userAddress || isUserAddressLoading) && (
        <div className="absolute bottom-2.5 left-2.5 z-10 max-w-[calc(100%-20px)] px-2.5 py-1 bg-slate-950/85 backdrop-blur-md text-[10px] font-medium rounded-lg shadow-sm border border-white/15 flex items-center gap-1.5 text-slate-200 truncate">
          <span className="shrink-0 text-emerald-400">📍</span>
          {isUserAddressLoading ? (
            <span className="text-slate-400 italic">Mendeteksi alamat fisik...</span>
          ) : (
            <span className="truncate" title={userAddress || ''}>
              {userShortAddress || userAddress}
            </span>
          )}
        </div>
      )}
    </div>
  );
};
