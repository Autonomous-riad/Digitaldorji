import React, { useState } from 'react';
import { useTailor } from '../context/TailorContext';
import { useReadyMadeCart } from '../context/ReadyMadeCartContext';
import { useRouter } from '../context/RouterContext';
import { CustomizationOptionArt } from './CustomizationArt';
import { GarmentLiveVisualizer } from './GarmentLiveVisualizer';
import { MobileBottomActionBar } from './MobileBottomActionBar';
import { SizeGuideTooltip } from './common/SizeGuideTooltip';
import { ModalShell } from './common/ModalShell';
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
  Type, 
  Info,
  X,
  Award,
  Eye,
  EyeOff,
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
    updateStitchingSpecs,
    fabricDetails,
    updateFabricDetails,
    selectedShopFabric,
    openFabricCatalogForOrder,
    pickupAddress,
    deliveryUrgency,
    editingCartItemId,
    setEditingCartItemId,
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
  const [viewMode, setViewMode] = useState<'grid' | 'detailed'>('grid');
  const [showMobileVisualizer, setShowMobileVisualizer] = useState(false);
  const [showFloatingPreviewModal, setShowFloatingPreviewModal] = useState(false);
  const [selectedGroupTab, setSelectedGroupTab] = useState<string>('all');
  const [optionPriceFilter, setOptionPriceFilter] = useState<'all' | 'free' | 'premium'>('all');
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
    <div className="max-w-7xl mx-auto space-y-5 sm:space-y-6 pb-32 sm:pb-16">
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
              setIsCartOpen(true);
            }}
            className="text-xs font-bold text-[#2C3A52] hover:underline shrink-0 cursor-pointer"
          >
            {t('Cancel Edit', 'বাতিল')}
          </button>
        </div>
      )}
      {/* Step Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-[#FCFBF8] p-4 sm:p-5 rounded-2xl border border-[#DCE0E6] shadow-xs">
        <div className="flex items-center gap-3 sm:gap-4">
          <img
            src={activeGarment.image}
            alt={activeGarment.nameEn}
            loading="lazy"
            className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl object-cover border border-[#C5CBD4] shadow-2xs shrink-0"
            referrerPolicy="no-referrer"
          />
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-bold text-[#2C3A52] bg-[#E8ECF2] px-2.5 py-0.5 rounded-full border border-[#C5CBD4]">
                {t('Step 2 of 4: Custom Styling', 'ধাপ ২/৪: স্টাইল নির্বাচন')}
              </span>
              <span className="text-xs text-[#434C5E] font-semibold">{t(activeGarment.categoryEn, activeGarment.categoryBn)}</span>
              <SizeGuideTooltip categoryKey={activeGarment?.id || 'panjabi'} label={t('Interactive Size Guide', 'সাইজ ও ফিটিং গাইড')} />
            </div>
            <h2 className="text-lg sm:text-2xl font-bold text-[#1E2530] mt-1 font-serif-title">
              {t(activeGarment.nameEn, activeGarment.nameBn)}
            </h2>
            <p className="text-xs text-[#434C5E] hidden sm:block">
              {t(
                'Configure neck designs, sleeve cuts, collar or bottom styles, lining & bespoke monogramming with live 2D side-by-side preview.',
                'পাশাপাশি লাইভ ২ডি প্রিভিউ দেখে কলার/গলার ডিজাইন, হাতা, কাটিং ও কাস্টম বিবরণী বেছে নিন।'
              )}
            </p>
          </div>
        </div>

        {/* Live Running Total Card */}
        <div className="bg-[#F6F4EF] p-3 sm:p-3.5 rounded-xl border border-[#C5CBD4] w-full sm:w-auto text-right flex sm:flex-col justify-between items-center sm:items-end shrink-0">
          <span className="text-xs text-[#434C5E] font-medium">{t('Tailoring Fee', 'সেলাই চার্জ')}</span>
          <span className="text-xl sm:text-2xl font-black text-[#1E2530] font-mono">
            ৳{pricing.basePrice + pricing.customizationTotal}
          </span>
          {fabricDetails.fabricSource === 'shop_fabric' && pricing.fabricCost > 0 && (
            <span className="text-[11px] text-[#2C3A52] font-bold mt-0.5">
              + ৳{pricing.fabricCost} {t('Fabric Cost', 'কাপড়ের মূল্য')}
            </span>
          )}
        </div>
      </div>

      {/* Selected Shop Fabric Bar (if shop fabric was selected) */}
      {fabricDetails.fabricSource === 'shop_fabric' && fabricDetails.selectedShopFabric && (
        <div className="bg-[#EFECE6] border border-[#C5CBD4] rounded-2xl p-3.5 sm:p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <img
              src={fabricDetails.selectedShopFabric.image}
              alt={fabricDetails.selectedShopFabric.nameEn}
              loading="lazy"
              className="w-12 h-12 rounded-lg object-cover border border-[#9BA3B0]"
              referrerPolicy="no-referrer"
            />
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#2C3A52] bg-[#FCFBF8] px-2 py-0.5 rounded border border-[#C5CBD4]">
                  {t('Shop Sourced Fabric', 'শপের বাছাইকৃত কাপড়')}
                </span>
                <span className="text-xs font-bold text-[#1E2530]">{fabricDetails.selectedShopFabric.nameEn}</span>
              </div>
              <p className="text-xs text-[#434C5E]">
                {fabricDetails.selectedShopFabric.materialComposition} • {activeGarment.recommendedFabricGaz} {t('Gaz allocated', 'গজ বরাদ্দ')} (৳{fabricDetails.selectedShopFabric.pricePerGaz}/Gaz)
              </p>
            </div>
          </div>

          <button
            onClick={() => setActiveStep('fabric_catalog')}
            className="text-xs text-[#2C3A52] hover:text-[#1E2530] font-bold bg-[#FCFBF8] hover:bg-[#E8ECF2] px-3 py-1.5 rounded-lg border border-[#C5CBD4] cursor-pointer self-end sm:self-auto shadow-2xs transition-colors"
          >
            {t('Change Fabric', 'কাপড় পরিবর্তন')}
          </button>
        </div>
      )}

      {/* Mobile / Tablet Visualizer Toggle (< lg) */}
      <div className="lg:hidden space-y-3">
        <div className="flex items-center justify-between bg-[#EFECE6] text-[#1E2530] p-3 rounded-xl border border-[#C5CBD4]">
          <span className="text-xs font-bold flex items-center gap-1.5 text-[#1E2530]">
            <Sparkles className="w-4 h-4 text-[#2C3A52]" />
            {t('Live 2D Garment Visualizer', 'লাইভ ২ডি পোশাক প্রিভিউ')}
          </span>
          <button
            type="button"
            onClick={() => setShowMobileVisualizer(!showMobileVisualizer)}
            className="text-xs bg-[#FCFBF8] hover:bg-[#E8ECF2] text-[#2C3A52] font-bold px-3 py-1 rounded-lg border border-[#C5CBD4] flex items-center gap-1 cursor-pointer active:scale-95 transition-all"
          >
            {showMobileVisualizer ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            {showMobileVisualizer ? t('Hide Preview', 'প্রিভিউ লুকান') : t('Show Preview', 'প্রিভিউ দেখুন')}
          </button>
        </div>

        {showMobileVisualizer && (
          <GarmentLiveVisualizer
            garment={activeGarment}
            selectedCustomizations={selectedCustomizations}
            stitchingSpecs={stitchingSpecs}
            fabricDetails={fabricDetails}
            t={t}
          />
        )}
      </div>

      {/* =====================================================================
          MAIN 2-COLUMN WORKSPACE (Options on Left, Sticky Live Preview on Right)
         ===================================================================== */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN: Presets, Component Tabs, Option Grids, Monogram */}
        <div className="lg:col-span-7 xl:col-span-8 space-y-5 min-w-0">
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
              <div className="bg-[#FCFBF8] text-[#1E2530] rounded-2xl p-4 sm:p-5 border border-[#DCE0E6] shadow-xs space-y-3.5">
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 border-b border-[#DCE0E6] pb-3">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="w-6 h-6 rounded-lg bg-[#2C3A52] text-[#FCFBF8] flex items-center justify-center font-bold">
                        <Star className="w-3.5 h-3.5 fill-current" />
                      </span>
                      <h3 className="text-sm sm:text-base font-bold text-[#1E2530] font-serif-title">
                        {t('1-Click Master Tailor Style Presets', 'স্মার্ট ১-ক্লিক মাস্টার স্টাইল প্যাকেজ')}
                      </h3>
                      <span className="text-[10px] bg-[#E8ECF2] text-[#2C3A52] font-bold px-2 py-0.5 rounded-full border border-[#C5CBD4]">
                        {t('Quick Setup', 'সহজ নির্বাচন')}
                      </span>
                    </div>
                    <p className="text-xs text-[#434C5E] mt-1">
                      {t(
                        'Tap a complete artisan look below to pre-select matching collar, cuff & hem cuts, then fine-tune any detail.',
                        'এক ক্লিকে সম্পূর্ণ স্টাইল প্যাকেজ সেট করুন এবং প্রয়োজনমত যেকোনো অংশ পরিবর্তন করুন।'
                      )}
                    </p>
                  </div>

                  {appliedPresetToast && (
                    <div className="px-3 py-1.5 rounded-xl bg-[#2C3A52] text-[#FCFBF8] font-bold text-xs flex items-center gap-1.5 shadow-xs shrink-0">
                      <CheckCheck className="w-4 h-4 text-[#E8ECF2]" />
                      <span>{appliedPresetToast}</span>
                    </div>
                  )}
                </div>

                {/* Presets Grid - Horizontal Swipe Strip on Mobile, 3-Column Grid on Tablet/Desktop */}
                <div className="flex sm:grid sm:grid-cols-3 gap-2.5 sm:gap-3 overflow-x-auto no-scrollbar pb-1 snap-x">
                  {presets.map((preset) => {
                    const active = isPresetActive(preset);

                    return (
                      <div
                        key={preset.id}
                        onClick={() => applyPreset(preset)}
                        className={`min-w-[235px] sm:min-w-0 snap-start p-3 sm:p-3.5 rounded-xl border text-left transition-all relative flex flex-col justify-between cursor-pointer group shrink-0 ${
                          active
                            ? 'border-[#2C3A52] bg-[#E8ECF2]/70 ring-2 ring-[#2C3A52]/20 shadow-xs'
                            : 'border-[#DCE0E6] bg-[#F6F4EF] hover:bg-[#EFECE6] hover:border-[#9BA3B0]'
                        }`}
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2 mb-1.5">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-[#2C3A52] bg-[#FCFBF8] px-2 py-0.5 rounded border border-[#C5CBD4]">
                              {t(preset.badgeEn, preset.badgeBn)}
                            </span>
                            <div className={`w-4 h-4 rounded-full border flex items-center justify-center transition-colors ${
                              active ? 'bg-[#2C3A52] border-[#2C3A52] text-[#FCFBF8]' : 'border-[#9BA3B0] bg-[#FCFBF8]'
                            }`}>
                              {active && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                            </div>
                          </div>

                          <h4 className="text-xs sm:text-sm font-bold text-[#1E2530] group-hover:text-[#2C3A52] transition-colors">
                            {t(preset.titleEn, preset.titleBn)}
                          </h4>
                          <p className="text-[11px] text-[#434C5E] mt-0.5 leading-snug">
                            {t(preset.subtitleEn, preset.subtitleBn)}
                          </p>
                        </div>

                        <div className="pt-2.5 mt-2.5 border-t border-[#DCE0E6] flex items-center justify-between text-xs">
                          <span className="text-[10px] text-[#5C6677] font-medium">
                            {active ? t('Currently Active', 'বর্তমান স্টাইল') : t('Full look', 'সম্পূর্ণ স্টাইল')}
                          </span>
                          <button
                            type="button"
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                              active
                                ? 'bg-[#2C3A52] text-[#FCFBF8] shadow-2xs'
                                : 'bg-[#FCFBF8] text-[#1E2530] border border-[#C5CBD4] hover:bg-[#2C3A52] hover:text-[#FCFBF8]'
                            }`}
                          >
                            {active ? t('Active ✓', 'এক্টিভ ✓') : t('Apply', 'প্রয়োগ করুন')}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })()}

          {/* Category Navigation Tabs (Filter & Jump to Component) */}
          <div className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-3 sm:p-4 shadow-xs space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <SlidersHorizontal className="w-3.5 h-3.5 text-[#2C3A52]" />
                <span className="text-xs font-bold text-[#1E2530] uppercase tracking-wider">
                  {t('Customize Garment Parts', 'পোশাকের অংশ নির্বাচন')}
                </span>
              </div>

              {/* View mode toggle */}
              <div className="flex items-center bg-[#EFECE6] p-0.5 rounded-lg border border-[#C5CBD4]">
                <button
                  type="button"
                  onClick={() => setViewMode('grid')}
                  className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold transition-all cursor-pointer ${
                    viewMode === 'grid'
                      ? 'bg-[#2C3A52] text-[#FCFBF8] shadow-2xs font-bold'
                      : 'text-[#434C5E] hover:text-[#1E2530]'
                  }`}
                  title={t('Compact Grid', 'কম্প্যাক্ট গ্রিড ভিউ')}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  <span className="text-[11px]">{t('Compact', 'কমপ্যাক্ট')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('detailed')}
                  className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold transition-all cursor-pointer ${
                    viewMode === 'detailed'
                      ? 'bg-[#2C3A52] text-[#FCFBF8] shadow-2xs font-bold'
                      : 'text-[#434C5E] hover:text-[#1E2530]'
                  }`}
                  title={t('Detailed Specification Cards', 'বিস্তারিত বিবরণী')}
                >
                  <ListFilter className="w-3.5 h-3.5" />
                  <span className="text-[11px]">{t('Details', 'বিস্তারিত')}</span>
                </button>
              </div>
            </div>

            {/* Tab buttons */}
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
              <button
                type="button"
                onClick={() => setSelectedGroupTab('all')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold shrink-0 transition-all cursor-pointer ${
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
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0 transition-all flex items-center gap-1.5 cursor-pointer ${
                      isTabActive
                        ? 'bg-[#2C3A52] text-[#FCFBF8] shadow-xs'
                        : 'bg-[#EFECE6] text-[#1E2530] hover:bg-[#E8ECF2] border border-[#C5CBD4]'
                    }`}
                  >
                    <span>{t(group.titleEn, group.titleBn)}</span>
                    {currentOpt && (
                      <span className={`text-[10px] px-1.5 py-0.2 rounded font-mono ${
                        isTabActive ? 'bg-[#FCFBF8] text-[#2C3A52] font-bold' : 'bg-[#FCFBF8] text-[#434C5E] border border-[#C5CBD4]'
                      }`}>
                        ✓
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Option Pricing Facet & Quick Option Search */}
            {(() => {
              const visibleGroups =
                selectedGroupTab === 'all'
                  ? activeGarment.customizationGroups
                  : activeGarment.customizationGroups.filter((g) => g.id === selectedGroupTab);
              const allVisibleOpts = visibleGroups.flatMap((g) => g.options);
              const freeCount = allVisibleOpts.filter((o) => o.priceDelta === 0).length;
              const premiumCount = allVisibleOpts.filter((o) => o.priceDelta > 0).length;

              return (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-[#DCE0E6]">
                  <div className="flex items-center gap-1.5 flex-wrap text-[11px]">
                    <button
                      type="button"
                      onClick={() => setOptionPriceFilter('all')}
                      className={`px-2.5 py-1 rounded-full font-semibold transition-colors cursor-pointer ${
                        optionPriceFilter === 'all'
                          ? 'bg-[#2C3A52] text-[#FCFBF8]'
                          : 'bg-[#EFECE6] text-[#1E2530] border border-[#C5CBD4] hover:bg-[#E8ECF2]'
                      }`}
                    >
                      {t('All Options', 'সব অপশন')} ({allVisibleOpts.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setOptionPriceFilter('free')}
                      className={`px-2.5 py-1 rounded-full font-semibold transition-colors cursor-pointer ${
                        optionPriceFilter === 'free'
                          ? 'bg-[#2C3A52] text-[#FCFBF8]'
                          : 'bg-[#EFECE6] text-[#1E2530] border border-[#C5CBD4] hover:bg-[#E8ECF2]'
                      }`}
                    >
                      {t('Included (৳0)', 'ফ্রি (৳০)')} ({freeCount})
                    </button>
                    {premiumCount > 0 && (
                      <button
                        type="button"
                        onClick={() => setOptionPriceFilter('premium')}
                        className={`px-2.5 py-1 rounded-full font-semibold transition-colors cursor-pointer ${
                          optionPriceFilter === 'premium'
                            ? 'bg-[#2C3A52] text-[#FCFBF8]'
                            : 'bg-[#EFECE6] text-[#1E2530] border border-[#C5CBD4] hover:bg-[#E8ECF2]'
                        }`}
                      >
                        {t('Premium (+৳)', 'প্রিমিয়াম (+৳)')} ({premiumCount})
                      </button>
                    )}
                  </div>

                  <div className="relative sm:w-56">
                    <Search className="w-3.5 h-3.5 text-[#5C6677] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={optionSearch}
                      onChange={(e) => setOptionSearch(e.target.value)}
                      placeholder={t('Filter style options...', 'স্টাইল অপশন খুঁজুন...')}
                      className="w-full h-8 pl-8 pr-7 text-xs rounded-lg border border-[#C5CBD4] bg-[#F6F4EF]/70 text-[#1E2530] focus:bg-[#FCFBF8] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/20"
                    />
                    {optionSearch && (
                      <button
                        type="button"
                        onClick={() => setOptionSearch('')}
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-[#5C6677] hover:text-[#1E2530] cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })()}
          </div>

          {/* Main Garment Customization Groups (Collar, Sleeve, Pocket, etc.) */}
          <div className="space-y-5">
            {(() => {
              const q = optionSearch.trim().toLowerCase();
              const visibleGroups = (
                selectedGroupTab === 'all'
                  ? activeGarment.customizationGroups
                  : activeGarment.customizationGroups.filter((g) => g.id === selectedGroupTab)
              )
                .map((group) => {
                  const filteredOptions = group.options.filter((opt) => {
                    if (optionPriceFilter === 'free' && opt.priceDelta > 0) return false;
                    if (optionPriceFilter === 'premium' && opt.priceDelta === 0) return false;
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
                        setOptionPriceFilter('all');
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

              return visibleGroups.map(({ group, filteredOptions }) => {
              const currentSelected = selectedCustomizations[group.id] || group.defaultOptionId;

              return (
                <div 
                  key={group.id} 
                  id={`customization-group-${group.id}`}
                  className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-4 sm:p-5 shadow-xs scroll-mt-24 transition-all"
                >
                  {/* Group Header with "Compare Specs" and "Admin Picture Customizer" buttons */}
                  <div className="flex items-start sm:items-center justify-between gap-3 mb-3.5 pb-2.5 border-b border-[#DCE0E6]">
                    <div>
                      <h3 className="text-[15px] sm:text-lg font-bold text-[#1E2530] flex items-center gap-2 font-serif-title">
                        <span className="w-2.5 h-2.5 rounded-full bg-[#2C3A52]"></span>
                        {t(group.titleEn, group.titleBn)}
                      </h3>
                      <p className="text-xs text-[#434C5E] mt-0.5">
                        {t('Choose how the master tailor should cut and assemble this component', 'টেইলার কীভাবে এই অংশটি নিখুঁতভাবে তৈরি করবে নির্বাচন করুন')}
                      </p>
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

                  {/* Options Grid */}
                  <div className={
                    viewMode === 'grid'
                      ? "grid grid-cols-2 sm:grid-cols-2 xl:grid-cols-3 gap-2.5 sm:gap-3.5"
                      : "grid grid-cols-1 sm:grid-cols-2 gap-3.5"
                  }>
                    {filteredOptions.map((option) => {
                      const isSelected = currentSelected === option.id;
                      const guide = CUSTOMIZATION_GUIDES[option.id];

                      return (
                        <div
                          key={option.id}
                          onClick={() => updateCustomization(group.id, option.id)}
                          className={`p-2.5 sm:p-3.5 rounded-xl text-left border transition-all flex flex-col justify-between gap-2.5 relative cursor-pointer group active:scale-[0.98] duration-100 ease-out ${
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

                            {/* Top-left Style Badge */}
                            {guide && (
                              <div className="absolute top-1.5 left-1.5 px-1.5 sm:px-2 py-0.5 rounded bg-[#FCFBF8]/95 backdrop-blur-xs text-[#2C3A52] text-[10px] font-bold tracking-wide flex items-center gap-1 shadow-2xs border border-[#C5CBD4] max-w-[52%] z-10">
                                <Award className="w-2.5 h-2.5 text-[#2C3A52] shrink-0" />
                                <span className="truncate">{guide.badge}</span>
                              </div>
                            )}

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
                          <div className="space-y-1">
                            <div className="flex items-start justify-between gap-1.5">
                              <div>
                                <span className={`text-[13px] sm:text-[14px] font-bold block leading-snug ${isSelected ? 'text-[#1E2530] font-extrabold' : 'text-[#1E2530]'}`}>
                                  {t(option.labelEn, option.labelBn)}
                                </span>
                                {option.id === group.defaultOptionId && (
                                  <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-[#2C3A52] bg-[#EFECE6] px-1.5 py-0.2 rounded mt-0.5 border border-[#C5CBD4]">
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
                              <p className={`text-xs text-[#434C5E] leading-relaxed ${viewMode === 'grid' ? 'line-clamp-2' : 'line-clamp-3'}`}>
                                {t(guide.simpleExplanation, guide.simpleExplanationBn)}
                              </p>
                            )}

                            {/* Visual Highlights */}
                            {viewMode === 'detailed' && guide && guide.visualHighlights && (
                              <div className="pt-1 space-y-1">
                                {guide.visualHighlights.slice(0, 2).map((highlight, hIdx) => (
                                  <div key={hIdx} className="flex items-center gap-1 text-xs text-[#434C5E]">
                                    <Check className="w-3 h-3 text-[#2C3A52] shrink-0" />
                                    <span className="truncate">{highlight}</span>
                                  </div>
                                ))}
                              </div>
                            )}

                            {/* Best For Tag */}
                            {guide && (
                              <div className="pt-0.5 flex items-center gap-1 flex-wrap">
                                <span className="text-[11px] font-semibold text-[#434C5E] bg-[#EFECE6] px-2 py-0.5 rounded-md truncate max-w-full border border-[#DCE0E6]">
                                  {t(`${guide.bestFor}`, `${guide.bestFor}`)}
                                </span>
                              </div>
                            )}
                          </div>

                          {/* Pricing Tag */}
                          <div className="flex items-center justify-between pt-1.5 border-t border-[#DCE0E6] text-xs">
                            <span className="text-[#5C6677] font-medium text-xs">
                              {option.priceDelta === 0 ? t('Included', 'অন্তর্ভুক্ত') : t('Charge', 'চার্জ')}
                            </span>
                            <span className={`text-xs font-bold font-mono ${option.priceDelta > 0 ? 'text-[#2C3A52] font-extrabold' : 'text-[#434C5E] font-semibold'}`}>
                              {option.priceDelta === 0 ? t('Free (৳০)', 'ফ্রি (৳০)') : `+ ৳${option.priceDelta}`}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            });
            })()}

            {/* Monogramming & Bespoke Initials Section */}
            <div className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-4 sm:p-5 shadow-xs space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-sm sm:text-base font-bold text-[#1E2530] flex items-center gap-2 font-serif-title">
                    <Type className="w-4 h-4 text-[#2C3A52]" />
                    {t('Custom Name / Initials Monogram Embroidery', 'কাস্টম মনোগ্রাম / নাম সেলাই')}
                  </h3>
                  <p className="text-xs text-[#434C5E] mt-0.5">
                    {t('Get your initials or name embroidered cleanly by master artisans (+৳80)', 'হাতার কাফে বা কলারের কাছে আপনার নাম বা আদ্যক্ষর সুঁই-সুতা দিয়ে সেলাই করে নিন (+৳৮০)')}
                  </p>
                </div>

                <label className="relative inline-flex items-center cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    checked={stitchingSpecs.hasMonogram}
                    onChange={(e) => updateStitchingSpecs({ hasMonogram: e.target.checked })}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-[#DCE0E6] peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-[#FCFBF8] after:border-[#9BA3B0] after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#2C3A52]"></div>
                </label>
              </div>

              {stitchingSpecs.hasMonogram && (
                <div className="p-4 rounded-xl bg-[#F6F4EF] border border-[#DCE0E6] space-y-4 animate-fadeIn">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
                    {/* Monogram Text Input */}
                    <div>
                      <label className="block text-xs font-bold text-[#1E2530] mb-1">
                        {t('Initials or Name (Up to 8 chars)', 'মনোগ্রাম টেক্সট (সর্বোচ্চ ৮ অক্ষর)')}
                      </label>
                      <input
                        type="text"
                        maxLength={8}
                        value={stitchingSpecs.monogramText || ''}
                        onChange={(e) => updateStitchingSpecs({ monogramText: e.target.value.toUpperCase() })}
                        placeholder="e.g. TA or TANVIR"
                        className="w-full px-3 py-2 text-xs font-mono font-bold tracking-widest rounded-lg border border-[#C5CBD4] bg-[#FCFBF8] text-[#1E2530] focus:outline-none focus:ring-2 focus:ring-[#2C3A52]/20 uppercase"
                      />
                    </div>

                    {/* Monogram Placement */}
                    <div>
                      <label className="block text-xs font-bold text-[#1E2530] mb-1">
                        {t('Placement Position', 'সেলাইয়ের স্থান')}
                      </label>
                      <select
                        value={stitchingSpecs.monogramPlacement}
                        onChange={(e) => updateStitchingSpecs({ monogramPlacement: e.target.value as any })}
                        className="w-full px-3 py-2 text-xs rounded-lg border border-[#C5CBD4] bg-[#FCFBF8] focus:outline-none font-semibold text-[#1E2530]"
                      >
                        <option value="left_cuff">{t('Sleeve Cuff Edge', 'হাতার কাফে বা কিনারায়')}</option>
                        <option value="chest_pocket">{t('Chest / Neckline Corner', 'গলা বা বুকের পাশে')}</option>
                        <option value="collar_inner">{t('Inner Neck Facing', 'গলার ভেতরের অংশে')}</option>
                        <option value="shirt_tail">{t('Lower Bottom Hem Corner', 'নিচের কিনারায়')}</option>
                      </select>
                    </div>

                    {/* Monogram Font Style */}
                    <div>
                      <label className="block text-xs font-bold text-[#1E2530] mb-1">
                        {t('Font Typography Style', 'ফন্ট স্টাইল')}
                      </label>
                      <select
                        value={stitchingSpecs.monogramFont}
                        onChange={(e) => updateStitchingSpecs({ monogramFont: e.target.value as any })}
                        className="w-full px-3 py-2 text-xs rounded-lg border border-[#C5CBD4] bg-[#FCFBF8] focus:outline-none font-semibold text-[#1E2530]"
                      >
                        <option value="classic_serif">{t('Classic Serif (Roman)', 'ক্লাসিক সেরিফ')}</option>
                        <option value="modern_sans">{t('Modern Clean Sans', 'মডার্ন সান্স')}</option>
                        <option value="script_cursive">{t('Royal Script Cursive', 'রয়্যাল স্ক্রিপ্ট কার্সিভ')}</option>
                        <option value="block_bold">{t('Bold Block Capitals', 'বোল্ড ব্লক ক্যাপিটাল')}</option>
                      </select>
                    </div>
                  </div>

                  {/* Monogram Visual Live Preview */}
                  {stitchingSpecs.monogramText && (
                    <div className="p-3 bg-[#FCFBF8] rounded-lg border border-[#DCE0E6] flex items-center justify-between">
                      <span className="text-xs text-[#434C5E] font-medium">{t('Live Monogram Embroidery Preview:', 'মনোগ্রাম প্রিভিউ:')}</span>
                      <div className="px-4 py-1.5 rounded bg-[#2C3A52] text-[#FCFBF8] font-mono tracking-widest font-bold text-sm shadow-inner border border-[#9BA3B0]">
                        {stitchingSpecs.monogramText}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Assurance banner (Fixed Light Cream & Brushed Silver high-legibility contrast) */}
            <div className="p-4 bg-[#EFECE6] text-[#1E2530] rounded-2xl flex items-center justify-between flex-wrap gap-4 border border-[#C5CBD4]">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#2C3A52] flex items-center justify-center text-[#FCFBF8] shrink-0 shadow-2xs">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-sm font-bold text-[#1E2530]">
                    {t('Have a photo reference of your favorite cut?', 'পছন্দের কোনো ডিজাইনের ছবি বা রেফারেন্স আছে?')}
                  </h4>
                  <p className="text-xs text-[#434C5E]">
                    {t('You can upload a reference photo in the next step or hand over a sample garment when our rider collects your fabric.', 'পরবর্তী ধাপে রেফারেন্স ছবি আপলোড করতে পারবেন অথবা রাইডার কাপড় নিতে এলে মাপের পোশাক বুঝিয়ে দিতে পারবেন।')}
                  </p>
                </div>
              </div>
            </div>

            {/* Navigation Buttons (Desktop Left Column Bottom) */}
            <div className="hidden sm:flex flex-wrap items-center justify-between gap-2.5 pt-3 border-t border-[#DCE0E6]">
              <button
                type="button"
                onClick={() => setActiveStep('measurements')}
                className="px-4 py-3 rounded-xl border border-[#C5CBD4] bg-[#FCFBF8] hover:bg-[#EFECE6] text-[#1E2530] text-sm font-semibold flex items-center gap-2 transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                {t('Back to Fit & Size', 'পরিমাপ ও সাইজে ফিরে যান')}
              </button>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleOpenQuickCartModal}
                  className="px-4 py-3 rounded-xl border border-[#C5CBD4] bg-[#EFECE6] hover:bg-[#E2DDD4] text-[#1E2530] text-sm font-bold flex items-center gap-2 transition-colors cursor-pointer shadow-2xs"
                >
                  <ShoppingBag className="w-4 h-4 text-[#2C3A52]" />
                  <span>
                    {editingCartItemId
                      ? t('Update Cart Item', 'কার্ট আপডেট করুন')
                      : t('Add to Cart', 'কার্টে যোগ করুন')}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setActiveStep('pickup_details');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="px-6 py-3 rounded-xl bg-[#2C3A52] hover:bg-[#1F2A3D] text-[#FCFBF8] text-sm font-bold flex items-center gap-2 transition-all shadow-xs cursor-pointer"
                >
                  <span>{t('Continue to Fabric & Pickup Details', 'পিকআপ ও কাপড়ের তথ্য')}</span>
                  <ArrowRight className="w-4 h-4 text-[#FCFBF8]" />
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* RIGHT STICKY COLUMN (Desktop): Live 2D Garment Visualizer + Quick Action */}
        <div className="hidden lg:block lg:col-span-5 xl:col-span-4 lg:sticky lg:top-20 space-y-4">
          <GarmentLiveVisualizer
            garment={activeGarment}
            selectedCustomizations={selectedCustomizations}
            stitchingSpecs={stitchingSpecs}
            fabricDetails={fabricDetails}
            t={t}
          />

          {/* Quick Jump & Continue Card */}
          <div className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-4 shadow-xs space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#434C5E] font-semibold">{t('Base Stitching + Custom Cuts', 'সেলাই + কাস্টম ডিজাইন')}</span>
              <span className="text-base font-black text-[#1E2530] font-mono tabular-nums">
                ৳{pricing.basePrice + pricing.customizationTotal}
              </span>
            </div>

            <button
              type="button"
              onClick={() => {
                setActiveStep('pickup_details');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className="w-full py-3 rounded-xl bg-[#2C3A52] hover:bg-[#1F2A3D] text-[#FCFBF8] text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-all shadow-xs cursor-pointer"
            >
              <span>{t('Continue to Fabric & Pickup', 'পরবর্তী ধাপ: কাপড় ও পিকআপ')}</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={handleOpenQuickCartModal}
              className="w-full py-2.5 rounded-xl bg-[#EFECE6] hover:bg-[#E2DDD4] text-[#1E2530] border border-[#C5CBD4] text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <ShoppingBag className="w-4 h-4 text-[#2C3A52]" />
              <span>
                {editingCartItemId
                  ? t('Save Changes to Cart', 'কার্ট পরিবর্তন সেভ করুন')
                  : t('Add to Cart & Order Multiple Items', 'কার্টে যোগ করুন (একসাথে একাধিক অর্ডার)')}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Sticky Bottom Action Bar for Mobile */}
      <MobileBottomActionBar 
        step="customize" 
        onOpenPreview={() => setShowFloatingPreviewModal(true)}
        onAddToCart={handleOpenQuickCartModal}
        addToCartLabel={editingCartItemId ? t('Save', 'সেভ') : t('Cart', 'কার্ট')}
      />

      {/* Floating Preview Modal for Mobile */}
      {showFloatingPreviewModal && (
        <ModalShell
          onClose={() => setShowFloatingPreviewModal(false)}
          maxWidthClass="max-w-lg"
          backdropClassName="modal-backdrop-dorji"
          panelClassName="bg-[#FCFBF8] border-[#C5CBD4] text-[#1E2530]"
          headerClassName="border-[#DCE0E6] bg-[#FCFBF8]"
          footerClassName="border-[#DCE0E6] bg-[#F6F4EF]"
          closeButtonClassName="text-[#434C5E] hover:text-[#1E2530] hover:bg-[#EFECE6]"
          icon={
            <div className="w-8 h-8 rounded-lg bg-[#E8ECF2] border border-[#C5CBD4] flex items-center justify-center text-[#2C3A52]">
              <Sparkles className="w-4 h-4" />
            </div>
          }
          title={
            <span className="font-serif-title text-[#1E2530]">
              {t('Live 2D Interactive Preview', 'লাইভ ২ডি পোশাক প্রিভিউ')}
            </span>
          }
          bodyClassName="p-4 sm:p-5"
          footer={
            <button
              type="button"
              onClick={() => setShowFloatingPreviewModal(false)}
              className="w-full py-2.5 bg-[#2C3A52] hover:bg-[#1F2A3D] text-[#FCFBF8] rounded-xl text-xs font-bold transition-colors cursor-pointer shadow-xs"
            >
              {t('Continue Selecting Options', 'অপশন নির্বাচন চালিয়ে যান')}
            </button>
          }
        >
          <GarmentLiveVisualizer
            garment={activeGarment}
            selectedCustomizations={selectedCustomizations}
            stitchingSpecs={stitchingSpecs}
            fabricDetails={fabricDetails}
            t={t}
          />
        </ModalShell>
      )}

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

                  {guide && (
                    <div className="text-[10px] text-[#1E2530] bg-[#EFECE6] px-2 py-1 rounded font-medium border border-[#C5CBD4]">
                      {t(`Best for: ${guide.bestFor}`, `উপযুক্ত: ${guide.bestFor}`)}
                    </div>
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

      {/* Option Guide & Preview Lightbox Modal */}
      {activeGuideModal && (
        <ModalShell
          onClose={() => setActiveGuideModal(null)}
          maxWidthClass="max-w-lg"
          zIndexClass={activeCompareGroup ? 'z-[60]' : 'z-50'}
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

              {/* Best For */}
              <div className="pt-2 border-t border-[#DCE0E6] flex items-center justify-between gap-2">
                <span className="text-xs text-[#5C6677] font-medium">
                  {t('Recommended Occasion:', 'উপযুক্ত উপলক্ষ:')}
                </span>
                <span className="text-xs font-bold text-[#1E2530] bg-[#EFECE6] border border-[#C5CBD4] px-2.5 py-1 rounded-lg">
                  {activeGuideModal.guide.bestFor}
                </span>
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
                navigate('/catalog');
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
