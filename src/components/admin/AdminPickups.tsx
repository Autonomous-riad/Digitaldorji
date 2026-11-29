import React, { useEffect, useState } from 'react';
import { adminApi } from '../../services/api';
import { useTailor } from '../../context/TailorContext';
import { Truck, Search, MapPin, Phone, Calendar, CheckCircle2, User, RefreshCw } from 'lucide-react';

export const AdminPickups: React.FC<{ embedded?: boolean }> = ({ embedded = false }) => {
  const { t } = useTailor();
  const [pickups, setPickups] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchPickups = async () => {
    setLoading(true);
    try {
      const res = await adminApi.getPickups();
      setPickups(res.pickups || []);
    } catch (err) {
      console.error('Failed to load pickups:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPickups();
  }, []);

  const handleUpdateStatus = async (id: string, status: string) => {
    try {
      await adminApi.updatePickup(id, status);
      setPickups(prev => prev.map(p => p.id === id ? { ...p, status } : p));
    } catch (err) {
      console.error('Failed to update pickup:', err);
    }
  };

  return (
    <div className="space-y-6">
      {!embedded ? (
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold font-serif-title text-slate-950 flex items-center gap-2">
              <Truck className="w-5 h-5 text-indigo-700" />
              <span>{t('3km Fabric Pickup Logistics & Dispatch', '৩ কি.মি. ডোরস্টেপ কাপড় সংগ্রহ')}</span>
            </h1>
            <p className="text-xs text-slate-600 mt-1">
              {t('Assign local riders to collect unstitched fabric from customer homes within the 3km Oxygen, Chattogram zone.', 'অক্সিজেন, চট্টগ্রাম ৩ কি.মি. এলাকার গ্রাহকদের বাসা থেকে কাপড় সংগ্রহের জন্য রাইডার নিয়ন্ত্রণ করুন।')}
            </p>
          </div>

          <button
            onClick={fetchPickups}
            className="p-2 bg-white hover:bg-slate-100 text-slate-700 rounded-xl border border-slate-200 cursor-pointer flex items-center gap-1.5 text-xs shadow-xs"
          >
            <RefreshCw className="w-3.5 h-3.5 text-slate-700" />
            <span>{t('Refresh', 'রিফ্রেশ')}</span>
          </button>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs text-purple-950/75 font-medium">
            {t('Doorstep fabric collection requests within the 3km Oxygen, Chattogram pickup radius.', 'অক্সিজেন, চট্টগ্রাম ৩ কি.মি. এলাকার কাপড় সংগ্রহের অনুরোধসমূহ।')}
          </p>
          <button
            onClick={fetchPickups}
            className="px-3 py-1.5 bg-cream-50 hover:bg-cream-200 text-purple-950 rounded-xl border border-cream-300 cursor-pointer flex items-center gap-1.5 text-xs font-semibold shadow-xs shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5 text-purple-950" />
            <span>{t('Refresh', 'রিফ্রেশ')}</span>
          </button>
        </div>
      )}

      {!loading && pickups.length === 0 ? (
        <div className="bg-cream-50 rounded-2xl border border-cream-300 p-10 text-center space-y-2 shadow-xs">
          <Truck className="w-8 h-8 text-purple-900/40 mx-auto" />
          <p className="text-sm font-bold text-purple-950">
            {t('No fabric pickups scheduled right now', 'বর্তমানে কোনো কাপড় পিকআপ শিডিউল নেই')}
          </p>
          <p className="text-xs text-purple-950/65">
            {t('New doorstep fabric collection requests from local customers will appear here automatically.', 'লোকাল গ্রাহকদের নতুন কাপড় সংগ্রহের অনুরোধ এখানে স্বয়ংক্রিয়ভাবে দেখাবে।')}
          </p>
        </div>
      ) : (
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {pickups.map((p) => (
          <div key={p.id} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-xs">
            <div className="flex items-start justify-between">
              <div>
                <span className="font-mono text-xs font-bold text-indigo-700">{p.orderNumber}</span>
                <h3 className="text-base font-bold text-slate-950 mt-0.5">{p.customerName}</h3>
              </div>
              <span className={`px-2.5 py-1 rounded-lg text-xs font-bold uppercase border ${
                p.status === 'collected'
                  ? 'bg-emerald-50 text-green-700 border-emerald-200'
                  : 'bg-amber-50 text-amber-800 border-amber-200'
              }`}>
                {p.status}
              </span>
            </div>

            <div className="space-y-2 text-xs text-slate-600">
              <div className="flex items-center gap-2">
                <Phone className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                <span className="font-mono">{p.customerPhone || p.phone || '-'}</span>
              </div>
              <div className="flex items-center gap-2">
                <MapPin className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                <span>{p.address} ({p.area || 'Oxygen, Chattogram'})</span>
              </div>
              <div className="flex items-center gap-2">
                <Calendar className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                <span>{p.scheduledDate || p.preferredDate || 'Today'} • {p.slot || p.preferredSlot || p.timeSlot || 'Daytime'}</span>
              </div>
              <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-200 text-slate-600">
                <span className="text-[10px] text-slate-600 font-bold block uppercase">Fabric Note:</span>
                <span className="text-slate-900 font-medium">{p.fabricNotes || p.notes || 'Customer providing fabric'}</span>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-200 flex items-center justify-between text-xs">
              <div className="flex items-center gap-1.5 text-slate-600 font-medium">
                <User className="w-3.5 h-3.5 text-indigo-700" />
                <span>Rider: <strong className="text-slate-950 font-bold">{p.assignedRider || t('Unassigned', 'নির্ধারিত নয়')}</strong></span>
              </div>

              {p.status !== 'collected' ? (
                <button
                  onClick={() => handleUpdateStatus(p.id, 'collected')}
                  className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-semibold flex items-center gap-1 cursor-pointer transition-colors shadow-xs"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{t('Mark Collected', 'সংগৃহীত')}</span>
                </button>
              ) : (
                <span className="text-[11px] text-green-700 font-bold flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5 text-green-700" />
                  {t('Fabric in Atelier', 'কাপড় কারখানায় প্রাপ্ত')}
                </span>
              )}
            </div>
          </div>
        ))}
      </div>
      )}
    </div>
  );
};
