import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  APIProvider,
  Map as GoogleMap,
  AdvancedMarker,
  Pin,
  useMap,
  useMapsLibrary,
  MapMouseEvent,
} from '@vis.gl/react-google-maps';
import {
  MapPin,
  Navigation,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  Ban,
  Store,
  Crosshair,
  X,
  Check,
  ChevronLeft,
} from 'lucide-react';
import { ViewportPortal } from '../common/ViewportPortal';
import { useTailor } from '../../context/TailorContext';
import {
  DEFAULT_SHOP_LAT,
  DEFAULT_SHOP_LNG,
  DEFAULT_SERVICE_RADIUS_KM,
  evaluateAdminServiceArea,
  isChattogramDistrictValue,
} from '../../utils/geoDistance';
import {
  AddressComponentLike,
  ResolvedBangladeshLocation,
  resolveBangladeshLocationFromPin,
} from '../../utils/bangladeshGeoResolver';
import {
  AreaAvailabilitySettings,
  evaluateAreaServiceability,
  resolveEffectiveAreaAvailabilityConfig,
} from '../../utils/areaAvailability';
import type { FreePickupZone, RouteMetricsSummary } from '../../types/tailor';
import {
  computeDrivingRouteOnce,
  checkPinDrivingReachability,
  isMapsQuotaExceededInSession,
  markMapsQuotaExceededInSession,
} from '../../utils/googleMapsLinks';
import { mapsApi } from '../../services/api';
import {
  PinQuality,
  PinReachabilityAssessment,
  checkOfflinePinExclusion,
  combinePinReachability,
} from '../../utils/pinReachability';

interface ReverseGeocodeResult {
  countryCode?: string;
  division?: string;
  district?: string;
  thana?: string;
  locality?: string;
  formattedAddress?: string;
  primaryTypes?: string[];
  locationType?: string;
  zeroResults?: boolean;
  upstreamStatus?: string;
  addressComponents?: AddressComponentLike[];
}

const REVERSE_GEO_CACHE_TTL_MS = 15 * 60 * 1000;
const sessionReverseGeocodeCache = new Map<
  string,
  { result: ReverseGeocodeResult | null; expiresAt: number }
>();
let reverseGeocodeProxyDisabledForSession = false;

const HIGH_PRECISION_GEOCODE_TYPES = new Set([
  'street_address',
  'premise',
  'subpremise',
  'route',
  'intersection',
  'point_of_interest',
  'establishment',
  'neighborhood',
  'sublocality',
  'sublocality_level_1',
  'sublocality_level_2',
  'plus_code',
]);

function isHighPrecisionStreetGeocode(geo: ReverseGeocodeResult | null | undefined): boolean {
  if (!geo || geo.zeroResults) return false;
  const locType = String(geo.locationType || '').toUpperCase();
  if (locType === 'ROOFTOP' || locType === 'RANGE_INTERPOLATED') return true;
  const types = Array.isArray(geo.primaryTypes) ? geo.primaryTypes : [];
  return types.some((tp) => HIGH_PRECISION_GEOCODE_TYPES.has(String(tp || '').toLowerCase()));
}

async function fetchReverseGeocodeOnce(
  lat: number,
  lng: number,
  externalSignal?: AbortSignal
): Promise<ReverseGeocodeResult | null> {
  if (externalSignal?.aborted) return null;
  if (reverseGeocodeProxyDisabledForSession || isMapsQuotaExceededInSession()) {
    return null;
  }

  const cacheKey = `${lat.toFixed(4)},${lng.toFixed(4)}`;
  const cached = sessionReverseGeocodeCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.result;
  }

  const controller = new AbortController();
  const handleExternalAbort = () => controller.abort();
  externalSignal?.addEventListener('abort', handleExternalAbort, { once: true });
  const timeout = window.setTimeout(() => controller.abort(), 2500);
  try {
    const res = await fetch('/api/maps/reverse-geocode', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lat, lng }),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (data?.quotaExceeded) {
      markMapsQuotaExceededInSession({
        quotaReason: data.quotaReason,
        resetsAtBst: data.resetsAtBst,
      });
      return null;
    }
    if (data?.available === false && data?.reason === 'SERVER_KEY_MISSING') {
      reverseGeocodeProxyDisabledForSession = true;
      return null;
    }
    if (data?.available && data?.geocode) {
      const parsed: ReverseGeocodeResult = {
        ...data.geocode,
        zeroResults: Boolean(data.zeroResults || data.geocode.zeroResults),
        upstreamStatus: data.upstreamStatus || data.geocode.upstreamStatus,
      };
      sessionReverseGeocodeCache.set(cacheKey, {
        result: parsed,
        expiresAt: Date.now() + REVERSE_GEO_CACHE_TTL_MS,
      });
      return parsed;
    }
    return null;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timeout);
    externalSignal?.removeEventListener('abort', handleExternalAbort);
  }
}

const GOOGLE_MAPS_API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';
const STORE_MAP_LIBRARIES: ('places' | 'routes' | 'geometry' | 'marker')[] = [
  'places',
  'routes',
  'geometry',
  'marker',
];

export type LocationSelectionSource =
  | 'place_autocomplete'
  | 'map_click'
  | 'marker_drag'
  | 'gps';

export interface StoreZoneMarker {
  id: string;
  nameEn: string;
  nameBn?: string;
  districtId?: string;
  thanaId?: string;
  lat?: number;
  lng?: number;
  enabled?: boolean;
  customFee?: number;
  zoneRadiusKm?: number;
}

export interface StoreFreeZoneSelection {
  lat: number;
  lng: number;
  distanceKm: number;
  isInsideFreeZone: boolean;
  isInsideBangladesh?: boolean;
  source: LocationSelectionSource;
  /** Populated from Places API Autocomplete search or server reverse geocoding */
  formattedAddress?: string;
  displayName?: string;
  /** Synchronized Bangladesh Division, District, Thana & Local Zone resolution */
  resolvedBangladeshLocation?: ResolvedBangladeshLocation;
  /** Operational driving distance & travel time computed via Google Routes API on confirm */
  routeSummary?: RouteMetricsSummary;
  /** Reachability quality verified during confirmation so riders know when to call first */
  pinQuality?: PinQuality;
  /** Optional warning note saved when customer confirms an approximate or off-road pin */
  pinWarningNote?: string;
  /** True when customer confirmed address via free offline fallback after daily map quota reached */
  isFallbackMode?: boolean;
}

export interface MapFocusTarget {
  lat: number;
  lng: number;
  zoom?: number;
  seq: number;
}

export interface StoreFreeZoneMapProps {
  mode: 'customer' | 'admin';
  shopLat: number;
  shopLng: number;
  shopName?: string;
  radiusKm: number;
  selectedLat?: number;
  selectedLng?: number;
  selectedFormattedAddress?: string;
  selectedRouteSummary?: RouteMetricsSummary;
  onSelectLocation: (selection: StoreFreeZoneSelection) => void;
  t?: (en: string, bn: string) => string;
  heightClassName?: string;
  /** Optional saved zone pins to display on the map (used in Admin Locations & Zones) */
  zones?: StoreZoneMarker[];
  selectedZoneId?: string | null;
  onSelectZone?: (zoneId: string) => void;
  /** Optional external camera pan target (e.g., when selecting a saved zone card) */
  focusTarget?: MapFocusTarget | null;
  /** Optional custom copy when outside the service circle */
  outOfZoneMessageEn?: string;
  outOfZoneMessageBn?: string;
  inZoneLabelEn?: string;
  inZoneLabelBn?: string;
  inZoneFeeLabelEn?: string;
  inZoneFeeLabelBn?: string;
  emptyHintEn?: string;
  emptyHintBn?: string;
  locationTitleEn?: string;
  locationTitleBn?: string;
  pinTooltipEn?: string;
  pinTooltipBn?: string;
  confirmButtonLabelEn?: string;
  confirmButtonLabelBn?: string;
  legendCircleLabelEn?: string;
  legendCircleLabelBn?: string;
  /** Whether to show the built-in status banner under the map */
  showStatusBanner?: boolean;
  /** When true, customer cannot confirm a pin outside the admin-configured service area */
  blockOutOfZoneConfirm?: boolean;
  /** Enforce Bangladesh-only pinning with clear warning (defaults to true in customer mode) */
  restrictToBangladesh?: boolean;
  /** Marks this map pin as required in the inline status bar */
  required?: boolean;
  /** Highlights the inline preview card when validation fails for missing pin */
  hasError?: boolean;
  /** Calm single-line confirmation label when pinned outside local zone for valid nationwide/city delivery */
  outOfZoneConfirmedLabelEn?: string;
  outOfZoneConfirmedLabelBn?: string;
  /** Optional explicit disabled-area configuration override (defaults to live Admin shopSettings) */
  areaAvailabilitySettings?: AreaAvailabilitySettings;
}

const defaultTranslate = (en: string) => en;

/**
 * Imperatively manages a single google.maps.Circle overlay via useRef.
 * Separates creation/disposal from center/radius mutation so dragging the radius slider
 * updates smoothly in-place with zero flicker.
 */
const FreeZoneCircleOverlay: React.FC<{
  shopLat: number;
  shopLng: number;
  radiusKm: number;
}> = ({ shopLat, shopLng, radiusKm }) => {
  const map = useMap();
  const circleRef = useRef<google.maps.Circle | null>(null);

  useEffect(() => {
    if (!map || typeof google === 'undefined' || !google.maps?.Circle) return;

    const circle = new google.maps.Circle({
      map,
      center: { lat: shopLat, lng: shopLng },
      radius: Math.max(0.1, radiusKm) * 1000,
      strokeColor: '#059669',
      strokeOpacity: 0.9,
      strokeWeight: 2,
      fillColor: '#10B981',
      fillOpacity: 0.16,
      clickable: false,
    });
    circleRef.current = circle;

    return () => {
      circle.setMap(null);
      if (circleRef.current === circle) {
        circleRef.current = null;
      }
    };
  }, [map]);

  useEffect(() => {
    const circle = circleRef.current;
    if (!circle) return;
    circle.setCenter({ lat: shopLat, lng: shopLng });
    circle.setRadius(Math.max(0.1, radiusKm) * 1000);
  }, [shopLat, shopLng, radiusKm]);

  return null;
};

/**
 * Renders muted crimson circles for Admin-disabled Local Zones on the customer map
 * so customers can visually recognize blocked zones while panning.
 */
const DisabledLocalZoneCirclesOverlay: React.FC<{
  zones: StoreZoneMarker[];
  disabledLocalZoneIds: string[];
}> = ({ zones, disabledLocalZoneIds }) => {
  const map = useMap();
  const circlesRef = useRef<google.maps.Circle[]>([]);

  useEffect(() => {
    circlesRef.current.forEach((c) => c.setMap(null));
    circlesRef.current = [];

    if (!map || typeof google === 'undefined' || !google.maps?.Circle) return;
    if (!disabledLocalZoneIds || disabledLocalZoneIds.length === 0) return;

    const disabledSet = new Set(disabledLocalZoneIds);
    const created: google.maps.Circle[] = [];
    for (const z of zones) {
      if (!disabledSet.has(z.id)) continue;
      if (
        typeof z.lat !== 'number' ||
        typeof z.lng !== 'number' ||
        !Number.isFinite(z.lat) ||
        !Number.isFinite(z.lng)
      ) {
        continue;
      }
      const radiusM =
        (typeof z.zoneRadiusKm === 'number' && Number.isFinite(z.zoneRadiusKm) && z.zoneRadiusKm > 0
          ? z.zoneRadiusKm
          : 1.0) * 1000;
      const circle = new google.maps.Circle({
        map,
        center: { lat: z.lat, lng: z.lng },
        radius: radiusM,
        strokeColor: '#DC2626',
        strokeOpacity: 0.85,
        strokeWeight: 2,
        fillColor: '#EF4444',
        fillOpacity: 0.16,
        clickable: false,
      });
      created.push(circle);
    }
    circlesRef.current = created;

    return () => {
      created.forEach((c) => c.setMap(null));
      circlesRef.current = [];
    };
  }, [map, zones, disabledLocalZoneIds]);

  return null;
};

/**
 * Pans the map smoothly only when an explicit camera action occurs (search, GPS,
 * "Center on Store", map tap, or selecting a saved zone), never fighting manual user pan/zoom gestures.
 */
const CameraActionController: React.FC<{
  panRequest: MapFocusTarget | null;
}> = ({ panRequest }) => {
  const map = useMap();
  const lastSeqRef = useRef<number>(0);

  useEffect(() => {
    if (!map || !panRequest || panRequest.seq === lastSeqRef.current) return;
    lastSeqRef.current = panRequest.seq;
    map.panTo({ lat: panRequest.lat, lng: panRequest.lng });
    if (typeof panRequest.zoom === 'number') {
      map.setZoom(panRequest.zoom);
    }
  }, [map, panRequest?.seq, panRequest?.lat, panRequest?.lng, panRequest?.zoom]);

  return null;
};

/**
 * Keeps the locked inline mini-map preview centered whenever coordinates change
 * (via Confirm Location, quick GPS, or a saved address preset).
 */
const PreviewCameraSync: React.FC<{
  lat: number;
  lng: number;
  zoom: number;
}> = ({ lat, lng, zoom }) => {
  const map = useMap();

  useEffect(() => {
    if (!map) return;
    map.setCenter({ lat, lng });
    map.setZoom(zoom);
  }, [map, lat, lng, zoom]);

  return null;
};

/**
 * Tracks map panning and center settlement for the fixed center-pin picker mode.
 * Reads map.getCenter() locally with zero external API requests.
 */
const CustomerCenterTracker: React.FC<{
  pendingSourceRef: React.MutableRefObject<LocationSelectionSource>;
  onPanStateChange: (panning: boolean) => void;
  onCenterSettled: (lat: number, lng: number, source: LocationSelectionSource) => void;
}> = ({ pendingSourceRef, onPanStateChange, onCenterSettled }) => {
  const map = useMap();
  const onPanRef = useRef(onPanStateChange);
  const onSettledRef = useRef(onCenterSettled);
  onPanRef.current = onPanStateChange;
  onSettledRef.current = onCenterSettled;

  useEffect(() => {
    if (!map || typeof google === 'undefined' || !google.maps?.event) return;

    const dragStartListener = map.addListener('dragstart', () => {
      pendingSourceRef.current = 'marker_drag';
      onPanRef.current(true);
    });

    const idleListener = map.addListener('idle', () => {
      onPanRef.current(false);
      const center = map.getCenter();
      if (!center) return;
      onSettledRef.current(center.lat(), center.lng(), pendingSourceRef.current);
      pendingSourceRef.current = 'marker_drag';
    });

    return () => {
      google.maps.event.removeListener(dragStartListener);
      google.maps.event.removeListener(idleListener);
    };
  }, [map, pendingSourceRef]);

  return null;
};

/**
 * Imperatively mounts the modern Places API (New) PlaceAutocompleteElement web component via ref.
 * Uses NO overflow-hidden and elevated z-index so the autocomplete dropdown renders unclipped
 * above the map canvas. Fetches only minimal fields (location, displayName, formattedAddress).
 */
const PlacesAutocompleteControl: React.FC<{
  placeholder: string;
  t: (en: string, bn: string) => string;
  onPlaceChosen: (
    lat: number,
    lng: number,
    formattedAddress?: string,
    displayName?: string,
    addressComponents?: AddressComponentLike[]
  ) => void;
}> = ({ placeholder, t, onPlaceChosen }) => {
  const placesLib = useMapsLibrary('places');
  const containerRef = useRef<HTMLDivElement | null>(null);
  const autocompleteElRef = useRef<any>(null);
  const initialPlaceholderRef = useRef(placeholder);
  const callbackRef = useRef(onPlaceChosen);
  callbackRef.current = onPlaceChosen;
  const [loadTimedOut, setLoadTimedOut] = useState(false);

  useEffect(() => {
    if (placesLib) {
      setLoadTimedOut(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setLoadTimedOut(true);
    }, 8000);
    return () => window.clearTimeout(timer);
  }, [placesLib]);

  useEffect(() => {
    if (!placesLib || !containerRef.current) return;
    const container = containerRef.current;
    container.innerHTML = '';

    const PlacesCtor = (placesLib as any).PlaceAutocompleteElement;
    if (!PlacesCtor) return;

    let autocompleteEl: any;
    try {
      autocompleteEl = new PlacesCtor({
        includedRegionCodes: ['bd'],
      });
    } catch {
      autocompleteEl = new PlacesCtor();
    }

    autocompleteEl.setAttribute('placeholder', initialPlaceholderRef.current);
    autocompleteEl.style.width = '100%';
    autocompleteEl.style.display = 'block';
    autocompleteEl.style.colorScheme = 'light';
    autocompleteElRef.current = autocompleteEl;

    const handleSelect = async (event: any) => {
      try {
        const prediction = event?.placePrediction;
        if (!prediction || typeof prediction.toPlace !== 'function') return;
        const place = prediction.toPlace();
        await place.fetchFields({
          fields: ['location', 'displayName', 'formattedAddress', 'addressComponents'],
        });
        const loc = place.location;
        if (!loc) return;
        const lat = typeof loc.lat === 'function' ? loc.lat() : Number(loc.lat);
        const lng = typeof loc.lng === 'function' ? loc.lng() : Number(loc.lng);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
        const rawComponents = Array.isArray(place.addressComponents)
          ? (place.addressComponents as any[]).map((c) => ({
              longText: c?.longText || c?.long_name,
              shortText: c?.shortText || c?.short_name,
              types: Array.isArray(c?.types) ? c.types : [],
            }))
          : undefined;
        callbackRef.current(
          lat,
          lng,
          place.formattedAddress || undefined,
          place.displayName || undefined,
          rawComponents
        );
      } catch (err: any) {
        const msg = String(err?.message || err || '');
        if (
          msg.includes('RESOURCE_EXHAUSTED') ||
          msg.includes('OVER_QUERY_LIMIT') ||
          msg.includes('QuotaExceeded')
        ) {
          markMapsQuotaExceededInSession({ quotaReason: 'PLACES_QUOTA_EXCEEDED' });
        }
        console.warn('[StoreFreeZoneMap] PlaceAutocomplete select error:', err);
      }
    };

    autocompleteEl.addEventListener('gmp-select', handleSelect);
    container.appendChild(autocompleteEl);

    return () => {
      autocompleteEl.removeEventListener('gmp-select', handleSelect);
      if (autocompleteElRef.current === autocompleteEl) {
        autocompleteElRef.current = null;
      }
      if (container.contains(autocompleteEl)) {
        container.removeChild(autocompleteEl);
      }
    };
  }, [placesLib]);

  useEffect(() => {
    if (autocompleteElRef.current) {
      autocompleteElRef.current.setAttribute('placeholder', placeholder);
    }
  }, [placeholder]);

  return (
    <div className="relative z-30 flex-1 min-w-0">
      <div
        ref={containerRef}
        className="relative w-full min-h-[44px] rounded-xl border border-[#C5CBD4] bg-white shadow-2xs focus-within:border-[#2C3A52] focus-within:ring-2 focus-within:ring-[#2C3A52]/20 [&>gmp-place-autocomplete]:w-full [&>gmp-place-autocomplete]:rounded-xl"
      />
      {!placesLib && (
        <div className="absolute inset-0 flex items-center gap-2 px-3 bg-stone-50 text-xs text-stone-600 rounded-xl pointer-events-none">
          {loadTimedOut ? (
            <>
              <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              <span className="truncate">
                {t(
                  'Search unavailable — drag or tap map, or use GPS',
                  'সার্চ লোড হয়নি — ম্যাপ সরান, ট্যাপ করুন বা জিপিএস ব্যবহার করুন'
                )}
              </span>
            </>
          ) : (
            <>
              <Loader2 className="w-3.5 h-3.5 text-stone-400 animate-spin shrink-0" />
              <span className="truncate">{placeholder}</span>
            </>
          )}
        </div>
      )}
    </div>
  );
};

interface DraftLocationState {
  lat: number;
  lng: number;
  source: LocationSelectionSource;
  formattedAddress?: string;
  displayName?: string;
  addressComponents?: AddressComponentLike[];
}

const CustomerMobileMapPicker: React.FC<StoreFreeZoneMapProps> = ({
  shopLat,
  shopLng,
  shopName = 'Digital Dorji Workshop',
  radiusKm,
  selectedLat,
  selectedLng,
  selectedFormattedAddress,
  onSelectLocation,
  t = defaultTranslate,
  focusTarget,
  outOfZoneMessageEn,
  outOfZoneMessageBn,
  outOfZoneConfirmedLabelEn,
  outOfZoneConfirmedLabelBn,
  inZoneLabelEn,
  inZoneLabelBn,
  inZoneFeeLabelEn,
  inZoneFeeLabelBn,
  locationTitleEn,
  locationTitleBn,
  pinTooltipEn,
  pinTooltipBn,
  confirmButtonLabelEn,
  confirmButtonLabelBn,
  zones = [],
  blockOutOfZoneConfirm = false,
  restrictToBangladesh = true,
  required = false,
  hasError = false,
  areaAvailabilitySettings,
}) => {
  const { shopSettings } = useTailor();
  const effectiveAreaSettings: AreaAvailabilitySettings = areaAvailabilitySettings ?? shopSettings;
  const effectiveAreaCfg = resolveEffectiveAreaAvailabilityConfig(effectiveAreaSettings);

  const safeShopLat = Number.isFinite(shopLat) ? shopLat : DEFAULT_SHOP_LAT;
  const safeShopLng = Number.isFinite(shopLng) ? shopLng : DEFAULT_SHOP_LNG;
  const safeRadiusKm =
    Number.isFinite(radiusKm) && radiusKm > 0 ? radiusKm : DEFAULT_SERVICE_RADIUS_KM;

  const routesLib = useMapsLibrary('routes');
  const geometryLib = useMapsLibrary('geometry');

  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const [isLocatingGps, setIsLocatingGps] = useState(false);
  const [isResolvingLocation, setIsResolvingLocation] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [confirmedPlaceLabel, setConfirmedPlaceLabel] = useState<string>(selectedFormattedAddress || '');
  const [isPanning, setIsPanning] = useState(false);
  const [panRequest, setPanRequest] = useState<MapFocusTarget | null>(null);

  const defaultOverviewZoom =
    safeRadiusKm <= 2 ? 14 : safeRadiusKm <= 5 ? 13 : safeRadiusKm <= 10 ? 12 : 11;

  const [draftLocation, setDraftLocation] = useState<DraftLocationState>(() => ({
    lat: typeof selectedLat === 'number' && Number.isFinite(selectedLat) ? selectedLat : safeShopLat,
    lng: typeof selectedLng === 'number' && Number.isFinite(selectedLng) ? selectedLng : safeShopLng,
    source: 'map_click',
  }));

  const [reachabilityFeedback, setReachabilityFeedback] =
    useState<PinReachabilityAssessment | null>(null);
  const [confirmedPinQuality, setConfirmedPinQuality] = useState<PinQuality>('verified');
  const [quotaFallbackActive, setQuotaFallbackActive] = useState<boolean>(() =>
    isMapsQuotaExceededInSession()
  );
  const [quotaResetsAtBst, setQuotaResetsAtBst] = useState<string>('12:00 AM BST');

  const pendingSourceRef = useRef<LocationSelectionSource>('marker_drag');
  const onSelectRef = useRef(onSelectLocation);
  onSelectRef.current = onSelectLocation;
  const lastEmittedCoordsRef = useRef<{ lat: number; lng: number } | null>(null);
  const routeRequestSeqRef = useRef<number>(0);
  const lastExternalFocusSeqRef = useRef<number>(0);
  const pickerSessionRef = useRef<number>(0);
  const confirmAbortRef = useRef<AbortController | null>(null);
  const lastVerifiedDraftRef = useRef<{
    key: string;
    reverseGeo: ReverseGeocodeResult | null;
    routeCheck: Awaited<ReturnType<typeof checkPinDrivingReachability>> | null;
  } | null>(null);

  const refreshQuotaStatus = useCallback(() => {
    mapsApi
      .getQuotaStatus()
      .then((status) => {
        if (!status) return;
        if (status.resetsAtBst) {
          setQuotaResetsAtBst(status.resetsAtBst);
        }
        if (status.fallbackActive) {
          setQuotaFallbackActive(true);
          markMapsQuotaExceededInSession({
            quotaReason: status.globalLimitReached ? 'GLOBAL_DAILY_LIMIT' : 'USER_DAILY_LIMIT',
            resetsAtBst: status.resetsAtBst,
          });
        } else {
          setQuotaFallbackActive(isMapsQuotaExceededInSession());
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    refreshQuotaStatus();
    const handleQuotaExceeded = (evt: Event) => {
      const detail = (evt as CustomEvent<{ resetsAtBst?: string }>)?.detail;
      if (detail?.resetsAtBst) {
        setQuotaResetsAtBst(detail.resetsAtBst);
      }
      setQuotaFallbackActive(true);
    };
    window.addEventListener('gmp-quota-exceeded', handleQuotaExceeded);
    return () => {
      window.removeEventListener('gmp-quota-exceeded', handleQuotaExceeded);
      pickerSessionRef.current += 1;
      confirmAbortRef.current?.abort();
      confirmAbortRef.current = null;
    };
  }, [refreshQuotaStatus]);

  // Two-way sync: when customer changes Division/District/Thana dropdown manually, re-center map
  useEffect(() => {
    if (!focusTarget || focusTarget.seq === lastExternalFocusSeqRef.current) return;
    lastExternalFocusSeqRef.current = focusTarget.seq;
    setDraftLocation({
      lat: focusTarget.lat,
      lng: focusTarget.lng,
      source: 'map_click',
    });
    if (isPickerOpen) {
      setPanRequest((prev) => ({
        lat: focusTarget.lat,
        lng: focusTarget.lng,
        zoom: focusTarget.zoom ?? 12,
        seq: (prev?.seq || 0) + 1,
      }));
    }
  }, [focusTarget?.seq, focusTarget?.lat, focusTarget?.lng, focusTarget?.zoom, isPickerOpen]);

  useEffect(() => {
    if (typeof selectedFormattedAddress === 'string') {
      setConfirmedPlaceLabel(selectedFormattedAddress);
    }
  }, [selectedFormattedAddress]);

  useEffect(() => {
    if (typeof selectedLat !== 'number' || typeof selectedLng !== 'number') {
      setConfirmedPlaceLabel('');
      return;
    }
    if (lastEmittedCoordsRef.current) {
      const matchesLast =
        Math.abs(lastEmittedCoordsRef.current.lat - selectedLat) < 1e-5 &&
        Math.abs(lastEmittedCoordsRef.current.lng - selectedLng) < 1e-5;
      if (!matchesLast) {
        setConfirmedPlaceLabel(selectedFormattedAddress || '');
      }
    }
  }, [selectedLat, selectedLng, selectedFormattedAddress]);

  const computeAndAttachRoute = useCallback(
    (baseSelection: StoreFreeZoneSelection) => {
      if (quotaFallbackActive || isMapsQuotaExceededInSession()) return;
      if (baseSelection.source === 'place_autocomplete') return;
      const distVal =
        baseSelection.resolvedBangladeshLocation?.districtId ||
        baseSelection.resolvedBangladeshLocation?.districtNameEn;
      if (distVal && !isChattogramDistrictValue(distVal)) return;

      const seq = ++routeRequestSeqRef.current;
      computeDrivingRouteOnce(
        { lat: safeShopLat, lng: safeShopLng },
        { lat: baseSelection.lat, lng: baseSelection.lng },
        routesLib,
        geometryLib
      )
        .then((res) => {
          if (routeRequestSeqRef.current !== seq) return;
          if (!res?.summary) return;
          onSelectRef.current({
            ...baseSelection,
            routeSummary: res.summary,
          });
        })
        .catch(() => {});
    },
    [safeShopLat, safeShopLng, routesLib, geometryLib, quotaFallbackActive]
  );

  const evaluation = evaluateAdminServiceArea(
    selectedLat,
    selectedLng,
    safeShopLat,
    safeShopLng,
    safeRadiusKm,
    zones
  );

  const configuredFreeZones = zones as FreePickupZone[];

  const draftEvaluation = evaluateAdminServiceArea(
    draftLocation.lat,
    draftLocation.lng,
    safeShopLat,
    safeShopLng,
    safeRadiusKm,
    zones
  );

  const draftResolvedBD = resolveBangladeshLocationFromPin({
    lat: draftLocation.lat,
    lng: draftLocation.lng,
    addressComponents: draftLocation.addressComponents,
    formattedAddress: draftLocation.formattedAddress,
    displayName: draftLocation.displayName,
    shopLat: safeShopLat,
    shopLng: safeShopLng,
    radiusKm: safeRadiusKm,
    configuredZones: configuredFreeZones,
  });

  const isDraftOutsideBangladesh = restrictToBangladesh && !draftResolvedBD.isInsideBangladesh;
  const draftOfflineExclusion =
    restrictToBangladesh && !isDraftOutsideBangladesh
      ? checkOfflinePinExclusion(draftLocation.lat, draftLocation.lng)
      : null;
  const draftAreaAvailability = evaluateAreaServiceability(
    {
      district: draftResolvedBD.districtId || draftResolvedBD.districtNameEn,
      thana: draftResolvedBD.thanaId || draftResolvedBD.thanaNameEn,
      area: draftResolvedBD.areaName,
      localZoneId: draftResolvedBD.matchedAdminZoneId,
      lat: draftLocation.lat,
      lng: draftLocation.lng,
    },
    {
      ...effectiveAreaSettings,
      freePickupZones: configuredFreeZones.length > 0 ? configuredFreeZones : effectiveAreaSettings?.freePickupZones,
    }
  );
  const isDraftAreaDisabled =
    !isDraftOutsideBangladesh && !draftOfflineExclusion && !draftAreaAvailability.allowed;
  const isConfirmBlocked =
    isDraftOutsideBangladesh ||
    Boolean(draftOfflineExclusion) ||
    isDraftAreaDisabled ||
    (blockOutOfZoneConfirm && !draftEvaluation.isInsideFreeZone);

  const closePickerModal = useCallback(() => {
    pickerSessionRef.current += 1;
    confirmAbortRef.current?.abort();
    confirmAbortRef.current = null;
    setIsResolvingLocation(false);
    setIsPanning(false);
    setGpsError(null);
    setReachabilityFeedback(null);
    setIsPickerOpen(false);
  }, []);

  const openPickerModal = () => {
    pickerSessionRef.current += 1;
    confirmAbortRef.current?.abort();
    confirmAbortRef.current = null;
    setIsResolvingLocation(false);
    setGpsError(null);
    setReachabilityFeedback(null);
    const hasExisting =
      evaluation.hasCoordinates &&
      typeof selectedLat === 'number' &&
      typeof selectedLng === 'number';

    const startLat = hasExisting
      ? selectedLat
      : focusTarget && Number.isFinite(focusTarget.lat)
      ? focusTarget.lat
      : safeShopLat;
    const startLng = hasExisting
      ? selectedLng
      : focusTarget && Number.isFinite(focusTarget.lng)
      ? focusTarget.lng
      : safeShopLng;

    setDraftLocation({
      lat: startLat,
      lng: startLng,
      source: 'map_click',
      formattedAddress: hasExisting ? confirmedPlaceLabel || undefined : undefined,
    });
    pendingSourceRef.current = 'marker_drag';
    setIsPanning(false);
    setIsPickerOpen(true);
    refreshQuotaStatus();
  };

  const handleConfirmOfflineFallbackAddress = () => {
    const targetLat =
      focusTarget && Number.isFinite(focusTarget.lat)
        ? Number(focusTarget.lat.toFixed(6))
        : Number(safeShopLat.toFixed(6));
    const targetLng =
      focusTarget && Number.isFinite(focusTarget.lng)
        ? Number(focusTarget.lng.toFixed(6))
        : Number(safeShopLng.toFixed(6));
    const evalNow = evaluateAdminServiceArea(
      targetLat,
      targetLng,
      safeShopLat,
      safeShopLng,
      safeRadiusKm,
      zones
    );
    const resolvedBD = resolveBangladeshLocationFromPin({
      lat: targetLat,
      lng: targetLng,
      shopLat: safeShopLat,
      shopLng: safeShopLng,
      radiusKm: safeRadiusKm,
      configuredZones: configuredFreeZones,
    });
    const fallbackLabel =
      [resolvedBD.areaName, resolvedBD.thanaNameEn, resolvedBD.districtNameEn]
        .filter(Boolean)
        .join(', ') || t('District / Thana fallback address', 'জেলা / থানা ঠিকানা (ফ্রি মোড)');

    setConfirmedPlaceLabel(fallbackLabel);
    setConfirmedPinQuality('needs_review');
    lastEmittedCoordsRef.current = { lat: targetLat, lng: targetLng };
    onSelectRef.current({
      lat: targetLat,
      lng: targetLng,
      distanceKm: evalNow.distanceKm ?? 0,
      isInsideFreeZone: evalNow.isInsideFreeZone,
      isInsideBangladesh: resolvedBD.isInsideBangladesh,
      source: 'map_click',
      formattedAddress: fallbackLabel,
      displayName: resolvedBD.areaName || undefined,
      resolvedBangladeshLocation: resolvedBD,
      pinQuality: 'needs_review',
      pinWarningNote:
        'Daily map limit fallback — confirm exact delivery spot by phone before dispatch.',
      isFallbackMode: true,
    });
    if (isPickerOpen) {
      closePickerModal();
    }
  };

  const handleUseMyGps = (commitImmediately: boolean) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsError(
        t(
          'GPS location is not supported in this browser. Tap "Pin Location on Map" to choose your spot.',
          'এই ব্রাউজারে জিপিএস সাপোর্ট করে না। "ম্যাপে পিন করুন" চেপে আপনার অবস্থান বেছে নিন।'
        )
      );
      return;
    }

    setGpsError(null);
    setIsLocatingGps(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const cleanLat = Number(pos.coords.latitude.toFixed(6));
        const cleanLng = Number(pos.coords.longitude.toFixed(6));

        if (commitImmediately) {
          const reverseGeo = await fetchReverseGeocodeOnce(cleanLat, cleanLng);
          setIsLocatingGps(false);
          const resolvedBD = resolveBangladeshLocationFromPin({
            lat: cleanLat,
            lng: cleanLng,
            reverseGeocodeData: reverseGeo,
            addressComponents: reverseGeo?.addressComponents,
            formattedAddress: reverseGeo?.formattedAddress,
            shopLat: safeShopLat,
            shopLng: safeShopLng,
            radiusKm: safeRadiusKm,
            configuredZones: configuredFreeZones,
          });

          if (restrictToBangladesh && !resolvedBD.isInsideBangladesh) {
            setGpsError(
              t(
                'Delivery is only available within Bangladesh. Your GPS location appears to be outside Bangladesh — please pin an address inside Bangladesh.',
                'ডেলিভারি শুধুমাত্র বাংলাদেশের ভেতরে প্রযোজ্য। আপনার জিপিএস অবস্থান বাংলাদেশের বাইরে দেখাচ্ছে — অনুগ্রহ করে বাংলাদেশের ভেতরের একটি ঠিকানা পিন করুন।'
              )
            );
            return;
          }

          const gpsAreaCheck = evaluateAreaServiceability(
            {
              district: resolvedBD.districtId || resolvedBD.districtNameEn,
              thana: resolvedBD.thanaId || resolvedBD.thanaNameEn,
              area: resolvedBD.areaName,
              localZoneId: resolvedBD.matchedAdminZoneId,
              lat: cleanLat,
              lng: cleanLng,
            },
            {
              ...effectiveAreaSettings,
              freePickupZones:
                configuredFreeZones.length > 0
                  ? configuredFreeZones
                  : effectiveAreaSettings?.freePickupZones,
            }
          );
          if (!gpsAreaCheck.allowed) {
            setGpsError(t(gpsAreaCheck.messageEn, gpsAreaCheck.messageBn));
            return;
          }

          const gpsReachability = combinePinReachability({
            lat: cleanLat,
            lng: cleanLng,
            reverseGeocode: reverseGeo,
          });
          if (gpsReachability.status === 'blocked') {
            setGpsError(t(gpsReachability.messageEn, gpsReachability.messageBn));
            return;
          }

          const evalNow = evaluateAdminServiceArea(
            cleanLat,
            cleanLng,
            safeShopLat,
            safeShopLng,
            safeRadiusKm,
            zones
          );
          const derivedLabel =
            resolvedBD.formattedAddress ||
            [resolvedBD.thanaNameEn, resolvedBD.districtNameEn].filter(Boolean).join(', ');
          setConfirmedPlaceLabel(derivedLabel);
          setConfirmedPinQuality(gpsReachability.pinQuality);
          lastEmittedCoordsRef.current = { lat: cleanLat, lng: cleanLng };
          const selection: StoreFreeZoneSelection = {
            lat: cleanLat,
            lng: cleanLng,
            distanceKm: evalNow.distanceKm ?? 0,
            isInsideFreeZone: evalNow.isInsideFreeZone,
            isInsideBangladesh: resolvedBD.isInsideBangladesh,
            source: 'gps',
            formattedAddress: derivedLabel || undefined,
            displayName: resolvedBD.areaName || undefined,
            resolvedBangladeshLocation: resolvedBD,
            pinQuality: gpsReachability.pinQuality,
            pinWarningNote:
              gpsReachability.status === 'soft_warning' ? gpsReachability.messageEn : undefined,
          };
          onSelectRef.current(selection);
          if (
            !quotaFallbackActive &&
            !isMapsQuotaExceededInSession() &&
            isChattogramDistrictValue(resolvedBD.districtId || resolvedBD.districtNameEn)
          ) {
            computeAndAttachRoute(selection);
          }
          return;
        }

        setIsLocatingGps(false);
        setReachabilityFeedback(null);
        pendingSourceRef.current = 'gps';
        setDraftLocation({
          lat: cleanLat,
          lng: cleanLng,
          source: 'gps',
        });
        setPanRequest((prev) => ({
          lat: cleanLat,
          lng: cleanLng,
          zoom: 16,
          seq: (prev?.seq || 0) + 1,
        }));
      },
      (err) => {
        setIsLocatingGps(false);
        if (err.code === err.PERMISSION_DENIED) {
          setGpsError(
            t(
              'Location permission was denied. Tap "Pin Location on Map" to search or place your pin.',
              'লোকেশন পারমিশন দেওয়া হয়নি। ঠিকানা খুঁজতে বা পিন করতে "ম্যাপে পিন করুন" চাপুন।'
            )
          );
        } else {
          setGpsError(
            t(
              'Could not read your GPS position. Tap "Pin Location on Map" to mark your spot.',
              'জিপিএস লোকেশন পাওয়া যায়নি। "ম্যাপে পিন করুন" দিয়ে আপনার অবস্থান চিহ্নিত করুন।'
            )
          );
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 }
    );
  };

  const handlePlaceChosen = useCallback(
    (
      lat: number,
      lng: number,
      formattedAddress?: string,
      displayName?: string,
      addressComponents?: AddressComponentLike[]
    ) => {
      setGpsError(null);
      setReachabilityFeedback(null);
      const cleanLat = Number(lat.toFixed(6));
      const cleanLng = Number(lng.toFixed(6));
      pendingSourceRef.current = 'place_autocomplete';
      setDraftLocation({
        lat: cleanLat,
        lng: cleanLng,
        source: 'place_autocomplete',
        formattedAddress,
        displayName,
        addressComponents,
      });
      setPanRequest((prev) => ({
        lat: cleanLat,
        lng: cleanLng,
        zoom: 16,
        seq: (prev?.seq || 0) + 1,
      }));
    },
    []
  );

  const handleMapTap = useCallback((event: MapMouseEvent) => {
    const latLng = event.detail.latLng;
    if (!latLng) return;
    setGpsError(null);
    setReachabilityFeedback(null);
    const cleanLat = Number(latLng.lat.toFixed(6));
    const cleanLng = Number(latLng.lng.toFixed(6));
    pendingSourceRef.current = 'map_click';
    setDraftLocation({
      lat: cleanLat,
      lng: cleanLng,
      source: 'map_click',
    });
    setPanRequest((prev) => ({
      lat: cleanLat,
      lng: cleanLng,
      seq: (prev?.seq || 0) + 1,
    }));
  }, []);

  const handleCenterSettled = useCallback(
    (lat: number, lng: number, source: LocationSelectionSource) => {
      const cleanLat = Number(lat.toFixed(6));
      const cleanLng = Number(lng.toFixed(6));
      setReachabilityFeedback(null);
      setDraftLocation((prev) => {
        if (source === 'place_autocomplete') {
          return {
            ...prev,
            lat: cleanLat,
            lng: cleanLng,
            source: 'place_autocomplete',
          };
        }
        return {
          lat: cleanLat,
          lng: cleanLng,
          source,
        };
      });
    },
    []
  );

  const handleSnapToNearestRoad = (point: { lat: number; lng: number }) => {
    const cleanLat = Number(point.lat.toFixed(6));
    const cleanLng = Number(point.lng.toFixed(6));
    setGpsError(null);
    setReachabilityFeedback(null);
    pendingSourceRef.current = 'map_click';
    setDraftLocation({
      lat: cleanLat,
      lng: cleanLng,
      source: 'map_click',
    });
    setPanRequest((prev) => ({
      lat: cleanLat,
      lng: cleanLng,
      zoom: 17,
      seq: (prev?.seq || 0) + 1,
    }));
  };

  const handleCenterOnStore = () => {
    pendingSourceRef.current = 'map_click';
    setGpsError(null);
    setReachabilityFeedback(null);
    setDraftLocation({
      lat: safeShopLat,
      lng: safeShopLng,
      source: 'map_click',
    });
    setPanRequest((prev) => ({
      lat: safeShopLat,
      lng: safeShopLng,
      zoom: defaultOverviewZoom,
      seq: (prev?.seq || 0) + 1,
    }));
  };

  const handleConfirmLocation = async (allowSoftWarningOverride = false) => {
    if (isResolvingLocation) return;
    const cleanLat = Number(draftLocation.lat.toFixed(6));
    const cleanLng = Number(draftLocation.lng.toFixed(6));
    const evalNow = evaluateAdminServiceArea(
      cleanLat,
      cleanLng,
      safeShopLat,
      safeShopLng,
      safeRadiusKm,
      zones
    );

    if (isDraftOutsideBangladesh) {
      setGpsError(
        t(
          'Delivery is only available within Bangladesh. Please move the pin inside Bangladesh.',
          'ডেলিভারি শুধুমাত্র বাংলাদেশের ভেতরে প্রযোজ্য। অনুগ্রহ করে পিনটি বাংলাদেশের ভেতরে সরান।'
        )
      );
      return;
    }

    if (draftOfflineExclusion) {
      setReachabilityFeedback(draftOfflineExclusion);
      return;
    }

    if (isDraftAreaDisabled) {
      setGpsError(t(draftAreaAvailability.messageEn, draftAreaAvailability.messageBn));
      return;
    }

    if (blockOutOfZoneConfirm && !evalNow.isInsideFreeZone) {
      return;
    }

    const sessionId = pickerSessionRef.current;
    confirmAbortRef.current?.abort();
    const controller = new AbortController();
    confirmAbortRef.current = controller;

    const draftCacheKey = `${cleanLat.toFixed(5)},${cleanLng.toFixed(5)}`;
    const quotaRestricted = quotaFallbackActive || isMapsQuotaExceededInSession();

    setIsResolvingLocation(true);
    let reverseGeo: ReverseGeocodeResult | null = null;
    let routeCheck: Awaited<ReturnType<typeof checkPinDrivingReachability>> | null = null;
    try {
      if (allowSoftWarningOverride && lastVerifiedDraftRef.current?.key === draftCacheKey) {
        reverseGeo = lastVerifiedDraftRef.current.reverseGeo;
        routeCheck = lastVerifiedDraftRef.current.routeCheck;
      } else {
        const shouldReverseGeocode =
          !quotaRestricted &&
          (!draftLocation.addressComponents || draftLocation.addressComponents.length === 0);

        if (shouldReverseGeocode) {
          reverseGeo = await fetchReverseGeocodeOnce(cleanLat, cleanLng, controller.signal);
        }

        const stillAllowedAfterGeo = !quotaFallbackActive && !isMapsQuotaExceededInSession();
        const preliminaryDistrict =
          reverseGeo?.district || draftResolvedBD.districtId || draftResolvedBD.districtNameEn;
        const isPreliminaryChattogram = isChattogramDistrictValue(preliminaryDistrict);

        const shouldCheckRoad =
          stillAllowedAfterGeo &&
          draftLocation.source !== 'place_autocomplete' &&
          !isHighPrecisionStreetGeocode(reverseGeo) &&
          (isPreliminaryChattogram || Boolean(reverseGeo?.zeroResults));

        if (shouldCheckRoad && !controller.signal.aborted) {
          routeCheck = await Promise.race([
            checkPinDrivingReachability(
              { lat: safeShopLat, lng: safeShopLng },
              { lat: cleanLat, lng: cleanLng },
              routesLib,
              geometryLib
            ),
            new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 2600)),
          ]);
        }

        lastVerifiedDraftRef.current = {
          key: draftCacheKey,
          reverseGeo,
          routeCheck,
        };
      }
    } finally {
      if (confirmAbortRef.current === controller) {
        confirmAbortRef.current = null;
      }
      if (pickerSessionRef.current === sessionId) {
        setIsResolvingLocation(false);
      }
    }

    // Abort if the customer backed out or closed the map while verification was in flight
    if (pickerSessionRef.current !== sessionId || controller.signal.aborted) {
      return;
    }

    const resolvedBD = resolveBangladeshLocationFromPin({
      lat: cleanLat,
      lng: cleanLng,
      addressComponents: draftLocation.addressComponents || reverseGeo?.addressComponents,
      formattedAddress: draftLocation.formattedAddress || reverseGeo?.formattedAddress,
      displayName: draftLocation.displayName,
      reverseGeocodeData: reverseGeo,
      shopLat: safeShopLat,
      shopLng: safeShopLng,
      radiusKm: safeRadiusKm,
      configuredZones: configuredFreeZones,
    });

    if (restrictToBangladesh && !resolvedBD.isInsideBangladesh) {
      setGpsError(
        t(
          'Delivery is only available within Bangladesh. Please move the pin inside Bangladesh.',
          'ডেলিভারি শুধুমাত্র বাংলাদেশের ভেতরে প্রযোজ্য। অনুগ্রহ করে পিনটি বাংলাদেশের ভেতরে সরান।'
        )
      );
      return;
    }

    const finalAreaCheck = evaluateAreaServiceability(
      {
        district: resolvedBD.districtId || resolvedBD.districtNameEn,
        thana: resolvedBD.thanaId || resolvedBD.thanaNameEn,
        area: resolvedBD.areaName,
        localZoneId: resolvedBD.matchedAdminZoneId,
        lat: cleanLat,
        lng: cleanLng,
      },
      {
        ...effectiveAreaSettings,
        freePickupZones:
          configuredFreeZones.length > 0
            ? configuredFreeZones
            : effectiveAreaSettings?.freePickupZones,
      }
    );
    if (!finalAreaCheck.allowed) {
      setGpsError(t(finalAreaCheck.messageEn, finalAreaCheck.messageBn));
      return;
    }

    const reachability = combinePinReachability({
      lat: cleanLat,
      lng: cleanLng,
      reverseGeocode: reverseGeo,
      routeCheck,
    });

    if (reachability.status === 'blocked') {
      setReachabilityFeedback(reachability);
      return;
    }

    if (reachability.status === 'soft_warning' && !allowSoftWarningOverride) {
      setReachabilityFeedback(reachability);
      return;
    }

    const nextLabel =
      draftLocation.formattedAddress ||
      reverseGeo?.formattedAddress ||
      draftLocation.displayName ||
      evalNow.matchedCustomZone?.nameEn ||
      [resolvedBD.thanaNameEn, resolvedBD.districtNameEn].filter(Boolean).join(', ');

    setConfirmedPlaceLabel(nextLabel);
    setConfirmedPinQuality(reachability.pinQuality);
    setReachabilityFeedback(null);
    lastEmittedCoordsRef.current = { lat: cleanLat, lng: cleanLng };

    const selection: StoreFreeZoneSelection = {
      lat: cleanLat,
      lng: cleanLng,
      distanceKm: evalNow.distanceKm ?? 0,
      isInsideFreeZone: evalNow.isInsideFreeZone,
      isInsideBangladesh: resolvedBD.isInsideBangladesh,
      source: draftLocation.source,
      formattedAddress: nextLabel || undefined,
      displayName:
        draftLocation.displayName ||
        evalNow.matchedCustomZone?.nameEn ||
        resolvedBD.areaName ||
        undefined,
      resolvedBangladeshLocation: resolvedBD,
      routeSummary: routeCheck?.routeResult?.summary,
      pinQuality: reachability.pinQuality,
      pinWarningNote:
        reachability.status === 'soft_warning' ? reachability.messageEn : undefined,
      isFallbackMode: quotaRestricted || isMapsQuotaExceededInSession(),
    };
    onSelectRef.current(selection);
    if (
      !routeCheck?.routeResult?.summary &&
      !quotaRestricted &&
      !isMapsQuotaExceededInSession() &&
      selection.source !== 'place_autocomplete' &&
      isChattogramDistrictValue(resolvedBD.districtId || resolvedBD.districtNameEn)
    ) {
      computeAndAttachRoute(selection);
    }
    closePickerModal();
  };

  const previewCenter =
    evaluation.hasCoordinates &&
    typeof selectedLat === 'number' &&
    typeof selectedLng === 'number'
      ? { lat: selectedLat, lng: selectedLng }
      : focusTarget && Number.isFinite(focusTarget.lat) && Number.isFinite(focusTarget.lng)
      ? { lat: focusTarget.lat, lng: focusTarget.lng }
      : { lat: safeShopLat, lng: safeShopLng };

  const previewZoom = evaluation.hasCoordinates
    ? 15
    : focusTarget && typeof focusTarget.zoom === 'number'
    ? focusTarget.zoom
    : defaultOverviewZoom;

  const modalInitialCenter = previewCenter;
  const modalInitialZoom = evaluation.hasCoordinates
    ? 16
    : focusTarget && typeof focusTarget.zoom === 'number'
    ? focusTarget.zoom
    : defaultOverviewZoom;

  const centerTooltipText = isPanning
    ? t('Release to set pin', 'পিন বসাতে ছেড়ে দিন')
    : isDraftOutsideBangladesh
    ? t('Outside Bangladesh — move inside Bangladesh', 'বাংলাদেশের বাইরে — বাংলাদেশের ভেতরে পিন সরান')
    : draftOfflineExclusion
    ? t(
        `Undeliverable (${draftOfflineExclusion.zoneNameEn}) — move pin to road`,
        `ডেলিভারি সম্ভব নয় (${draftOfflineExclusion.zoneNameBn}) — রাস্তায় পিন সরান`
      )
    : t(
        pinTooltipEn || 'Your order will be delivered here',
        pinTooltipBn || 'আপনার অর্ডারটি এখানে ডেলিভারি হবে'
      );

  return (
    <div className="space-y-2">
      {/* Clean Always-Visible Inline Mini-Map Preview + Single-Line Status & Actions */}
      <div
        className={`rounded-xl border p-2 space-y-2 transition-colors ${
          hasError && !evaluation.hasCoordinates
            ? 'border-red-400 bg-red-50/40 ring-1 ring-red-200'
            : 'border-[#DCE0E6] bg-[#FCFBF8]'
        }`}
      >
        {/* Non-Scroll-Blocking Mini-Map Snapshot */}
        <div
          role="button"
          tabIndex={0}
          onClick={openPickerModal}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              openPickerModal();
            }
          }}
          aria-label={t(
            evaluation.hasCoordinates
              ? 'Open full-screen map to change your location pin'
              : 'Open full-screen map to pin your location',
            evaluation.hasCoordinates
              ? 'অবস্থান পরিবর্তন করতে ফুল-স্ক্রিন ম্যাপ খুলুন'
              : 'অবস্থান পিন করতে ফুল-স্ক্রিন ম্যাপ খুলুন'
          )}
          className="group relative w-full h-[128px] sm:h-[144px] rounded-lg overflow-hidden border border-[#DCE0E6] bg-stone-100 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2C3A52]"
        >
          <GoogleMap
            mapId="DEMO_MAP_ID"
            internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
            defaultCenter={previewCenter}
            defaultZoom={previewZoom}
            gestureHandling="none"
            disableDefaultUI={true}
            clickableIcons={false}
            className="w-full h-full pointer-events-none"
          >
            <PreviewCameraSync
              lat={previewCenter.lat}
              lng={previewCenter.lng}
              zoom={previewZoom}
            />
            <FreeZoneCircleOverlay
              shopLat={safeShopLat}
              shopLng={safeShopLng}
              radiusKm={safeRadiusKm}
            />
            <AdvancedMarker
              position={{ lat: safeShopLat, lng: safeShopLng }}
              title={shopName}
              zIndex={10}
            >
              <div className="flex flex-col items-center pointer-events-none select-none">
                <div className="px-2 py-0.5 rounded-md bg-[#2C3A52] text-[#FCFBF8] text-xs font-bold shadow-sm border border-white/85 flex items-center gap-1 whitespace-nowrap">
                  <Store className="w-2.5 h-2.5 text-amber-300 shrink-0" />
                  <span>{t('Store', 'স্টোর')}</span>
                </div>
                <div className="w-2 h-2 rounded-full bg-[#2C3A52] border-[1.5px] border-white -mt-0.5" />
              </div>
            </AdvancedMarker>
          </GoogleMap>

          {/* Transparent Tap Overlay so vertical form scrolling is never hijacked */}
          <div className="absolute inset-0 z-10 bg-transparent group-hover:bg-[#1E2530]/5 transition-colors" />

          {/* Centered Teardrop Pin & Anchor Dot */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center"
          >
            <div className="relative flex items-center justify-center">
              <span className="w-2.5 h-2.5 rounded-full bg-[#1E2530] border-[1.5px] border-white shadow-xs" />
              <div className="absolute bottom-1/2 left-1/2 -translate-x-1/2 mb-1.5 flex flex-col items-center">
                <div
                  className={`w-7 h-7 rounded-full rounded-bl-none -rotate-45 border-2 border-white shadow-md flex items-center justify-center ${
                    !evaluation.hasCoordinates
                      ? 'bg-[#EA580C]'
                      : evaluation.isInsideFreeZone
                      ? 'bg-[#059669]'
                      : blockOutOfZoneConfirm
                      ? 'bg-[#DC2626]'
                      : 'bg-[#2C3A52]'
                  }`}
                >
                  <span className="w-2 h-2 rounded-full bg-white rotate-45" />
                </div>
              </div>
            </div>
          </div>

          <div className="pointer-events-none absolute top-2 right-2 z-20 px-2 py-0.5 rounded-md bg-[#FCFBF8]/95 border border-[#DCE0E6] shadow-2xs text-xs font-semibold text-[#1E2530]">
            {evaluation.hasCoordinates
              ? t('Tap to adjust', 'সরাতে ট্যাপ করুন')
              : t('Tap to pin', 'পিন করতে ট্যাপ করুন')}
          </div>
        </div>

        {/* Single Compact Status Line & Pin Action Row */}
        <div
          className={`rounded-lg border px-2.5 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 transition-colors ${
            !evaluation.hasCoordinates
              ? hasError
                ? 'bg-red-50/70 border-red-300 text-red-900'
                : 'bg-white border-[#DCE0E6] text-[#1E2530]'
              : evaluation.isInsideFreeZone
              ? 'bg-emerald-50/75 border-emerald-200 text-emerald-950'
              : blockOutOfZoneConfirm
              ? 'bg-red-50/80 border-red-200 text-red-950'
              : 'bg-[#F6F4EF] border-[#C5CBD4] text-[#1E2530]'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0 flex-1">
            {!evaluation.hasCoordinates ? (
              <p className={`text-xs font-semibold truncate ${hasError ? 'text-red-800' : 'text-[#1E2530]'}`}>
                {hasError
                  ? t('Please pin your location on the map', 'অনুগ্রহ করে ম্যাপে অবস্থান পিন করুন')
                  : required
                  ? t(
                      locationTitleEn || 'Pin delivery location · Required',
                      locationTitleBn || 'ডেলিভারি অবস্থান পিন করুন · আবশ্যক'
                    )
                  : t(locationTitleEn || 'Pin location on map', locationTitleBn || 'ম্যাপে অবস্থান পিন করুন')}
              </p>
            ) : evaluation.isInsideFreeZone ? (
              <>
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                <p className="text-xs font-semibold text-emerald-950 truncate tabular-nums">
                  {confirmedPlaceLabel ? `${confirmedPlaceLabel} · ` : ''}
                  {t(inZoneLabelEn || 'Local Zone', inZoneLabelBn || 'লোকাল জোন')} ·{' '}
                  <span className="font-mono font-bold text-emerald-800">
                    {t(inZoneFeeLabelEn || 'FREE', inZoneFeeLabelBn || 'ফ্রি')}
                  </span>
                </p>
              </>
            ) : !blockOutOfZoneConfirm ? (
              <>
                <CheckCircle2 className="w-4 h-4 text-[#2C3A52] shrink-0" />
                <p className="text-xs font-semibold text-[#1E2530] truncate tabular-nums">
                  {outOfZoneConfirmedLabelEn || outOfZoneConfirmedLabelBn
                    ? t(
                        outOfZoneConfirmedLabelEn || '',
                        outOfZoneConfirmedLabelBn || outOfZoneConfirmedLabelEn || ''
                      )
                    : confirmedPlaceLabel || t('Location pinned', 'অবস্থান পিন হয়েছে')}
                </p>
              </>
            ) : (
              <>
                <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                <p className="text-xs font-semibold text-red-900 truncate tabular-nums">
                  {t(
                    `Outside ${safeRadiusKm.toFixed(1)} km pickup area`,
                    `${safeRadiusKm.toFixed(1)} কি.মি. পিকআপ এরিয়ার বাইরে`
                  )}
                </p>
              </>
            )}
          </div>

          <div className="flex items-center justify-end gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => handleUseMyGps(true)}
              disabled={isLocatingGps}
              title={t('Use current GPS location', 'বর্তমান জিপিএস অবস্থান ব্যবহার করুন')}
              className="min-h-[40px] px-3 py-1.5 rounded-lg bg-[#FCFBF8] hover:bg-[#EFECE6] text-[#1E2530] border border-[#DCE0E6] text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              {isLocatingGps ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#2C3A52] shrink-0" />
              ) : (
                <Navigation className="w-3.5 h-3.5 text-[#2C3A52] shrink-0" />
              )}
              <span>{t('GPS', 'জিপিএস')}</span>
            </button>

            <button
              type="button"
              onClick={openPickerModal}
              className={
                evaluation.hasCoordinates
                  ? 'min-h-[40px] px-3.5 py-1.5 rounded-lg bg-white hover:bg-[#EFECE6] text-[#2C3A52] border border-[#C5CBD4] text-xs font-bold transition-colors cursor-pointer whitespace-nowrap'
                  : 'min-h-[40px] px-3.5 py-1.5 rounded-lg bg-[#2C3A52] hover:bg-[#1F2A3D] text-[#FCFBF8] text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shadow-2xs'
              }
            >
              {!evaluation.hasCoordinates && <MapPin className="w-3.5 h-3.5 shrink-0" />}
              <span>
                {evaluation.hasCoordinates
                  ? t('Change', 'পরিবর্তন')
                  : t('Pin on Map', 'ম্যাপে পিন')}
              </span>
            </button>
          </div>
        </div>
        {evaluation.hasCoordinates && confirmedPinQuality !== 'verified' && (
          <div className="px-2.5 py-1.5 rounded-lg bg-amber-50/80 border border-amber-200 text-xs text-amber-900 flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
            <span>
              {t(
                'Approximate pin saved · rider will call before dispatch to confirm exact spot.',
                'আনুমানিক পিন সংরক্ষিত · ডেলিভারির আগে রাইডার কল করে সঠিক লোকেশন নিশ্চিত করবে।'
              )}
            </span>
          </div>
        )}
        {quotaFallbackActive && !evaluation.hasCoordinates && (
          <div className="px-2.5 py-2 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-950 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-start gap-1.5 min-w-0">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0 mt-0.5" />
              <span className="leading-snug">
                {t(
                  `Daily map verification limit reached (resets ${quotaResetsAtBst}). Use free GPS or continue with District / Thana.`,
                  `আজকের ম্যাপ ভেরিফিকেশন লিমিট পূর্ণ হয়েছে (${quotaResetsAtBst}-এ রিসেট)। ফ্রি জিপিএস বা জেলা / থানা ঠিকানা দিয়ে অর্ডার করুন।`
                )}
              </span>
            </div>
            <button
              type="button"
              onClick={handleConfirmOfflineFallbackAddress}
              className="shrink-0 min-h-[36px] px-3 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white font-semibold text-xs transition-colors cursor-pointer whitespace-nowrap"
            >
              {t('Use District / Thana', 'জেলা / থানা ব্যবহার করুন')}
            </button>
          </div>
        )}
      </div>

      {gpsError && !isPickerOpen && (
        <div className="px-3 py-2 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center gap-2">
          <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
          <span>{gpsError}</span>
        </div>
      )}

      {/* Full-Screen Confirm Location Map Picker (With Search Bar Inside) */}
      {isPickerOpen && (
        <ViewportPortal onClose={closePickerModal}>
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t('Confirm location', 'অবস্থান নিশ্চিত করুন')}
            className="fixed inset-0 z-[80] h-[100dvh] w-full bg-[#F6F4EF] text-[#1E2530] flex flex-col overflow-hidden animate-fadeIn"
          >
            {/* Top Header (< Confirm location + Embedded Places Search; no overflow-hidden) */}
            <div className="relative z-30 shrink-0 bg-[#FCFBF8] border-b border-[#DCE0E6] px-3.5 pt-3 pb-2.5 space-y-2.5 shadow-2xs">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={closePickerModal}
                  aria-label={t('Back', 'পিছনে যান')}
                  className="w-10 h-10 rounded-full bg-white hover:bg-[#EFECE6] text-[#1E2530] border border-[#DCE0E6] flex items-center justify-center shrink-0 cursor-pointer shadow-2xs transition-colors"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <div className="min-w-0 flex-1">
                  <h2 className="text-base font-bold text-[#1E2530] tracking-tight truncate">
                    {t('Confirm location', 'অবস্থান নিশ্চিত করুন')}
                  </h2>
                  <p className="text-xs text-[#5C6677] truncate">
                    {t(
                      'Search an area or move the map to place the pin',
                      'এলাকা সার্চ করুন অথবা পিন বসাতে ম্যাপ সরান'
                    )}
                  </p>
                </div>
              </div>

              {quotaFallbackActive ? (
                <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-950 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-start gap-2 min-w-0">
                    <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                    <span className="leading-snug">
                      {t(
                        `Free fallback mode active (resets ${quotaResetsAtBst}). Drag the map, tap GPS, or confirm with District / Thana.`,
                        `ফ্রি ফলব্যাক মোড চালু (${quotaResetsAtBst}-এ রিসেট)। ম্যাপ সরান, জিপিএস চাপুন, অথবা জেলা / থানা নিশ্চিত করুন।`
                      )}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleConfirmOfflineFallbackAddress}
                    className="shrink-0 min-h-[36px] px-3 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white font-semibold text-xs transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {t('Use District / Thana', 'জেলা / থানা ব্যবহার করুন')}
                  </button>
                </div>
              ) : (
                <PlacesAutocompleteControl
                  placeholder={t(
                    'Search area, road, or landmark on Google Maps...',
                    'গুগল ম্যাপে এলাকা, রোড বা ল্যান্ডমার্ক খুঁজুন...'
                  )}
                  t={t}
                  onPlaceChosen={handlePlaceChosen}
                />
              )}
            </div>

            {gpsError && (
              <div className="relative z-20 shrink-0 px-3.5 py-2 bg-amber-50 border-b border-amber-200 text-xs text-amber-900 flex items-center gap-2">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                <span className="flex-1">{gpsError}</span>
                <button
                  type="button"
                  onClick={() => setGpsError(null)}
                  className="text-amber-800 hover:text-amber-950 p-1 cursor-pointer"
                  aria-label="Dismiss error"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Full-Viewport Interactive Map Canvas */}
            <div className="relative flex-1 min-h-0 w-full bg-stone-100">
              <GoogleMap
                mapId="DEMO_MAP_ID"
                internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                defaultCenter={modalInitialCenter}
                defaultZoom={modalInitialZoom}
                gestureHandling="greedy"
                disableDefaultUI={true}
                onClick={handleMapTap}
                className="w-full h-full"
              >
                <FreeZoneCircleOverlay
                  shopLat={safeShopLat}
                  shopLng={safeShopLng}
                  radiusKm={safeRadiusKm}
                />
                <DisabledLocalZoneCirclesOverlay
                  zones={zones}
                  disabledLocalZoneIds={effectiveAreaCfg.disabledLocalZoneIds}
                />
                <CameraActionController panRequest={panRequest} />
                <CustomerCenterTracker
                  pendingSourceRef={pendingSourceRef}
                  onPanStateChange={setIsPanning}
                  onCenterSettled={handleCenterSettled}
                />

                {/* Clearly Labeled Workshop / Store Marker */}
                <AdvancedMarker
                  position={{ lat: safeShopLat, lng: safeShopLng }}
                  title={shopName}
                  zIndex={10}
                >
                  <div className="flex flex-col items-center pointer-events-none select-none">
                    <div className="px-2 py-0.5 rounded-md bg-[#2C3A52] text-[#FCFBF8] text-xs font-bold shadow-md border border-white/85 flex items-center gap-1 whitespace-nowrap">
                      <Store className="w-3 h-3 text-amber-300 shrink-0" />
                      <span>{t('Our Store', 'আমাদের স্টোর')}</span>
                    </div>
                    <div className="w-2.5 h-2.5 rounded-full bg-[#2C3A52] border-2 border-white shadow-sm -mt-0.5" />
                  </div>
                </AdvancedMarker>
              </GoogleMap>

              {/* Fixed Center Teardrop Pin + Dark Tooltip Callout + Anchor Dot */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center"
              >
                <div className="relative flex items-center justify-center">
                  <span
                    className={`w-3 h-3 rounded-full bg-[#1E2530] border-2 border-white shadow-sm transition-all duration-150 ${
                      isPanning ? 'scale-75 opacity-60' : 'scale-100 opacity-95'
                    }`}
                  />

                  <div className="absolute bottom-1/2 left-1/2 -translate-x-1/2 mb-1.5 flex flex-col items-center">
                    <div
                      className={`relative mb-2.5 px-3.5 py-2 rounded-xl bg-[#1E2530] text-[#FCFBF8] text-xs font-semibold shadow-[0_8px_20px_rgba(30,37,48,0.28)] whitespace-nowrap transition-transform duration-150 ${
                        isPanning ? '-translate-y-1.5' : 'translate-y-0'
                      }`}
                    >
                      <span>{centerTooltipText}</span>
                      <span className="absolute left-1/2 -bottom-1 -translate-x-1/2 w-2.5 h-2.5 bg-[#1E2530] rotate-45" />
                    </div>

                    <div
                      className={`w-9 h-9 rounded-full rounded-bl-none -rotate-45 border-2 border-white shadow-[0_6px_14px_rgba(30,37,48,0.28)] flex items-center justify-center transition-transform duration-150 ease-out ${
                        isPanning ? '-translate-y-1.5 scale-105' : 'translate-y-0 scale-100'
                      } ${
                        isDraftOutsideBangladesh ||
                        Boolean(draftOfflineExclusion) ||
                        isDraftAreaDisabled ||
                        reachabilityFeedback?.status === 'blocked'
                          ? 'bg-[#DC2626]'
                          : reachabilityFeedback?.status === 'soft_warning'
                          ? 'bg-[#D97706]'
                          : draftEvaluation.isInsideFreeZone
                          ? 'bg-[#059669]'
                          : 'bg-[#EA580C]'
                      }`}
                    >
                      <span className="w-2.5 h-2.5 rounded-full bg-white rotate-45" />
                    </div>
                  </div>
                </div>
              </div>

              {/* Floating Bottom-Right Circular Controls (Store Recenter + GPS) */}
              <div className="absolute bottom-4 right-3.5 z-20 flex flex-col gap-2.5">
                <button
                  type="button"
                  onClick={handleCenterOnStore}
                  aria-label={t('Center map on store', 'স্টোরের লোকেশনে ফিরুন')}
                  title={t('Center map on store', 'স্টোরের লোকেশনে ফিরুন')}
                  className="w-11 h-11 rounded-full bg-white hover:bg-[#EFECE6] text-[#1E2530] border border-[#DCE0E6] shadow-md flex items-center justify-center cursor-pointer transition-colors"
                >
                  <Store className="w-4 h-4 text-[#2C3A52]" />
                </button>

                <button
                  type="button"
                  onClick={() => handleUseMyGps(false)}
                  disabled={isLocatingGps}
                  aria-label={t('Use My GPS', 'আমার জিপিএস')}
                  title={t('Use My GPS', 'আমার জিপিএস')}
                  className="w-11 h-11 rounded-full bg-white hover:bg-[#EFECE6] text-[#1E2530] border border-[#DCE0E6] shadow-md flex items-center justify-center cursor-pointer transition-colors disabled:opacity-60"
                >
                  {isLocatingGps ? (
                    <Loader2 className="w-4 h-4 animate-spin text-[#2C3A52]" />
                  ) : (
                    <Navigation className="w-4 h-4 text-[#1E2530]" />
                  )}
                </button>
              </div>
            </div>

            {/* Sticky Bottom Sheet: Compact Zone Status Badge + Confirm Location CTA */}
            <div className="shrink-0 bg-[#FCFBF8] border-t border-[#DCE0E6] px-4 pt-3 pb-[max(0.875rem,env(safe-area-inset-bottom))] space-y-2.5 shadow-[0_-6px_20px_rgba(30,37,48,0.08)]">
              <div
                className={`rounded-xl border px-3 py-2 flex items-start gap-2 ${
                  isDraftOutsideBangladesh ||
                  Boolean(draftOfflineExclusion) ||
                  isDraftAreaDisabled ||
                  reachabilityFeedback?.status === 'blocked'
                    ? 'bg-red-50 border-red-400 text-red-950'
                    : reachabilityFeedback?.status === 'soft_warning'
                    ? 'bg-amber-50 border-amber-300 text-amber-950'
                    : draftEvaluation.isInsideFreeZone
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-950'
                    : blockOutOfZoneConfirm
                    ? 'bg-amber-50/90 border-amber-300 text-amber-950'
                    : 'bg-[#F6F4EF] border-[#C5CBD4] text-[#1E2530]'
                }`}
              >
                {isDraftOutsideBangladesh ||
                Boolean(draftOfflineExclusion) ||
                reachabilityFeedback?.status === 'blocked' ? (
                  <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                ) : isDraftAreaDisabled ? (
                  <Ban className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                ) : reachabilityFeedback?.status === 'soft_warning' ? (
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                ) : draftEvaluation.isInsideFreeZone ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                ) : blockOutOfZoneConfirm ? (
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 text-[#2C3A52] shrink-0 mt-0.5" />
                )}

                <div className="min-w-0 flex-1 space-y-1">
                  {isDraftOutsideBangladesh ? (
                    <>
                      <div className="text-xs font-bold text-red-950">
                        {t('Outside Bangladesh — Service Unavailable', 'বাংলাদেশের বাইরে — ডেলিভারি উপলব্ধ নয়')}
                      </div>
                      <p className="text-xs text-red-900 leading-snug">
                        {t(
                          'Delivery is only available within Bangladesh. Please move the pin inside Bangladesh.',
                          'ডেলিভারি শুধুমাত্র বাংলাদেশের ভেতরে প্রযোজ্য। অনুগ্রহ করে পিনটি বাংলাদেশের ভেতরে সরান।'
                        )}
                      </p>
                    </>
                  ) : draftOfflineExclusion ? (
                    <>
                      <div className="text-xs font-bold text-red-950">
                        {t(
                          `Undeliverable Location — ${draftOfflineExclusion.zoneNameEn}`,
                          `ডেলিভারি অযোগ্য অবস্থান — ${draftOfflineExclusion.zoneNameBn}`
                        )}
                      </div>
                      <p className="text-xs text-red-900 leading-snug">
                        {t(draftOfflineExclusion.messageEn, draftOfflineExclusion.messageBn)}
                      </p>
                    </>
                  ) : isDraftAreaDisabled ? (
                    <>
                      <div className="text-xs font-bold text-red-950">
                        {t(
                          `Service Unavailable — ${draftAreaAvailability.areaLabelEn}`,
                          `সার্ভিস বন্ধ — ${draftAreaAvailability.areaLabelBn}`
                        )}
                      </div>
                      <p className="text-xs text-red-900 leading-snug">
                        {t(draftAreaAvailability.messageEn, draftAreaAvailability.messageBn)}
                      </p>
                    </>
                  ) : reachabilityFeedback?.status === 'blocked' ? (
                    <>
                      <div className="text-xs font-bold text-red-950">
                        {t('No Reachable Road at This Pin', 'এই পিনে পৌঁছানো সম্ভব নয়')}
                      </div>
                      <p className="text-xs text-red-900 leading-snug">
                        {t(reachabilityFeedback.messageEn, reachabilityFeedback.messageBn)}
                      </p>
                      {reachabilityFeedback.suggestedRoadPoint && (
                        <button
                          type="button"
                          onClick={() =>
                            handleSnapToNearestRoad(reachabilityFeedback.suggestedRoadPoint!)
                          }
                          className="mt-1.5 inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-lg bg-red-700 hover:bg-red-800 text-white text-xs font-semibold cursor-pointer transition-colors"
                        >
                          <Crosshair className="w-3.5 h-3.5 shrink-0" />
                          <span>{t('Snap Pin to Nearest Road', 'কাছের রাস্তায় পিন সরান')}</span>
                        </button>
                      )}
                    </>
                  ) : reachabilityFeedback?.status === 'soft_warning' ? (
                    <>
                      <div className="text-xs font-bold text-amber-950">
                        {t('Approximate / Off-Road Pin Detected', 'স্পষ্ট রাস্তা শনাক্ত হয়নি — অনুগ্রহ করে যাচাই করুন')}
                      </div>
                      <p className="text-xs text-amber-900 leading-snug">
                        {t(reachabilityFeedback.messageEn, reachabilityFeedback.messageBn)}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {reachabilityFeedback.suggestedRoadPoint && (
                          <button
                            type="button"
                            onClick={() =>
                              handleSnapToNearestRoad(reachabilityFeedback.suggestedRoadPoint!)
                            }
                            className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-lg bg-[#1E293B] hover:bg-[#0F172A] text-white text-xs font-semibold cursor-pointer transition-colors"
                          >
                            <Crosshair className="w-3.5 h-3.5 shrink-0" />
                            <span>{t('Move to Nearest Road', 'কাছের রাস্তায় পিন সরান')}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={isResolvingLocation}
                          onClick={() => handleConfirmLocation(true)}
                          className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-lg bg-white hover:bg-amber-100 text-amber-950 border border-amber-400 text-xs font-semibold cursor-pointer transition-colors"
                        >
                          <Check className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {t('Keep Pin Anyway (Rider Will Call)', 'এই পিনেই নিশ্চিত করুন (রাইডার কল করবে)')}
                          </span>
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs font-bold">
                        <span>
                          {draftEvaluation.isInsideFreeZone
                            ? t(
                                inZoneLabelEn || 'Inside Local Zone',
                                inZoneLabelBn || 'লোকাল জোনের ভেতরে'
                              )
                            : blockOutOfZoneConfirm
                            ? t('Outside Pickup Zone', 'পিকআপ জোনের বাইরে')
                            : draftResolvedBD.districtNameEn
                            ? t(draftResolvedBD.districtNameEn, draftResolvedBD.districtNameBn)
                            : t('Delivery Location', 'ডেলিভারি অবস্থান')}
                        </span>
                        {draftEvaluation.isInsideFreeZone ? (
                          <>
                            <span className="opacity-50" aria-hidden="true">·</span>
                            <span className="text-emerald-800 tabular-nums">
                              {t(inZoneFeeLabelEn || '৳0 FREE', inZoneFeeLabelBn || '৳০ ফ্রি')}
                            </span>
                          </>
                        ) : blockOutOfZoneConfirm ? (
                          <>
                            <span className="opacity-50" aria-hidden="true">·</span>
                            <span className="tabular-nums">
                              {(draftEvaluation.distanceKm ?? 0).toFixed(2)} km / {safeRadiusKm.toFixed(1)} km
                            </span>
                          </>
                        ) : draftResolvedBD.thanaNameEn ? (
                          <>
                            <span className="opacity-50" aria-hidden="true">·</span>
                            <span className="font-semibold opacity-90">
                              {t(draftResolvedBD.thanaNameEn, draftResolvedBD.thanaNameBn)}
                            </span>
                          </>
                        ) : null}
                      </div>

                      {draftEvaluation.isInsideFreeZone && draftResolvedBD.districtNameEn && (
                        <p className="text-xs opacity-85 truncate">
                          {draftLocation.formattedAddress ||
                            [
                              draftResolvedBD.thanaNameEn ? t(draftResolvedBD.thanaNameEn, draftResolvedBD.thanaNameBn) : '',
                              t(draftResolvedBD.districtNameEn, draftResolvedBD.districtNameBn),
                            ]
                              .filter(Boolean)
                              .join(', ')}
                        </p>
                      )}

                      {!draftEvaluation.isInsideFreeZone && !blockOutOfZoneConfirm && draftLocation.formattedAddress && (
                        <p className="text-xs opacity-85 truncate">
                          {draftLocation.formattedAddress}
                        </p>
                      )}

                      {!draftEvaluation.isInsideFreeZone && blockOutOfZoneConfirm && (
                        <p className="text-xs opacity-85 leading-snug line-clamp-2">
                          {t(
                            outOfZoneMessageEn ||
                              `Move pin inside the green ${safeRadiusKm.toFixed(1)} km circle around our store.`,
                            outOfZoneMessageBn ||
                              `আমাদের স্টোরের সবুজ ${safeRadiusKm.toFixed(1)} কি.মি. বৃত্তের ভেতরে পিন সরান।`
                          )}
                        </p>
                      )}
                    </>
                  )}
                </div>
              </div>

              <button
                type="button"
                disabled={
                  isConfirmBlocked ||
                  isResolvingLocation ||
                  reachabilityFeedback?.status === 'blocked'
                }
                onClick={() => handleConfirmLocation(false)}
                className={`w-full min-h-[48px] py-3 px-4 rounded-2xl text-sm font-bold flex items-center justify-center gap-2 transition-colors shadow-xs ${
                  isConfirmBlocked ||
                  isResolvingLocation ||
                  reachabilityFeedback?.status === 'blocked'
                    ? 'bg-[#C5CBD4] text-[#5C6677] cursor-not-allowed'
                    : 'bg-[#2C3A52] hover:bg-[#1F2A3D] text-[#FCFBF8] cursor-pointer'
                }`}
              >
                {isResolvingLocation ? (
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                ) : isConfirmBlocked || reachabilityFeedback?.status === 'blocked' ? (
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                ) : (
                  <Check className="w-4 h-4 shrink-0" />
                )}
                <span>
                  {isResolvingLocation
                    ? t('Verifying Road & Address...', 'রাস্তা ও ঠিকানা যাচাই হচ্ছে...')
                    : isDraftOutsideBangladesh
                    ? t('Location Must Be Inside Bangladesh', 'অবস্থান বাংলাদেশের ভেতরে হতে হবে')
                    : draftOfflineExclusion
                    ? t('Move Pin Out of Water / Restricted Zone', 'নদী বা দুর্গম এলাকা থেকে পিন রাস্তায় সরান')
                    : reachabilityFeedback?.status === 'blocked'
                    ? t('Move Pin to a Reachable Street', 'পৌঁছানো যায় এমন রাস্তায় পিন সরান')
                    : isDraftAreaDisabled
                    ? t('Service Unavailable in This Area', 'এই এলাকায় সার্ভিস বন্ধ রয়েছে')
                    : blockOutOfZoneConfirm && !draftEvaluation.isInsideFreeZone
                    ? t('Move Pin Inside Green Service Area', 'সবুজ সার্ভিস এরিয়ার ভেতরে পিন সরান')
                    : t(
                        confirmButtonLabelEn || 'Confirm Location & Enter Details',
                        confirmButtonLabelBn || 'অবস্থান নিশ্চিত করে বিস্তারিত লিখুন'
                      )}
                </span>
              </button>
            </div>
          </div>
        </ViewportPortal>
      )}
    </div>
  );
};

const StoreFreeZoneMapAdminInner: React.FC<StoreFreeZoneMapProps> = ({
  mode,
  shopLat,
  shopLng,
  shopName = 'Digital Dorji Workshop',
  radiusKm,
  selectedLat,
  selectedLng,
  onSelectLocation,
  t = defaultTranslate,
  heightClassName,
  zones = [],
  selectedZoneId,
  onSelectZone,
  focusTarget,
  legendCircleLabelEn,
  legendCircleLabelBn,
  showStatusBanner = true,
}) => {
  const safeShopLat = Number.isFinite(shopLat) ? shopLat : DEFAULT_SHOP_LAT;
  const safeShopLng = Number.isFinite(shopLng) ? shopLng : DEFAULT_SHOP_LNG;
  const safeRadiusKm =
    Number.isFinite(radiusKm) && radiusKm > 0 ? radiusKm : DEFAULT_SERVICE_RADIUS_KM;

  const [isLocatingGps, setIsLocatingGps] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [panRequest, setPanRequest] = useState<MapFocusTarget | null>(null);

  const onSelectRef = useRef(onSelectLocation);
  onSelectRef.current = onSelectLocation;

  const lastExternalFocusSeqRef = useRef<number>(0);
  useEffect(() => {
    if (!focusTarget || focusTarget.seq === lastExternalFocusSeqRef.current) return;
    lastExternalFocusSeqRef.current = focusTarget.seq;
    setPanRequest((prev) => ({
      lat: focusTarget.lat,
      lng: focusTarget.lng,
      zoom: focusTarget.zoom ?? 14,
      seq: (prev?.seq || 0) + 1,
    }));
  }, [focusTarget?.seq, focusTarget?.lat, focusTarget?.lng, focusTarget?.zoom]);

  const mappedZones = zones.filter(
    (z) =>
      typeof z.lat === 'number' &&
      Number.isFinite(z.lat) &&
      typeof z.lng === 'number' &&
      Number.isFinite(z.lng)
  );

  const emitLocation = useCallback(
    (
      lat: number,
      lng: number,
      source: LocationSelectionSource,
      options?: {
        formattedAddress?: string;
        displayName?: string;
        shouldPan?: boolean;
        zoom?: number;
      }
    ) => {
      const cleanLat = Number(lat.toFixed(6));
      const cleanLng = Number(lng.toFixed(6));

      if (options?.shouldPan) {
        setPanRequest((prev) => ({
          lat: cleanLat,
          lng: cleanLng,
          zoom: options.zoom,
          seq: (prev?.seq || 0) + 1,
        }));
      }

      onSelectRef.current({
        lat: cleanLat,
        lng: cleanLng,
        distanceKm: 0,
        isInsideFreeZone: true,
        source,
        formattedAddress: options?.formattedAddress,
        displayName: options?.displayName,
      });
    },
    []
  );

  const handleMapClick = useCallback(
    (event: MapMouseEvent) => {
      const latLng = event.detail.latLng;
      if (!latLng) return;
      setGpsError(null);
      emitLocation(latLng.lat, latLng.lng, 'map_click');
    },
    [emitLocation]
  );

  const handleMarkerDragEnd = useCallback(
    (event: google.maps.MapMouseEvent) => {
      const latLng = event.latLng;
      if (!latLng) return;
      setGpsError(null);
      emitLocation(latLng.lat(), latLng.lng(), 'marker_drag');
    },
    [emitLocation]
  );

  const handlePlaceChosen = useCallback(
    (lat: number, lng: number, formattedAddress?: string, displayName?: string) => {
      setGpsError(null);
      emitLocation(lat, lng, 'place_autocomplete', {
        formattedAddress,
        displayName,
        shouldPan: true,
        zoom: 16,
      });
    },
    [emitLocation]
  );

  const handleUseMyGps = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsError(
        t(
          'GPS location is not supported in this browser. Search or click on the map instead.',
          'এই ব্রাউজারে জিপিএস সাপোর্ট করে না। অনুগ্রহ করে ম্যাপে সার্চ বা ক্লিক করুন।'
        )
      );
      return;
    }
    setGpsError(null);
    setIsLocatingGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setIsLocatingGps(false);
        emitLocation(pos.coords.latitude, pos.coords.longitude, 'gps', {
          shouldPan: true,
          zoom: 16,
        });
      },
      (err) => {
        setIsLocatingGps(false);
        if (err.code === err.PERMISSION_DENIED) {
          setGpsError(
            t(
              'Location permission was denied. Please search your address or tap directly on the map.',
              'লোকেশন পারমিশন দেওয়া হয়নি। অনুগ্রহ করে ঠিকানা সার্চ করুন অথবা ম্যাপে ক্লিক করুন।'
            )
          );
        } else {
          setGpsError(
            t(
              'Could not read your GPS position. Please tap your exact location on the map.',
              'জিপিএস লোকেশন পাওয়া যায়নি। অনুগ্রহ করে ম্যাপে আপনার অবস্থান ট্যাপ করুন।'
            )
          );
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 }
    );
  };

  const handleCenterOnStore = () => {
    setPanRequest((prev) => ({
      lat: safeShopLat,
      lng: safeShopLng,
      zoom: safeRadiusKm <= 2 ? 14 : safeRadiusKm <= 5 ? 13 : safeRadiusKm <= 10 ? 12 : 11,
      seq: (prev?.seq || 0) + 1,
    }));
  };

  const defaultCenter =
    typeof selectedLat === 'number' && typeof selectedLng === 'number'
      ? { lat: selectedLat, lng: selectedLng }
      : { lat: safeShopLat, lng: safeShopLng };

  const defaultZoom =
    safeRadiusKm <= 2 ? 14 : safeRadiusKm <= 5 ? 13 : safeRadiusKm <= 10 ? 12 : 11;

  const mapHeight = heightClassName || 'h-[380px] sm:h-[420px]';

  return (
    <div className="space-y-2.5">
      {/* Search & GPS Controls */}
      <div className="relative z-30 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
        <PlacesAutocompleteControl
          placeholder={t(
            'Search workshop or store address on Google Maps...',
            'গুগল ম্যাপে ওয়ার্কশপ বা স্টোরের ঠিকানা খুঁজুন...'
          )}
          t={t}
          onPlaceChosen={handlePlaceChosen}
        />

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleUseMyGps}
            disabled={isLocatingGps}
            className="flex-1 sm:flex-none px-3.5 py-2.5 rounded-xl bg-purple-950 hover:bg-purple-900 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            {isLocatingGps ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
            ) : (
              <Navigation className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>{t('Use My GPS', 'আমার জিপিএস')}</span>
          </button>

          <button
            type="button"
            onClick={handleCenterOnStore}
            title={t('Center map on store', 'স্টোরের লোকেশনে ফিরুন')}
            className="px-3 py-2.5 rounded-xl bg-white hover:bg-stone-50 text-stone-700 border border-stone-300 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Crosshair className="w-3.5 h-3.5 text-purple-900 shrink-0" />
            <span className="hidden sm:inline">{t('Store', 'স্টোর')}</span>
          </button>
        </div>
      </div>

      {gpsError && (
        <div className="px-3 py-2 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center gap-2">
          <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
          <span>{gpsError}</span>
        </div>
      )}

      {/* Interactive Google Map Canvas */}
      <div
        className={`relative z-10 w-full ${mapHeight} rounded-xl overflow-hidden border border-stone-200 bg-stone-100`}
      >
        <GoogleMap
          mapId="DEMO_MAP_ID"
          internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
          defaultCenter={defaultCenter}
          defaultZoom={defaultZoom}
          gestureHandling="greedy"
          streetViewControl={false}
          mapTypeControl={false}
          fullscreenControl={true}
          onClick={handleMapClick}
          className="w-full h-full"
        >
          <FreeZoneCircleOverlay
            shopLat={safeShopLat}
            shopLng={safeShopLng}
            radiusKm={safeRadiusKm}
          />
          <CameraActionController panRequest={panRequest} />

          {/* Store Pin (Draggable in admin mode) */}
          <AdvancedMarker
            position={{ lat: safeShopLat, lng: safeShopLng }}
            draggable={mode === 'admin'}
            onDragEnd={mode === 'admin' ? handleMarkerDragEnd : undefined}
            title={shopName}
            zIndex={30}
          >
            <Pin
              background="#3B0764"
              borderColor="#FFFFFF"
              glyphColor="#FDE68A"
              scale={1.15}
            />
          </AdvancedMarker>

          {/* Clickable Saved Zone Markers */}
          {mappedZones.map((zone) => {
            const isSelected = selectedZoneId === zone.id;
            const isPaused = zone.enabled === false;
            const isCustomFee = !isPaused && Number(zone.customFee || 0) > 0;
            const pinBg = isPaused ? '#64748B' : isCustomFee ? '#4F46E5' : '#059669';
            const borderCol = isSelected ? '#F59E0B' : '#FFFFFF';
            const feeTag = isPaused
              ? 'Paused'
              : isCustomFee
              ? `৳${zone.customFee}`
              : 'Free (৳0)';

            return (
              <AdvancedMarker
                key={zone.id}
                position={{ lat: zone.lat as number, lng: zone.lng as number }}
                title={`${zone.nameEn} · ${feeTag}`}
                zIndex={isSelected ? 25 : 15}
                onClick={() => onSelectZone?.(zone.id)}
              >
                <Pin
                  background={pinBg}
                  borderColor={borderCol}
                  glyphColor="#FFFFFF"
                  scale={isSelected ? 1.15 : 0.9}
                />
              </AdvancedMarker>
            );
          })}
        </GoogleMap>

        {/* Compact Top-Left Map Legend */}
        <div className="pointer-events-none absolute top-2.5 left-2.5 bg-white/95 backdrop-blur-xs border border-stone-200 rounded-lg px-2.5 py-1.5 text-xs text-stone-700 flex flex-wrap items-center gap-x-3 gap-y-1 shadow-xs max-w-[calc(100%-56px)]">
          <span className="inline-flex items-center gap-1 font-semibold text-purple-950">
            <span className="w-2.5 h-2.5 rounded-full bg-[#3B0764] inline-block shrink-0" />
            {t('Store', 'স্টোর')}
          </span>
          <span className="inline-flex items-center gap-1 font-semibold text-emerald-800 tabular-nums">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500/35 border border-emerald-600 inline-block shrink-0" />
            {t(
              legendCircleLabelEn || `Service Circle (${safeRadiusKm.toFixed(1)} km)`,
              legendCircleLabelBn || `সার্ভিস জোন (${safeRadiusKm.toFixed(1)} কি.মি.)`
            )}
          </span>
          {mappedZones.length > 0 && (
            <>
              <span className="inline-flex items-center gap-1 font-medium text-emerald-800">
                <span className="w-2 h-2 rounded-full bg-[#059669] inline-block shrink-0" />
                {t('Free Zone', 'ফ্রি জোন')}
              </span>
              <span className="inline-flex items-center gap-1 font-medium text-indigo-800">
                <span className="w-2 h-2 rounded-full bg-[#4F46E5] inline-block shrink-0" />
                {t('Custom Fee', 'কাস্টম ফি')}
              </span>
            </>
          )}
          <span className="text-stone-500 hidden sm:inline">
            · {t('Drag store pin or click zone markers', 'স্টোর পিন সরান বা জোন পিনে ক্লিক করুন')}
          </span>
        </div>
      </div>

      {showStatusBanner && (
        <div className="rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-stone-700">
          <div className="flex items-center gap-2 min-w-0">
            <Store className="w-4 h-4 text-purple-900 shrink-0" />
            <span className="font-semibold text-stone-900 truncate">{shopName}</span>
            <span className="text-stone-400">·</span>
            <span className="font-mono text-xs text-stone-600 tabular-nums">
              {safeShopLat.toFixed(5)}, {safeShopLng.toFixed(5)}
            </span>
          </div>
          <span className="text-xs font-semibold text-emerald-800 tabular-nums">
            {t(
              `Service Circle: ${safeRadiusKm.toFixed(1)} km · ${mappedZones.length} pinned zones`,
              `সার্ভিস বৃত্ত: ${safeRadiusKm.toFixed(1)} কি.মি. · ${mappedZones.length}টি পিন করা জোন`
            )}
          </span>
        </div>
      )}
    </div>
  );
};

export const StoreFreeZoneMap: React.FC<StoreFreeZoneMapProps> = (props) => {
  if (!GOOGLE_MAPS_API_KEY) {
    return (
      <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950 flex items-start gap-2.5">
        <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
        <div>
          <p className="font-bold">Google Maps API key is not configured.</p>
          <p className="text-xs text-amber-900/80 mt-0.5">
            Set <code className="font-mono">VITE_GOOGLE_MAPS_API_KEY</code> in your environment to enable interactive map selection.
          </p>
        </div>
      </div>
    );
  }

  return (
    <APIProvider
      apiKey={GOOGLE_MAPS_API_KEY}
      libraries={STORE_MAP_LIBRARIES}
      region="BD"
      language="en"
    >
      {props.mode === 'customer' ? (
        <CustomerMobileMapPicker {...props} />
      ) : (
        <StoreFreeZoneMapAdminInner {...props} />
      )}
    </APIProvider>
  );
};
