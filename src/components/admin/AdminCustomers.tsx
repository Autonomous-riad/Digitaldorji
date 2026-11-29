import React, { useEffect, useState } from 'react';
import { adminApi } from '../../services/api';
import { useTailor } from '../../context/TailorContext';
import { useRouter } from '../../context/RouterContext';
import { AdminMeasurements } from './AdminMeasurements';
import { Users, Search, Phone, MapPin, ShoppingBag, Ruler, Calendar, Award, RefreshCw, ChevronRight, ExternalLink } from 'lucide-react';
import { ModalShell } from '../common/ModalShell';

export const AdminCustomers: React.FC = () => {
  const { t } = useTailor();
  const { currentPath } = useRouter();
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

  const filteredCustomers = customers.filter(c => {
    const q = search.toLowerCase();
    return c.name?.toLowerCase().includes(q) ||
           c.email?.toLowerCase().includes(q) ||
           c.phone?.includes(q) ||
           c.city?.toLowerCase().includes(q);
  });

  return (
    <div className="space-y-6 w-full min-w-0">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 min-w-0">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold font-serif-title text-purple-950 flex items-center gap-2">
            <Users className="w-5 h-5 text-purple-900" />
            <span>{t('Customers & Measurement Vault', 'গ্রাহক তালিকা ও মাপের ভল্ট')}</span>
          </h1>
          <p className="text-xs text-purple-950/70 mt-1">
            {t('Manage registered tailoring clients, order histories, and saved measurement profiles in one workspace.', 'নিবন্ধিত গ্রাহকদের তথ্য, অর্ডার ইতিহাস এবং সংরক্ষিত মাপের প্রোফাইল এক জায়গা থেকে পরিচালনা করুন।')}
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center bg-cream-200 p-1 rounded-xl border border-cream-300 text-xs shadow-2xs">
            <button
              type="button"
              onClick={() => setActiveTab('customers')}
              className={`px-3 py-1.5 rounded-lg font-semibold flex items-center gap-1.5 cursor-pointer transition-all ${
                activeTab === 'customers'
                  ? 'bg-purple-950 text-cream-50 shadow-xs'
                  : 'text-purple-900/80 hover:text-purple-950'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>{t('Customer Directory', 'গ্রাহক তালিকা')} ({customers.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('measurements')}
              className={`px-3 py-1.5 rounded-lg font-semibold flex items-center gap-1.5 cursor-pointer transition-all ${
                activeTab === 'measurements'
                  ? 'bg-purple-950 text-cream-50 shadow-xs'
                  : 'text-purple-900/80 hover:text-purple-950'
              }`}
            >
              <Ruler className="w-3.5 h-3.5" />
              <span>{t('Measurement Vault', 'মাপের ভল্ট')}</span>
            </button>
          </div>

          {activeTab === 'customers' && (
            <button
              onClick={fetchCustomers}
              className="p-2 bg-cream-50 hover:bg-cream-100 text-purple-950 rounded-xl border border-cream-300 cursor-pointer flex items-center gap-1.5 text-xs font-semibold shadow-xs"
            >
              <RefreshCw className="w-3.5 h-3.5 text-purple-950" />
              <span>{t('Refresh', 'রিফ্রেশ')}</span>
            </button>
          )}
        </div>
      </div>

      {activeTab === 'measurements' ? (
        <AdminMeasurements embedded />
      ) : (
      <>
      {/* Search Input */}
      <div className="bg-cream-50 p-4 rounded-2xl border border-cream-300 shadow-xs">
        <div className="relative">
          <Search className="w-4 h-4 text-purple-950/60 absolute left-3 top-3" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('Search by customer name, email, phone number...', 'নাম, ইমেইল অথবা ফোন নম্বর দিয়ে খুঁজুন...')}
            className="w-full pl-9 pr-4 py-2 bg-cream-100 border border-cream-300 rounded-xl text-xs text-purple-950 placeholder:text-purple-950/50 focus:outline-none focus:ring-2 focus:ring-purple-950"
          />
        </div>
      </div>

      {/* Customers Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filteredCustomers.map((customer) => (
          <div
            key={customer.id}
            onClick={() => setSelectedCustomer(customer)}
            className="bg-cream-50 rounded-2xl border border-cream-300 p-5 space-y-4 hover:border-purple-950 transition-all cursor-pointer shadow-xs min-w-0"
          >
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-3">
                <img
                  src={customer.avatar || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150&auto=format&fit=crop&q=80'}
                  alt={customer.name}
                  className="w-10 h-10 rounded-full object-cover border border-cream-300"
                />
                <div>
                  <h3 className="text-sm font-bold text-purple-950">{customer.name}</h3>
                  <span className="text-[11px] text-purple-950/70 font-mono block">{customer.email}</span>
                </div>
              </div>

              {customer.orderCount > 1 && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-100 text-purple-950 border border-purple-200 flex items-center gap-1">
                  <Award className="w-3 h-3 text-purple-950" />
                  VIP Client
                </span>
              )}
            </div>

            <div className="space-y-1.5 text-xs">
              <div className="flex items-center gap-2 text-purple-950/80">
                <Phone className="w-3.5 h-3.5 text-purple-900" />
                <a 
                  href={`tel:${customer.phone}`}
                  onClick={(e) => e.stopPropagation()} 
                  className="font-mono hover:underline text-purple-900 font-bold"
                >
                  {customer.phone || 'Phone not registered'}
                </a>
              </div>
              <div className="flex items-center gap-2 text-purple-950/80">
                <MapPin className="w-3.5 h-3.5 text-purple-900" />
                <span className="truncate">{customer.address || customer.city || 'Dhaka, Bangladesh'}</span>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 pt-3 border-t border-cream-300 text-center text-xs">
              <div className="p-2 bg-cream-100 rounded-xl border border-cream-300">
                <span className="text-[10px] text-purple-950/70 block font-semibold">Orders</span>
                <span className="text-sm font-bold text-purple-950 font-mono">{customer.orderCount || 0}</span>
              </div>
              <div className="p-2 bg-cream-100 rounded-xl border border-cream-300">
                <span className="text-[10px] text-purple-950/70 block font-semibold">Spent</span>
                <span className="text-sm font-bold text-purple-950 font-mono">৳{customer.totalSpent || 0}</span>
              </div>
              <div className="p-2 bg-cream-100 rounded-xl border border-cream-300">
                <span className="text-[10px] text-purple-950/70 block font-semibold">Profiles</span>
                <span className="text-sm font-bold text-purple-900 font-mono">{customer.measurementCount || 0}</span>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Customer Detail Inspector Modal */}
      {selectedCustomer && (
        <ModalShell
          onClose={() => setSelectedCustomer(null)}
          maxWidthClass="max-w-2xl"
          backdropClassName="bg-purple-950/60 backdrop-blur-xs"
          panelClassName="bg-cream-50 border-cream-300 text-purple-950"
          headerClassName="border-cream-300 bg-cream-50"
          footerClassName="border-cream-300 bg-cream-100/70"
          closeButtonClassName="text-purple-950/70 hover:text-purple-950 hover:bg-cream-200"
          icon={
            <img
              src={selectedCustomer.avatar || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150&auto=format&fit=crop&q=80'}
              alt={selectedCustomer.name}
              className="w-11 h-11 rounded-full object-cover border border-cream-300"
            />
          }
          title={selectedCustomer.name}
          subtitle={<span className="font-mono">{selectedCustomer.email}</span>}
          bodyClassName="p-5 sm:p-6 space-y-5"
          footer={
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setSelectedCustomer(null)}
                className="px-4 py-2 bg-cream-200 hover:bg-cream-300 text-purple-950 rounded-xl text-xs font-bold cursor-pointer transition-colors"
              >
                Close Profile
              </button>
            </div>
          }
        >
          {/* Quick Contact & Action */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="p-3 bg-cream-100 rounded-xl border border-cream-300 space-y-1">
              <span className="text-[10px] text-purple-950/70 uppercase font-bold">Contact Phone</span>
              <p className="font-mono font-bold text-purple-950 text-sm">
                <a href={`tel:${selectedCustomer.phone}`}>{selectedCustomer.phone || 'N/A'}</a>
              </p>
            </div>

            <div className="p-3 bg-cream-100 rounded-xl border border-cream-300 space-y-1">
              <span className="text-[10px] text-purple-950/70 uppercase font-bold">Primary Address</span>
              <p className="font-semibold text-purple-950 break-words">{selectedCustomer.address || selectedCustomer.city || 'Dhaka, Bangladesh'}</p>
            </div>
          </div>

          {/* Lifetime Stats */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-center text-xs">
            <div className="p-3 bg-cream-100 rounded-xl border border-cream-300">
              <span className="text-[10px] text-purple-950/70 block font-semibold">Lifetime Orders</span>
              <span className="text-base font-bold text-purple-950 font-mono">{selectedCustomer.orderCount || 0}</span>
            </div>
            <div className="p-3 bg-cream-100 rounded-xl border border-cream-300">
              <span className="text-[10px] text-purple-950/70 block font-semibold">Total Spent</span>
              <span className="text-base font-bold text-purple-950 font-mono">৳{(selectedCustomer.totalSpent || 0).toLocaleString()}</span>
            </div>
            <div className="p-3 bg-cream-100 rounded-xl border border-cream-300 col-span-2 sm:col-span-1">
              <span className="text-[10px] text-purple-950/70 block font-semibold">Member Since</span>
              <span className="text-xs font-bold text-purple-950 font-mono">{selectedCustomer.createdAt ? new Date(selectedCustomer.createdAt).toLocaleDateString() : 'Recent'}</span>
            </div>
          </div>

          {/* Saved Measurement Profile Snapshot */}
          <div className="space-y-2">
            <h3 className="text-xs font-bold text-purple-950 flex items-center gap-1.5">
              <Ruler className="w-4 h-4 text-purple-900" />
              <span>Saved Measurement Vault Snapshot</span>
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center text-xs">
              <div className="p-2 bg-cream-100 rounded-lg border border-cream-300">
                <span className="text-[10px] text-purple-950/70 uppercase block font-semibold">Chest</span>
                <span className="text-sm font-bold text-purple-950 font-mono">38.5"</span>
              </div>
              <div className="p-2 bg-cream-100 rounded-lg border border-cream-300">
                <span className="text-[10px] text-purple-950/70 uppercase block font-semibold">Waist</span>
                <span className="text-sm font-bold text-purple-950 font-mono">32.0"</span>
              </div>
              <div className="p-2 bg-cream-100 rounded-lg border border-cream-300">
                <span className="text-[10px] text-purple-950/70 uppercase block font-semibold">Length</span>
                <span className="text-sm font-bold text-purple-950 font-mono">40.0"</span>
              </div>
              <div className="p-2 bg-cream-100 rounded-lg border border-cream-300">
                <span className="text-[10px] text-purple-950/70 uppercase block font-semibold">Shoulder</span>
                <span className="text-sm font-bold text-purple-950 font-mono">17.5"</span>
              </div>
            </div>
          </div>
        </ModalShell>
      )}
      </>
      )}
    </div>
  );
};

