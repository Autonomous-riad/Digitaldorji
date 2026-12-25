import React from 'react';
import { useTailor } from '../../context/TailorContext';
import { toBengaliNumerals } from '../../utils/currency';
import { ViewportPortal } from '../common/ViewportPortal';
import { Printer, Scissors, X, Calendar, Ruler, FileText } from 'lucide-react';

interface AdminJobSlipPrintProps {
  order: any;
  onClose: () => void;
}

const MEASUREMENT_LABELS: Record<string, { en: string; bn: string }> = {
  chest: { en: 'Chest', bn: 'বুক' },
  waist: { en: 'Waist', bn: 'কোমর' },
  shoulder: { en: 'Shoulder', bn: 'কাঁধ' },
  sleeve: { en: 'Sleeve', bn: 'হাতা' },
  sleeve_length: { en: 'Sleeve Length', bn: 'হাতার লম্বা' },
  length: { en: 'Length', bn: 'লম্বা' },
  body_length: { en: 'Body Length', bn: 'বডির লম্বা' },
  neck: { en: 'Neck', bn: 'গলা' },
  collar: { en: 'Collar', bn: 'কলার' },
  cuff: { en: 'Cuff', bn: 'কাফ' },
  armhole: { en: 'Armhole', bn: 'বগল' },
  hip: { en: 'Hip', bn: 'হিপ' },
  pant_length: { en: 'Pant Length', bn: 'প্যান্টের লম্বা' },
  thigh: { en: 'Thigh', bn: 'থাই' },
  knee: { en: 'Knee', bn: 'হাঁটু' },
  bottom_flare: { en: 'Bottom Flare', bn: 'মুহুরি' },
  hem: { en: 'Hem', bn: 'নিচের ঘের' },
  inseam: { en: 'Inseam', bn: 'ইনসিম' },
  bust: { en: 'Bust', bn: 'বুক' },
  kameez_length: { en: 'Kameez Length', bn: 'কামিজের লম্বা' },
  salwar_length: { en: 'Salwar Length', bn: 'সালোয়ারের লম্বা' },
  blouse_length: { en: 'Blouse Length', bn: 'ব্লাউজের লম্বা' }
};

export const AdminJobSlipPrint: React.FC<AdminJobSlipPrintProps> = ({ order, onClose }) => {
  const { lang, t, shopSettings } = useTailor();
  const isBn = lang === 'bn';
  const fmtNum = (val: number | string) => (isBn ? toBengaliNumerals(val) : String(val));

  if (!order) return null;

  const garmentName = isBn
    ? order.garment?.nameBn || order.garment?.nameEn || 'কাস্টম পোশাক'
    : order.garment?.nameEn || 'Custom Garment';

  const measurementsObj = order.measurements && typeof order.measurements === 'object' ? order.measurements : {};
  const measurementEntries = Object.entries(measurementsObj).filter(
    ([, v]) => v !== null && v !== undefined && String(v).trim() !== ''
  );

  const styleEntries: Array<{ label: string; value: string }> = [];
  const rawStyles = order.customizations || order.selectedOptions || order.styleSelections;
  if (Array.isArray(rawStyles)) {
    rawStyles.forEach((item: any) => {
      if (!item) return;
      const label = isBn ? item.groupNameBn || item.groupNameEn || item.label : item.groupNameEn || item.label;
      const value = isBn ? item.optionNameBn || item.optionNameEn || item.value : item.optionNameEn || item.value;
      if (label && value) styleEntries.push({ label: String(label), value: String(value) });
    });
  } else if (rawStyles && typeof rawStyles === 'object') {
    Object.entries(rawStyles).forEach(([k, v]) => {
      if (v === null || v === undefined || v === '') return;
      const label = k.replace(/_/g, ' ');
      if (typeof v === 'object') {
        const obj: any = v;
        const val = isBn
          ? obj.nameBn || obj.labelBn || obj.nameEn || obj.label || obj.value
          : obj.nameEn || obj.labelEn || obj.label || obj.value;
        if (val) styleEntries.push({ label, value: String(val) });
      } else {
        styleEntries.push({ label, value: String(v) });
      }
    });
  }

  const getMeasLabel = (key: string) => {
    const norm = key.toLowerCase().replace(/[\s-]+/g, '_');
    const match = MEASUREMENT_LABELS[norm];
    if (match) return isBn ? match.bn : match.en;
    return key.replace(/_/g, ' ');
  };

  const urgencyLabel =
    order.urgency === 'urgent'
      ? t('URGENT (Priority)', 'জরুরি (আর্জেন্ট)')
      : order.urgency === 'express'
      ? t('EXPRESS', 'এক্সপ্রেস')
      : t('Standard', 'সাধারণ');

  const dueDateDisplay = order.estimatedDeliveryDate
    ? new Date(order.estimatedDeliveryDate).toLocaleDateString(isBn ? 'bn-BD' : 'en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric'
      })
    : t('Standard Schedule', 'সাধারণ সময়সূচি');

  const handlePrint = () => {
    window.print();
  };

  return (
    <ViewportPortal onClose={onClose}>
      {/* Screen Modal Overlay */}
      <div className="fixed inset-0 z-[80] flex items-center justify-center p-3 sm:p-6 print:hidden" role="dialog" aria-modal="true">
        <div className="fixed inset-0 bg-[#0F172A]/60 backdrop-blur-xs" onClick={onClose} />
        <div className="relative z-10 w-full max-w-2xl bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
          <div className="px-5 py-3.5 bg-[#F6F4EF] border-b border-[#DCE0E6] flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Scissors className="w-4 h-4 text-[#1E293B]" />
              <div>
                <h2 className="text-sm font-bold text-[#0F172A]">
                  {t('Workshop Tailor Job Slip (No Prices)', 'ওয়ার্কশপ দর্জি জব স্লিপ (মূল্যবিহীন)')}
                </h2>
                <p className="text-[11px] text-[#475569]">
                  {t('Cutting table & stitching card — hides billing totals for workshop staff.', 'কাটিং টেবিল ও কারিগরদের জন্য — এতে বিলের কোনো টাকা দেখানো হয় না।')}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handlePrint}
                className="min-h-[38px] px-4 py-1.5 rounded-xl bg-[#1E293B] hover:bg-[#0F172A] text-[#FCFBF8] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                <span>{t('Print Job Slip', 'জব স্লিপ প্রিন্ট')}</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="w-9 h-9 rounded-xl flex items-center justify-center text-[#334155] hover:bg-[#EFECE6] cursor-pointer"
                aria-label={t('Close', 'বন্ধ করুন')}
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          <div className="p-5 overflow-y-auto bg-white space-y-5 text-sm text-[#0F172A]">
            {/* Preview Card */}
            <div className="border-2 border-[#0F172A] rounded-xl p-5 space-y-4">
              <div className="flex items-start justify-between gap-4 border-b-2 border-[#0F172A] pb-3">
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-[#475569]">
                    {shopSettings?.shopName || 'Digital Dorji'} · {t('WORKSHOP JOB SLIP', 'কারখানা জব স্লিপ')}
                  </div>
                  <div className="text-2xl font-mono font-extrabold text-[#0F172A] mt-0.5">
                    {order.orderNumber}
                  </div>
                </div>
                <div className="text-right text-xs space-y-1">
                  <div className="font-bold uppercase px-2.5 py-1 border border-[#0F172A] rounded-md inline-block">
                    {urgencyLabel}
                  </div>
                  <div className="flex items-center justify-end gap-1 text-[#334155] font-semibold">
                    <Calendar className="w-3.5 h-3.5" />
                    <span>{t('Due:', 'ডেলিভারি:')} {dueDateDisplay}</span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs border-b border-slate-300 pb-3">
                <div>
                  <div className="text-[#64748B] font-semibold uppercase text-[10px]">{t('Customer', 'গ্রাহক')}</div>
                  <div className="font-bold text-sm">{order.customerName}</div>
                  {order.assignedTailor && (
                    <div className="text-[#334155] mt-0.5">
                      {t('Assigned Tailor:', 'দায়িত্বপ্রাপ্ত কারিগর:')} <strong>{order.assignedTailor}</strong>
                    </div>
                  )}
                </div>
                <div>
                  <div className="text-[#64748B] font-semibold uppercase text-[10px]">{t('Garment & Fabric', 'পোশাক ও কাপড়')}</div>
                  <div className="font-bold text-sm">{garmentName}</div>
                  {order.fabricDetails?.fabricType && (
                    <div className="text-[#334155] mt-0.5">
                      {order.fabricDetails.fabricType}
                      {order.fabricDetails.colorName ? ` · ${order.fabricDetails.colorName}` : ''}
                      {order.fabricDetails.lengthGaz > 0 ? ` · ${fmtNum(order.fabricDetails.lengthGaz)} ${t('Gaz', 'গজ')}` : ''}
                    </div>
                  )}
                </div>
              </div>

              {/* Measurements Grid */}
              <div className="space-y-2">
                <div className="text-xs font-bold uppercase flex items-center gap-1.5 text-[#0F172A]">
                  <Ruler className="w-3.5 h-3.5" />
                  <span>{t('Cutting Measurements (Inches)', 'কাটিং পরিমাপ (ইঞ্চি)')}</span>
                </div>
                {measurementEntries.length > 0 ? (
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                    {measurementEntries.map(([k, v]) => (
                      <div key={k} className="border border-slate-400 rounded-lg p-2 bg-slate-50/60">
                        <div className="text-[11px] text-[#475569] capitalize">{getMeasLabel(k)}</div>
                        <div className="font-mono font-extrabold text-base text-[#0F172A]">
                          {fmtNum(String(v))}"
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-xs text-[#475569] italic border border-dashed border-slate-300 rounded-lg p-3">
                    {order.measurementMethod === 'reference_sample'
                      ? t('Copy exact measurements from customer sample garment.', 'গ্রাহকের দেয়া স্যাম্পল পোশাক থেকে হুবহু মাপ নিন।')
                      : t('No numeric measurements recorded.', 'কোনো সংখ্যাগত মাপ যুক্ত করা হয়নি।')}
                  </div>
                )}
              </div>

              {/* Style Customizations */}
              {styleEntries.length > 0 && (
                <div className="space-y-1.5 pt-2 border-t border-slate-300">
                  <div className="text-xs font-bold uppercase text-[#0F172A]">
                    {t('Design & Collar / Cuff Specifications', 'ডিজাইন, কলার ও কাফ নির্দেশনা')}
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    {styleEntries.map((s, idx) => (
                      <div key={idx} className="border border-slate-300 rounded-lg px-2.5 py-1.5">
                        <span className="text-[#475569] capitalize">{s.label}: </span>
                        <strong className="text-[#0F172A]">{s.value}</strong>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Tailor Instructions */}
              <div className="space-y-1 pt-2 border-t border-slate-300">
                <div className="text-xs font-bold uppercase flex items-center gap-1.5 text-[#0F172A]">
                  <FileText className="w-3.5 h-3.5" />
                  <span>{t('Tailor / Cutting Notes', 'দর্জির বিশেষ নোট')}</span>
                </div>
                <div className="min-h-[48px] p-2.5 border border-slate-300 rounded-lg text-xs text-[#0F172A] whitespace-pre-wrap">
                  {order.tailorNotes || order.specialInstructions || t('Follow standard atelier finish and QC check.', 'স্ট্যান্ডার্ড কারখানা ফিনিশিং ও মান যাচাই অনুসরণ করুন।')}
                </div>
              </div>

              {/* Workshop Sign-Off Strip */}
              <div className="grid grid-cols-3 gap-3 pt-3 border-t border-slate-300 text-[11px] text-[#475569]">
                <div className="border-t border-slate-400 pt-1">{t('Cutting Master Sign', 'কাটিং মাস্টার স্বাক্ষর')}</div>
                <div className="border-t border-slate-400 pt-1">{t('Stitcher Sign', 'সেলাই কারিগর স্বাক্ষর')}</div>
                <div className="border-t border-slate-400 pt-1">{t('QC & Ironing Sign', 'মান যাচাই ও ইস্ত্রি')}</div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Dedicated Print-Only Price-Free Workshop Sheet */}
      <div className="hidden print:block fixed inset-0 bg-white text-black p-6 z-[9999]">
        <div className="border-2 border-black p-5 space-y-4">
          <div className="flex items-start justify-between border-b-2 border-black pb-3">
            <div>
              <div className="text-xs font-bold uppercase">
                {shopSettings?.shopName || 'Digital Dorji'} — WORKSHOP TAILOR JOB SLIP (NO PRICES)
              </div>
              <div className="text-2xl font-mono font-bold mt-1">{order.orderNumber}</div>
            </div>
            <div className="text-right text-xs">
              <div className="font-bold uppercase border border-black px-2 py-0.5 inline-block">{urgencyLabel}</div>
              <div className="mt-1 font-semibold">Due: {dueDateDisplay}</div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 text-xs border-b border-gray-400 pb-3">
            <div>
              <div><strong>Customer:</strong> {order.customerName}</div>
              {order.assignedTailor && <div><strong>Tailor:</strong> {order.assignedTailor}</div>}
            </div>
            <div>
              <div><strong>Garment:</strong> {garmentName}</div>
              {order.fabricDetails?.fabricType && (
                <div>
                  <strong>Fabric:</strong> {order.fabricDetails.fabricType}
                  {order.fabricDetails.colorName ? ` · ${order.fabricDetails.colorName}` : ''}
                  {order.fabricDetails.lengthGaz > 0 ? ` · ${order.fabricDetails.lengthGaz} Gaz` : ''}
                </div>
              )}
            </div>
          </div>

          {measurementEntries.length > 0 && (
            <div className="border-b border-gray-400 pb-3">
              <div className="text-xs font-bold uppercase mb-2">Cutting Measurements (Inches)</div>
              <div className="grid grid-cols-4 gap-2">
                {measurementEntries.map(([k, v]) => (
                  <div key={k} className="border border-gray-500 p-2">
                    <div className="text-[11px] capitalize">{getMeasLabel(k)}</div>
                    <div className="font-mono font-bold text-base">{String(v)}"</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {styleEntries.length > 0 && (
            <div className="border-b border-gray-400 pb-3 text-xs">
              <div className="font-bold uppercase mb-1">Style & Design Specs</div>
              <div className="grid grid-cols-2 gap-1.5">
                {styleEntries.map((s, idx) => (
                  <div key={idx}>
                    <span className="capitalize">{s.label}:</span> <strong>{s.value}</strong>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="border-b border-gray-400 pb-3 text-xs">
            <div className="font-bold uppercase mb-1">Tailor Notes</div>
            <div className="min-h-[40px]">{order.tailorNotes || order.specialInstructions || '—'}</div>
          </div>

          <div className="grid grid-cols-3 gap-6 pt-6 text-[11px]">
            <div className="border-t border-black pt-1">Cutting Master</div>
            <div className="border-t border-black pt-1">Stitching Artisan</div>
            <div className="border-t border-black pt-1">QC & Ironing</div>
          </div>
        </div>
      </div>
    </ViewportPortal>
  );
};
