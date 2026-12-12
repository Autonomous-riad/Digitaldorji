import React, { useState, useEffect } from 'react';
import { useTailor } from '../context/TailorContext';
import { useReadyMadeCart } from '../context/ReadyMadeCartContext';
import { useRouter } from '../context/RouterContext';
import { CustomizationOptionArt } from './CustomizationArt';
import { MobileBottomActionBar } from './MobileBottomActionBar';
import { ModalShell } from './common/ModalShell';
import { ViewportPortal } from './common/ViewportPortal';
import { CUSTOMIZATION_GUIDES, CustomizationOptionGuide } from '../data/customizationGuides';
import { getPresetsForGarment, StylePreset } from '../data/stylePresets';
import { GarmentCustomizationGroup } from '../types/tailor';
import { toast } from 'sonner';
import { 
  ArrowLeft, 
  ArrowRight, 
  Sparkles, 
  Check, 
  ShieldCheck, 
  Info,
  X,
  LayoutGrid,
  ListFilter,
  CheckCircle2,
  SlidersHorizontal,
  Star,
  CheckCheck,
  Search,
  ZoomIn,
  ShoppingBag,
  Layers,
  Scissors,
  Shirt,
  Plus
} from 'lucide-react';

export const CustomizerForm: React.FC = () => {
  const { 
    t, 
    lang,
    activeGarment, 
    measurements,
    measurementMethod,
    selectedSizePreset,
    referenceClothDetails,
    selectedCustomizations, 
    updateCustomization, 
    stitchingSpecs,
    fabricDetails,
    updateFabricDetails,
    selectedShopFabric,
    openFabricCatalogForOrder,
    pickupAddress,
    deliveryUrgency,
    editingCartItemId,
    setEditingCartItemId,
    wizardEntryOrigin,
    exitWizardToEntry,
    clearActiveWizardDraft,
    buildOrderObject,
    setActiveStep, 
    calculatePricing
  } = useTailor();

  const { addTailoredGarmentToCart, setIsCartOpen } = useReadyMadeCart();
  const { navigate } = useRouter();

  const [activeGuideModal, setActiveGuideModal] = useState<{
    groupId: string;
    optionId: string;
    customImage?: string;
    priceDelta: number;
    labelEn: string;
    labelBn: string;
    guide?: CustomizationOptionGuide;
  } | null>(null);

  const [activeCompareGroup, setActiveCompareGroup] = useState<GarmentCustomizationGroup | null>(null);
  const [activeSeeMoreGroup, setActiveSeeMoreGroup] = useState<GarmentCustomizationGroup | null>(null);
  const [viewMode, setViewMode] = useState<'grid' | 'detailed'>('grid');
  const [selectedGroupTab, setSelectedGroupTab] = useState<string>('all');
  const [optionSearch, setOptionSearch] = useState<string>('');
  const [appliedPresetToast, setAppliedPresetToast] = useState<string | null>(null);
  const [showQuickCartModal, setShowQuickCartModal] = useState(false);
  const [quickCartNote, setQuickCartNote] = useState('');
  const [postAddSummary, setPostAddSummary] = useState<{
    garmentNameEn: string;
    garmentNameBn: string;
    fabricLabelEn: string;
    fabricLabelBn: string;
    totalPrice: number;
    wasUpdated: boolean;
  } | null>(null);

  const isSeeMoreOpen = Boolean(activeSeeMoreGroup);
  const isGuideModalOpen = Boolean(activeGuideModal);

  useEffect(() => {
    if (!isSeeMoreOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isGuideModalOpen) {
        setActiveSeeMoreGroup(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isSeeMoreOpen, isGuideModalOpen]);

  if (!activeGarment) {
    return (
      <div className="text-center py-12 bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] max-w-lg mx-auto my-6 p-6">
        <p className="text-sm text-[#434C5E] font-medium">{t('Please select a garment first.', 'অনুগ্রহ করে প্রথমে একটি পোশাক বেছে নিন।')}</p>
        <button
          onClick={() => setActiveStep('catalog')}
          className="mt-4 px-5 py-2.5 bg-[#2C3A52] hover:bg-[#1F2A3D] text-[#FCFBF8] rounded-xl text-xs font-bold cursor-pointer shadow-xs transition-colors"
        >
          {t('Back to Catalog', 'ক্যাটালগে ফিরে যান')}
        </button>
      </div>
    );
  }

  const pricing = calculatePricing();

  const handleOpenQuickCartModal = () => {
    setQuickCartNote(fabricDetails.specialInstructions || '');
    setShowQuickCartModal(true);
  };

  const handleConfirmQuickAddToCart = () => {
    if (!activeGarment) return;
    const isShopFab = fabricDetails.fabricSource === 'shop_fabric' && Boolean(selectedShopFabric);
    if (fabricDetails.fabricSource === 'shop_fabric' && !selectedShopFabric) {
      setShowQuickCartModal(false);
      openFabricCatalogForOrder('customize');
      return;
    }

    const updatedFabDetails = {
      ...fabricDetails,
      fabricSource: (isShopFab ? 'shop_fabric' : 'customer_provided') as 'shop_fabric' | 'customer_provided',
      hasFabricAtHome: !isShopFab,
      specialInstructions: quickCartNote.trim() || fabricDetails.specialInstructions || '',
    };

    const fabricCost = isShopFab && selectedShopFabric
      ? (updatedFabDetails.lengthGaz || activeGarment.recommendedFabricGaz || 2.5) * selectedShopFabric.pricePerGaz
      : 0;
    const liningFee = updatedFabDetails.needLiningAstra ? 180 : 0;
    const itemTotal = pricing.basePrice + pricing.customizationTotal + fabricCost + liningFee;

    const wasUpdated = Boolean(editingCartItemId);
    const res = addTailoredGarmentToCart({
      garment: activeGarment,
      fabricDetails: updatedFabDetails,
      shopFabric: isShopFab ? selectedShopFabric : null,
      measurements,
      measurementMethod,
      selectedSizePreset,
      referenceClothDetails,
      selectedCustomizations,
      stitchingSpecs,
      pickupAddress,
      deliveryUrgency,
      pricing: {
        basePrice: pricing.basePrice,
        customizationTotal: pricing.customizationTotal,
        fabricCost,
        liningFee,
        grandTotal: itemTotal,
      },
      fullTailorOrder: buildOrderObject(),
      replaceCartItemId: editingCartItemId,
      openDrawer: false,
    });

    if (!res.success) {
      toast.error(res.message || t('Could not add item to cart.', 'কার্টে যোগ করা যায়নি।'));
      return;
    }

    setShowQuickCartModal(false);
    setEditingCartItemId(null);
    toast.success(
      wasUpdated
        ? t(`Updated "${activeGarment.nameEn}" in your cart.`, `কার্টে "${activeGarment.nameBn}" আপডেট হয়েছে।`)
        : t(`Added "${activeGarment.nameEn}" to your cart.`, `"${activeGarment.nameBn}" কার্টে যোগ করা হয়েছে।`)
    );
    setPostAddSummary({
      garmentNameEn: activeGarment.nameEn,
      garmentNameBn: activeGarment.nameBn,
      fabricLabelEn: isShopFab && selectedShopFabric
        ? `${selectedShopFabric.nameEn} (${updatedFabDetails.lengthGaz || activeGarment.recommendedFabricGaz} Gaz)`
        : 'Your Own Fabric (Pickup scheduled at checkout)',
      fabricLabelBn: isShopFab && selectedShopFabric
        ? `${selectedShopFabric.nameBn} (${updatedFabDetails.lengthGaz || activeGarment.recommendedFabricGaz} গজ)`
        : 'আপনার নিজস্ব কাপড় (চেকআউটে পিকআপ ঠিক করবেন)',
      totalPrice: itemTotal,
      wasUpdated,
    });
  };

  const scrollToGroup = (groupId: string) => {
    const el = document.getElementById(`customization-group-${groupId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div className="max-w-7xl mx-auto space-y-3.5 sm:space-y-4 pb-32 sm:pb-16">
      {editingCartItemId && (
        <div className="bg-[#EFECE6] border border-[#C5CBD4] rounded-xl px-4 py-2.5 flex items-center justify-between gap-3 text-xs text-[#1E2530]">
          <span className="font-semibold">
            {t(
              'Editing an item from your cart — adjust style or measurements and save back to cart.',
              'আপনি কার্টের একটি সেলাই আইটেম সম্পাদনা করছেন — পরিবর্তন শেষে কার্ট আপডেট করুন।'
            )}
          </span>
          <button
            type="button"
            onClick={() => {
              setEditingCartItemId(null);
              exitWizardToEntry();
              setIsCartOpen(true);
            }}
            className="text-xs font-bold text-[#2C3A52] hover:underline shrink-0 cursor-pointer"
          >
            {t('Cancel Edit', 'বাতিল')}
          </button>
        </div>
      )}
      {/* Step Header */}
      <div className="flex items-center gap-2.5 sm:gap-3 bg-[#FCFBF8] px-3 py-2 sm:px-4 sm:py-2 rounded-xl border border-[#DCE0E6] shadow-xs overflow-hidden">
        <img
          src={activeGarment.image}
          alt={activeGarment.nameEn}
          loading="lazy"
          className="w-9 h-9 sm:w-10 sm:h-10 rounded-lg object-cover border border-[#C5CBD4] shadow-2xs shrink-0"
          referrerPolicy="no-referrer"
        />
        <div className="min-w-0 flex-1 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-0.5 sm:gap-3">
          <div className="min-w-0 flex-1 flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="text-[11px] font-bold text-[#2C3A52] bg-[#E8ECF2] px-2 py-0.5 rounded-md border border-[#C5CBD4] whitespace-normal break-words leading-snug max-w-full">
                {t('Step 1 of 4: Custom Styling', 'ধাপ ১/৪: স্টাইল নির্বাচন')}
              </span>
            </div>
            <span aria-hidden="true" className="hidden sm:inline text-[#C5CBD4]">·</span>
            <h2 className="text-sm sm:text-base font-bold text-[#1E2530] font-serif-title whitespace-normal break-words leading-snug">
              {t(activeGarment.nameEn, activeGarment.nameBn)}
            </h2>
          </div>
          <p className="text-[11px] text-[#434C5E] hidden lg:block shrink-0 text-right">
            {t(
              'Choose necklines, sleeves, pockets, fit & monogramming.',
              'কলার, হাতা, পকেট, ফিটিং ও মনোগ্রাম বেছে নিন।'
            )}
          </p>
        </div>
      </div>

      {/* Selected Shop Fabric Bar (if shop fabric was selected) */}
      {fabricDetails.fabricSource === 'shop_fabric' && fabricDetails.selectedShopFabric && (
        <div className="bg-[#EFECE6] border border-[#C5CBD4] rounded-xl px-3 py-2 sm:px-3.5 sm:py-2 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5 overflow-hidden">
          <div className="flex items-center gap-2.5 flex-1 min-w-0">
            <img
              src={fabricDetails.selectedShopFabric.image}
              alt={fabricDetails.selectedShopFabric.nameEn}
              loading="lazy"
              className="w-9 h-9 rounded-lg object-cover border border-[#9BA3B0] shrink-0"
              referrerPolicy="no-referrer"
            />
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#2C3A52] bg-[#FCFBF8] px-1.5 py-0.5 rounded border border-[#C5CBD4] whitespace-nowrap">
                  {t('Shop Fabric', 'শপের কাপড়')}
                </span>
                <span className="text-xs font-bold text-[#1E2530] whitespace-normal break-words leading-snug">
                  {fabricDetails.selectedShopFabric.nameEn}
                </span>
              </div>
              <p className="text-[11px] text-[#434C5E] whitespace-normal break-words leading-snug mt-0.5">
                {fabricDetails.selectedShopFabric.materialComposition} · {activeGarment.recommendedFabricGaz} {t('Gaz', 'গজ')} (৳{fabricDetails.selectedShopFabric.pricePerGaz}/{t('Gaz', 'গজ')})
              </p>
            </div>
          </div>

          <button
            onClick={() => openFabricCatalogForOrder('customize')}
            className="text-xs text-[#2C3A52] hover:text-[#1E2530] font-bold bg-[#FCFBF8] hover:bg-[#E8ECF2] px-2.5 py-1.5 rounded-lg border border-[#C5CBD4] cursor-pointer shrink-0 shadow-2xs transition-colors whitespace-nowrap"
          >
            {t('Change Fabric', 'কাপড় পরিবর্তন')}
          </button>
        </div>
      )}

      {/* =====================================================================
          MAIN FULL-WIDTH CUSTOMIZER WORKSPACE
         ===================================================================== */}
      <div className="space-y-3.5 sm:space-y-4">
        <div className="space-y-3.5 sm:space-y-4 min-w-0">
          {/* 1-CLICK MASTER TAILOR CURATED STYLE PRESETS (Light Cream & Brushed Silver Card) */}
          {(() => {
            const presets = getPresetsForGarment(activeGarment.id);
            if (presets.length === 0) return null;

            const applyPreset = (preset: StylePreset) => {
              Object.entries(preset.options).forEach(([groupId, optionId]) => {
                updateCustomization(groupId, optionId);
              });
              setAppliedPresetToast(
                t(`Applied "${preset.titleEn}" style package!`, `"${preset.titleBn}" স্টাইল প্যাকেজ সফলভাবে সেট হয়েছে!`)
              );
              setTimeout(() => setAppliedPresetToast(null), 3500);
            };

            const isPresetActive = (preset: StylePreset) => {
              return Object.entries(preset.options).every(([groupId, optionId]) => {
                const cur = selectedCustomizations[groupId] || activeGarment.customizationGroups.find(g => g.id === groupId)?.defaultOptionId;
                return cur === optionId;
              });
            };

            return (
              <div className="bg-[#FCFBF8] text-[#1E2530] rounded-xl p-3 sm:p-3.5 border border-[#DCE0E6] shadow-xs space-y-2.5 overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DCE0E6] pb-2">
                  <div className="flex items-center gap-2 min-w-0 flex-1 flex-wrap">
                    <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                      <span className="w-5 h-5 rounded-md bg-[#2C3A52] text-[#FCFBF8] flex items-center justify-center font-bold shrink-0">
                        <Star className="w-3 h-3 fill-current" />
                      </span>
                      <h3 className="text-xs sm:text-sm font-bold text-[#1E2530] font-serif-title whitespace-normal break-words leading-snug">
                        {t('1-Click Master Tailor Style Presets', 'স্মার্ট ১-ক্লিক মাস্টার স্টাইল প্যাকেজ')}
                      </h3>
                      <span className="text-[10px] bg-[#E8ECF2] text-[#2C3A52] font-bold px-1.5 py-0.5 rounded-md border border-[#C5CBD4] whitespace-normal leading-tight">
                        {t('Quick Setup', 'সহজ নির্বাচন')}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#434C5E] hidden lg:block whitespace-normal break-words leading-snug">
                      {t(
                        'Tap a look to pre-select matching cuts, then fine-tune any detail.',
                        'এক ক্লিকে স্টাইল প্যাকেজ সেট করে প্রয়োজনমত পরিবর্তন করুন।'
                      )}
                    </p>
                  </div>

                  {appliedPresetToast && (
                    <div className="px-2.5 py-1 rounded-lg bg-[#2C3A52] text-[#FCFBF8] font-bold text-[11px] flex items-center gap-1 shadow-xs max-w-full whitespace-normal leading-snug">
                      <CheckCheck className="w-3.5 h-3.5 text-[#E8ECF2] shrink-0" />
                      <span>{appliedPresetToast}</span>
                    </div>
                  )}
                </div>

                {/* Presets Grid - Horizontal Swipe Strip on Mobile, 3-Column Grid on Tablet/Desktop */}
                <div className="flex sm:grid sm:grid-cols-3 gap-2 sm:gap-2.5 overflow-x-auto no-scrollbar snap-x">
                  {presets.map((preset) => {
                    const active = isPresetActive(preset);

                    return (
                      <div
                        key={preset.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => applyPreset(preset)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            applyPreset(preset);
                          }
                        }}
                        className={`w-[205px] max-w-[78vw] sm:w-auto sm:max-w-none sm:min-w-0 snap-start p-2.5 sm:p-3 rounded-xl border text-left transition-all cursor-pointer group shrink-0 overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2C3A52]/30 ${
                          active
                            ? 'border-[#2C3A52] bg-[#E8ECF2]/75 ring-1 ring-[#2C3A52]/25 shadow-xs'
                            : 'border-[#DCE0E6] bg-[#F6F4EF] hover:bg-[#EFECE6] hover:border-[#9BA3B0]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 mb-1 min-w-0">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-[#2C3A52] bg-[#FCFBF8] px-1.5 py-0.5 rounded border border-[#C5CBD4] whitespace-normal break-words leading-tight">
                            {t(preset.badgeEn, preset.badgeBn)}
                          </span>
                          <div className={`w-4 h-4 rounded-full border flex items-center justify-center transition-colors shrink-0 ${
                            active ? 'bg-[#2C3A52] border-[#2C3A52] text-[#FCFBF8]' : 'border-[#9BA3B0] bg-[#FCFBF8]'
                          }`}>
                            {active && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                          </div>
                        </div>

                        <h4 className="text-xs sm:text-[13px] font-bold text-[#1E2530] group-hover:text-[#2C3A52] transition-colors leading-snug whitespace-normal break-words">
                          {t(preset.titleEn, preset.titleBn)}
                        </h4>
                        <p className="text-[11px] text-[#434C5E] mt-0.5 leading-snug line-clamp-2 whitespace-normal break-words">
                          {t(preset.subtitleEn, preset.subtitleBn)}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })()}

          {/* Category Navigation Tabs (Filter & Jump to Component) */}
          <div className="bg-[#FCFBF8] rounded-xl border border-[#DCE0E6] p-2.5 sm:p-3 shadow-xs space-y-2 overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0 flex-1">
                <SlidersHorizontal className="w-3.5 h-3.5 text-[#2C3A52] shrink-0" />
                <span className="text-xs font-bold text-[#1E2530] uppercase tracking-wider whitespace-normal break-words leading-snug">
                  {t('Customize Garment Parts', 'পোশাকের অংশ নির্বাচন')}
                </span>
              </div>

              {/* Inline Search + Compact/Details Toggle */}
              <div className="flex items-center gap-2 w-full sm:w-auto justify-between sm:justify-end">
                <div className="relative flex-1 sm:flex-none sm:w-48">
                  <Search className="w-3.5 h-3.5 text-[#5C6677] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={optionSearch}
                    onChange={(e) => setOptionSearch(e.target.value)}
                    placeholder={t('Filter style options...', 'স্টাইল অপশন খুঁজুন...')}
                    className="w-full h-7.5 pl-8 pr-7 text-xs rounded-lg border border-[#C5CBD4] bg-[#F6F4EF]/70 text-[#1E2530] focus:bg-[#FCFBF8] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/20"
                  />
                  {optionSearch && (
                    <button
                      type="button"
                      onClick={() => setOptionSearch('')}
                      aria-label={t('Clear filter', 'ফিল্টার মুছুন')}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-[#5C6677] hover:text-[#1E2530] cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>

                <div className="flex items-center bg-[#EFECE6] p-0.5 rounded-lg border border-[#C5CBD4] shrink-0">
                  <button
                    type="button"
                    onClick={() => setViewMode('grid')}
                    className={`flex items-center gap-1 px-2 py-1 rounded-md text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                      viewMode === 'grid'
                        ? 'bg-[#2C3A52] text-[#FCFBF8] shadow-2xs font-bold'
                        : 'text-[#434C5E] hover:text-[#1E2530]'
                    }`}
                    title={t('Compact Grid', 'কম্প্যাক্ট গ্রিড ভিউ')}
                  >
                    <LayoutGrid className="w-3 h-3" />
                    <span className="text-[11px]">{t('Compact', 'কমপ্যাক্ট')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('detailed')}
                    className={`flex items-center gap-1 px-2 py-1 rounded-md text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                      viewMode === 'detailed'
                        ? 'bg-[#2C3A52] text-[#FCFBF8] shadow-2xs font-bold'
                        : 'text-[#434C5E] hover:text-[#1E2530]'
                    }`}
                    title={t('Detailed Specification Cards', 'বিস্তারিত বিবরণী')}
                  >
                    <ListFilter className="w-3 h-3" />
                    <span className="text-[11px]">{t('Details', 'বিস্তারিত')}</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Tab buttons */}
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-0.5">
              <button
                type="button"
                onClick={() => setSelectedGroupTab('all')}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold shrink-0 transition-all cursor-pointer whitespace-nowrap ${
                  selectedGroupTab === 'all'
                    ? 'bg-[#2C3A52] text-[#FCFBF8] shadow-xs'
                    : 'bg-[#EFECE6] text-[#1E2530] hover:bg-[#E8ECF2] border border-[#C5CBD4]'
                }`}
              >
                {t('All Parts', 'সব অংশ')} ({activeGarment.customizationGroups.length})
              </button>

              {activeGarment.customizationGroups.map((group) => {
                const currentSelected = selectedCustomizations[group.id] || group.defaultOptionId;
                const currentOpt = group.options.find(o => o.id === currentSelected);
                const isTabActive = selectedGroupTab === group.id;

                return (
                  <button
                    key={group.id}
                    type="button"
                    onClick={() => {
                      setSelectedGroupTab(group.id);
                      scrollToGroup(group.id);
                    }}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold shrink-0 transition-all flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                      isTabActive
                        ? 'bg-[#2C3A52] text-[#FCFBF8] shadow-xs'
                        : 'bg-[#EFECE6] text-[#1E2530] hover:bg-[#E8ECF2] border border-[#C5CBD4]'
                    }`}
                  >
                    <span>{t(group.titleEn, group.titleBn)}</span>
                    {currentOpt && (
                      <span className={`text-[10px] px-1 rounded font-mono ${
                        isTabActive ? 'bg-[#FCFBF8] text-[#2C3A52] font-bold' : 'bg-[#FCFBF8] text-[#434C5E] border border-[#C5CBD4]'
                      }`}>
                        ✓
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Main Garment Customization Groups (Collar, Sleeve, Pocket, etc.) */}
          <div className="space-y-3.5 sm:space-y-4">
            {(() => {
              const q = optionSearch.trim().toLowerCase();
              const visibleGroups = (
                selectedGroupTab === 'all'
                  ? activeGarment.customizationGroups
                  : activeGarment.customizationGroups.filter((g) => g.id === selectedGroupTab)
              )
                .map((group) => {
                  const filteredOptions = group.options.filter((opt) => {
                    if (q) {
                      const guide = CUSTOMIZATION_GUIDES[opt.id];
                      const hit =
                        (opt.labelEn || '').toLowerCase().includes(q) ||
                        (opt.labelBn || '').toLowerCase().includes(q) ||
                        (guide?.badge || '').toLowerCase().includes(q) ||
                        (guide?.simpleExplanation || '').toLowerCase().includes(q) ||
                        (guide?.simpleExplanationBn || '').toLowerCase().includes(q);
                      if (!hit) return false;
                    }
                    return true;
                  });
                  return { group, filteredOptions };
                })
                .filter((entry) => entry.filteredOptions.length > 0);

              if (visibleGroups.length === 0) {
                return (
                  <div className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-8 text-center space-y-2.5">
                    <p className="text-xs font-semibold text-[#434C5E]">
                      {t('No style options match your filter.', 'এই ফিল্টারে কোনো স্টাইল অপশন পাওয়া যায়নি।')}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setOptionSearch('');
                        setSelectedGroupTab('all');
                      }}
                      className="px-4 py-1.5 bg-[#2C3A52] text-[#FCFBF8] text-xs font-bold rounded-lg cursor-pointer"
                    >
                      {t('Show All Style Options', 'সব স্টাইল অপশন দেখুন')}
                    </button>
                  </div>
                );
              }

              const MAX_INLINE_OPTIONS = 4;

              const renderOptionCard = (
                group: GarmentCustomizationGroup,
                option: GarmentCustomizationGroup['options'][number],
                isSelected: boolean,
                onSelect: () => void
              ) => {
                const guide = CUSTOMIZATION_GUIDES[option.id];

                return (
                  <div
                    key={option.id}
                    onClick={onSelect}
                    className={`p-2.5 sm:p-3.5 rounded-xl text-left border transition-all flex flex-col justify-between gap-2.5 relative cursor-pointer group active:scale-[0.98] duration-100 ease-out min-w-0 overflow-hidden ${
                      isSelected
                        ? 'border-[#2C3A52] bg-[#E8ECF2]/55 ring-2 ring-[#2C3A52]/20 shadow-xs'
                        : 'border-[#DCE0E6] bg-[#FCFBF8] hover:bg-[#F6F4EF] hover:border-[#9BA3B0] shadow-2xs'
                    }`}
                  >
                    {/* Realistic Technical Art / Visual Illustration of Option */}
                    <div className="w-full relative rounded-lg overflow-hidden border border-[#DCE0E6] bg-[#F6F4EF] group-hover:border-[#C5CBD4] transition-colors">
                      <div className={`w-full ${viewMode === 'grid' ? 'h-24 sm:h-28' : 'h-32 sm:h-36'} flex items-center justify-center p-1 transition-transform duration-200 group-hover:scale-[1.02]`}>
                        <CustomizationOptionArt 
                          optionId={option.id} 
                          customImage={option.image}
                          isSelected={isSelected} 
                        />
                      </div>

                      {/* Selection check indicator */}
                      {isSelected && (
                        <div className="absolute top-1.5 right-1.5 p-1 sm:px-2 sm:py-0.5 rounded-full sm:rounded bg-[#2C3A52] text-[#FCFBF8] text-[10px] font-bold tracking-wider uppercase flex items-center gap-0.5 sm:gap-1 shadow-xs z-10 animate-checkmarkPop">
                          <Check className="w-3 h-3 text-[#FCFBF8]" />
                          <span className="hidden sm:inline">{t('Selected', 'নির্বাচিত')}</span>
                        </div>
                      )}

                      {/* Quick Preview / Info Button (works for all options, including custom uploaded styles) */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setActiveGuideModal({
                            groupId: group.id,
                            optionId: option.id,
                            customImage: option.image,
                            priceDelta: option.priceDelta || 0,
                            labelEn: option.labelEn,
                            labelBn: option.labelBn,
                            guide
                          });
                        }}
                        className="absolute bottom-1.5 right-1.5 p-1 sm:p-1.5 rounded-full bg-[#FCFBF8]/95 hover:bg-[#2C3A52] hover:text-[#FCFBF8] text-[#1E2530] shadow-xs transition-colors border border-[#C5CBD4] cursor-pointer z-10"
                        title={guide ? t('Click to understand this styling option', 'এই স্টাইলের বিস্তারিত ও বড় ছবি দেখুন') : t('Click to preview large option image', 'বড় করে দেখুন')}
                        aria-label={t('Preview styling option', 'স্টাইল অপশন প্রিভিউ')}
                      >
                        {guide ? (
                          <Info className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                        ) : (
                          <ZoomIn className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                        )}
                      </button>
                    </div>

                    {/* Title & User-Friendly Explanation */}
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-start justify-between gap-1.5 min-w-0">
                        <div className="min-w-0 flex-1">
                          <span className={`text-[13px] sm:text-[14px] font-bold block leading-snug whitespace-normal break-words ${isSelected ? 'text-[#1E2530] font-extrabold' : 'text-[#1E2530]'}`}>
                            {t(option.labelEn, option.labelBn)}
                          </span>
                          {option.id === group.defaultOptionId && (
                            <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-[#2C3A52] bg-[#EFECE6] px-1.5 py-0.2 rounded mt-0.5 border border-[#C5CBD4] whitespace-normal leading-tight">
                              ★ {t('Tailor Pick', 'টেইলার্স চয়েস')}
                            </span>
                          )}
                        </div>
                        <div className={`w-4 h-4 sm:w-5 sm:h-5 rounded-full flex items-center justify-center shrink-0 border transition-colors ${
                          isSelected ? 'bg-[#2C3A52] border-[#2C3A52] text-[#FCFBF8]' : 'border-[#C5CBD4] bg-[#FCFBF8] group-hover:border-[#9BA3B0]'
                        }`}>
                          {isSelected && <Check className="w-2.5 h-2.5 sm:w-3 sm:h-3" />}
                        </div>
                      </div>

                      {/* Non-Technical Clear Explanation */}
                      {guide && (
                        <p className={`text-xs text-[#434C5E] leading-relaxed whitespace-normal break-words ${viewMode === 'grid' ? 'line-clamp-2' : 'line-clamp-3'}`}>
                          {t(guide.simpleExplanation, guide.simpleExplanationBn)}
                        </p>
                      )}

                      {/* Visual Highlights */}
                      {viewMode === 'detailed' && guide && guide.visualHighlights && (
                        <div className="pt-1 space-y-1">
                          {guide.visualHighlights.slice(0, 2).map((highlight, hIdx) => (
                            <div key={hIdx} className="flex items-start gap-1 text-xs text-[#434C5E] min-w-0">
                              <Check className="w-3 h-3 text-[#2C3A52] shrink-0 mt-0.5" />
                              <span className="whitespace-normal break-words leading-snug">{highlight}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Pricing Tag */}
                    <div className="flex items-center justify-between pt-1.5 border-t border-[#DCE0E6] text-xs">
                      <span className="text-[#5C6677] font-medium text-xs">
                        {t('Charge', 'চার্জ')}
                      </span>
                      <span className={`text-xs font-bold font-mono tabular-nums ${option.priceDelta > 0 ? 'text-[#2C3A52] font-extrabold' : 'text-[#434C5E] font-semibold'}`}>
                        {option.priceDelta === 0 ? t('৳0', '৳০') : `+ ৳${option.priceDelta}`}
                      </span>
                    </div>
                  </div>
                );
              };

              return visibleGroups.map(({ group, filteredOptions }) => {
              const currentSelected = selectedCustomizations[group.id] || group.defaultOptionId;
              const hasMoreOptions = filteredOptions.length > MAX_INLINE_OPTIONS;
              const remainingCount = filteredOptions.length - MAX_INLINE_OPTIONS;
              const displayedOptions = (() => {
                if (!hasMoreOptions) return filteredOptions;
                const firstFour = filteredOptions.slice(0, MAX_INLINE_OPTIONS);
                if (firstFour.some((opt) => opt.id === currentSelected)) {
                  return firstFour;
                }
                const selectedOpt = filteredOptions.find((opt) => opt.id === currentSelected);
                if (selectedOpt) {
                  return [...filteredOptions.slice(0, MAX_INLINE_OPTIONS - 1), selectedOpt];
                }
                return firstFour;
              })();

              return (
                <div 
                  key={group.id} 
                  id={`customization-group-${group.id}`}
                  className="bg-[#FCFBF8] rounded-xl border border-[#DCE0E6] p-3 sm:p-4 shadow-xs scroll-mt-24 transition-all"
                >
                  {/* Group Header */}
                  <div className="flex items-center justify-between gap-2.5 mb-2.5 pb-2 border-b border-[#DCE0E6]">
                    <div className="flex items-center gap-2 flex-1 min-w-0 flex-wrap">
                      <h3 className="text-sm sm:text-base font-bold text-[#1E2530] flex items-center gap-2 font-serif-title whitespace-normal break-words leading-snug">
                        <span className="w-2 h-2 rounded-full bg-[#2C3A52] shrink-0"></span>
                        <span>{t(group.titleEn, group.titleBn)}</span>
                      </h3>
                      <span className="text-[11px] text-[#434C5E] hidden md:inline whitespace-normal leading-snug">
                        · {t('Choose cut and finish', 'কাট ও ফিনিশিং নির্বাচন করুন')}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap justify-end shrink-0">
                      {/* Compare Button */}
                      <button
                        type="button"
                        onClick={() => setActiveCompareGroup(group)}
                        className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold text-[#2C3A52] bg-[#EFECE6] hover:bg-[#E8ECF2] border border-[#C5CBD4] transition-all cursor-pointer"
                        title={t('Compare all options in this category side-by-side', 'এক নজরে সব অপশন তুলনা করুন')}
                      >
                        <Sparkles className="w-3 h-3 text-[#2C3A52]" />
                        <span className="text-[11px]">{t('Compare', 'তুলনা')}</span>
                      </button>
                    </div>
                  </div>

                  {/* Options Grid (Capped at 4 boxes inline) */}
                  <div className={
                    viewMode === 'grid'
                      ? "grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-3.5"
                      : "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5"
                  }>
                    {displayedOptions.map((option) =>
                      renderOptionCard(
                        group,
                        option,
                        currentSelected === option.id,
                        () => updateCustomization(group.id, option.id)
                      )
                    )}
                  </div>

                  {/* See More Styles Trigger (Shown when group has > 4 styles) */}
                  {hasMoreOptions && (
                    <div className="mt-3 pt-2.5 border-t border-[#DCE0E6]">
                      <button
                        type="button"
                        onClick={() => setActiveSeeMoreGroup(group)}
                        className="w-full min-h-[40px] px-4 py-2 rounded-xl bg-[#EFECE6] hover:bg-[#E8ECF2] text-[#2C3A52] border border-[#C5CBD4] text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2C3A52]/30"
                      >
                        <LayoutGrid className="w-3.5 h-3.5 text-[#2C3A52] shrink-0" />
                        <span>
                          {t(
                            `See More Styles (+${remainingCount} more)`,
                            `আরও স্টাইল দেখুন (+${remainingCount}টি)`
                          )}
                        </span>
                        <ArrowRight className="w-3.5 h-3.5 text-[#2C3A52] shrink-0" />
                      </button>
                    </div>
                  )}
                </div>
              );
            });
            })()}

            {/* Assurance banner (Fixed Light Cream & Brushed Silver high-legibility contrast) */}
            <div className="px-3 py-2.5 sm:px-4 sm:py-3 bg-[#EFECE6] text-[#1E2530] rounded-xl flex items-center justify-between gap-3 border border-[#C5CBD4]">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-[#2C3A52] flex items-center justify-center text-[#FCFBF8] shrink-0 shadow-2xs">
                  <ShieldCheck className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h4 className="text-xs sm:text-sm font-bold text-[#1E2530] leading-snug">
                    {t('Have a photo reference of your favorite cut?', 'পছন্দের কোনো ডিজাইনের ছবি বা রেফারেন্স আছে?')}
                  </h4>
                  <p className="text-[11px] text-[#434C5E] leading-snug">
                    {t('Upload a reference photo in the next step or hand over a sample garment on pickup.', 'পরবর্তী ধাপে রেফারেন্স ছবি আপলোড করুন অথবা পিকআপের সময় মাপের পোশাক দিন।')}
                  </p>
                </div>
              </div>
            </div>

            {/* Primary Step 1 Navigation Bar */}
            <div className="hidden sm:flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-[#DCE0E6]">
              <button
                type="button"
                onClick={() => {
                  const shouldReopenCart = Boolean(editingCartItemId) || wizardEntryOrigin === 'cart_edit';
                  if (editingCartItemId) {
                    setEditingCartItemId(null);
                  }
                  exitWizardToEntry();
                  if (shouldReopenCart) {
                    setIsCartOpen(true);
                  }
                }}
                className="px-4 py-3 rounded-xl border border-[#C5CBD4] bg-[#FCFBF8] hover:bg-[#EFECE6] text-[#1E2530] text-sm font-semibold flex items-center gap-2 transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                {editingCartItemId || wizardEntryOrigin === 'cart_edit'
                  ? t('Back to Cart', 'কার্টে ফিরুন')
                  : wizardEntryOrigin === 'fabric_catalog'
                  ? t('Back to Fabrics', 'কাপড় তালিকায় ফিরুন')
                  : wizardEntryOrigin === 'saved_measurements'
                  ? t('Back to Saved Sizes', 'সংরক্ষিত মাপে ফিরুন')
                  : t('Back to Garments', 'পোশাক তালিকায় ফিরুন')}
              </button>

              <div className="flex items-center gap-2.5">
                {editingCartItemId && (
                  <button
                    type="button"
                    onClick={handleOpenQuickCartModal}
                    className="px-4 py-3 rounded-xl border border-[#C5CBD4] bg-[#EFECE6] hover:bg-[#E2DDD4] text-[#1E2530] text-sm font-bold flex items-center gap-2 transition-colors cursor-pointer shadow-2xs"
                  >
                    <ShoppingBag className="w-4 h-4 text-[#2C3A52]" />
                    <span>{t('Update Cart Item', 'কার্ট আপডেট করুন')}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setActiveStep('measurements');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="px-6 py-3 rounded-xl bg-[#2C3A52] hover:bg-[#1F2A3D] text-[#FCFBF8] text-sm font-bold flex items-center gap-2 transition-all shadow-xs cursor-pointer"
                >
                  <span>{t('Continue to Fit & Size', 'পরবর্তী ধাপ: মাপ ও সাইজ')}</span>
                  <ArrowRight className="w-4 h-4 text-[#FCFBF8]" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Sticky Bottom Action Bar for Mobile */}
      <MobileBottomActionBar 
        step="customize" 
        onAddToCart={editingCartItemId ? handleOpenQuickCartModal : undefined}
        addToCartLabel={editingCartItemId ? t('Save', 'সেভ') : undefined}
      />

      {/* Category Side-by-Side Comparison Modal */}
      {activeCompareGroup && (
        <ModalShell
          onClose={() => {
            if (!activeGuideModal) setActiveCompareGroup(null);
          }}
          maxWidthClass="max-w-2xl"
          backdropClassName="modal-backdrop-dorji"
          panelClassName="bg-[#FCFBF8] border-[#C5CBD4] text-[#1E2530]"
          headerClassName="border-[#DCE0E6] bg-[#FCFBF8]"
          closeButtonClassName="text-[#434C5E] hover:text-[#1E2530] hover:bg-[#EFECE6]"
          icon={
            <div className="w-9 h-9 rounded-xl bg-[#E8ECF2] border border-[#C5CBD4] flex items-center justify-center text-[#2C3A52] font-bold">
              <Sparkles className="w-4 h-4 text-[#2C3A52]" />
            </div>
          }
          title={
            <div>
              <span className="inline-block text-[10px] font-bold uppercase tracking-wider text-[#2C3A52] bg-[#EFECE6] px-2 py-0.5 rounded border border-[#C5CBD4] mb-0.5">
                {t('Side-by-Side Comparison', 'পাশাপাশি তুলনা')}
              </span>
              <div className="font-serif-title text-[#1E2530]">
                {t(activeCompareGroup.titleEn, activeCompareGroup.titleBn)} {t('Options', 'অপশন')}
              </div>
            </div>
          }
          bodyClassName="p-4 sm:p-6"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {activeCompareGroup.options.map((opt) => {
              const isSelected = (selectedCustomizations[activeCompareGroup.id] || activeCompareGroup.defaultOptionId) === opt.id;
              const guide = CUSTOMIZATION_GUIDES[opt.id];

              return (
                <div
                  key={opt.id}
                  className={`p-3 rounded-xl border transition-all flex flex-col justify-between gap-2.5 ${
                    isSelected
                      ? 'border-[#2C3A52] bg-[#E8ECF2]/60 ring-2 ring-[#2C3A52]/20'
                      : 'border-[#DCE0E6] bg-[#FCFBF8] hover:bg-[#F6F4EF]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#1E2530]">
                      {t(opt.labelEn, opt.labelBn)}
                    </span>
                    {isSelected ? (
                      <span className="text-[10px] font-bold bg-[#2C3A52] text-[#FCFBF8] px-2 py-0.5 rounded-full">
                        {t('Selected', 'নির্বাচিত')}
                      </span>
                    ) : (
                      <span className="text-[10px] font-semibold text-[#5C6677]">
                        {opt.priceDelta === 0 ? t('Included', 'অন্তর্ভুক্ত') : `+৳${opt.priceDelta}`}
                      </span>
                    )}
                  </div>

                  <div className="w-full h-24 bg-[#F6F4EF] rounded-lg border border-[#DCE0E6] flex items-center justify-center overflow-hidden relative group/art">
                    <CustomizationOptionArt optionId={opt.id} customImage={opt.image} isSelected={isSelected} />
                    <button
                      type="button"
                      onClick={() => {
                        setActiveGuideModal({
                          groupId: activeCompareGroup.id,
                          optionId: opt.id,
                          customImage: opt.image,
                          priceDelta: opt.priceDelta || 0,
                          labelEn: opt.labelEn,
                          labelBn: opt.labelBn,
                          guide
                        });
                      }}
                      className="absolute bottom-1.5 right-1.5 p-1 rounded-full bg-[#FCFBF8]/95 hover:bg-[#2C3A52] hover:text-[#FCFBF8] text-[#1E2530] shadow-xs border border-[#C5CBD4] transition-colors cursor-pointer"
                      title={t('Zoom preview', 'বড় করে দেখুন')}
                      aria-label={t('Preview option', 'অপশন প্রিভিউ')}
                    >
                      <ZoomIn className="w-3 h-3" />
                    </button>
                  </div>

                  {guide && (
                    <p className="text-[11px] text-[#434C5E] leading-relaxed">
                      {t(guide.simpleExplanation, guide.simpleExplanationBn)}
                    </p>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      updateCustomization(activeCompareGroup.id, opt.id);
                      setActiveCompareGroup(null);
                    }}
                    className={`w-full py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-[#2C3A52] text-[#FCFBF8] shadow-xs'
                        : 'bg-[#EFECE6] hover:bg-[#2C3A52] text-[#1E2530] hover:text-[#FCFBF8] border border-[#C5CBD4]'
                    }`}
                  >
                    {isSelected ? t('Keep Selected', 'নির্বাচিত রাখা হয়েছে') : t('Choose This Style', 'এই স্টাইল বেছে নিন')}
                  </button>
                </div>
              );
            })}
          </div>
        </ModalShell>
      )}

      {/* Full-Screen Fitted Scrollable "See More Styles" Preview Window */}
      {activeSeeMoreGroup && (() => {
        const currentSelected = selectedCustomizations[activeSeeMoreGroup.id] || activeSeeMoreGroup.defaultOptionId;
        return (
          <ViewportPortal>
            <div
              role="dialog"
              aria-modal="true"
              aria-label={t(activeSeeMoreGroup.titleEn, activeSeeMoreGroup.titleBn)}
              className="fixed inset-0 z-50 h-[100dvh] w-full bg-[#F6F4EF] text-[#1E2530] flex flex-col overflow-hidden animate-fadeIn"
            >
              {/* Clean Sticky Full-Screen Header */}
              <div className="shrink-0 bg-[#FCFBF8] border-b border-[#DCE0E6] px-3 sm:px-6 py-3 flex items-center justify-between gap-3 shadow-2xs">
                <div className="min-w-0 flex-1">
                  <h3 className="text-base sm:text-lg font-bold text-[#1E2530] font-serif-title leading-snug whitespace-normal break-words">
                    {t(activeSeeMoreGroup.titleEn, activeSeeMoreGroup.titleBn)}
                  </h3>
                  <p className="text-xs text-[#434C5E] mt-0.5 tabular-nums">
                    {activeSeeMoreGroup.options.length} {t('styles available', 'টি স্টাইল রয়েছে')} · {t('Tap any style to select', 'পছন্দের স্টাইল বেছে নিতে ট্যাপ করুন')}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setActiveSeeMoreGroup(null)}
                  aria-label={t('Close style preview', 'স্টাইল প্রিভিউ বন্ধ করুন')}
                  className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#EFECE6] hover:bg-[#E8ECF2] text-[#1E2530] border border-[#C5CBD4] text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2C3A52]/30"
                >
                  <X className="w-4 h-4 text-[#2C3A52]" />
                  <span>{t('Close', 'বন্ধ করুন')}</span>
                </button>
              </div>

              {/* Full-Screen Scrollable Grid of All Styles in This Group */}
              <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3 sm:px-6 py-4 sm:py-5">
                <div className="max-w-6xl mx-auto pb-8">
                  <div className={
                    viewMode === 'grid'
                      ? "grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-3.5"
                      : "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5"
                  }>
                    {activeSeeMoreGroup.options.map((option) => {
                      const isSelected = currentSelected === option.id;
                      const guide = CUSTOMIZATION_GUIDES[option.id];

                      return (
                        <div
                          key={option.id}
                          onClick={() => {
                            updateCustomization(activeSeeMoreGroup.id, option.id);
                            setActiveSeeMoreGroup(null);
                          }}
                          className={`p-2.5 sm:p-3.5 rounded-xl text-left border transition-all flex flex-col justify-between gap-2.5 relative cursor-pointer group active:scale-[0.98] duration-100 ease-out min-w-0 overflow-hidden ${
                            isSelected
                              ? 'border-[#2C3A52] bg-[#E8ECF2]/55 ring-2 ring-[#2C3A52]/20 shadow-xs'
                              : 'border-[#DCE0E6] bg-[#FCFBF8] hover:bg-[#EFECE6]/50 hover:border-[#9BA3B0] shadow-2xs'
                          }`}
                        >
                          <div className="w-full relative rounded-lg overflow-hidden border border-[#DCE0E6] bg-[#F6F4EF] group-hover:border-[#C5CBD4] transition-colors">
                            <div className={`w-full ${viewMode === 'grid' ? 'h-24 sm:h-28' : 'h-32 sm:h-36'} flex items-center justify-center p-1 transition-transform duration-200 group-hover:scale-[1.02]`}>
                              <CustomizationOptionArt
                                optionId={option.id}
                                customImage={option.image}
                                isSelected={isSelected}
                              />
                            </div>

                            {isSelected && (
                              <div className="absolute top-1.5 right-1.5 p-1 sm:px-2 sm:py-0.5 rounded-full sm:rounded bg-[#2C3A52] text-[#FCFBF8] text-[10px] font-bold tracking-wider uppercase flex items-center gap-0.5 sm:gap-1 shadow-xs z-10 animate-checkmarkPop">
                                <Check className="w-3 h-3 text-[#FCFBF8]" />
                                <span className="hidden sm:inline">{t('Selected', 'নির্বাচিত')}</span>
                              </div>
                            )}

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setActiveGuideModal({
                                  groupId: activeSeeMoreGroup.id,
                                  optionId: option.id,
                                  customImage: option.image,
                                  priceDelta: option.priceDelta || 0,
                                  labelEn: option.labelEn,
                                  labelBn: option.labelBn,
                                  guide
                                });
                              }}
                              className="absolute bottom-1.5 right-1.5 p-1 sm:p-1.5 rounded-full bg-[#FCFBF8]/95 hover:bg-[#2C3A52] hover:text-[#FCFBF8] text-[#1E2530] shadow-xs transition-colors border border-[#C5CBD4] cursor-pointer z-10"
                              title={guide ? t('Click to understand this styling option', 'এই স্টাইলের বিস্তারিত ও বড় ছবি দেখুন') : t('Click to preview large option image', 'বড় করে দেখুন')}
                              aria-label={t('Preview styling option', 'স্টাইল অপশন প্রিভিউ')}
                            >
                              {guide ? (
                                <Info className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                              ) : (
                                <ZoomIn className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                              )}
                            </button>
                          </div>

                          <div className="space-y-1 min-w-0">
                            <div className="flex items-start justify-between gap-1.5 min-w-0">
                              <div className="min-w-0 flex-1">
                                <span className={`text-[13px] sm:text-[14px] font-bold block leading-snug whitespace-normal break-words ${isSelected ? 'text-[#1E2530] font-extrabold' : 'text-[#1E2530]'}`}>
                                  {t(option.labelEn, option.labelBn)}
                                </span>
                                {option.id === activeSeeMoreGroup.defaultOptionId && (
                                  <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-[#2C3A52] bg-[#EFECE6] px-1.5 py-0.2 rounded mt-0.5 border border-[#C5CBD4] whitespace-normal leading-tight">
                                    ★ {t('Tailor Pick', 'টেইলার্স চয়েস')}
                                  </span>
                                )}
                              </div>
                              <div className={`w-4 h-4 sm:w-5 sm:h-5 rounded-full flex items-center justify-center shrink-0 border transition-colors ${
                                isSelected ? 'bg-[#2C3A52] border-[#2C3A52] text-[#FCFBF8]' : 'border-[#C5CBD4] bg-[#FCFBF8] group-hover:border-[#9BA3B0]'
                              }`}>
                                {isSelected && <Check className="w-2.5 h-2.5 sm:w-3 sm:h-3" />}
                              </div>
                            </div>

                            {guide && (
                              <p className={`text-xs text-[#434C5E] leading-relaxed whitespace-normal break-words ${viewMode === 'grid' ? 'line-clamp-2' : 'line-clamp-3'}`}>
                                {t(guide.simpleExplanation, guide.simpleExplanationBn)}
                              </p>
                            )}

                            {viewMode === 'detailed' && guide && guide.visualHighlights && (
                              <div className="pt-1 space-y-1">
                                {guide.visualHighlights.slice(0, 2).map((highlight, hIdx) => (
                                  <div key={hIdx} className="flex items-start gap-1 text-xs text-[#434C5E] min-w-0">
                                    <Check className="w-3 h-3 text-[#2C3A52] shrink-0 mt-0.5" />
                                    <span className="whitespace-normal break-words leading-snug">{highlight}</span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>

                          <div className="flex items-center justify-between pt-1.5 border-t border-[#DCE0E6] text-xs">
                            <span className="text-[#5C6677] font-medium text-xs">
                              {t('Charge', 'চার্জ')}
                            </span>
                            <span className={`text-xs font-bold font-mono tabular-nums ${option.priceDelta > 0 ? 'text-[#2C3A52] font-extrabold' : 'text-[#434C5E] font-semibold'}`}>
                              {option.priceDelta === 0 ? t('৳0', '৳০') : `+ ৳${option.priceDelta}`}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          </ViewportPortal>
        );
      })()}

      {/* Option Guide & Preview Lightbox Modal */}
      {activeGuideModal && (
        <ModalShell
          onClose={() => setActiveGuideModal(null)}
          maxWidthClass="max-w-lg"
          zIndexClass={activeCompareGroup || activeSeeMoreGroup ? 'z-[60]' : 'z-50'}
          backdropClassName="modal-backdrop-dorji"
          panelClassName="bg-[#FCFBF8] border-[#C5CBD4] text-[#1E2530]"
          headerClassName="border-[#DCE0E6] bg-[#FCFBF8]"
          footerClassName="border-[#DCE0E6] bg-[#F6F4EF]"
          closeButtonClassName="text-[#434C5E] hover:text-[#1E2530] hover:bg-[#EFECE6]"
          icon={
            <div className="w-10 h-10 rounded-xl bg-[#E8ECF2] border border-[#C5CBD4] flex items-center justify-center text-[#2C3A52] font-bold">
              <Sparkles className="w-5 h-5" />
            </div>
          }
          title={
            <div>
              <div className="flex items-center gap-2 flex-wrap mb-0.5">
                <span className="inline-block text-[11px] font-bold uppercase tracking-wider text-[#2C3A52] bg-[#EFECE6] px-2 py-0.5 rounded border border-[#C5CBD4]">
                  {activeGuideModal.guide?.badge || t('Style Option Preview', 'স্টাইল অপশন প্রিভিউ')}
                </span>
                <span className="text-[11px] font-mono tabular-nums font-bold text-[#2C3A52]">
                  {activeGuideModal.priceDelta === 0
                    ? t('Included (৳0)', 'অন্তর্ভুক্ত (৳০)')
                    : `+৳${activeGuideModal.priceDelta.toLocaleString()}`}
                </span>
              </div>
              <div className="font-serif-title text-[#1E2530]">
                {t(activeGuideModal.labelEn, activeGuideModal.labelBn)}
              </div>
            </div>
          }
          bodyClassName="p-5 sm:p-6 space-y-4"
          footer={
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setActiveGuideModal(null)}
                className="px-4 py-2.5 bg-[#EFECE6] hover:bg-[#E2DDD4] text-[#1E2530] border border-[#C5CBD4] rounded-xl text-xs font-semibold transition-colors cursor-pointer"
              >
                {t('Close', 'বন্ধ করুন')}
              </button>
              <button
                type="button"
                onClick={() => {
                  updateCustomization(activeGuideModal.groupId, activeGuideModal.optionId);
                  setActiveGuideModal(null);
                  if (activeSeeMoreGroup?.id === activeGuideModal.groupId) {
                    setActiveSeeMoreGroup(null);
                  }
                }}
                className="flex-1 py-2.5 bg-[#2C3A52] hover:bg-[#1F2A3D] text-[#FCFBF8] rounded-xl text-xs font-bold transition-colors cursor-pointer shadow-xs"
              >
                {t('Select This Style', 'এই স্টাইল বেছে নিন')}
              </button>
            </div>
          }
        >
          {/* High-def visual / uploaded photo */}
          <div className="w-full h-52 sm:h-60 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6] overflow-hidden flex items-center justify-center p-2">
            <CustomizationOptionArt 
              optionId={activeGuideModal.optionId} 
              customImage={
                activeGuideModal.customImage ||
                activeGarment?.customizationGroups?.flatMap(g => g.options)?.find(o => o.id === activeGuideModal.optionId)?.image
              }
              isSelected={true} 
              className="w-full h-full object-contain" 
            />
          </div>

          {activeGuideModal.guide ? (
            <>
              {/* Explanation & Bengali */}
              <div className="space-y-2">
                <h4 className="text-xs font-bold text-[#2C3A52] uppercase tracking-wider">
                  {t('Style Overview & What Makes It Unique', 'এই ডিজাইনের বৈশিষ্ট্য ও সুবিধা')}
                </h4>
                <p className="text-xs text-[#1E2530] leading-relaxed bg-[#F6F4EF] p-3 rounded-lg border border-[#DCE0E6]">
                  {t(activeGuideModal.guide.simpleExplanation, activeGuideModal.guide.simpleExplanationBn)}
                </p>
              </div>

              {/* Key Visual Highlights */}
              <div className="space-y-1.5">
                <h4 className="text-xs font-bold text-[#2C3A52] uppercase tracking-wider">
                  {t('Visual Highlights', 'প্রধান হাইলাইটস')}
                </h4>
                <ul className="grid grid-cols-1 gap-1.5">
                  {activeGuideModal.guide.visualHighlights.map((highlight, idx) => (
                    <li key={idx} className="flex items-center gap-2 text-xs text-[#434C5E]">
                      <Check className="w-3.5 h-3.5 text-[#2C3A52] shrink-0" />
                      <span>{highlight}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </>
          ) : (
            <div className="p-3.5 rounded-xl bg-[#F6F4EF] border border-[#DCE0E6] text-xs text-[#434C5E] leading-relaxed">
              {t(
                'Custom atelier styling option crafted by our master tailors to match your selected garment proportions.',
                'আমাদের মাস্টার টেইলারদের নিখুঁত ফিনিশিংয়ে তৈরি কাস্টম স্টাইল অপশন।'
              )}
            </div>
          )}
        </ModalShell>
      )}

      {/* Quick Add-to-Cart Fabric Confirmation Modal (Step 2) */}
      {showQuickCartModal && (
        <ModalShell
          onClose={() => setShowQuickCartModal(false)}
          maxWidthClass="max-w-lg"
          backdropClassName="modal-backdrop-dorji"
          panelClassName="bg-[#FCFBF8] border-[#C5CBD4] text-[#1E2530]"
          headerClassName="border-[#DCE0E6] bg-[#EFECE6]"
          footerClassName="border-[#DCE0E6] bg-[#F6F4EF]"
          closeButtonClassName="text-[#434C5E] hover:text-[#1E2530] hover:bg-[#DCE0E6]/60"
          icon={
            <div className="w-9 h-9 rounded-xl bg-[#2C3A52] text-[#FCFBF8] flex items-center justify-center">
              <ShoppingBag className="w-4 h-4" />
            </div>
          }
          title={
            <span className="font-serif-title text-[#1E2530]">
              {editingCartItemId
                ? t('Update Tailoring Item in Cart', 'কার্টের সেলাই আইটেম আপডেট করুন')
                : t('Add Tailoring Item to Cart', 'সেলাই আইটেম কার্টে যোগ করুন')}
            </span>
          }
          subtitle={t(
            'Confirm fabric source now — address and pickup schedule will be collected once at checkout.',
            'কাপড়ের ধরন নিশ্চিত করুন — ঠিকানা ও পিকআপের সময় চেকআউটে একবারেই দিতে পারবেন।'
          )}
          bodyClassName="p-4 sm:p-5 space-y-4 text-xs"
          footer={
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setShowQuickCartModal(false)}
                className="px-4 py-2.5 rounded-xl border border-[#C5CBD4] bg-[#FCFBF8] hover:bg-[#EFECE6] text-[#1E2530] text-xs font-semibold cursor-pointer"
              >
                {t('Cancel', 'বাতিল')}
              </button>
              <button
                type="button"
                onClick={handleConfirmQuickAddToCart}
                className="flex-1 py-2.5 px-4 rounded-xl bg-[#2C3A52] hover:bg-[#1F2A3D] text-[#FCFBF8] text-xs sm:text-sm font-bold flex items-center justify-center gap-2 cursor-pointer shadow-xs"
              >
                <ShoppingBag className="w-4 h-4" />
                <span>
                  {fabricDetails.fabricSource === 'shop_fabric' && !selectedShopFabric
                    ? t('Choose Store Fabric First', 'স্টোরের কাপড় বেছে নিন')
                    : editingCartItemId
                    ? t('Save Changes to Cart', 'কার্টে সেভ করুন')
                    : t('Add to Cart', 'কার্টে যোগ করুন')}
                </span>
              </button>
            </div>
          }
        >
          {/* Fabric Source Selector */}
          <div className="space-y-2">
            <label className="block font-bold text-[#1E2530]">
              {t('Select Fabric Option', 'কাপড়ের উৎস নির্বাচন করুন')}
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() =>
                  updateFabricDetails({
                    fabricSource: 'customer_provided',
                    hasFabricAtHome: true,
                    fabricCost: 0,
                  })
                }
                className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                  fabricDetails.fabricSource !== 'shop_fabric'
                    ? 'border-[#2C3A52] bg-[#E8ECF2]/60 ring-1 ring-[#2C3A52]/25'
                    : 'border-[#DCE0E6] bg-[#FCFBF8] hover:bg-[#F6F4EF]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-[#1E2530] flex items-center gap-1.5">
                    <Scissors className="w-3.5 h-3.5 text-[#2C3A52]" />
                    {t('Use Own Fabric', 'নিজস্ব কাপড়')}
                  </span>
                  {fabricDetails.fabricSource !== 'shop_fabric' && (
                    <Check className="w-4 h-4 text-[#2C3A52] shrink-0" />
                  )}
                </div>
                <p className="text-[11px] text-[#434C5E] mt-1">
                  {t('Rider picks up your cloth from home at checkout.', 'চেকআউটে পিকআপ স্লট দিলে রাইডার বাসা থেকে কাপড় নেবেন।')}
                </p>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (selectedShopFabric) {
                    const gaz = fabricDetails.lengthGaz || activeGarment.recommendedFabricGaz || 2.5;
                    updateFabricDetails({
                      fabricSource: 'shop_fabric',
                      hasFabricAtHome: false,
                      selectedShopFabricId: selectedShopFabric.id,
                      selectedShopFabric,
                      fabricCost: gaz * selectedShopFabric.pricePerGaz,
                    });
                  } else {
                    setShowQuickCartModal(false);
                    openFabricCatalogForOrder('customize');
                  }
                }}
                className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                  fabricDetails.fabricSource === 'shop_fabric'
                    ? 'border-[#2C3A52] bg-[#E8ECF2]/60 ring-1 ring-[#2C3A52]/25'
                    : 'border-[#DCE0E6] bg-[#FCFBF8] hover:bg-[#F6F4EF]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-[#1E2530] flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-[#2C3A52]" />
                    {t('Store Catalog Fabric', 'স্টোরের কাপড়')}
                  </span>
                  {fabricDetails.fabricSource === 'shop_fabric' && (
                    <Check className="w-4 h-4 text-[#2C3A52] shrink-0" />
                  )}
                </div>
                <p className="text-[11px] text-[#434C5E] mt-1">
                  {selectedShopFabric
                    ? `${lang === 'bn' ? selectedShopFabric.nameBn : selectedShopFabric.nameEn} (${fabricDetails.lengthGaz || activeGarment.recommendedFabricGaz} ${t('Gaz', 'গজ')})`
                    : t('Pick cloth from our catalog and return here.', 'ক্যাটালগ থেকে কাপড় বেছে আবার এখানে ফিরুন।')}
                </p>
              </button>
            </div>
          </div>

          {fabricDetails.fabricSource === 'shop_fabric' && selectedShopFabric && (
            <div className="p-3 rounded-xl bg-[#F6F4EF] border border-[#DCE0E6] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <img
                  src={selectedShopFabric.image}
                  alt={selectedShopFabric.nameEn}
                  className="w-11 h-11 rounded-lg object-cover border border-[#C5CBD4] shrink-0"
                  referrerPolicy="no-referrer"
                />
                <div className="min-w-0">
                  <p className="font-bold text-[#1E2530] truncate">
                    {lang === 'bn' ? selectedShopFabric.nameBn : selectedShopFabric.nameEn}
                  </p>
                  <p className="text-[11px] text-[#434C5E] font-mono tabular-nums">
                    {fabricDetails.lengthGaz || activeGarment.recommendedFabricGaz} {t('Gaz', 'গজ')} × ৳{selectedShopFabric.pricePerGaz}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowQuickCartModal(false);
                  openFabricCatalogForOrder('customize');
                }}
                className="text-xs font-bold text-[#2C3A52] hover:underline shrink-0 cursor-pointer"
              >
                {t('Change', 'পরিবর্তন')}
              </button>
            </div>
          )}

          {/* Optional Lining Toggle */}
          <label className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#F6F4EF] border border-[#DCE0E6] cursor-pointer">
            <div>
              <span className="font-bold text-[#1E2530] block">
                {t('Add Soft Cotton Lining (Astra)', 'ভিতরে সুতি এস্টার/লাইনিং যোগ করুন')}
              </span>
              <span className="text-[11px] text-[#434C5E]">
                {t('Recommended for sheer fabrics (+৳180)', 'পাতলা কাপড়ের জন্য আরামদায়ক (+৳১৮০)')}
              </span>
            </div>
            <input
              type="checkbox"
              checked={Boolean(fabricDetails.needLiningAstra)}
              onChange={(e) => updateFabricDetails({ needLiningAstra: e.target.checked })}
              className="w-4 h-4 accent-[#2C3A52] cursor-pointer"
            />
          </label>

          {/* Optional Short Note */}
          <div>
            <label className="block font-bold text-[#1E2530] mb-1">
              {t('Tailoring Note (Optional)', 'দর্জির জন্য নোট (ঐচ্ছিক)')}
            </label>
            <input
              type="text"
              value={quickCartNote}
              onChange={(e) => setQuickCartNote(e.target.value)}
              placeholder={t('e.g. Keep sleeves slightly loose, matching buttons', 'যেমন: হাতা একটু ঢিলা রাখবেন')}
              className="w-full px-3 py-2 rounded-xl border border-[#C5CBD4] bg-[#FCFBF8] text-xs text-[#1E2530] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/20"
            />
          </div>

          {/* Item Cost Summary */}
          <div className="p-3 rounded-xl bg-[#EFECE6]/70 border border-[#DCE0E6] space-y-1">
            <div className="flex justify-between text-[#434C5E]">
              <span>{t('Stitching & Custom Styling', 'সেলাই ও কাস্টম ডিজাইন')}</span>
              <span className="font-mono tabular-nums font-semibold text-[#1E2530]">
                ৳{(pricing.basePrice + pricing.customizationTotal).toLocaleString()}
              </span>
            </div>
            {fabricDetails.fabricSource === 'shop_fabric' && selectedShopFabric && (
              <div className="flex justify-between text-[#434C5E]">
                <span>{t('Store Fabric', 'স্টোরের কাপড়')}</span>
                <span className="font-mono tabular-nums font-semibold text-[#1E2530]">
                  +৳{((fabricDetails.lengthGaz || activeGarment.recommendedFabricGaz || 2.5) * selectedShopFabric.pricePerGaz).toLocaleString()}
                </span>
              </div>
            )}
            {fabricDetails.needLiningAstra && (
              <div className="flex justify-between text-[#434C5E]">
                <span>{t('Cotton Lining (Astra)', 'এস্টার লাইনিং')}</span>
                <span className="font-mono tabular-nums font-semibold text-[#1E2530]">+৳180</span>
              </div>
            )}
            <div className="flex justify-between pt-1.5 border-t border-[#C5CBD4] font-bold text-[#1E2530] text-sm">
              <span>{t('Item Total', 'আইটেম মোট')}</span>
              <span className="font-mono tabular-nums">
                ৳{(
                  pricing.basePrice +
                  pricing.customizationTotal +
                  (fabricDetails.fabricSource === 'shop_fabric' && selectedShopFabric
                    ? (fabricDetails.lengthGaz || activeGarment.recommendedFabricGaz || 2.5) * selectedShopFabric.pricePerGaz
                    : 0) +
                  (fabricDetails.needLiningAstra ? 180 : 0)
                ).toLocaleString()}
              </span>
            </div>
          </div>
        </ModalShell>
      )}

      {/* Post Add to Cart Choice Modal (Step 2) */}
      {postAddSummary && (
        <ModalShell
          onClose={() => setPostAddSummary(null)}
          maxWidthClass="max-w-md"
          backdropClassName="modal-backdrop-dorji"
          panelClassName="bg-[#FCFBF8] border-[#C5CBD4] text-[#1E2530]"
          headerClassName="border-[#DCE0E6] bg-[#EDF7F0]"
          closeButtonClassName="text-[#434C5E] hover:text-[#1E2530] hover:bg-[#DCE0E6]/60"
          icon={
            <div className="w-9 h-9 rounded-full bg-[#166534] text-[#FCFBF8] flex items-center justify-center">
              <Check className="w-5 h-5" />
            </div>
          }
          title={
            <span className="font-serif-title text-[#1E2530]">
              {postAddSummary.wasUpdated
                ? t('Cart Item Updated!', 'কার্ট আইটেম আপডেট হয়েছে!')
                : t('Added to Shopping Cart!', 'কার্টে সফলভাবে যুক্ত হয়েছে!')}
            </span>
          }
          bodyClassName="p-5 space-y-4 text-xs"
        >
          <div className="p-3.5 rounded-xl bg-[#F6F4EF] border border-[#DCE0E6] space-y-1">
            <div className="flex items-center justify-between gap-2 font-bold text-[#1E2530] text-sm">
              <span>{t(postAddSummary.garmentNameEn, postAddSummary.garmentNameBn)}</span>
              <span className="font-mono tabular-nums text-[#2C3A52]">
                ৳{postAddSummary.totalPrice.toLocaleString()}
              </span>
            </div>
            <p className="text-[11px] text-[#434C5E]">
              {t(postAddSummary.fabricLabelEn, postAddSummary.fabricLabelBn)}
            </p>
          </div>

          <div className="space-y-2">
            <button
              type="button"
              onClick={() => {
                setPostAddSummary(null);
                clearActiveWizardDraft();
                setIsCartOpen(true);
              }}
              className="w-full py-3 px-4 rounded-xl bg-[#2C3A52] hover:bg-[#1F2A3D] text-[#FCFBF8] text-xs sm:text-sm font-bold flex items-center justify-center gap-2 cursor-pointer shadow-xs"
            >
              <ShoppingBag className="w-4 h-4" />
              <span>{t('View Cart & Checkout All Items', 'কার্ট দেখুন ও একসাথে অর্ডার করুন')}</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => {
                setPostAddSummary(null);
                clearActiveWizardDraft();
                setActiveStep('catalog');
              }}
              className="w-full py-2.5 px-4 rounded-xl bg-[#EFECE6] hover:bg-[#E2DDD4] text-[#1E2530] border border-[#C5CBD4] text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4 text-[#2C3A52]" />
              <span>{t('Tailor Another Garment', 'আরও একটি পোশাক সেলাই করুন')}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setPostAddSummary(null);
                clearActiveWizardDraft();
                navigate('/ready-made');
              }}
              className="w-full py-2.5 px-4 rounded-xl bg-[#FCFBF8] hover:bg-[#F6F4EF] text-[#1E2530] border border-[#DCE0E6] text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
            >
              <Shirt className="w-4 h-4 text-[#2C3A52]" />
              <span>{t('Browse Ready-Made Clothes', 'রেডিমেড পোশাক দেখুন')}</span>
            </button>
          </div>
        </ModalShell>
      )}
    </div>
  );
};
