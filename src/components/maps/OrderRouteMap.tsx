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
import { toBengaliNumerals } from '../../utils/currency';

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
  singleLegOnly?: boolean;
  heightClass?: string;
  compact?: boolean;
  isBn?: boolean;
  onDemandMap?: boolean;
  onRoutesComputed?: (result: {
    pickupRoute?: RouteMetricsSummary;
    deliveryRoute?: RouteMetricsSummary;
  }) => void;
}

function isFiniteNumber(val: unknown): val is number {
  return typeof val === 'number' && Number.isFinite(val);
}

function hasValidPoint(pt?: RouteStopPoint | null): pt is RouteStopPoint & { lat: number; lng: number } {
  return Boolean(pt && isFiniteNumber(pt.lat) && isFiniteNumber(pt.lng));
}

function isSamePoint(a?: RouteStopPoint | null, b?: RouteStopPoint | null): boolean {
  if (!hasValidPoint(a) || !hasValidPoint(b)) return false;
  return Math.abs(a.lat - b.lat) < 0.00015 && Math.abs(a.lng - b.lng) < 0.00015;
}

export const OrderRouteMap: React.FC<OrderRouteMapProps> = ({
  workshop,
  pickup,
  delivery,
  defaultLeg = 'both',
  singleLegOnly = false,
  compact = false,
  isBn = false,
}) => {
  const workshopLat = isFiniteNumber(workshop?.lat) ? workshop!.lat : DEFAULT_SHOP_LAT;
  const workshopLng = isFiniteNumber(workshop?.lng) ? workshop!.lng : DEFAULT_SHOP_LNG;
  const radiusKm = isFiniteNumber(workshop?.radiusKm) ? workshop!.radiusKm : DEFAULT_SERVICE_RADIUS_KM;

  const fmtDigits = (val: string) => (isBn ? toBengaliNumerals(val) : val);

  const pickupHasData = Boolean(
    pickup && (hasValidPoint(pickup) || pickup.formattedAddress || pickup.streetAddress)
  );
  const deliveryHasData = Boolean(
    delivery && (hasValidPoint(delivery) || delivery.formattedAddress || delivery.streetAddress)
  );
  const sameLocation = !singleLegOnly && isSamePoint(pickup, delivery);

  const showPickup = singleLegOnly
    ? defaultLeg !== 'delivery' && pickupHasData
    : pickupHasData;

  const showDelivery = singleLegOnly
    ? defaultLeg === 'delivery' && deliveryHasData
    : deliveryHasData && !sameLocation;

  const pickupZoneEval = useMemo(
    () => evaluateStoreFreeZone(pickup?.lat, pickup?.lng, workshopLat, workshopLng, radiusKm),
    [pickup?.lat, pickup?.lng, workshopLat, workshopLng, radiusKm]
  );

  const deliveryZoneEval = useMemo(
    () => evaluateStoreFreeZone(delivery?.lat, delivery?.lng, workshopLat, workshopLng, radiusKm),
    [delivery?.lat, delivery?.lng, workshopLat, workshopLng, radiusKm]
  );

  const renderLegRow = (
    kind: 'pickup' | 'delivery',
    stop: RouteStopPoint,
    zoneEval: ReturnType<typeof evaluateStoreFreeZone>
  ) => {
    const hasPin = hasValidPoint(stop);
    const route = stop.routeSummary || null;
    const routeDistanceKm = isFiniteNumber(route?.distanceKm) ? route!.distanceKm : null;
    const routeDurationMin = isFiniteNumber(route?.durationMinutes) ? route!.durationMinutes : null;
    const zoneDistanceKm = isFiniteNumber(zoneEval?.distanceKm) ? zoneEval.distanceKm : null;
    const hasAddressText = Boolean(
      (stop.streetAddress && stop.streetAddress.trim()) ||
        (stop.formattedAddress && stop.formattedAddress.trim())
    );
    const canNavigate = hasPin || hasAddressText;

    const directNavUrl = canNavigate
      ? buildGoogleMapsNavigationUrl({
          lat: hasPin ? stop.lat : undefined,
          lng: hasPin ? stop.lng : undefined,
          address: stop.formattedAddress || stop.streetAddress,
        })
      : '';
    const workshopNavUrl = canNavigate
      ? buildGoogleMapsNavigationUrl(
          {
            lat: hasPin ? stop.lat : undefined,
            lng: hasPin ? stop.lng : undefined,
            address: stop.formattedAddress || stop.streetAddress,
          },
          { lat: workshopLat, lng: workshopLng }
        )
      : '';

    const legHeading = sameLocation
      ? isBn
        ? 'পিকআপ ও ডেলিভারি ঠিকানা'
        : 'Pickup & Delivery Address'
      : kind === 'pickup'
      ? isBn
        ? 'পিকআপ ঠিকানা'
        : 'Pickup Address'
      : isBn
      ? 'ডেলিভারি ঠিকানা'
      : 'Delivery Address';

    const primaryAddress =
      (stop.streetAddress && stop.streetAddress.trim()) ||
      (stop.formattedAddress && stop.formattedAddress.trim()) ||
      (isBn ? 'অবস্থান পাওয়া যায়নি (ওয়াক-ইন / পিন নেই)' : 'Location not available (walk-in / no map pin)');
    const secondaryAddress =
      stop.formattedAddress && stop.formattedAddress.trim() && stop.formattedAddress !== primaryAddress
        ? stop.formattedAddress
        : '';

    return (
      <div key={kind} className={compact ? 'p-3.5 space-y-2.5 bg-[#FCFBF8]' : 'p-4 space-y-3 bg-[#FCFBF8]'}>
        {/* Quiet unboxed metadata line */}
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
          <span className="inline-flex items-center gap-1.5 font-bold text-[#0F172A]">
            <MapPin
              className={`w-3.5 h-3.5 shrink-0 ${
                kind === 'pickup' ? 'text-blue-700' : 'text-emerald-700'
              }`}
            />
            <span>{legHeading}</span>
          </span>

          {routeDistanceKm !== null ? (
            <>
              <span className="text-[#94A3B8]" aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 font-mono tabular-nums font-semibold text-[#334155]">
                <span>{fmtDigits(routeDistanceKm.toFixed(1))} {isBn ? 'কিমি' : 'km'}</span>
                {routeDurationMin !== null && (
                  <>
                    <span className="text-[#94A3B8]" aria-hidden="true">·</span>
                    <Clock className="w-3 h-3 text-[#64748B]" />
                    <span>{formatRouteDuration(routeDurationMin, isBn)}</span>
                  </>
                )}
              </span>
            </>
          ) : zoneDistanceKm !== null ? (
            <>
              <span className="text-[#94A3B8]" aria-hidden="true">·</span>
              <span className="font-mono tabular-nums font-semibold text-[#475569]">
                {fmtDigits(zoneDistanceKm.toFixed(1))} {isBn ? 'কিমি (সরাসরি)' : 'km direct'}
              </span>
            </>
          ) : (
            <>
              <span className="text-[#94A3B8]" aria-hidden="true">·</span>
              <span className="text-[#64748B]">
                {isBn ? 'অবস্থান পাওয়া যায়নি' : 'Location not available'}
              </span>
            </>
          )}

          {zoneEval?.hasCoordinates && (
            <>
              <span className="text-[#94A3B8]" aria-hidden="true">·</span>
              <span
                className={`inline-flex items-center gap-1 font-semibold ${
                  zoneEval.isInsideFreeZone ? 'text-emerald-700' : 'text-amber-700'
                }`}
              >
                {zoneEval.isInsideFreeZone ? (
                  <>
                    <CheckCircle2 className="w-3 h-3 shrink-0" />
                    <span>{isBn ? 'ফ্রি জোন' : 'Free Zone'}</span>
                  </>
                ) : (
                  <>
                    <AlertTriangle className="w-3 h-3 shrink-0" />
                    <span>{isBn ? 'জোনের বাইরে' : 'Outside Free Zone'}</span>
                  </>
                )}
              </span>
            </>
          )}
        </div>

        {/* Address details */}
        <div className="space-y-0.5">
          <p className="text-sm font-bold text-[#0F172A] leading-snug break-words">
            {primaryAddress}
          </p>
          {secondaryAddress && (
            <p className="text-xs text-[#475569] leading-relaxed break-words">
              {secondaryAddress}
            </p>
          )}
          {hasPin && (
            <p className="text-[11px] text-[#64748B] font-mono tabular-nums pt-0.5">
              {stop.lat.toFixed(5)}, {stop.lng.toFixed(5)}
            </p>
          )}
        </div>

        {/* Single pair of Free Google Maps navigation links when location exists */}
        {canNavigate ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-0.5">
            <a
              href={directNavUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[44px] inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl bg-[#1E293B] hover:bg-[#0F172A] text-[#FCFBF8] font-semibold text-xs transition-colors"
            >
              <Navigation className="w-3.5 h-3.5 shrink-0" />
              <span>{isBn ? 'গুগল ম্যাপস নেভিগেশন' : 'Navigate'}</span>
            </a>
            <a
              href={workshopNavUrl}
              target="_blank"
              rel="noopener noreferrer"
              title={isBn ? 'ওয়ার্কশপ থেকে রুট দেখুন' : 'View route from Workshop in Google Maps'}
              className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-[#C5CBD4] bg-[#F6F4EF] hover:bg-[#EFECE6] text-[#0F172A] font-semibold text-xs transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
              <span>{isBn ? 'ওয়ার্কশপ থেকে রুট' : 'Workshop Route'}</span>
            </a>
          </div>
        ) : (
          <div className="rounded-xl bg-[#F6F4EF] border border-[#DCE0E6] px-3 py-2 text-xs text-[#64748B]">
            {isBn
              ? 'এই অর্ডারে কোনো ম্যাপ পিন বা ঠিকানা সংরক্ষিত নেই (ওয়াক-ইন অর্ডার)।'
              : 'No map pin or street coordinates are saved for this order (walk-in order).'}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="rounded-2xl border border-[#DCE0E6] bg-[#F6F4EF] overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 px-4 py-2.5 bg-[#F6F4EF] border-b border-[#DCE0E6]">
        <div className="flex items-center gap-2 min-w-0">
          <RouteIcon className="w-4 h-4 text-[#1E293B] shrink-0" />
          <span className="text-xs font-bold text-[#0F172A] truncate">
            {isBn ? 'রুট ও নেভিগেশন' : 'Route & Navigation'}
          </span>
        </div>
        {workshop?.name && (
          <span className="text-[11px] font-medium text-[#64748B] truncate">
            {workshop.name}
          </span>
        )}
      </div>

      {/* Active Leg Row(s) */}
      <div className="divide-y divide-[#DCE0E6]">
        {showPickup && pickup && renderLegRow('pickup', pickup, pickupZoneEval)}
        {showDelivery && delivery && renderLegRow('delivery', delivery, deliveryZoneEval)}
        {!showPickup && !showDelivery && (
          <div className="p-4 bg-[#FCFBF8] text-xs text-[#64748B]">
            {isBn
              ? 'অবস্থান পাওয়া যায়নি — এই অর্ডারে কোনো ঠিকানা বা ম্যাপ পিন নেই।'
              : 'Location not available — no address or map pin is saved for this order.'}
          </div>
        )}
      </div>
    </div>
  );
};
