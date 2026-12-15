import React, { useEffect, useState } from 'react';
import { adminApi } from '../../services/api';
import { useTailor } from '../../context/TailorContext';
import { useRouter } from '../../context/RouterContext';
import { AdminMeasurements } from './AdminMeasurements';
import { formatBDT, toBengaliNumerals } from '../../utils/currency';
import { Users, Search, Phone, MapPin, Ruler, Award, RefreshCw, ArrowRight } from 'lucide-react';
import { ModalShell } from '../common/ModalShell';

export const AdminCustomers: React.FC = () => {
  const { lang, t } = useTailor();
  const { currentPath } = useRouter();
  const isBn = lang === 'bn';
  const fmtNum = (val: number | string) => (isBn ? toBengaliNumerals(val) : String(val));
  const fmtMoney = (val: number | string | null | undefined) => formatBDT(val, { useBanglaNumerals: isBn });

  const resolveTab = (path: string): 'customers' | 'measurements' => {
    const [base, query] = path.split('?');
    if (base === '/admin/measurements') return 'measurements';
    return new URLSearchParams(query || '').get('tab') === 'measurements' ? 'measurements' : 'customers';
  };
  const [activeTab, setActiveTab] = useState<'customers' | 'measurements'>(() => resolveTab(currentPath));
  const [customers, setCustomers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedCustomer, setSelectedCustomer] = useState<any | null>(null);

  useEffect(() => {
    setActiveTab(resolveTab(currentPath));
  }, [currentPath]);

  const fetchCustomers = async () => {
    setLoading(true);
    try {
      const res = await adminApi.getCustomers();
      setCustomers(res.customers || []);
    } catch (err) {
      console.error('Failed to load customers:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCustomers();
  }, []);

  const filteredCustomers = customers.filter((c) => {
    const q = search.toLowerCase();
    return (
      c.name?.toLowerCase().includes(q) ||
      c.email?.toLowerCase().includes(q) ||
      c.phone?.includes(q) ||
      c.city?.toLowerCase().includes(q)
    );
  });

  const renderAvatar = (customer: any, sizeClass = 'w-10 h-10') => {
    if (customer?.avatar) {
      return (
        <img
          src={customer.avatar}
          alt={customer.name}
          referrerPolicy="no-referrer"
          className={`${sizeClass} rounded-full object-cover border border-[#DCE0E6] shrink-0`}
        />
      );
    }
    const initial = String(customer?.name || 'C').trim().charAt(0).toUpperCase();
    return (
      <div
        className={`${sizeClass} rounded-full bg-[#1E293B] text-[#FCFBF8] flex items-center justify-center text-sm font-bold shrink-0`}
      >
        {initial}
      </div>
    );
  };

  return (
    <div className="space-y-5 sm:space-y-6 w-full min-w-0">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 min-w-0">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold font-serif-title text-[#0F172A] flex items-center gap-2">
            <Users className="w-5 h-5 text-[#1E293B]" />
            <span>{t('Customers & Measurements', 'গ্রাহক তালিকা ও মাপের ভল্ট')}</span>
          </h1>
          <p className="text-xs text-[#475569] mt-1">
            {t(
              'Manage registered customers, order histories, and saved measurement profiles.',
              'নিবন্ধিত গ্রাহকদের তথ্য, অর্ডার ইতিহাস এবং সংরক্ষিত মাপের প্রোফাইল এক জায়গা থেকে পরিচালনা করুন।'
            )}
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap w-full sm:w-auto">
          <div className="flex items-center bg-[#EFECE6] p-1 rounded-xl border border-[#DCE0E6] text-xs flex-1 sm:flex-initial">
            <button
              type="button"
              onClick={() => setActiveTab('customers')}
              className={`flex-1 sm:flex-initial min-h-[40px] px-3 py-1.5 rounded-lg font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                activeTab === 'customers' ? 'bg-[#1E293B] text-[#FCFBF8]' : 'text-[#334155] hover:text-[#0F172A]'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>
                {t('Customers', 'গ্রাহক')} ({fmtNum(customers.length)})
              </span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('measurements')}
              className={`flex-1 sm:flex-initial min-h-[40px] px-3 py-1.5 rounded-lg font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                activeTab === 'measurements' ? 'bg-[#1E293B] text-[#FCFBF8]' : 'text-[#334155] hover:text-[#0F172A]'
              }`}
            >
              <Ruler className="w-3.5 h-3.5" />
              <span>{t('Measurements', 'মাপের ভল্ট')}</span>
            </button>
          </div>

          {activeTab === 'customers' && (
            <button
              type="button"
              onClick={fetchCustomers}
              className="min-h-[42px] px-3.5 py-2 bg-[#FCFBF8] hover:bg-[#EFECE6] text-[#0F172A] rounded-xl border border-[#C5CBD4] cursor-pointer flex items-center gap-1.5 text-xs font-semibold shrink-0 transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">{t('Refresh', 'রিফ্রেশ')}</span>
            </button>
          )}
        </div>
      </div>

      {activeTab === 'measurements' ? (
        <AdminMeasurements embedded />
      ) : (
        <>
          {/* Search Input */}
          <div className="bg-[#FCFBF8] p-3.5 sm:p-4 rounded-2xl border border-[#DCE0E6]">
            <div className="relative">
              <Search className="w-4 h-4 text-[#475569] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t(
                  'Search by customer name, email, phone number...',
                  'নাম, ইমেইল অথবা ফোন নম্বর দিয়ে খুঁজুন...'
                )}
                className="w-full min-h-[44px] pl-10 pr-4 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs sm:text-sm text-[#0F172A] placeholder:text-[#64748B] focus:outline-none focus:bg-[#FCFBF8] focus:border-[#1E293B]"
              />
            </div>
          </div>

          {/* Customers Cards Grid */}
          {loading ? (
            <div className="p-8 text-center text-xs text-[#475569]">
              {t('Loading customers...', 'গ্রাহক তালিকা লোড হচ্ছে...')}
            </div>
          ) : filteredCustomers.length === 0 ? (
            <div className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-8 text-center text-xs text-[#475569]">
              {t('No matching customers found.', 'কোনো গ্রাহক খুঁজে পাওয়া যায়নি।')}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredCustomers.map((customer) => (
                <div
                  key={customer.id}
                  onClick={() => setSelectedCustomer(customer)}
                  className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-4 sm:p-5 space-y-4 hover:border-[#94A3B8] transition-colors cursor-pointer min-w-0"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-3 min-w-0">
                      {renderAvatar(customer)}
                      <div className="min-w-0">
                        <h3 className="text-sm font-bold text-[#0F172A] truncate">{customer.name}</h3>
                        <span className="text-xs text-[#475569] font-mono block truncate">{customer.email}</span>
                      </div>
                    </div>

                    {customer.orderCount > 1 && (
                      <span className="px-2 py-0.5 rounded-lg text-[11px] font-semibold bg-[#EFECE6] text-[#0F172A] border border-[#DCE0E6] flex items-center gap-1 shrink-0">
                        <Award className="w-3 h-3 text-[#1E293B]" />
                        {t('Regular', 'নিয়মিত')}
                      </span>
                    )}
                  </div>

                  <div className="space-y-1.5 text-xs">
                    <div className="flex items-center gap-2 text-[#334155]">
                      <Phone className="w-3.5 h-3.5 text-[#475569] shrink-0" />
                      <a
                        href={`tel:${customer.phone}`}
                        onClick={(e) => e.stopPropagation()}
                        className="font-mono hover:underline text-[#0F172A] font-semibold"
                      >
                        {customer.phone || t('Phone not registered', 'ফোন নম্বর নেই')}
                      </a>
                    </div>
                    <div className="flex items-center gap-2 text-[#475569]">
                      <MapPin className="w-3.5 h-3.5 text-[#475569] shrink-0" />
                      <span className="truncate">{customer.address || customer.city || t('Dhaka, Bangladesh', 'ঢাকা, বাংলাদেশ')}</span>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 pt-3 border-t border-[#DCE0E6] text-center text-xs">
                    <div className="p-2 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6]">
                      <span className="text-[11px] text-[#475569] block">{t('Orders', 'অর্ডার')}</span>
                      <span className="text-sm font-bold text-[#0F172A] font-mono tabular-nums">
                        {fmtNum(customer.orderCount || 0)}
                      </span>
                    </div>
                    <div className="p-2 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6]">
                      <span className="text-[11px] text-[#475569] block">{t('Spent', 'মোট ক্রয়')}</span>
                      <span className="text-sm font-bold text-[#0F172A] font-mono tabular-nums">
                        {fmtMoney(customer.totalSpent || 0)}
                      </span>
                    </div>
                    <div className="p-2 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6]">
                      <span className="text-[11px] text-[#475569] block">{t('Profiles', 'মাপ')}</span>
                      <span className="text-sm font-bold text-[#0F172A] font-mono tabular-nums">
                        {fmtNum(customer.measurementCount || 0)}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Customer Detail Modal */}
          {selectedCustomer && (
            <ModalShell
              onClose={() => setSelectedCustomer(null)}
              maxWidthClass="max-w-xl"
              backdropClassName="bg-[#0F172A]/50 backdrop-blur-xs"
              panelClassName="bg-[#FCFBF8] border-[#DCE0E6] text-[#0F172A]"
              headerClassName="border-[#DCE0E6] bg-[#FCFBF8]"
              footerClassName="border-[#DCE0E6] bg-[#F6F4EF]"
              closeButtonClassName="text-[#475569] hover:text-[#0F172A] hover:bg-[#EFECE6]"
              icon={renderAvatar(selectedCustomer, 'w-11 h-11')}
              title={selectedCustomer.name}
              subtitle={<span className="font-mono text-xs text-[#475569]">{selectedCustomer.email}</span>}
              bodyClassName="p-5 sm:p-6 space-y-4"
              footer={
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedCustomer(null);
                      setActiveTab('measurements');
                    }}
                    className="min-h-[40px] px-4 py-2 bg-[#1E293B] hover:bg-[#0F172A] text-[#FCFBF8] rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Ruler className="w-3.5 h-3.5" />
                    <span>{t('Open Measurement Vault', 'মাপের ভল্ট দেখুন')}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedCustomer(null)}
                    className="min-h-[40px] px-4 py-2 bg-[#EFECE6] hover:bg-[#DCE0E6] text-[#0F172A] rounded-xl text-xs font-semibold cursor-pointer transition-colors"
                  >
                    {t('Close', 'বন্ধ করুন')}
                  </button>
                </div>
              }
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="p-3.5 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6] space-y-1">
                  <span className="text-[11px] text-[#475569] font-semibold">{t('Contact Phone', 'ফোন নম্বর')}</span>
                  <p className="font-mono font-bold text-[#0F172A] text-sm">
                    {selectedCustomer.phone ? (
                      <a href={`tel:${selectedCustomer.phone}`} className="hover:underline">
                        {selectedCustomer.phone}
                      </a>
                    ) : (
                      t('Not provided', 'দেওয়া হয়নি')
                    )}
                  </p>
                </div>

                <div className="p-3.5 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6] space-y-1">
                  <span className="text-[11px] text-[#475569] font-semibold">{t('Primary Address', 'প্রাথমিক ঠিকানা')}</span>
                  <p className="font-semibold text-[#0F172A] break-words">
                    {selectedCustomer.address || selectedCustomer.city || t('Dhaka, Bangladesh', 'ঢাকা, বাংলাদেশ')}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-center text-xs">
                <div className="p-3.5 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6]">
                  <span className="text-[11px] text-[#475569] block">{t('Total Orders', 'মোট অর্ডার')}</span>
                  <span className="text-base font-bold text-[#0F172A] font-mono tabular-nums">
                    {fmtNum(selectedCustomer.orderCount || 0)}
                  </span>
                </div>
                <div className="p-3.5 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6]">
                  <span className="text-[11px] text-[#475569] block">{t('Total Spent', 'মোট ক্রয়')}</span>
                  <span className="text-base font-bold text-[#0F172A] font-mono tabular-nums">
                    {fmtMoney(selectedCustomer.totalSpent || 0)}
                  </span>
                </div>
                <div className="p-3.5 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6] col-span-2 sm:col-span-1">
                  <span className="text-[11px] text-[#475569] block">{t('Member Since', 'যোগদানের তারিখ')}</span>
                  <span className="text-xs font-bold text-[#0F172A] font-mono">
                    {selectedCustomer.createdAt
                      ? new Date(selectedCustomer.createdAt).toLocaleDateString()
                      : t('Recent', 'সাম্প্রতিক')}
                  </span>
                </div>
              </div>

              {selectedCustomer.measurements && Object.keys(selectedCustomer.measurements).length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-xs font-bold text-[#0F172A] flex items-center gap-1.5">
                    <Ruler className="w-4 h-4 text-[#334155]" />
                    <span>{t('Latest Measurements', 'সর্বশেষ সংরক্ষিত মাপ')}</span>
                  </h3>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center text-xs">
                    {Object.entries(selectedCustomer.measurements).map(([key, val]) => (
                      <div key={key} className="p-2.5 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6]">
                        <span className="text-[11px] text-[#475569] block truncate">{key}</span>
                        <span className="text-sm font-bold text-[#0F172A] font-mono tabular-nums">
                          {fmtNum(val as number)}"
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </ModalShell>
          )}
        </>
      )}
    </div>
  );
};
