import React, { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useTailor } from '../../context/TailorContext';
import { authApi } from '../../services/api';
import {
  getStaffRoleTier,
  isDeliveryStaffUser,
  isOrderCoordinatorUser,
} from '../../utils/permissions';
import { toast } from 'sonner';
import {
  UserCircle,
  Mail,
  Phone,
  Truck,
  Briefcase,
  KeyRound,
  Save,
  Loader2,
  Eye,
  EyeOff,
} from 'lucide-react';

import { MfaSecurityCard } from '../common/MfaSecurityCard';

export const StaffProfile: React.FC = () => {
  const { user, refreshUser } = useAuth();
  const { t, lang } = useTailor();

  const roleTier = getStaffRoleTier(user);
  const isDelivery = isDeliveryStaffUser(user);
  const isOrderCoordinator = isOrderCoordinatorUser(user);

  const [phoneInput, setPhoneInput] = useState(user?.phone || '');
  const [savingPhone, setSavingPhone] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);

  useEffect(() => {
    setPhoneInput(user?.phone || '');
  }, [user?.phone]);

  const roleLabel =
    roleTier === 'manager'
      ? t('Manager', 'ম্যানেজার')
      : isDelivery
      ? t('Delivery & Pickup Staff', 'ডেলিভারি ও পিকআপ স্টাফ')
      : isOrderCoordinator
      ? t('Order Follow-Up Coordinator', 'অর্ডার ফলো-আপ কো-অর্ডিনেটর')
      : roleTier === 'viewer'
      ? t('View-Only Staff', 'ভিউ-অনলি স্টাফ')
      : t('Workshop Staff', 'ওয়ার্কশপ স্টাফ');


  const handleSavePhone = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = phoneInput.trim();
    const digits = cleaned.replace(/\D+/g, '').replace(/^88(?=01[3-9]\d{8}$)/, '');
    if (cleaned && !/^01[3-9]\d{8}$/.test(digits)) {
      toast.error(
        t(
          'Please enter a valid 11-digit Bangladeshi mobile number (013–019).',
          'অনুগ্রহ করে একটি সঠিক ১১ ডিজিটের বাংলাদেশি মোবাইল নম্বর দিন (০১৩–০১৯)।'
        )
      );
      return;
    }

    setSavingPhone(true);
    try {
      await authApi.updateProfile({ phone: cleaned });
      await refreshUser();
      toast.success(t('Phone number updated successfully.', 'মোবাইল নম্বর সফলভাবে আপডেট হয়েছে।'));
    } catch (err: any) {
      toast.error(err?.message || t('Could not update phone number.', 'মোবাইল নম্বর আপডেট করা যায়নি।'));
    } finally {
      setSavingPhone(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentPassword) {
      toast.error(t('Please enter your current password.', 'অনুগ্রহ করে বর্তমান পাসওয়ার্ড দিন।'));
      return;
    }
    if (newPassword.length < 6) {
      toast.error(t('New password must be at least 6 characters.', 'নতুন পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।'));
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error(t('New password and confirmation do not match.', 'নতুন পাসওয়ার্ড দুটি মিলছে না।'));
      return;
    }

    setSavingPassword(true);
    try {
      await authApi.changePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      toast.success(t('Password changed successfully.', 'পাসওয়ার্ড সফলভাবে পরিবর্তন হয়েছে।'));
    } catch (err: any) {
      toast.error(err?.message || t('Could not change password.', 'পাসওয়ার্ড পরিবর্তন করা যায়নি।'));
    } finally {
      setSavingPassword(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-5">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-[#0F172A] font-serif-title tracking-tight">
          {t('My Profile', 'আমার প্রোফাইল')}
        </h1>
        <p className="text-xs text-[#475569] mt-0.5">
          {t(
            'Manage your mobile number and update your password.',
            'আপনার মোবাইল নম্বর এবং পাসওয়ার্ড আপডেট করুন।'
          )}
        </p>
      </div>

      {/* Staff Identity Card */}
      <div className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-5 sm:p-6 flex flex-col sm:flex-row items-start sm:items-center gap-4">
        <div className="w-14 h-14 rounded-2xl bg-[#1E293B] text-[#FCFBF8] flex items-center justify-center shrink-0">
          {isDelivery ? <Truck className="w-7 h-7" /> : <UserCircle className="w-8 h-8" />}
        </div>

        <div className="space-y-1.5 flex-1 min-w-0">
          <div className="flex items-center flex-wrap gap-x-2 gap-y-0.5">
            <h2 className="text-lg font-bold text-[#0F172A] font-serif-title">{user?.name}</h2>
            <span className="text-[#94A3B8]" aria-hidden="true">·</span>
            <span className="text-xs font-semibold text-[#1E293B]">{roleLabel}</span>
          </div>

          <p className="text-xs text-[#475569] flex items-center gap-1.5">
            <Briefcase className="w-3.5 h-3.5 text-[#64748B] shrink-0" />
            <span>{user?.title || t('Atelier Team Member', 'ওয়ার্কশপ টিম সদস্য')}</span>
          </p>

          <div className="flex items-center gap-x-4 gap-y-1 text-xs text-[#475569] pt-0.5 flex-wrap">
            <span className="inline-flex items-center gap-1.5 font-mono">
              <Mail className="w-3.5 h-3.5 text-[#64748B]" />
              {user?.email}
            </span>
            {user?.phone && (
              <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                <Phone className="w-3.5 h-3.5 text-[#64748B]" />
                {user.phone}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Self-Service Contact & Security Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Update Phone Number */}
        <form
          onSubmit={handleSavePhone}
          className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-5 space-y-4 flex flex-col"
        >
          <div className="flex items-start gap-2.5">
            <Phone className="w-4 h-4 text-[#1E293B] shrink-0 mt-0.5" />
            <div>
              <h2 className="text-sm font-bold text-[#0F172A]">
                {t('Mobile Number', 'মোবাইল নম্বর')}
              </h2>
              <p className="text-xs text-[#475569] mt-0.5">
                {t(
                  'Used for shift coordination and customer contact.',
                  'শিফট সমন্বয় ও যোগাযোগের জন্য ব্যবহৃত হয়।'
                )}
              </p>
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="staff-phone-input" className="block text-xs font-semibold text-[#334155]">
              {t('Phone Number', 'ফোন নম্বর')}
            </label>
            <input
              id="staff-phone-input"
              type="tel"
              value={phoneInput}
              onChange={(e) => setPhoneInput(e.target.value)}
              placeholder="01711-000000"
              className="w-full min-h-[42px] px-3.5 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-sm font-mono text-[#0F172A] focus:outline-none focus:bg-[#FCFBF8] focus:border-[#1E293B]"
            />
          </div>

          <button
            type="submit"
            disabled={savingPhone || phoneInput.trim() === (user?.phone || '').trim()}
            className="mt-auto w-full min-h-[44px] px-4 py-2 rounded-xl bg-[#1E293B] hover:bg-[#0F172A] text-[#FCFBF8] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
          >
            {savingPhone ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            <span>{t('Save Mobile Number', 'মোবাইল নম্বর সংরক্ষণ করুন')}</span>
          </button>
        </form>

        {/* Change Password */}
        <form
          onSubmit={handleChangePassword}
          className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-5 space-y-3.5"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2.5">
              <KeyRound className="w-4 h-4 text-[#1E293B] shrink-0 mt-0.5" />
              <div>
                <h2 className="text-sm font-bold text-[#0F172A]">
                  {t('Change Password', 'পাসওয়ার্ড পরিবর্তন')}
                </h2>
                <p className="text-xs text-[#475569] mt-0.5">
                  {t('Minimum 6 characters.', 'কমপক্ষে ৬ অক্ষরের পাসওয়ার্ড দিন।')}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowPasswords((v) => !v)}
              className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-[#475569] hover:bg-[#EFECE6] cursor-pointer"
              aria-label={showPasswords ? t('Hide passwords', 'পাসওয়ার্ড লুকান') : t('Show passwords', 'পাসওয়ার্ড দেখুন')}
              title={showPasswords ? t('Hide passwords', 'পাসওয়ার্ড লুকান') : t('Show passwords', 'পাসওয়ার্ড দেখুন')}
            >
              {showPasswords ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>

          <div className="space-y-2.5">
            <input
              type={showPasswords ? 'text' : 'password'}
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder={t('Current password', 'বর্তমান পাসওয়ার্ড')}
              autoComplete="current-password"
              className="w-full min-h-[42px] px-3.5 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs text-[#0F172A] focus:outline-none focus:bg-[#FCFBF8] focus:border-[#1E293B]"
            />
            <input
              type={showPasswords ? 'text' : 'password'}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder={t('New password (min 6 chars)', 'নতুন পাসওয়ার্ড (কমপক্ষে ৬ অক্ষর)')}
              autoComplete="new-password"
              className="w-full min-h-[42px] px-3.5 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs text-[#0F172A] focus:outline-none focus:bg-[#FCFBF8] focus:border-[#1E293B]"
            />
            <input
              type={showPasswords ? 'text' : 'password'}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder={t('Confirm new password', 'নতুন পাসওয়ার্ড পুনরায় লিখুন')}
              autoComplete="new-password"
              className="w-full min-h-[42px] px-3.5 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs text-[#0F172A] focus:outline-none focus:bg-[#FCFBF8] focus:border-[#1E293B]"
            />
          </div>

          <button
            type="submit"
            disabled={savingPassword || !currentPassword || !newPassword || !confirmPassword}
            className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-[#1E293B] hover:bg-[#0F172A] text-[#FCFBF8] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
          >
            {savingPassword ? <Loader2 className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4" />}
            <span>{t('Update Password', 'পাসওয়ার্ড আপডেট করুন')}</span>
          </button>
        </form>
      </div>

      {/* Two-Factor Authentication (TOTP MFA) */}
      <MfaSecurityCard language={lang} />
    </div>
  );
};
