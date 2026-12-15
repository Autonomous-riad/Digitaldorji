import React, { useEffect, useState } from 'react';
import { adminApi } from '../../services/api';
import { useTailor } from '../../context/TailorContext';
import { toBengaliNumerals } from '../../utils/currency';
import { Ruler, Search, User, RefreshCw } from 'lucide-react';

export const AdminMeasurements: React.FC<{ embedded?: boolean }> = ({ embedded = false }) => {
  const { lang, t } = useTailor();
  const isBn = lang === 'bn';
  const fmtNum = (val: number | string) => (isBn ? toBengaliNumerals(val) : String(val));

  const [data, setData] = useState<{ measurements: any[]; ordersMeasurements: any[] }>({
    measurements: [],
    ordersMeasurements: []
  });
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [activeTab, setActiveTab] = useState<'saved' | 'order_specs'>('saved');

  const fetchMeasurements = async () => {
    setLoading(true);
    try {
      const res = await adminApi.getMeasurements();
      setData(res);
    } catch (err) {
      console.error('Failed to load measurements:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchMeasurements();
  }, []);

  const q = search.trim().toLowerCase();
  const savedList = (data.measurements || []).filter((item) => {
    if (!q) return true;
    return (
      String(item.profileName || '').toLowerCase().includes(q) ||
      String(item.personName || '').toLowerCase().includes(q) ||
      String(item.garmentName || '').toLowerCase().includes(q)
    );
  });

  const ordersList = (data.ordersMeasurements || []).filter((item) => {
    if (!q) return true;
    return (
      String(item.orderNumber || '').toLowerCase().includes(q) ||
      String(item.customerName || '').toLowerCase().includes(q) ||
      String(item.customerPhone || '').toLowerCase().includes(q) ||
      String(item.garment || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-5">
      {!embedded ? (
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold font-serif-title text-[#0F172A] flex items-center gap-2">
              <Ruler className="w-5 h-5 text-[#1E293B]" />
              <span>{t('Measurement Vault', 'মাপের ভল্ট')}</span>
            </h1>
            <p className="text-xs text-[#475569] mt-1">
              {t(
                'Saved customer body measurements and order-attached tailoring specifications.',
                'গ্রাহকের সংরক্ষিত বডি মেজারমেন্ট এবং অর্ডারের সাথে যুক্ত মাপের তালিকা।'
              )}
            </p>
          </div>

          <button
            type="button"
            onClick={fetchMeasurements}
            className="min-h-[40px] px-3.5 py-2 bg-[#FCFBF8] hover:bg-[#EFECE6] text-[#0F172A] rounded-xl border border-[#C5CBD4] cursor-pointer flex items-center gap-1.5 text-xs font-semibold transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{t('Refresh', 'রিফ্রেশ')}</span>
          </button>
        </div>
      ) : (
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <p className="text-xs text-[#475569] font-medium">
            {t(
              'Saved customer measurement profiles and order-attached tailoring specs.',
              'গ্রাহকের সংরক্ষিত বডি মেজারমেন্ট এবং অর্ডারের সাথে যুক্ত মাপের তালিকা।'
            )}
          </p>
          <button
            type="button"
            onClick={fetchMeasurements}
            className="min-h-[40px] px-3.5 py-1.5 bg-[#FCFBF8] hover:bg-[#EFECE6] text-[#0F172A] rounded-xl border border-[#C5CBD4] cursor-pointer flex items-center gap-1.5 text-xs font-semibold shrink-0 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{t('Refresh', 'রিফ্রেশ')}</span>
          </button>
        </div>
      )}

      {/* Search + Tabs */}
      <div className="bg-[#FCFBF8] p-3.5 sm:p-4 rounded-2xl border border-[#DCE0E6] space-y-3">
        <div className="relative">
          <Search className="w-4 h-4 text-[#475569] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t(
              'Search by customer, profile name, order #, garment...',
              'গ্রাহকের নাম, প্রোফাইল, অর্ডার নং বা পোশাক দিয়ে খুঁজুন...'
            )}
            className="w-full min-h-[44px] pl-10 pr-4 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs sm:text-sm text-[#0F172A] placeholder:text-[#64748B] focus:outline-none focus:bg-[#FCFBF8] focus:border-[#1E293B]"
          />
        </div>

        <div className="flex items-center gap-2 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setActiveTab('saved')}
            className={`min-h-[40px] px-4 py-2 rounded-xl transition-colors cursor-pointer ${
              activeTab === 'saved'
                ? 'bg-[#1E293B] text-[#FCFBF8]'
                : 'text-[#334155] hover:text-[#0F172A] bg-[#EFECE6]'
            }`}
          >
            {t('Saved Profiles', 'সংরক্ষিত প্রোফাইল')} ({fmtNum(savedList.length)})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('order_specs')}
            className={`min-h-[40px] px-4 py-2 rounded-xl transition-colors cursor-pointer ${
              activeTab === 'order_specs'
                ? 'bg-[#1E293B] text-[#FCFBF8]'
                : 'text-[#334155] hover:text-[#0F172A] bg-[#EFECE6]'
            }`}
          >
            {t('Order Specs', 'অর্ডারের মাপ')} ({fmtNum(ordersList.length)})
          </button>
        </div>
      </div>

      {/* Grid of Profiles */}
      {activeTab === 'saved' ? (
        savedList.length === 0 ? (
          <div className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-8 text-center text-xs text-[#475569]">
            {t('No saved measurement profiles found.', 'কোনো সংরক্ষিত মাপের প্রোফাইল পাওয়া যায়নি।')}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {savedList.map((item) => (
              <div key={item.id} className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-4 sm:p-5 space-y-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <span className="text-[11px] text-[#475569] font-semibold block truncate">
                      {item.gender} · {item.garmentName}
                    </span>
                    <h3 className="text-base font-bold text-[#0F172A] truncate">{item.profileName}</h3>
                    <span className="text-xs text-[#475569] flex items-center gap-1 mt-0.5">
                      <User className="w-3.5 h-3.5 text-[#475569]" />
                      {item.personName}
                    </span>
                  </div>
                  {item.updatedAt && (
                    <span className="text-[11px] font-mono text-[#475569] bg-[#F6F4EF] px-2 py-1 rounded-lg border border-[#DCE0E6] shrink-0">
                      {item.updatedAt}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-3 gap-2 text-center text-xs">
                  {Object.entries(item.measurements || {}).map(([key, val]) => (
                    <div key={key} className="p-2.5 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6]">
                      <span className="text-[11px] text-[#475569] block truncate">{key}</span>
                      <span className="text-sm font-bold text-[#0F172A] font-mono tabular-nums">
                        {fmtNum(val as number)}"
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )
      ) : ordersList.length === 0 ? (
        <div className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-8 text-center text-xs text-[#475569]">
          {t('No order measurement records found.', 'অর্ডারের সাথে যুক্ত কোনো মাপ পাওয়া যায়নি।')}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {ordersList.map((item, idx) => (
            <div key={idx} className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-4 sm:p-5 space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <span className="text-xs font-mono font-bold text-[#1E293B]">{item.orderNumber}</span>
                  <h3 className="text-sm font-bold text-[#0F172A] mt-0.5 truncate">{item.customerName}</h3>
                  <span className="text-xs text-[#475569] block font-mono">{item.customerPhone}</span>
                </div>
                <span className="text-xs font-semibold text-[#334155] bg-[#F6F4EF] px-2.5 py-1 rounded-lg border border-[#DCE0E6] shrink-0">
                  {item.garment}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 text-center text-xs">
                {Object.entries(item.measurements || {}).map(([key, val]) => (
                  <div key={key} className="p-2.5 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6]">
                    <span className="text-[11px] text-[#475569] block truncate">{key}</span>
                    <span className="text-sm font-bold text-[#0F172A] font-mono tabular-nums">
                      {fmtNum(val as number)}"
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
