import React, { useEffect, useState } from 'react';
import { adminApi } from '../../services/api';
import { useTailor } from '../../context/TailorContext';
import { useAuth } from '../../context/AuthContext';
import { hasPermission } from '../../utils/permissions';
import { toBengaliNumerals } from '../../utils/currency';
import { toast } from 'sonner';
import { Scissors, RefreshCw, ChevronRight, User, CheckCircle2, Sparkles } from 'lucide-react';

type MobileColumnFilter = 'all' | 'cutting' | 'stitching' | 'qc';

export const AdminProduction: React.FC = () => {
  const { lang, t } = useTailor();
  const { user } = useAuth();
  const canManageWorkshop =
    user?.role === 'admin' ||
    hasPermission(user, 'orders', 'edit') ||
    user?.permissions?.canFollowUpOrders !== false;

  const isBn = lang === 'bn';
  const fmtNum = (val: number | string) => (isBn ? toBengaliNumerals(val) : String(val));

  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [mobileColumn, setMobileColumn] = useState<MobileColumnFilter>('all');

  const fetchProduction = async () => {
    setLoading(true);
    try {
      const res = await adminApi.getProduction();
      setData(res);
    } catch (err) {
      console.error('Failed to load production floor:', err);
      toast.error(t('Could not load workshop floor.', 'সেলাই ওয়ার্কশপের তথ্য লোড করা যায়নি।'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchProduction();
  }, []);

  const handleAssignArtisan = async (orderId: string, artisanName: string) => {
    if (!canManageWorkshop) {
      toast.error(t('You do not have permission to assign artisans.', 'কারিগর নিয়োগ করার অনুমতি আপনার নেই।'));
      return;
    }
    setBusyOrderId(orderId);
    try {
      await adminApi.assignArtisan(orderId, artisanName);
      toast.success(
        artisanName
          ? t(`Assigned ${artisanName}`, `${artisanName}-কে নিয়োগ দেওয়া হয়েছে`)
          : t('Artisan unassigned', 'কারিগর অপসারণ করা হয়েছে')
      );
      await fetchProduction();
    } catch (err: any) {
      console.error('Failed to assign artisan:', err);
      toast.error(err.message || t('Could not assign artisan.', 'কারিগর নিয়োগ করা যায়নি।'));
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleAdvanceStage = async (orderId: string, nextStage: string, successLabelEn: string, successLabelBn: string) => {
    if (!canManageWorkshop) {
      toast.error(t('You do not have permission to advance workshop stages.', 'ধাপ পরিবর্তন করার অনুমতি আপনার নেই।'));
      return;
    }
    setBusyOrderId(orderId);
    try {
      await adminApi.updateOrderStage(orderId, nextStage);
      toast.success(t(successLabelEn, successLabelBn));
      await fetchProduction();
    } catch (err: any) {
      console.error('Failed to advance stage:', err);
      toast.error(err.message || t('Could not update workshop stage.', 'ধাপ আপডেট করা যায়নি।'));
    } finally {
      setBusyOrderId(null);
    }
  };

  if (loading && !data) {
    return (
      <div className="p-8 flex flex-col items-center justify-center text-[#475569] min-h-[340px]">
        <RefreshCw className="w-7 h-7 animate-spin text-[#1E293B] mb-3" />
        <span className="text-sm font-medium">
          {t('Loading workshop queues...', 'ওয়ার্কশপের কাজের তালিকা লোড হচ্ছে...')}
        </span>
      </div>
    );
  }

  const cuttingQueue = data?.cuttingQueue || [];
  const stitchingQueue = data?.stitchingQueue || [];
  const qcQueue = data?.qcQueue || [];
  const artisans = data?.artisans || [];

  const getGarmentName = (item: any) =>
    isBn
      ? item.garment?.nameBn || item.garment?.nameEn || 'কাস্টম পোশাক'
      : item.garment?.nameEn || 'Custom Garment';

  const showCutting = mobileColumn === 'all' || mobileColumn === 'cutting';
  const showStitching = mobileColumn === 'all' || mobileColumn === 'stitching';
  const showQc = mobileColumn === 'all' || mobileColumn === 'qc';

  return (
    <div className="space-y-5 w-full min-w-0">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold font-serif-title text-[#0F172A] flex items-center gap-2">
            <Scissors className="w-5 h-5 text-[#1E293B]" />
            <span>{t('Workshop Floor', 'সেলাই ও কাটিং ওয়ার্কশপ')}</span>
          </h1>
          <p className="text-xs text-[#475569] mt-1">
            {t(
              'Assign cutting masters, track active stitching, and dispatch inspected garments.',
              'কাটিং টেবিল, সেলাই কারিগর নিয়োগ এবং মান যাচাইয়ের পর ডেলিভারি প্রস্তুত করুন।'
            )}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {!canManageWorkshop && (
            <span className="px-3 py-1.5 bg-[#FEF3C7] border border-[#FDE68A] text-[#92400E] rounded-xl text-xs font-semibold">
              {t('View Only', 'শুধুমাত্র দেখার অনুমতি')}
            </span>
          )}
          <button
            type="button"
            onClick={fetchProduction}
            className="min-h-[42px] px-3.5 py-2 bg-[#FCFBF8] hover:bg-[#EFECE6] text-[#0F172A] rounded-xl border border-[#C5CBD4] cursor-pointer flex items-center gap-1.5 text-xs font-semibold transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{t('Refresh', 'রিফ্রেশ')}</span>
          </button>
        </div>
      </div>

      {/* Mobile Stage Switcher (< lg) */}
      <div className="lg:hidden flex items-center gap-1.5 overflow-x-auto no-scrollbar bg-[#FCFBF8] p-1.5 rounded-2xl border border-[#DCE0E6] text-xs">
        {[
          { id: 'all', label: `${t('All', 'সব')} (${fmtNum(cuttingQueue.length + stitchingQueue.length + qcQueue.length)})` },
          { id: 'cutting', label: `${t('Cutting', 'কাটিং')} (${fmtNum(cuttingQueue.length)})` },
          { id: 'stitching', label: `${t('Stitching', 'সেলাই')} (${fmtNum(stitchingQueue.length)})` },
          { id: 'qc', label: `${t('QC & Iron', 'মান যাচাই')} (${fmtNum(qcQueue.length)})` }
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setMobileColumn(tab.id as MobileColumnFilter)}
            className={`min-h-[40px] px-3.5 py-2 rounded-xl font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              mobileColumn === tab.id ? 'bg-[#1E293B] text-[#FCFBF8]' : 'text-[#334155] hover:bg-[#EFECE6]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* 3 Workstation Columns */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 sm:gap-6">
        {/* Workstation 1: Cutting Table */}
        <div className={`${showCutting ? 'block' : 'hidden lg:block'} bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-4 sm:p-5 space-y-4`}>
          <div className="flex items-center justify-between border-b border-[#DCE0E6] pb-3">
            <h2 className="text-sm font-bold text-[#0F172A]">{t('1. Cutting Table', '১. কাটিং টেবিল')}</h2>
            <span className="px-2.5 py-0.5 rounded-lg text-xs font-mono tabular-nums font-bold bg-[#EFECE6] text-[#0F172A] border border-[#DCE0E6]">
              {fmtNum(cuttingQueue.length)}
            </span>
          </div>

          <div className="space-y-3">
            {cuttingQueue.length === 0 ? (
              <p className="text-xs text-[#475569] text-center py-8">
                {t('No garments waiting for cutting.', 'কাটিং টেবিলে কোনো পোশাক অপেক্ষমাণ নেই।')}
              </p>
            ) : (
              cuttingQueue.map((item: any) => {
                const isShopFab = item.orderType === 'fabric_and_tailoring' || item.fabricDetails?.fabricSource === 'shop_fabric';
                const isBusy = busyOrderId === item.id;
                return (
                  <div key={item.id} className="p-3.5 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6] space-y-2.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-mono font-bold text-[#1E293B]">{item.orderNumber}</span>
                      <span className="text-[11px] font-semibold text-[#475569]">
                        {isShopFab ? t('Shop Fabric', 'দোকানের কাপড়') : t('Customer Fabric', 'গ্রাহকের কাপড়')}
                      </span>
                    </div>

                    <p className="text-sm text-[#0F172A] font-bold">
                      {item.customerName}{' '}
                      <span className="text-[#475569] font-medium">· {getGarmentName(item)}</span>
                    </p>

                    {item.fabricDetails?.fabricType && (
                      <p className="text-xs text-[#475569] font-mono tabular-nums">
                        {item.fabricDetails.fabricType} ({fmtNum(item.fabricDetails.lengthGaz || 2.5)} {t('Gaz', 'গজ')})
                      </p>
                    )}

                    <div className="pt-2.5 border-t border-[#DCE0E6] flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2">
                      <select
                        value={item.assignedTailor || ''}
                        disabled={isBusy || !canManageWorkshop}
                        onChange={(e) => handleAssignArtisan(item.id, e.target.value)}
                        className="min-h-[40px] flex-1 bg-[#FCFBF8] border border-[#C5CBD4] text-xs text-[#0F172A] font-medium rounded-xl px-2.5 py-1.5 focus:outline-none focus:border-[#1E293B] disabled:opacity-50"
                      >
                        <option value="">{t('Select Master...', 'কারিগর নির্বাচন...')}</option>
                        {artisans.map((a: any) => (
                          <option key={a.id} value={a.name}>
                            {a.name} ({a.role})
                          </option>
                        ))}
                      </select>

                      <button
                        type="button"
                        disabled={isBusy || !canManageWorkshop}
                        onClick={() =>
                          handleAdvanceStage(
                            item.id,
                            'stitching_in_progress',
                            'Moved to stitching line',
                            'সেলাই লাইনে পাঠানো হয়েছে'
                          )
                        }
                        className="min-h-[40px] px-3.5 py-2 bg-[#1E293B] hover:bg-[#0F172A] text-[#FCFBF8] text-xs font-semibold rounded-xl cursor-pointer flex items-center justify-center gap-1 shrink-0 disabled:opacity-50 transition-colors"
                      >
                        <span>{isBusy ? t('Updating...', 'হচ্ছে...') : t('Move to Stitch', 'সেলাইয়ে পাঠান')}</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Workstation 2: Stitching Line */}
        <div className={`${showStitching ? 'block' : 'hidden lg:block'} bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-4 sm:p-5 space-y-4`}>
          <div className="flex items-center justify-between border-b border-[#DCE0E6] pb-3">
            <h2 className="text-sm font-bold text-[#0F172A]">{t('2. Stitching Line', '২. সেলাই লাইন')}</h2>
            <span className="px-2.5 py-0.5 rounded-lg text-xs font-mono tabular-nums font-bold bg-[#EFECE6] text-[#0F172A] border border-[#DCE0E6]">
              {fmtNum(stitchingQueue.length)}
            </span>
          </div>

          <div className="space-y-3">
            {stitchingQueue.length === 0 ? (
              <p className="text-xs text-[#475569] text-center py-8">
                {t('No garments currently on sewing machines.', 'এই মুহূর্তে কোনো পোশাক সেলাই হচ্ছে না।')}
              </p>
            ) : (
              stitchingQueue.map((item: any) => {
                const isShopFab = item.orderType === 'fabric_and_tailoring' || item.fabricDetails?.fabricSource === 'shop_fabric';
                const isBusy = busyOrderId === item.id;
                return (
                  <div key={item.id} className="p-3.5 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6] space-y-2.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-mono font-bold text-[#1E293B]">{item.orderNumber}</span>
                      <span className="text-[11px] font-semibold text-[#475569]">
                        {isShopFab ? t('Shop Fabric', 'দোকানের কাপড়') : t('Customer Fabric', 'গ্রাহকের কাপড়')}
                      </span>
                    </div>

                    <p className="text-sm text-[#0F172A] font-bold">
                      {item.customerName}{' '}
                      <span className="text-[#475569] font-medium">· {getGarmentName(item)}</span>
                    </p>

                    <p className="text-xs text-[#475569]">
                      {t('Notes', 'নোট')}: {item.tailorNotes || t('Standard fitting', 'সাধারণ ফিটিং')}
                    </p>

                    <div className="pt-2.5 border-t border-[#DCE0E6] flex items-center justify-between gap-2">
                      <span className="text-xs text-[#334155] font-semibold truncate flex items-center gap-1.5">
                        <User className="w-3.5 h-3.5 text-[#475569] shrink-0" />
                        <span className="truncate">{item.assignedTailor || t('Unassigned', 'নির্ধারিত নয়')}</span>
                      </span>

                      <button
                        type="button"
                        disabled={isBusy || !canManageWorkshop}
                        onClick={() =>
                          handleAdvanceStage(
                            item.id,
                            'quality_and_ironing',
                            'Moved to QC & ironing',
                            'মান যাচাই ও ইস্ত্রিতে পাঠানো হয়েছে'
                          )
                        }
                        className="min-h-[40px] px-3.5 py-2 bg-[#1E293B] hover:bg-[#0F172A] text-[#FCFBF8] text-xs font-semibold rounded-xl cursor-pointer flex items-center gap-1 shrink-0 disabled:opacity-50 transition-colors"
                      >
                        <span>{isBusy ? t('Updating...', 'হচ্ছে...') : t('To QC & Iron', 'মান যাচাইয়ে পাঠান')}</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Workstation 3: Quality Check & Ironing */}
        <div className={`${showQc ? 'block' : 'hidden lg:block'} bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-4 sm:p-5 space-y-4`}>
          <div className="flex items-center justify-between border-b border-[#DCE0E6] pb-3">
            <h2 className="text-sm font-bold text-[#0F172A]">{t('3. QC & Ironing', '৩. মান যাচাই ও ইস্ত্রি')}</h2>
            <span className="px-2.5 py-0.5 rounded-lg text-xs font-mono tabular-nums font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
              {fmtNum(qcQueue.length)}
            </span>
          </div>

          <div className="space-y-3">
            {qcQueue.length === 0 ? (
              <p className="text-xs text-[#475569] text-center py-8">
                {t('No garments waiting for inspection.', 'মান যাচাইয়ের জন্য কোনো পোশাক অপেক্ষমাণ নেই।')}
              </p>
            ) : (
              qcQueue.map((item: any) => {
                const isBusy = busyOrderId === item.id;
                return (
                  <div key={item.id} className="p-3.5 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6] space-y-2.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-mono font-bold text-[#1E293B]">{item.orderNumber}</span>
                      <span className="text-[11px] text-[#475569] font-semibold truncate">{getGarmentName(item)}</span>
                    </div>

                    <p className="text-sm text-[#0F172A] font-bold">{item.customerName}</p>

                    <div className="pt-2.5 border-t border-[#DCE0E6] flex items-center justify-between gap-2">
                      <span className="text-xs text-[#334155] font-medium truncate">
                        {t('Inspector', 'পরিদর্শক')}:{' '}
                        {item.assignedInspector || item.assignedTailor || t('Unassigned', 'নির্ধারিত নয়')}
                      </span>
                      <button
                        type="button"
                        disabled={isBusy || !canManageWorkshop}
                        onClick={() =>
                          handleAdvanceStage(
                            item.id,
                            'out_for_delivery',
                            'Dispatched for delivery',
                            'ডেলিভারির জন্য পাঠানো হয়েছে'
                          )
                        }
                        className="min-h-[40px] px-3.5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-xl cursor-pointer flex items-center gap-1 shrink-0 disabled:opacity-50 transition-colors"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>{isBusy ? t('Updating...', 'হচ্ছে...') : t('Dispatch', 'ডেলিভারিতে পাঠান')}</span>
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
