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
  Store,
  Crosshair,
} from 'lucide-react';
import {
  DEFAULT_SHOP_LAT,
  DEFAULT_SHOP_LNG,
  DEFAULT_SERVICE_RADIUS_KM,
  evaluateStoreFreeZone,
} from '../../utils/geoDistance';

const GOOGLE_MAPS_API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';

export type LocationSelectionSource =
  | 'place_autocomplete'
  | 'map_click'
  | 'marker_drag'
  | 'gps';

export interface StoreZoneMarker {
  id: string;
  nameEn: string;
  nameBn?: string;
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
  source: LocationSelectionSource;
  /** Populated only from Places API Autocomplete search; never via Reverse Geocoding */
  formattedAddress?: string;
  displayName?: string;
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
  legendCircleLabelEn?: string;
  legendCircleLabelBn?: string;
  /** Whether to show the built-in status banner under the map */
  showStatusBanner?: boolean;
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
 * Pans the map smoothly only when an explicit camera action occurs (search, GPS,
 * "Center on Store", or selecting a saved zone), never fighting manual user pan/zoom gestures.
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
    displayName?: string
  ) => void;
}> = ({ placeholder, t, onPlaceChosen }) => {
  const placesLib = useMapsLibrary('places');
  const containerRef = useRef<HTMLDivElement | null>(null);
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

    autocompleteEl.setAttribute('placeholder', placeholder);
    autocompleteEl.style.width = '100%';
    autocompleteEl.style.display = 'block';
    autocompleteEl.style.colorScheme = 'light';

    const handleSelect = async (event: any) => {
      try {
        const prediction = event?.placePrediction;
        if (!prediction || typeof prediction.toPlace !== 'function') return;
        const place = prediction.toPlace();
        await place.fetchFields({
          fields: ['location', 'displayName', 'formattedAddress'],
        });
        const loc = place.location;
        if (!loc) return;
        const lat = typeof loc.lat === 'function' ? loc.lat() : Number(loc.lat);
        const lng = typeof loc.lng === 'function' ? loc.lng() : Number(loc.lng);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
        callbackRef.current(
          lat,
          lng,
          place.formattedAddress || undefined,
          place.displayName || undefined
        );
      } catch (err: any) {
        const msg = String(err?.message || err || '');
        if (
          msg.includes('RESOURCE_EXHAUSTED') ||
          msg.includes('OVER_QUERY_LIMIT') ||
          msg.includes('QuotaExceeded')
        ) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        console.warn('[StoreFreeZoneMap] PlaceAutocomplete select error:', err);
      }
    };

    autocompleteEl.addEventListener('gmp-select', handleSelect);
    container.appendChild(autocompleteEl);

    return () => {
      autocompleteEl.removeEventListener('gmp-select', handleSelect);
      if (container.contains(autocompleteEl)) {
        container.removeChild(autocompleteEl);
      }
    };
  }, [placesLib, placeholder]);

  return (
    <div className="relative z-30 flex-1 min-w-0">
      <div
        ref={containerRef}
        className="relative w-full min-h-[42px] rounded-xl border border-stone-300 bg-white shadow-2xs focus-within:border-purple-800 focus-within:ring-2 focus-within:ring-purple-900/15 [&>gmp-place-autocomplete]:w-full [&>gmp-place-autocomplete]:rounded-xl"
      />
      {!placesLib && (
        <div className="absolute inset-0 flex items-center gap-2 px-3 bg-stone-50 text-xs text-stone-600 rounded-xl pointer-events-none">
          {loadTimedOut ? (
            <>
              <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              <span className="truncate">
                {t(
                  'Search unavailable — tap map directly or use GPS',
                  'সার্চ লোড হয়নি — সরাসরি ম্যাপে ক্লিক বা জিপিএস ব্যবহার করুন'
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

const StoreFreeZoneMapInner: React.FC<StoreFreeZoneMapProps> = ({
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
  outOfZoneMessageEn,
  outOfZoneMessageBn,
  inZoneLabelEn,
  inZoneLabelBn,
  inZoneFeeLabelEn,
  inZoneFeeLabelBn,
  emptyHintEn,
  emptyHintBn,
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
  const [searchedPlaceLabel, setSearchedPlaceLabel] = useState<string>('');
  const [panRequest, setPanRequest] = useState<MapFocusTarget | null>(null);

  const onSelectRef = useRef(onSelectLocation);
  onSelectRef.current = onSelectLocation;

  // Sync external focus requests (e.g. selecting a saved zone card in admin)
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

  const evaluation = evaluateStoreFreeZone(
    selectedLat,
    selectedLng,
    safeShopLat,
    safeShopLng,
    safeRadiusKm
  );

  const mappedZones = zones.filter(
    (z) => typeof z.lat === 'number' && Number.isFinite(z.lat) && typeof z.lng === 'number' && Number.isFinite(z.lng)
  );

  /**
   * Purely local synchronous coordinate emitter:
   * Zero Google Geocoding / Reverse Geocoding requests on map click, marker drag, or GPS fix.
   */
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

      const evalNow =
        mode === 'admin'
          ? { distanceKm: 0, isInsideFreeZone: true }
          : evaluateStoreFreeZone(cleanLat, cleanLng, safeShopLat, safeShopLng, safeRadiusKm);

      if (source === 'place_autocomplete') {
        setSearchedPlaceLabel(options?.formattedAddress || options?.displayName || '');
      } else {
        setSearchedPlaceLabel('');
      }

      onSelectRef.current({
        lat: cleanLat,
        lng: cleanLng,
        distanceKm: evalNow.distanceKm ?? 0,
        isInsideFreeZone: evalNow.isInsideFreeZone,
        source,
        formattedAddress: options?.formattedAddress,
        displayName: options?.displayName,
      });
    },
    [mode, safeShopLat, safeShopLng, safeRadiusKm]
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
              'Could not read your GPS position. Please tap your exact house on the map.',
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
    mode === 'customer' &&
    evaluation.hasCoordinates &&
    typeof selectedLat === 'number' &&
    typeof selectedLng === 'number'
      ? { lat: selectedLat, lng: selectedLng }
      : { lat: safeShopLat, lng: safeShopLng };

  const defaultZoom =
    safeRadiusKm <= 2 ? 14 : safeRadiusKm <= 5 ? 13 : safeRadiusKm <= 10 ? 12 : 11;

  const mapHeight =
    heightClassName || (mode === 'admin' ? 'h-[380px] sm:h-[420px]' : 'h-[310px] sm:h-[360px]');

  return (
    <div className="space-y-2.5">
      {/* Search & GPS Controls */}
      <div className="relative z-30 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
        <PlacesAutocompleteControl
          placeholder={
            mode === 'admin'
              ? t(
                  'Search workshop or store address on Google Maps...',
                  'গুগল ম্যাপে ওয়ার্কশপ বা স্টোরের ঠিকানা খুঁজুন...'
                )
              : t(
                  'Search your street, area, or landmark on Google Maps...',
                  'গুগল ম্যাপে আপনার এলাকা, রোড বা ল্যান্ডমার্ক খুঁজুন...'
                )
          }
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
        <div className="px-3 py-2 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-900 flex items-center gap-2">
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

          {/* Store Pin (Fixed in customer mode, draggable in admin mode) */}
          <AdvancedMarker
            position={{ lat: safeShopLat, lng: safeShopLng }}
            draggable={mode === 'admin'}
            onDragEnd={mode === 'admin' ? handleMarkerDragEnd : undefined}
            title={shopName}
            zIndex={mode === 'admin' ? 30 : 10}
          >
            <Pin
              background="#3B0764"
              borderColor="#FFFFFF"
              glyphColor="#FDE68A"
              scale={1.15}
            />
          </AdvancedMarker>

          {/* Clickable Saved Zone Markers (Admin mode / whenever zones are provided) */}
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

          {/* Customer Pin (Draggable in customer mode) */}
          {mode === 'customer' &&
            evaluation.hasCoordinates &&
            typeof selectedLat === 'number' &&
            typeof selectedLng === 'number' && (
              <AdvancedMarker
                position={{ lat: selectedLat, lng: selectedLng }}
                draggable={true}
                onDragEnd={handleMarkerDragEnd}
                title={t('Your selected pickup/delivery location', 'আপনার নির্বাচিত লোকেশন')}
                zIndex={35}
              >
                <Pin
                  background={evaluation.isInsideFreeZone ? '#059669' : '#DC2626'}
                  borderColor="#FFFFFF"
                  glyphColor="#FFFFFF"
                  scale={1.15}
                />
              </AdvancedMarker>
            )}
        </GoogleMap>

        {/* Compact Top-Left Map Legend */}
        <div className="pointer-events-none absolute top-2.5 left-2.5 bg-white/95 backdrop-blur-xs border border-stone-200 rounded-lg px-2.5 py-1.5 text-[11px] text-stone-700 flex flex-wrap items-center gap-x-3 gap-y-1 shadow-xs max-w-[calc(100%-56px)]">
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
          {mode === 'admin' && mappedZones.length > 0 && (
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
          {mode === 'customer' && (
            <span className="text-stone-500 hidden sm:inline">
              · {t('Tap map or drag pin', 'ম্যাপে ক্লিক বা পিন ড্র্যাগ করুন')}
            </span>
          )}
          {mode === 'admin' && (
            <span className="text-stone-500 hidden sm:inline">
              · {t('Drag store pin or click zone markers', 'স্টোর পিন সরান বা জোন পিনে ক্লিক করুন')}
            </span>
          )}
        </div>
      </div>

      {/* Unboxed Live Status & Distance Strip */}
      {showStatusBanner && mode === 'customer' && (
        <div
          className={`rounded-xl border px-3.5 py-3 flex items-start gap-2.5 ${
            !evaluation.hasCoordinates
              ? 'bg-stone-50 border-stone-200 text-stone-800'
              : evaluation.isInsideFreeZone
              ? 'bg-emerald-50 border-emerald-300 text-emerald-950'
              : 'bg-red-50 border-red-300 text-red-950'
          }`}
        >
          {!evaluation.hasCoordinates ? (
            <MapPin className="w-4 h-4 text-purple-900 shrink-0 mt-0.5" />
          ) : evaluation.isInsideFreeZone ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
          )}

          <div className="min-w-0 flex-1 space-y-0.5">
            {!evaluation.hasCoordinates ? (
              <>
                <p className="text-xs font-bold text-stone-900">
                  {t(
                    'Pin your exact house location on the map above',
                    'উপরের ম্যাপে আপনার বাসার সঠিক অবস্থান পিন করুন'
                  )}
                </p>
                <p className="text-[11px] text-stone-600 tabular-nums">
                  {t(
                    emptyHintEn ||
                      `Locations inside the green ${safeRadiusKm.toFixed(1)} km circle around our store qualify for ৳0 Free Sample Pickup and local rider service.`,
                    emptyHintBn ||
                      `আমাদের স্টোরের চারপাশে সবুজ ${safeRadiusKm.toFixed(1)} কি.মি. বৃত্তের ভেতরে ৳০ ফ্রি স্যাম্পল পিকআপ ও লোকাল রাইডার সার্ভিস পাওয়া যায়।`
                  )}
                </p>
              </>
            ) : evaluation.isInsideFreeZone ? (
              <>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-bold text-emerald-900">
                  <span>
                    {t(
                      inZoneLabelEn || 'Inside Store Free Sample Pickup Zone',
                      inZoneLabelBn || 'স্টোরের ফ্রি স্যাম্পল পিকআপ জোনের ভেতরে'
                    )}
                  </span>
                  <span className="text-emerald-700/60">·</span>
                  <span className="tabular-nums">
                    {evaluation.distanceKm?.toFixed(2)} km / {safeRadiusKm.toFixed(1)} km
                  </span>
                  <span className="text-emerald-700/60">·</span>
                  <span className="text-emerald-800 tabular-nums">
                    {t(inZoneFeeLabelEn || '৳0 FREE', inZoneFeeLabelBn || '৳০ ফ্রি')}
                  </span>
                </div>
                <p className="text-[11px] text-emerald-900/75 truncate font-mono tabular-nums">
                  {searchedPlaceLabel
                    ? `${searchedPlaceLabel} · ${selectedLat?.toFixed(5)}, ${selectedLng?.toFixed(5)}`
                    : `${t('Pinned GPS:', 'পিন করা অবস্থান:')} ${selectedLat?.toFixed(5)}, ${selectedLng?.toFixed(5)}`}
                </p>
              </>
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-bold text-red-900">
                  <span>{t('Out of Local Service Zone', 'লোকাল সার্ভিস জোনের বাইরে')}</span>
                  <span className="text-red-700/60">·</span>
                  <span className="tabular-nums">
                    {evaluation.distanceKm?.toFixed(2)} km {t('away', 'দূরে')} ({t('Limit', 'সীমা')}:{' '}
                    {safeRadiusKm.toFixed(1)} km)
                  </span>
                </div>
                <p className="text-[11px] text-red-800 leading-relaxed">
                  {t(
                    outOfZoneMessageEn ||
                      `This pin is outside our ${safeRadiusKm.toFixed(1)} km free sample pickup radius around the store. Move the pin inside the green circle or choose Manual / Standard Size measurements.`,
                    outOfZoneMessageBn ||
                      `এই অবস্থানটি স্টোরের ${safeRadiusKm.toFixed(1)} কি.মি. ফ্রি স্যাম্পল পিকআপ এরিয়ার বাইরে। অনুগ্রহ করে সবুজ বৃত্তের ভেতরে পিন করুন অথবা ম্যানুয়াল/রেডি সাইজ মাপ নির্বাচন করুন।`
                  )}
                </p>
                <p className="text-[11px] text-red-900/70 truncate font-mono tabular-nums">
                  {searchedPlaceLabel
                    ? `${searchedPlaceLabel} · ${selectedLat?.toFixed(5)}, ${selectedLng?.toFixed(5)}`
                    : `${t('Pinned GPS:', 'পিন করা অবস্থান:')} ${selectedLat?.toFixed(5)}, ${selectedLng?.toFixed(5)}`}
                </p>
              </>
            )}
          </div>
        </div>
      )}

      {showStatusBanner && mode === 'admin' && (
        <div className="rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-stone-700">
          <div className="flex items-center gap-2 min-w-0">
            <Store className="w-4 h-4 text-purple-900 shrink-0" />
            <span className="font-semibold text-stone-900 truncate">{shopName}</span>
            <span className="text-stone-400">·</span>
            <span className="font-mono text-[11px] text-stone-600 tabular-nums">
              {safeShopLat.toFixed(5)}, {safeShopLng.toFixed(5)}
            </span>
          </div>
          <span className="text-[11px] font-semibold text-emerald-800 tabular-nums">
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
          <p className="text-[11px] text-amber-900/80 mt-0.5">
            Set <code className="font-mono">VITE_GOOGLE_MAPS_API_KEY</code> in your environment to enable interactive map selection.
          </p>
        </div>
      </div>
    );
  }

  return (
    <APIProvider apiKey={GOOGLE_MAPS_API_KEY} region="BD" language="en">
      <StoreFreeZoneMapInner {...props} />
    </APIProvider>
  );
};
