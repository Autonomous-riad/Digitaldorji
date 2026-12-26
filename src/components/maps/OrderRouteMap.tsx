import React, { useMemo } from 'react';
import {
  MapPin,
  Navigation,
  Route as RouteIcon,
  Clock,
  CheckCircle2,
  AlertTriangle,
  ExternalLink,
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
  formatRouteDuration,
} from '../../utils/googleMapsLinks';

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

export const OrderRouteMap: React.FC<OrderRouteMapProps> = ({
  workshop,
  pickup,
  delivery,
  compact = false,
  isBn = false,
}) => {
  const workshopLat =
    typeof workshop?.lat === 'number' && Number.isFinite(workshop.lat) ? workshop.lat : DEFAULT_SHOP_LAT;
  const workshopLng =
    typeof workshop?.lng === 'number' && Number.isFinite(workshop.lng) ? workshop.lng : DEFAULT_SHOP_LNG;
  const radiusKm =
    typeof workshop?.radiusKm === 'number' && Number.isFinite(workshop.radiusKm)
      ? workshop.radiusKm
      : DEFAULT_SERVICE_RADIUS_KM;

  const pickupHasPin = hasValidPoint(pickup);
  const deliveryHasPin = hasValidPoint(delivery);
  const sameLocation = isSamePoint(pickup, delivery);

  const pickupRoute = pickup?.routeSummary || null;
  const deliveryRoute = delivery?.routeSummary || null;

  const pickupZoneEval = useMemo(
    () => evaluateStoreFreeZone(pickup?.lat, pickup?.lng, workshopLat, workshopLng, radiusKm),
    [pickup?.lat, pickup?.lng, workshopLat, workshopLng, radiusKm]
  );

  const deliveryZoneEval = useMemo(
    () => evaluateStoreFreeZone(delivery?.lat, delivery?.lng, workshopLat, workshopLng, radiusKm),
    [delivery?.lat, delivery?.lng, workshopLat, workshopLng, radiusKm]
  );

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

  return (
    <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 bg-slate-50/90 border-b border-slate-200">
        <div className="flex items-center gap-2 min-w-0">
          <RouteIcon className="w-4 h-4 text-slate-700 shrink-0" />
          <span className="text-xs font-bold text-slate-800 truncate">
            {isBn ? 'গুগল ম্যাপস নেভিগেশন' : 'Google Maps Navigation'}
          </span>
        </div>
      </div>

      {/* Leg Metrics & One-Tap Free Google Maps Navigation Links */}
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
