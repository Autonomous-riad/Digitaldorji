import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  APIProvider,
  Map as GoogleMap,
  AdvancedMarker,
  Pin,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  MapPin,
  Navigation,
  Route as RouteIcon,
  Clock,
  Store,
  CheckCircle2,
  AlertTriangle,
  ExternalLink,
  Loader2,
  LocateFixed,
} from 'lucide-react';
import type { RouteMetricsSummary } from '../../types/tailor';
import {
  DEFAULT_SHOP_LAT,
  DEFAULT_SHOP_LNG,
  DEFAULT_SERVICE_RADIUS_KM,
  evaluateStoreFreeZone,
} from '../../utils/geoDistance';
import {
  buildGoogleMapsNavigationUrl,
  computeDrivingRouteOnce,
  formatRouteDuration,
  LatLngPoint,
} from '../../utils/googleMapsLinks';

const GOOGLE_MAPS_API_KEY = (import.meta as any).env?.VITE_GOOGLE_MAPS_API_KEY || '';
const GOOGLE_MAPS_LIBRARIES: ('places' | 'geometry' | 'marker' | 'routes')[] = [
  'marker',
  'routes',
  'geometry',
];
const ATTRIBUTION_IDS = ['gmp_mcp_codeassist_v1_aistudio'];

export interface RouteStopPoint {
  lat?: number;
  lng?: number;
  label?: string;
  formattedAddress?: string;
  streetAddress?: string;
  routeSummary?: RouteMetricsSummary;
}

export interface OrderRouteMapProps {
  workshop?: {
    lat?: number;
    lng?: number;
    radiusKm?: number;
    name?: string;
  };
  pickup?: RouteStopPoint | null;
  delivery?: RouteStopPoint | null;
  defaultLeg?: 'both' | 'pickup' | 'delivery';
  heightClass?: string;
  compact?: boolean;
  isBn?: boolean;
  /** When true (default), shows saved distance + free Google Maps Navigate links and loads interactive map only on click */
  onDemandMap?: boolean;
  onRoutesComputed?: (result: {
    pickupRoute?: RouteMetricsSummary;
    deliveryRoute?: RouteMetricsSummary;
  }) => void;
}

function hasValidPoint(pt?: RouteStopPoint | null): pt is RouteStopPoint & { lat: number; lng: number } {
  return Boolean(
    pt &&
      typeof pt.lat === 'number' &&
      typeof pt.lng === 'number' &&
      Number.isFinite(pt.lat) &&
      Number.isFinite(pt.lng)
  );
}

function isSamePoint(a?: RouteStopPoint | null, b?: RouteStopPoint | null): boolean {
  if (!hasValidPoint(a) || !hasValidPoint(b)) return false;
  return Math.abs(a.lat - b.lat) < 0.00015 && Math.abs(a.lng - b.lng) < 0.00015;
}

interface RouteOverlayControllerProps {
  workshopLat: number;
  workshopLng: number;
  radiusKm: number;
  pickupLat?: number;
  pickupLng?: number;
  deliveryLat?: number;
  deliveryLng?: number;
  activeLeg: 'both' | 'pickup' | 'delivery';
  onMetricsUpdate: (leg: 'pickup' | 'delivery', summary: RouteMetricsSummary | null, failed?: boolean) => void;
  fitTrigger: number;
}

const RouteOverlayController: React.FC<RouteOverlayControllerProps> = ({
  workshopLat,
  workshopLng,
  radiusKm,
  pickupLat,
  pickupLng,
  deliveryLat,
  deliveryLng,
  activeLeg,
  onMetricsUpdate,
  fitTrigger,
}) => {
  const map = useMap();
  const routesLib = useMapsLibrary('routes');
  const geometryLib = useMapsLibrary('geometry');

  const circleRef = useRef<any>(null);
  const pickupPolylineRef = useRef<any>(null);
  const deliveryPolylineRef = useRef<any>(null);
  const pickupPathRef = useRef<LatLngPoint[]>([]);
  const deliveryPathRef = useRef<LatLngPoint[]>([]);
  const lastPickupKeyRef = useRef<string | null>(null);
  const lastDeliveryKeyRef = useRef<string | null>(null);
  const onMetricsUpdateRef = useRef(onMetricsUpdate);
  onMetricsUpdateRef.current = onMetricsUpdate;

  // Render Green Free-Zone Circle around Workshop
  useEffect(() => {
    const gMaps = (window as any)?.google?.maps;
    if (!map || !gMaps?.Circle) return;

    if (!circleRef.current) {
      circleRef.current = new gMaps.Circle({
        map,
        center: { lat: workshopLat, lng: workshopLng },
        radius: Math.max(0.5, radiusKm) * 1000,
        fillColor: '#10b981',
        fillOpacity: 0.12,
        strokeColor: '#059669',
        strokeOpacity: 0.75,
        strokeWeight: 2,
        clickable: false,
      });
    } else {
      circleRef.current.setCenter({ lat: workshopLat, lng: workshopLng });
      circleRef.current.setRadius(Math.max(0.5, radiusKm) * 1000);
      if (circleRef.current.getMap() !== map) circleRef.current.setMap(map);
    }

    return () => {
      if (circleRef.current) {
        circleRef.current.setMap(null);
        circleRef.current = null;
      }
    };
  }, [map, workshopLat, workshopLng, radiusKm]);

  // Fit bounds helper covering Workshop, visible targets, and computed polylines
  const fitAllVisible = () => {
    const gMaps = (window as any)?.google?.maps;
    if (!map || !gMaps?.LatLngBounds) return;
    const bounds = new gMaps.LatLngBounds();
    bounds.extend({ lat: workshopLat, lng: workshopLng });

    const showPickup = (activeLeg === 'both' || activeLeg === 'pickup') && typeof pickupLat === 'number' && typeof pickupLng === 'number';
    const showDelivery = (activeLeg === 'both' || activeLeg === 'delivery') && typeof deliveryLat === 'number' && typeof deliveryLng === 'number';

    if (showPickup) {
      bounds.extend({ lat: pickupLat!, lng: pickupLng! });
      pickupPathRef.current.forEach(pt => bounds.extend(pt));
    }
    if (showDelivery) {
      bounds.extend({ lat: deliveryLat!, lng: deliveryLng! });
      deliveryPathRef.current.forEach(pt => bounds.extend(pt));
    }

    if (!showPickup && !showDelivery) {
      map.panTo({ lat: workshopLat, lng: workshopLng });
      map.setZoom(14);
      return;
    }

    map.fitBounds(bounds, { top: 48, right: 48, bottom: 48, left: 48 });
  };

  // Compute Workshop -> Pickup route (primitive deps, deduplicated, zero retry loop)
  useEffect(() => {
    const gMaps = (window as any)?.google?.maps;
    const showPickup = (activeLeg === 'both' || activeLeg === 'pickup') && typeof pickupLat === 'number' && typeof pickupLng === 'number';

    if (!showPickup || !map) {
      if (pickupPolylineRef.current) {
        pickupPolylineRef.current.setMap(null);
      }
      return;
    }

    const requestKey = `${workshopLat.toFixed(4)},${workshopLng.toFixed(4)}->${pickupLat!.toFixed(4)},${pickupLng!.toFixed(4)}`;
    if (lastPickupKeyRef.current === requestKey && pickupPolylineRef.current) {
      pickupPolylineRef.current.setMap(map);
      return;
    }

    let cancelled = false;
    computeDrivingRouteOnce(
      { lat: workshopLat, lng: workshopLng },
      { lat: pickupLat!, lng: pickupLng! },
      routesLib,
      geometryLib
    ).then(result => {
      if (cancelled) return;
      lastPickupKeyRef.current = requestKey;

      if (pickupPolylineRef.current) {
        pickupPolylineRef.current.setMap(null);
        pickupPolylineRef.current = null;
      }

      if (!result) {
        pickupPathRef.current = [];
        onMetricsUpdateRef.current('pickup', null, true);
        fitAllVisible();
        return;
      }

      pickupPathRef.current = result.pathCoords;
      if (gMaps?.Polyline && result.pathCoords.length > 1) {
        pickupPolylineRef.current = new gMaps.Polyline({
          path: result.pathCoords,
          strokeColor: '#059669',
          strokeOpacity: 0.92,
          strokeWeight: 5,
          geodesic: true,
          map,
          zIndex: 4,
        });
      }
      onMetricsUpdateRef.current('pickup', result.summary, false);
      fitAllVisible();
    });

    return () => {
      cancelled = true;
    };
  }, [map, routesLib, geometryLib, workshopLat, workshopLng, pickupLat, pickupLng, activeLeg]);

  // Compute Workshop -> Delivery route (primitive deps, deduplicated, zero retry loop)
  useEffect(() => {
    const gMaps = (window as any)?.google?.maps;
    const showDelivery = (activeLeg === 'both' || activeLeg === 'delivery') && typeof deliveryLat === 'number' && typeof deliveryLng === 'number';

    if (!showDelivery || !map) {
      if (deliveryPolylineRef.current) {
        deliveryPolylineRef.current.setMap(null);
      }
      return;
    }

    const requestKey = `${workshopLat.toFixed(4)},${workshopLng.toFixed(4)}->${deliveryLat!.toFixed(4)},${deliveryLng!.toFixed(4)}`;
    if (lastDeliveryKeyRef.current === requestKey && deliveryPolylineRef.current) {
      deliveryPolylineRef.current.setMap(map);
      return;
    }

    let cancelled = false;
    computeDrivingRouteOnce(
      { lat: workshopLat, lng: workshopLng },
      { lat: deliveryLat!, lng: deliveryLng! },
      routesLib,
      geometryLib
    ).then(result => {
      if (cancelled) return;
      lastDeliveryKeyRef.current = requestKey;

      if (deliveryPolylineRef.current) {
        deliveryPolylineRef.current.setMap(null);
        deliveryPolylineRef.current = null;
      }

      if (!result) {
        deliveryPathRef.current = [];
        onMetricsUpdateRef.current('delivery', null, true);
        fitAllVisible();
        return;
      }

      deliveryPathRef.current = result.pathCoords;
      if (gMaps?.Polyline && result.pathCoords.length > 1) {
        deliveryPolylineRef.current = new gMaps.Polyline({
          path: result.pathCoords,
          strokeColor: '#2C3A52',
          strokeOpacity: 0.9,
          strokeWeight: 5,
          geodesic: true,
          map,
          zIndex: 3,
        });
      }
      onMetricsUpdateRef.current('delivery', result.summary, false);
      fitAllVisible();
    });

    return () => {
      cancelled = true;
    };
  }, [map, routesLib, geometryLib, workshopLat, workshopLng, deliveryLat, deliveryLng, activeLeg]);

  // Re-fit bounds on explicit leg switch or recenter button click
  useEffect(() => {
    if (!map) return;
    fitAllVisible();
  }, [map, activeLeg, fitTrigger, pickupLat, pickupLng, deliveryLat, deliveryLng]);

  // Clean up imperative polylines on unmount
  useEffect(() => {
    return () => {
      if (pickupPolylineRef.current) {
        pickupPolylineRef.current.setMap(null);
        pickupPolylineRef.current = null;
      }
      if (deliveryPolylineRef.current) {
        deliveryPolylineRef.current.setMap(null);
        deliveryPolylineRef.current = null;
      }
    };
  }, []);

  return null;
};

export const OrderRouteMap: React.FC<OrderRouteMapProps> = ({
  workshop,
  pickup,
  delivery,
  defaultLeg = 'both',
  heightClass = 'h-[270px]',
  compact = false,
  isBn = false,
  onDemandMap = true,
  onRoutesComputed,
}) => {
  const workshopLat =
    typeof workshop?.lat === 'number' && Number.isFinite(workshop.lat) ? workshop.lat : DEFAULT_SHOP_LAT;
  const workshopLng =
    typeof workshop?.lng === 'number' && Number.isFinite(workshop.lng) ? workshop.lng : DEFAULT_SHOP_LNG;
  const radiusKm =
    typeof workshop?.radiusKm === 'number' && Number.isFinite(workshop.radiusKm)
      ? workshop.radiusKm
      : DEFAULT_SERVICE_RADIUS_KM;
  const workshopName = workshop?.name || 'Digital Dorji Workshop';

  const pickupHasPin = hasValidPoint(pickup);
  const deliveryHasPin = hasValidPoint(delivery);
  const sameLocation = isSamePoint(pickup, delivery);

  const initialLeg: 'both' | 'pickup' | 'delivery' = useMemo(() => {
    if (defaultLeg === 'pickup' && pickupHasPin) return 'pickup';
    if (defaultLeg === 'delivery' && deliveryHasPin) return 'delivery';
    if (pickupHasPin && deliveryHasPin && !sameLocation) return 'both';
    if (pickupHasPin) return 'pickup';
    if (deliveryHasPin) return 'delivery';
    return 'both';
  }, [defaultLeg, pickupHasPin, deliveryHasPin, sameLocation]);

  const [mapLoaded, setMapLoaded] = useState<boolean>(!onDemandMap);
  const [activeLeg, setActiveLeg] = useState<'both' | 'pickup' | 'delivery'>(initialLeg);
  const [fitTrigger, setFitTrigger] = useState(0);
  const [pickupRoute, setPickupRoute] = useState<RouteMetricsSummary | null>(pickup?.routeSummary || null);
  const [deliveryRoute, setDeliveryRoute] = useState<RouteMetricsSummary | null>(delivery?.routeSummary || null);
  const [loadingRoute, setLoadingRoute] = useState<boolean>(
    Boolean(!onDemandMap && GOOGLE_MAPS_API_KEY && (pickupHasPin || deliveryHasPin))
  );

  useEffect(() => {
    setActiveLeg(initialLeg);
  }, [initialLeg]);

  useEffect(() => {
    setPickupRoute(pickup?.routeSummary || null);
    setDeliveryRoute(delivery?.routeSummary || null);
  }, [pickup?.lat, pickup?.lng, delivery?.lat, delivery?.lng]);

  const pickupZoneEval = useMemo(
    () => evaluateStoreFreeZone(pickup?.lat, pickup?.lng, workshopLat, workshopLng, radiusKm),
    [pickup?.lat, pickup?.lng, workshopLat, workshopLng, radiusKm]
  );

  const deliveryZoneEval = useMemo(
    () => evaluateStoreFreeZone(delivery?.lat, delivery?.lng, workshopLat, workshopLng, radiusKm),
    [delivery?.lat, delivery?.lng, workshopLat, workshopLng, radiusKm]
  );

  const onRoutesComputedRef = useRef(onRoutesComputed);
  onRoutesComputedRef.current = onRoutesComputed;

  const handleMetricsUpdate = (leg: 'pickup' | 'delivery', summary: RouteMetricsSummary | null) => {
    setLoadingRoute(false);
    if (leg === 'pickup' && summary) {
      setPickupRoute(summary);
      onRoutesComputedRef.current?.({ pickupRoute: summary });
    } else if (leg === 'delivery' && summary) {
      setDeliveryRoute(summary);
      onRoutesComputedRef.current?.({ deliveryRoute: summary });
    }
  };

  const pickupNavUrl = buildGoogleMapsNavigationUrl({
    lat: pickup?.lat,
    lng: pickup?.lng,
    address: pickup?.formattedAddress || pickup?.streetAddress,
  });
  const pickupWorkshopNavUrl = buildGoogleMapsNavigationUrl(
    {
      lat: pickup?.lat,
      lng: pickup?.lng,
      address: pickup?.formattedAddress || pickup?.streetAddress,
    },
    { lat: workshopLat, lng: workshopLng }
  );

  const deliveryNavUrl = buildGoogleMapsNavigationUrl({
    lat: delivery?.lat,
    lng: delivery?.lng,
    address: delivery?.formattedAddress || delivery?.streetAddress,
  });
  const deliveryWorkshopNavUrl = buildGoogleMapsNavigationUrl(
    {
      lat: delivery?.lat,
      lng: delivery?.lng,
      address: delivery?.formattedAddress || delivery?.streetAddress,
    },
    { lat: workshopLat, lng: workshopLng }
  );

  const showPickupMarker = (activeLeg === 'both' || activeLeg === 'pickup') && pickupHasPin;
  const showDeliveryMarker =
    (activeLeg === 'both' || activeLeg === 'delivery') &&
    deliveryHasPin &&
    !(sameLocation && activeLeg === 'both');

  return (
    <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
      {/* Header & Leg Filter */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 bg-slate-50/90 border-b border-slate-200">
        <div className="flex items-center gap-2 min-w-0">
          <RouteIcon className="w-4 h-4 text-slate-700 shrink-0" />
          <span className="text-xs font-bold text-slate-800 truncate">
            {isBn ? 'ওয়ার্কশপ পিকআপ ও ডেলিভারি রুট ম্যাপ' : 'Pickup & Delivery Route Map'}
          </span>
          {loadingRoute && (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500">
              <Loader2 className="w-3 h-3 animate-spin" />
              {isBn ? 'রুট হিসাব হচ্ছে...' : 'Computing route...'}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {pickupHasPin && deliveryHasPin && !sameLocation && (
            <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setActiveLeg('both')}
                className={`px-2 py-1 rounded-md transition-colors ${
                  activeLeg === 'both' ? 'bg-slate-800 text-white' : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {isBn ? 'উভয় রুট' : 'Both'}
              </button>
              <button
                type="button"
                onClick={() => setActiveLeg('pickup')}
                className={`px-2 py-1 rounded-md transition-colors ${
                  activeLeg === 'pickup' ? 'bg-emerald-600 text-white' : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {isBn ? '→ পিকআপ' : '→ Pickup'}
              </button>
              <button
                type="button"
                onClick={() => setActiveLeg('delivery')}
                className={`px-2 py-1 rounded-md transition-colors ${
                  activeLeg === 'delivery' ? 'bg-[#2C3A52] text-white' : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {isBn ? '→ ডেলিভারি' : '→ Delivery'}
              </button>
            </div>
          )}

          {mapLoaded && GOOGLE_MAPS_API_KEY && (pickupHasPin || deliveryHasPin) && (
            <button
              type="button"
              onClick={() => setFitTrigger(t => t + 1)}
              title={isBn ? 'রুট ফিট করুন' : 'Fit Route'}
              className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors"
            >
              <LocateFixed className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Interactive Map Canvas (On-Demand by Default to Save Maps & Routes API Quota) */}
      {GOOGLE_MAPS_API_KEY ? (
        !mapLoaded ? (
          <div className="px-3.5 py-3 bg-slate-50/70 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="text-xs text-slate-600 leading-snug">
              {isBn
                ? 'সংরক্ষিত দূরত্ব ও ফ্রি Google Maps নেভিগেশন নিচে প্রস্তুত। লাইভ রুট দেখতে চাইলে ম্যাপ লোড করুন।'
                : 'Saved distance and free Google Maps navigation links are ready below. Load the live map only when needed.'}
            </div>
            <button
              type="button"
              onClick={() => {
                setMapLoaded(true);
                if (pickupHasPin || deliveryHasPin) {
                  setLoadingRoute(true);
                }
              }}
              className="shrink-0 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#2C3A52] hover:bg-slate-900 text-white font-bold text-xs transition-colors cursor-pointer whitespace-nowrap"
            >
              <RouteIcon className="w-3.5 h-3.5" />
              {isBn ? 'ইন্টারেক্টিভ রুট ম্যাপ লোড করুন' : 'Load Interactive Route Map'}
            </button>
          </div>
        ) : (
        <div className={`relative w-full ${heightClass} bg-slate-100`}>
          <APIProvider
            apiKey={GOOGLE_MAPS_API_KEY}
            libraries={GOOGLE_MAPS_LIBRARIES}
            region="BD"
            language="en"
          >
            <GoogleMap
              defaultCenter={{ lat: workshopLat, lng: workshopLng }}
              defaultZoom={13}
              mapId="DEMO_MAP_ID"
              gestureHandling="cooperative"
              streetViewControl={false}
              fullscreenControl={false}
              mapTypeControl={false}
              internalUsageAttributionIds={ATTRIBUTION_IDS}
              className="w-full h-full"
            >
              {/* Workshop Marker */}
              <AdvancedMarker position={{ lat: workshopLat, lng: workshopLng }} title={workshopName}>
                <div className="flex flex-col items-center">
                  <div className="px-2 py-0.5 rounded bg-slate-900 text-white text-xs font-bold shadow mb-0.5 whitespace-nowrap flex items-center gap-1">
                    <Store className="w-2.5 h-2.5" />
                    {isBn ? 'ওয়ার্কশপ' : 'Workshop'}
                  </div>
                  <Pin background="#0f172a" borderColor="#ffffff" glyphColor="#ffffff" scale={0.95} />
                </div>
              </AdvancedMarker>

              {/* Pickup Marker */}
              {showPickupMarker && pickup && (
                <AdvancedMarker
                  position={{ lat: pickup.lat!, lng: pickup.lng! }}
                  title={pickup.label || 'Pickup Location'}
                >
                  <div className="flex flex-col items-center">
                    <div className="px-2 py-0.5 rounded bg-emerald-700 text-white text-xs font-bold shadow mb-0.5 whitespace-nowrap">
                      {sameLocation
                        ? isBn
                          ? 'পিকআপ ও ডেলিভারি'
                          : 'Pickup & Delivery'
                        : isBn
                        ? 'পিকআপ'
                        : 'Pickup'}
                    </div>
                    <Pin background="#059669" borderColor="#ffffff" glyphColor="#ffffff" scale={1} />
                  </div>
                </AdvancedMarker>
              )}

              {/* Separate Delivery Marker */}
              {showDeliveryMarker && delivery && (
                <AdvancedMarker
                  position={{ lat: delivery.lat!, lng: delivery.lng! }}
                  title={delivery.label || 'Delivery Location'}
                >
                  <div className="flex flex-col items-center">
                    <div className="px-2 py-0.5 rounded bg-[#2C3A52] text-white text-xs font-bold shadow mb-0.5 whitespace-nowrap">
                      {isBn ? 'ডেলিভারি' : 'Delivery'}
                    </div>
                    <Pin background="#2C3A52" borderColor="#ffffff" glyphColor="#ffffff" scale={1} />
                  </div>
                </AdvancedMarker>
              )}

              <RouteOverlayController
                workshopLat={workshopLat}
                workshopLng={workshopLng}
                radiusKm={radiusKm}
                pickupLat={pickupHasPin ? pickup.lat : undefined}
                pickupLng={pickupHasPin ? pickup.lng : undefined}
                deliveryLat={deliveryHasPin && !sameLocation ? delivery.lat : deliveryHasPin && activeLeg === 'delivery' ? delivery.lat : undefined}
                deliveryLng={deliveryHasPin && !sameLocation ? delivery.lng : deliveryHasPin && activeLeg === 'delivery' ? delivery.lng : undefined}
                activeLeg={activeLeg}
                onMetricsUpdate={handleMetricsUpdate}
                fitTrigger={fitTrigger}
              />
            </GoogleMap>
          </APIProvider>

          {/* Compact Legend Overlay */}
          <div className="pointer-events-none absolute bottom-2 left-2 flex flex-wrap items-center gap-1.5 bg-white/95 backdrop-blur-sm border border-slate-200 rounded-lg px-2.5 py-1 text-xs font-semibold text-slate-700 shadow-sm">
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500/30 border border-emerald-600" />
              {isBn ? `ফ্রি জোন (${radiusKm} কিমি)` : `Free Zone (${radiusKm} km)`}
            </span>
            {pickupHasPin && (
              <span className="inline-flex items-center gap-1">
                <span className="w-3 h-1 rounded bg-emerald-600" />
                {isBn ? 'পিকআপ রুট' : 'Pickup Route'}
              </span>
            )}
            {deliveryHasPin && !sameLocation && (
              <span className="inline-flex items-center gap-1">
                <span className="w-3 h-1 rounded bg-[#2C3A52]" />
                {isBn ? 'ডেলিভারি রুট' : 'Delivery Route'}
              </span>
            )}
          </div>
        </div>
        )
      ) : (
        <div className="p-4 bg-amber-50 border-b border-amber-200 text-xs text-amber-800 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>Google Maps preview unavailable (API key not configured). Navigation links below still work.</span>
        </div>
      )}

      {/* Leg Metrics & One-Tap Google Maps Navigation Links */}
      <div className={`divide-y divide-slate-100 ${compact ? 'text-xs' : 'text-xs'}`}>
        {pickup && (pickupHasPin || pickup.formattedAddress || pickup.streetAddress) && (
          <div className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-bold">
                  <MapPin className="w-3 h-3" />
                  {sameLocation
                    ? isBn
                      ? 'পিকআপ ও ডেলিভারি'
                      : 'Pickup & Delivery'
                    : isBn
                    ? 'পিকআপ অবস্থান'
                    : 'Workshop → Pickup'}
                </span>

                {pickupRoute ? (
                  <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-slate-100 text-slate-800 font-bold tabular-nums text-xs">
                    <RouteIcon className="w-3 h-3 text-emerald-700" />
                    {pickupRoute.distanceKm.toFixed(1)} km
                    <span className="text-slate-400">·</span>
                    <Clock className="w-3 h-3 text-slate-600" />
                    {formatRouteDuration(pickupRoute.durationMinutes, isBn)}
                  </span>
                ) : pickupZoneEval.distanceKm !== undefined ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-semibold tabular-nums text-xs">
                    {pickupZoneEval.distanceKm.toFixed(2)} km {isBn ? '(সরাসরি)' : 'direct'}
                  </span>
                ) : null}

                {pickupZoneEval.hasCoordinates && (
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-bold border ${
                      pickupZoneEval.isInsideFreeZone
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : 'bg-rose-50 text-rose-700 border-rose-200'
                    }`}
                  >
                    {pickupZoneEval.isInsideFreeZone ? (
                      <>
                        <CheckCircle2 className="w-3 h-3" />
                        {isBn ? 'ফ্রি জোনের ভেতরে' : 'Green Free Zone'}
                      </>
                    ) : (
                      <>
                        <AlertTriangle className="w-3 h-3" />
                        {isBn ? 'ফ্রি জোনের বাইরে' : 'Outside Free Zone'}
                      </>
                    )}
                  </span>
                )}
              </div>

              <p className="text-slate-700 font-medium break-words">
                {pickup.formattedAddress || pickup.streetAddress}
              </p>
              {pickupHasPin && (
                <p className="text-xs text-slate-400 font-mono tabular-nums">
                  {pickup.lat.toFixed(5)}, {pickup.lng.toFixed(5)}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              <a
                href={pickupNavUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs transition-colors"
              >
                <Navigation className="w-3.5 h-3.5" />
                {isBn ? 'গুগল ম্যাপস নেভিগেশন' : 'Navigate'}
              </a>
              <a
                href={pickupWorkshopNavUrl}
                target="_blank"
                rel="noopener noreferrer"
                title="View route from Workshop in Google Maps"
                className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-xs transition-colors"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                {isBn ? 'রুট দেখুন' : 'Workshop Route'}
              </a>
            </div>
          </div>
        )}

        {delivery && !sameLocation && (deliveryHasPin || delivery.formattedAddress || delivery.streetAddress) && (
          <div className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 text-[#2C3A52] border border-slate-300 text-xs font-bold">
                  <MapPin className="w-3 h-3" />
                  {isBn ? 'ডেলিভারি অবস্থান' : 'Workshop → Delivery'}
                </span>

                {deliveryRoute ? (
                  <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-slate-100 text-slate-800 font-bold tabular-nums text-xs">
                    <RouteIcon className="w-3 h-3 text-[#2C3A52]" />
                    {deliveryRoute.distanceKm.toFixed(1)} km
                    <span className="text-slate-400">·</span>
                    <Clock className="w-3 h-3 text-slate-600" />
                    {formatRouteDuration(deliveryRoute.durationMinutes, isBn)}
                  </span>
                ) : deliveryZoneEval.distanceKm !== undefined ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-semibold tabular-nums text-xs">
                    {deliveryZoneEval.distanceKm.toFixed(2)} km {isBn ? '(সরাসরি)' : 'direct'}
                  </span>
                ) : null}

                {deliveryZoneEval.hasCoordinates && (
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-bold border ${
                      deliveryZoneEval.isInsideFreeZone
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : 'bg-slate-100 text-slate-700 border-slate-200'
                    }`}
                  >
                    {deliveryZoneEval.isInsideFreeZone
                      ? isBn
                        ? 'ফ্রি জোনের ভেতরে'
                        : 'Green Free Zone'
                      : isBn
                      ? 'জোনের বাইরে (ডেলিভারি)'
                      : 'Outside Free Zone'}
                  </span>
                )}
              </div>

              <p className="text-slate-700 font-medium break-words">
                {delivery.formattedAddress || delivery.streetAddress}
              </p>
              {deliveryHasPin && (
                <p className="text-xs text-slate-400 font-mono tabular-nums">
                  {delivery.lat.toFixed(5)}, {delivery.lng.toFixed(5)}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              <a
                href={deliveryNavUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#2C3A52] hover:bg-slate-900 text-white font-bold text-xs transition-colors"
              >
                <Navigation className="w-3.5 h-3.5" />
                {isBn ? 'গুগল ম্যাপস নেভিগেশন' : 'Navigate'}
              </a>
              <a
                href={deliveryWorkshopNavUrl}
                target="_blank"
                rel="noopener noreferrer"
                title="View route from Workshop in Google Maps"
                className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-xs transition-colors"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                {isBn ? 'রুট দেখুন' : 'Workshop Route'}
              </a>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
