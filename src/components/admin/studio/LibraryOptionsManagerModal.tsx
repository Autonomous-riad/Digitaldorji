import React, { useEffect, useMemo, useState, useRef } from 'react';
import { Check, Edit2, Loader2, Plus, Trash2, X, AlertTriangle, Search } from 'lucide-react';
import { toast } from 'sonner';
import {
  LibraryAttributeGroup,
  LibraryScope,
  LibraryUsageSummary,
  ProductLibraries,
  ProductLibraryAttribute,
  ProductLibraryCategory
} from '../../../types/productStudio';
import { productStudioApi } from '../../../services/api';
import { useTailor } from '../../../context/TailorContext';
import { ModalShell } from '../../common/ModalShell';

export interface LibraryOptionsManagerModalProps {
  title: string;
  subtitle?: string;
  mode: 'category' | 'attribute';
  categoryScope?: LibraryScope;
  attributeGroup?: LibraryAttributeGroup;
  libraries: ProductLibraries;
  usage?: LibraryUsageSummary | null;
  canCreate?: boolean;
  canEdit?: boolean;
  canDelete?: boolean;
  selectedValue?: string;
  onSelectValue?: (nextValue: string) => void;
  onLibrariesUpdated: (next: ProductLibraries, usage?: LibraryUsageSummary) => void;
  onClose: () => void;
}

export const LibraryOptionsManagerModal: React.FC<LibraryOptionsManagerModalProps> = ({
  title,
  subtitle,
  mode,
  categoryScope = 'fabric',
  attributeGroup = 'fabric_pattern',
  libraries,
  usage: initialUsage,
  canCreate = true,
  canEdit = true,
  canDelete = true,
  selectedValue,
  onSelectValue,
  onLibrariesUpdated,
  onClose
}) => {
  const { t } = useTailor();
  const [usage, setUsage] = useState<LibraryUsageSummary | null>(initialUsage || null);
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);

  // Add new option form
  const [newNameEn, setNewNameEn] = useState('');
  const [newNameBn, setNewNameBn] = useState('');
  const [newSlugOrKey, setNewSlugOrKey] = useState('');
  const [newRecommendsLining, setNewRecommendsLining] = useState(false);

  // Inline edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editNameEn, setEditNameEn] = useState('');
  const [editNameBn, setEditNameBn] = useState('');
  const [editSlugOrKey, setEditSlugOrKey] = useState('');
  const [editRecommendsLining, setEditRecommendsLining] = useState(false);

  // Safe delete state
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [reassignTarget, setReassignTarget] = useState<string>('__keep__');
  const newNameEnInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let cancelled = false;
    productStudioApi
      .getLibraryUsage()
      .then((res) => {
        if (!cancelled && res?.usage) setUsage(res.usage);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const items = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (mode === 'category') {
      const list = (libraries.categories || []).filter(
        (c) => categoryScope === 'all' || c.scope === categoryScope || c.scope === 'all'
      );
      return list
        .filter((c) => !q || c.name_en.toLowerCase().includes(q) || (c.name_bn || '').toLowerCase().includes(q) || c.slug.toLowerCase().includes(q))
        .sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
    }
    const list = (libraries.attributes || []).filter((a) => a.group === attributeGroup);
    return list
      .filter((a) => !q || a.name_en.toLowerCase().includes(q) || (a.name_bn || '').toLowerCase().includes(q) || a.key.toLowerCase().includes(q))
      .sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
  }, [mode, categoryScope, attributeGroup, libraries, search]);

  const getValueForCategory = (c: ProductLibraryCategory) =>
    categoryScope === 'fabric' ? c.slug : c.name_en;

  const getValueForAttr = (a: ProductLibraryAttribute) => a.key;

  const getUsageCount = (id: string) => {
    if (!usage) return 0;
    return mode === 'category' ? usage.categories[id] || 0 : usage.attributes[id] || 0;
  };

  const isSelectedItem = (item: ProductLibraryCategory | ProductLibraryAttribute) => {
    if (!selectedValue) return false;
    const val = mode === 'category'
      ? getValueForCategory(item as ProductLibraryCategory)
      : getValueForAttr(item as ProductLibraryAttribute);
    return val.toLowerCase() === selectedValue.toLowerCase();
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canCreate) {
      toast.error(t('Permission denied to create options.', 'নতুন অপশন তৈরির অনুমতি নেই।'));
      return;
    }
    if (!newNameEn.trim()) {
      newNameEnInputRef.current?.focus();
      toast.error(t('Enter an English name before adding.', 'যোগ করার আগে ইংরেজি নাম লিখুন।'));
      return;
    }
    setBusy(true);
    try {
      if (mode === 'category') {
        const res = await productStudioApi.createCategory({
          name_en: newNameEn.trim(),
          name_bn: newNameBn.trim() || newNameEn.trim(),
          slug: newSlugOrKey.trim() || undefined,
          scope: categoryScope,
          active: true
        });
        onLibrariesUpdated(res.libraries, res.usage);
        if (res.usage) setUsage(res.usage);
        if (onSelectValue && res.category) {
          onSelectValue(getValueForCategory(res.category));
        }
      } else {
        const res = await productStudioApi.createAttribute({
          group: attributeGroup,
          name_en: newNameEn.trim(),
          name_bn: newNameBn.trim() || newNameEn.trim(),
          key: newSlugOrKey.trim() || undefined,
          ...(attributeGroup === 'fabric_opacity' ? { recommends_lining: newRecommendsLining } : {}),
          active: true
        });
        onLibrariesUpdated(res.libraries, res.usage);
        if (res.usage) setUsage(res.usage);
        if (onSelectValue && res.attribute) {
          onSelectValue(getValueForAttr(res.attribute));
        }
      }
      setNewNameEn('');
      setNewNameBn('');
      setNewSlugOrKey('');
      setNewRecommendsLining(false);
      toast.success(t('Option added', 'নতুন অপশন যোগ হয়েছে'));
    } catch (err: any) {
      toast.error(err?.message || t('Failed to add option', 'অপশন যোগ করা যায়নি'));
    } finally {
      setBusy(false);
    }
  };

  const startEdit = (item: ProductLibraryCategory | ProductLibraryAttribute) => {
    setDeletingId(null);
    setEditingId(item.id);
    setEditNameEn(item.name_en);
    setEditNameBn(item.name_bn || '');
    if (mode === 'category') {
      setEditSlugOrKey((item as ProductLibraryCategory).slug);
    } else {
      const attr = item as ProductLibraryAttribute;
      setEditSlugOrKey(attr.key);
      setEditRecommendsLining(Boolean(attr.recommends_lining));
    }
  };

  const handleSaveEdit = async (item: ProductLibraryCategory | ProductLibraryAttribute) => {
    if (!canEdit || !editNameEn.trim()) {
      toast.error(t('English name is required', 'ইংরেজি নাম দিন'));
      return;
    }
    const wasSelected = isSelectedItem(item);
    setBusy(true);
    try {
      if (mode === 'category') {
        const res = await productStudioApi.updateCategory(item.id, {
          name_en: editNameEn.trim(),
          name_bn: editNameBn.trim() || editNameEn.trim(),
          slug: editSlugOrKey.trim() || undefined,
          propagate: true
        });
        onLibrariesUpdated(res.libraries, res.usage);
        if (res.usage) setUsage(res.usage);
        if (wasSelected && onSelectValue && res.category) {
          onSelectValue(getValueForCategory(res.category));
        }
      } else {
        const res = await productStudioApi.updateAttribute(item.id, {
          name_en: editNameEn.trim(),
          name_bn: editNameBn.trim() || editNameEn.trim(),
          ...(attributeGroup === 'design_type' && editSlugOrKey.trim() ? { key: editSlugOrKey.trim() } : {}),
          ...(attributeGroup === 'fabric_opacity' ? { recommends_lining: editRecommendsLining } : {}),
          propagate: true
        });
        onLibrariesUpdated(res.libraries, res.usage);
        if (res.usage) setUsage(res.usage);
        if (wasSelected && onSelectValue && res.attribute) {
          onSelectValue(getValueForAttr(res.attribute));
        }
      }
      setEditingId(null);
      toast.success(t('Option updated across catalog', 'অপশন আপডেট হয়েছে'));
    } catch (err: any) {
      toast.error(err?.message || t('Failed to update option', 'অপশন আপডেট ব্যর্থ হয়েছে'));
    } finally {
      setBusy(false);
    }
  };

  const startDelete = (item: ProductLibraryCategory | ProductLibraryAttribute) => {
    setEditingId(null);
    setDeletingId(item.id);
    const others = items.filter((other) => other.id !== item.id);
    if (others.length > 0) {
      setReassignTarget(
        mode === 'category'
          ? (others[0] as ProductLibraryCategory).id
          : (others[0] as ProductLibraryAttribute).id
      );
    } else {
      setReassignTarget('__keep__');
    }
  };

  const handleConfirmDelete = async (item: ProductLibraryCategory | ProductLibraryAttribute) => {
    if (!canDelete) return;
    const count = getUsageCount(item.id);
    const wasSelected = isSelectedItem(item);
    const effectiveReassign = count > 0 ? reassignTarget : undefined;
    setBusy(true);
    try {
      const res =
        mode === 'category'
          ? await productStudioApi.deleteCategory(item.id, effectiveReassign)
          : await productStudioApi.deleteAttribute(item.id, effectiveReassign);
      onLibrariesUpdated(res.libraries, res.usage);
      if (res.usage) setUsage(res.usage);

      if (wasSelected && onSelectValue) {
        if (effectiveReassign && effectiveReassign !== '__keep__') {
          const replacement = items.find((x) => x.id === effectiveReassign);
          if (replacement) {
            onSelectValue(
              mode === 'category'
                ? getValueForCategory(replacement as ProductLibraryCategory)
                : getValueForAttr(replacement as ProductLibraryAttribute)
            );
          }
        } else {
          const fallback = items.find((x) => x.id !== item.id);
          if (fallback) {
            onSelectValue(
              mode === 'category'
                ? getValueForCategory(fallback as ProductLibraryCategory)
                : getValueForAttr(fallback as ProductLibraryAttribute)
            );
          }
        }
      }

      setDeletingId(null);
      toast.success(t('Option deleted', 'অপশন মুছে ফেলা হয়েছে'));
    } catch (err: any) {
      toast.error(err?.message || t('Failed to delete option', 'মুছে ফেলা ব্যর্থ হয়েছে'));
    } finally {
      setBusy(false);
    }
  };

  const showSlugInput = mode === 'category' || attributeGroup === 'design_type';

  return (
    <ModalShell
      onClose={onClose}
      maxWidthClass="max-w-2xl"
      zIndexClass="z-[70]"
      panelClassName="bg-white border-cream-300"
      headerClassName="border-cream-200 bg-cream-50/70 text-purple-950"
      bodyClassName="p-4 sm:p-5 space-y-4 text-xs"
      footerClassName="border-cream-200 bg-white"
      title={title}
      subtitle={subtitle}
      footer={
        <div className="flex items-center justify-between gap-3">
          <span className="text-[11px] text-purple-950/60 tabular-nums">
            {items.length} {t('options configured', 'টি অপশন রয়েছে')}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg bg-purple-950 hover:bg-purple-900 text-white text-xs font-semibold cursor-pointer"
          >
            {t('Done', 'সম্পন্ন')}
          </button>
        </div>
      }
    >
      {/* Add New Option Bar */}
      {canCreate && (
        <form onSubmit={handleAdd} className="p-3.5 rounded-xl bg-cream-50 border border-cream-300 space-y-2.5">
          <div className="text-[11px] font-semibold text-purple-950">
            {t('Add New Option', 'নতুন অপশন যোগ করুন')}
          </div>
          <div className={`grid grid-cols-1 gap-2 ${showSlugInput ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}>
            <input
              ref={newNameEnInputRef}
              type="text"
              value={newNameEn}
              onChange={(e) => setNewNameEn(e.target.value)}
              placeholder={t('English Name *', 'ইংরেজি নাম *')}
              className="px-3 py-2 bg-white border border-cream-300 rounded-lg text-xs text-purple-950 focus:outline-none focus:border-orange-500"
            />
            <input
              type="text"
              value={newNameBn}
              onChange={(e) => setNewNameBn(e.target.value)}
              placeholder={t('Bengali Name (Optional)', 'বাংলা নাম (ঐচ্ছিক)')}
              className="px-3 py-2 bg-white border border-cream-300 rounded-lg text-xs text-purple-950 focus:outline-none focus:border-orange-500"
            />
            {showSlugInput && (
              <input
                type="text"
                value={newSlugOrKey}
                onChange={(e) => setNewSlugOrKey(e.target.value)}
                placeholder={t('Key / Slug (auto)', 'কোড / স্লাগ (স্বয়ংক্রিয়)')}
                className="px-3 py-2 bg-white border border-cream-300 rounded-lg text-xs font-mono text-purple-950 focus:outline-none focus:border-orange-500"
              />
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            {attributeGroup === 'fabric_opacity' ? (
              <label className="inline-flex items-center gap-2 text-xs text-purple-950 cursor-pointer">
                <input
                  type="checkbox"
                  checked={newRecommendsLining}
                  onChange={(e) => setNewRecommendsLining(e.target.checked)}
                  className="rounded border-cream-300 text-orange-600 focus:ring-orange-500"
                />
                <span>{t('Recommend inner lining (Astra) at checkout', 'চেকআউটে আস্তর (Astra) সুপারিশ করুন')}</span>
              </label>
            ) : (
              <span className="text-[11px] text-purple-950/55">
                {t('Automatically synced to drawers and storefront filters', 'ড্রয়ার ও স্টোরফ্রন্ট ফিল্টারে স্বয়ংক্রিয়ভাবে যুক্ত হবে')}
              </span>
            )}
            <button
              type="submit"
              disabled={busy}
              className="px-3.5 py-2 rounded-lg bg-orange-600 hover:bg-orange-700 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
              {t('Add Option', 'যোগ করুন')}
            </button>
          </div>
        </form>
      )}

      {/* Search Bar */}
      <div className="relative">
        <Search className="w-3.5 h-3.5 text-purple-950/45 absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t('Filter existing options...', 'বিদ্যমান অপশন খুঁজুন...')}
          className="w-full pl-8 pr-3 py-2 bg-white border border-cream-300 rounded-lg text-xs text-purple-950 focus:outline-none focus:border-orange-500"
        />
      </div>

      {/* Existing Options List */}
      <div className="border border-cream-300 rounded-xl divide-y divide-cream-200 overflow-hidden bg-white">
        {items.length === 0 ? (
          <div className="py-8 px-4 text-center text-xs text-purple-950/55">
            {t('No options found. Add your first option above.', 'কোনো অপশন পাওয়া যায়নি। উপরে নতুন অপশন যোগ করুন।')}
          </div>
        ) : (
          items.map((item) => {
            const count = getUsageCount(item.id);
            const isEditingRow = editingId === item.id;
            const isDeletingRow = deletingId === item.id;
            const isSelected = isSelectedItem(item);
            const otherItems = items.filter((o) => o.id !== item.id);

            return (
              <div key={item.id} className="p-3 sm:px-4 hover:bg-cream-50/50 transition-colors space-y-2.5">
                {isEditingRow ? (
                  <div className="space-y-2.5">
                    <div className={`grid grid-cols-1 gap-2 ${showSlugInput ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}>
                      <div>
                        <label className="block text-[11px] font-semibold text-purple-950/70 mb-1">
                          {t('English Name *', 'ইংরেজি নাম *')}
                        </label>
                        <input
                          type="text"
                          value={editNameEn}
                          onChange={(e) => setEditNameEn(e.target.value)}
                          className="w-full px-2.5 py-1.5 bg-white border border-cream-300 rounded-lg text-xs text-purple-950 focus:outline-none focus:border-orange-500"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-purple-950/70 mb-1">
                          {t('Bengali Name', 'বাংলা নাম')}
                        </label>
                        <input
                          type="text"
                          value={editNameBn}
                          onChange={(e) => setEditNameBn(e.target.value)}
                          className="w-full px-2.5 py-1.5 bg-white border border-cream-300 rounded-lg text-xs text-purple-950 focus:outline-none focus:border-orange-500"
                        />
                      </div>
                      {showSlugInput && (
                        <div>
                          <label className="block text-[11px] font-semibold text-purple-950/70 mb-1">
                            {t('Key / Slug', 'স্লাগ / কোড')}
                          </label>
                          <input
                            type="text"
                            value={editSlugOrKey}
                            onChange={(e) => setEditSlugOrKey(e.target.value)}
                            className="w-full px-2.5 py-1.5 bg-white border border-cream-300 rounded-lg text-xs font-mono text-purple-950 focus:outline-none focus:border-orange-500"
                          />
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      {attributeGroup === 'fabric_opacity' ? (
                        <label className="inline-flex items-center gap-2 text-xs text-purple-950 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={editRecommendsLining}
                            onChange={(e) => setEditRecommendsLining(e.target.checked)}
                            className="rounded border-cream-300 text-orange-600 focus:ring-orange-500"
                          />
                          <span>{t('Lining recommended', 'আস্তর সুপারিশকৃত')}</span>
                        </label>
                      ) : (
                        <span className="text-[11px] text-purple-950/60 tabular-nums">
                          {count > 0
                            ? t(`Saving updates ${count} linked item(s)`, `সেভ করলে ${count}টি আইটেমে আপডেট হবে`)
                            : t('Ready to save changes', 'পরিবর্তন সেভ করতে প্রস্তুত')}
                        </span>
                      )}

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="px-3 py-1.5 rounded-lg border border-cream-300 bg-white text-xs font-semibold text-purple-950/75 hover:bg-cream-100 cursor-pointer"
                        >
                          {t('Cancel', 'বাতিল')}
                        </button>
                        <button
                          type="button"
                          disabled={busy || !editNameEn.trim()}
                          onClick={() => handleSaveEdit(item)}
                          className="px-3 py-1.5 rounded-lg bg-purple-950 hover:bg-purple-900 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          {busy ? <Loader2 className="w-3 h-3 animate-spin" /> : <Check className="w-3 h-3" />}
                          {t('Save', 'সেভ')}
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        {onSelectValue ? (
                          <button
                            type="button"
                            onClick={() => {
                              const val =
                                mode === 'category'
                                  ? getValueForCategory(item as ProductLibraryCategory)
                                  : getValueForAttr(item as ProductLibraryAttribute);
                              onSelectValue(val);
                            }}
                            className={`text-sm font-semibold text-left hover:text-orange-700 transition-colors cursor-pointer ${
                              isSelected ? 'text-orange-700' : 'text-purple-950'
                            }`}
                          >
                            {item.name_en}
                          </button>
                        ) : (
                          <span className="text-sm font-semibold text-purple-950">{item.name_en}</span>
                        )}
                        {item.name_bn && item.name_bn !== item.name_en && (
                          <span className="text-xs text-purple-950/60">· {item.name_bn}</span>
                        )}
                        {isSelected && (
                          <span className="text-[11px] font-semibold text-orange-700">· {t('Selected', 'নির্বাচিত')}</span>
                        )}
                      </div>

                      <div className="flex items-center gap-2 text-[11px] text-purple-950/60 mt-0.5 tabular-nums flex-wrap">
                        {mode === 'category' ? (
                          <span className="font-mono">{(item as ProductLibraryCategory).slug}</span>
                        ) : (
                          attributeGroup === 'design_type' && (
                            <span className="font-mono">{(item as ProductLibraryAttribute).key}</span>
                          )
                        )}
                        {(mode === 'category' || attributeGroup === 'design_type') && <span aria-hidden="true">·</span>}
                        <span>
                          {count > 0
                            ? t(`Used by ${count} item(s)`, `${count}টি আইটেমে ব্যবহৃত`)
                            : t('Unused', 'অব্যবহৃত')}
                        </span>
                        {attributeGroup === 'fabric_opacity' && (item as ProductLibraryAttribute).recommends_lining && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-amber-800 font-medium">
                              {t('Recommends lining', 'আস্তর প্রয়োজন')}
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {onSelectValue && !isSelected && (
                        <button
                          type="button"
                          onClick={() => {
                            const val =
                              mode === 'category'
                                ? getValueForCategory(item as ProductLibraryCategory)
                                : getValueForAttr(item as ProductLibraryAttribute);
                            onSelectValue(val);
                          }}
                          className="px-2.5 py-1.5 rounded-lg border border-cream-300 bg-white hover:border-orange-500 hover:text-orange-700 text-[11px] font-semibold text-purple-950 cursor-pointer"
                        >
                          {t('Use', 'নির্বাচন')}
                        </button>
                      )}
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => startEdit(item)}
                          title={t('Edit option', 'এডিট করুন')}
                          className="p-2 rounded-lg text-purple-950/70 hover:text-purple-950 hover:bg-cream-200 cursor-pointer"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => (isDeletingRow ? setDeletingId(null) : startDelete(item))}
                          title={t('Delete option', 'মুছুন')}
                          className={`p-2 rounded-lg cursor-pointer ${
                            isDeletingRow
                              ? 'bg-rose-100 text-rose-700'
                              : 'text-rose-600/75 hover:text-rose-700 hover:bg-rose-50'
                          }`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {isDeletingRow && (
                  <div className="p-3 rounded-lg bg-rose-50/70 border border-rose-200 space-y-2">
                    <div className="flex items-start gap-2 text-rose-900">
                      <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                      <div className="text-xs leading-relaxed">
                        {count > 0
                          ? t(
                              `This option is assigned to ${count} item(s). Choose a replacement before deleting:`,
                              `এই অপশনটি ${count}টি আইটেমে ব্যবহৃত হচ্ছে। মুছার আগে বিকল্প নির্বাচন করুন:`
                            )
                          : t('Delete this unused option permanently?', 'অব্যবহৃত এই অপশনটি কি স্থায়ীভাবে মুছে ফেলবেন?')}
                      </div>
                    </div>

                    {count > 0 && (
                      <select
                        value={reassignTarget}
                        onChange={(e) => setReassignTarget(e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-white border border-rose-300 rounded-lg text-xs text-purple-950 focus:outline-none"
                      >
                        {otherItems.map((other) => (
                          <option key={other.id} value={other.id}>
                            {t('Reassign to:', 'স্থানান্তর করুন:')} {other.name_en} ({other.name_bn})
                          </option>
                        ))}
                        <option value="__keep__">
                          {t('Delete option only (keep existing text on items)', 'শুধু তালিকা থেকে মুছুন (আইটেমের লেখা অপরিবর্তিত থাকবে)')}
                        </option>
                      </select>
                    )}

                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => setDeletingId(null)}
                        className="px-3 py-1.5 rounded-lg border border-cream-300 bg-white text-xs font-semibold text-purple-950/75 hover:bg-cream-100 cursor-pointer"
                      >
                        {t('Cancel', 'বাতিল')}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleConfirmDelete(item)}
                        className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        {busy ? <Loader2 className="w-3 h-3 animate-spin" /> : <X className="w-3 h-3" />}
                        {t('Confirm Delete', 'নিশ্চিত মুছুন')}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </ModalShell>
  );
};
