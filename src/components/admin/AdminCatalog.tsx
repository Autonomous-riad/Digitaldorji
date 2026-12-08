import React, { useState, useEffect, useRef } from 'react';
import { useTailor } from '../../context/TailorContext';
import { GARMENTS_DATA } from '../../data/garments';
import { DIGITAL_FABRICS_DATA } from '../../data/fabrics';
import { adminApi, productStudioApi, uploadApi } from '../../services/api';
import { BookOpen, Scissors, Sparkles, Check, X, Plus, Edit3, Edit2, Ruler, Eye, EyeOff, Loader2, Camera, Upload, Image as ImageIcon, CheckCircle2, RefreshCw, SlidersHorizontal, Trash2, RotateCcw, AlertCircle, ZoomIn, Settings2 } from 'lucide-react';
import { AdminOptionPictureModal } from './AdminOptionPictureModal';
import { CustomizationOptionArt } from '../CustomizationArt';
import { ModalShell } from '../common/ModalShell';
import { ViewportPortal } from '../common/ViewportPortal';
import { useAuth } from '../../context/AuthContext';
import { hasPermission } from '../../utils/permissions';
import { LibraryUsageSummary, ProductLibraries } from '../../types/productStudio';
import { LibraryOptionsManagerModal } from './studio/LibraryOptionsManagerModal';
import {
  formatPromptFromField,
  syncMeasurementPromptsToFields
} from '../../utils/measurementPromptSync';

const ATELIER_FABRIC_PRESETS = [
  { name: 'Giza Egyptian Cotton', category: 'Cotton', url: '/images/fabrics/giza-egyptian-cotton.jpg' },
  { name: 'Irish Flax Linen', category: 'Linen', url: '/images/fabrics/irish-flax-linen.jpg' },
  { name: 'Japanese Indigo Chambray', category: 'Chambray', url: '/images/fabrics/japanese-indigo-chambray.jpg' },
  { name: 'Italian Houndstooth Wool', category: 'Suiting', url: '/images/fabrics/italian-houndstooth.jpg' },
  { name: 'Tropical Poly-Wool Suiting', category: 'Suiting', url: '/images/fabrics/tropical-poly-wool-suiting.jpg' },
  { name: 'Mulberry Raw Silk', category: 'Silk', url: '/images/fabrics/mulberry-raw-silk.jpg' },
  { name: 'Black Cotton Twill', category: 'Cotton Twill', url: '/images/fabrics/black-cotton-twill.jpg' },
  { name: 'Oxford Bengal Stripe', category: 'Oxford Cotton', url: '/images/fabrics/oxford-bengal-stripe.jpg' },
  { name: 'Micro Gingham Poplin', category: 'Poplin', url: '/images/fabrics/micro-gingham-poplin.jpg' },
  { name: 'Handloom Khadi Cotton', category: 'Khadi', url: '/images/fabrics/handloom-khadi-cotton.jpg' },
  { name: 'Chiffon Georgette', category: 'Georgette', url: '/images/fabrics/chiffon-georgette.jpg' },
  { name: 'Zari Brocade Jamdani', category: 'Jamdani', url: '/images/fabrics/zari-brocade-jamdani.jpg' }
];

const ATELIER_GARMENT_PRESETS = [
  { name: 'Classic Panjabi Kurta', category: 'Men', url: '/images/garments/panjabi-kurta.jpg' },
  { name: 'Executive Dress Shirt', category: 'Men', url: '/images/garments/formal-shirt.jpg' },
  { name: 'Formal Trouser Pant', category: 'Men', url: '/images/garments/formal-pant.jpg' },
  { name: 'Aligarhi Pajama', category: 'Men', url: '/images/garments/pajama-aligarhi.jpg' },
  { name: 'Tailored Waistcoat', category: 'Men', url: '/images/ready-made/waistcoat-front.jpg' },
  { name: 'Designer Three-Piece Kameez', category: 'Women', url: '/images/garments/three-piece.jpg' },
  { name: 'Burkha & Abaya', category: 'Women', url: '/images/garments/burkha-abaya.jpg' },
  { name: 'Bespoke Saree Blouse', category: 'Women', url: '/images/garments/saree-blouse.jpg' },
  { name: 'Contemporary Kurti', category: 'Women', url: '/images/garments/kurti-tunic.jpg' },
  { name: 'Kids Panjabi Set', category: 'Kids', url: '/images/ready-made/kids-wear-front.jpg' }
];

export const AdminCatalog: React.FC = () => {
  const { user } = useAuth();
  const { 
    t, 
    lang,
    libraries,
    updateOptionImage,
    addCustomizationOption,
    removeCustomizationOption,
    updateCustomizationOption,
    addCustomizationGroup,
    removeCustomizationGroup,
    resetGarmentCustomizationsToDefault,
    refreshCatalog
  } = useTailor();
  const canCreateCat = hasPermission(user, 'catalog', 'create');
  const canEditCat = hasPermission(user, 'catalog', 'edit');
  const canDeleteCat = hasPermission(user, 'catalog', 'delete');
  const canManageOptions = canCreateCat || canEditCat || canDeleteCat;

  const [activeTab, setActiveTab] = useState<'garments' | 'fabrics'>('garments');
  const [fabricAudienceFilter, setFabricAudienceFilter] = useState<'all' | 'men' | 'women' | 'kids'>('all');
  const [garmentsList, setGarmentsList] = useState<any[]>(GARMENTS_DATA);
  const [fabricsList, setFabricsList] = useState<any[]>(DIGITAL_FABRICS_DATA);
  const [studioLibraries, setStudioLibraries] = useState<ProductLibraries | null>(null);
  const [libraryUsage, setLibraryUsage] = useState<LibraryUsageSummary | null>(null);
  const [manageFabricCatOpen, setManageFabricCatOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  // Modal states
  const [showAddGarmentModal, setShowAddGarmentModal] = useState(false);
  const [editingGarment, setEditingGarment] = useState<any | null>(null);
  const [schemaGarment, setSchemaGarment] = useState<any | null>(null);
  const [managingOptionsGarment, setManagingOptionsGarment] = useState<any | null>(null);
  const [editingOptionItem, setEditingOptionItem] = useState<{
    groupId: string;
    groupTitleEn: string;
    groupTitleBn: string;
    option: any;
  } | null>(null);

  // Add new option modal state
  const [addingOptionToGroup, setAddingOptionToGroup] = useState<{
    groupId: string;
    groupTitleEn: string;
    groupTitleBn: string;
  } | null>(null);
  const [newOptionForm, setNewOptionForm] = useState({
    labelEn: '',
    labelBn: '',
    priceDelta: 0,
    image: '',
    isDefault: false
  });

  // Edit existing option details modal state
  const [editingOptionDetails, setEditingOptionDetails] = useState<{
    groupId: string;
    option: any;
  } | null>(null);
  const [editOptionForm, setEditOptionForm] = useState({
    labelEn: '',
    labelBn: '',
    priceDelta: 0,
    isDefault: false
  });

  // Add new customization component group modal state
  const [showAddGroupModal, setShowAddGroupModal] = useState(false);
  const [previewOptionLightbox, setPreviewOptionLightbox] = useState<{
    groupId: string;
    groupTitleEn: string;
    groupTitleBn: string;
    option: any;
  } | null>(null);
  const [newGroupForm, setNewGroupForm] = useState({
    titleEn: '',
    titleBn: '',
    firstOptionLabelEn: '',
    firstOptionLabelBn: '',
    firstOptionPriceDelta: 0,
    firstOptionImage: ''
  });

  // Photo modal states for Fabrics and Garments
  const [editingFabricPhoto, setEditingFabricPhoto] = useState<any | null>(null);
  const [editingGarmentPhoto, setEditingGarmentPhoto] = useState<any | null>(null);
  const [photoTab, setPhotoTab] = useState<'presets' | 'upload' | 'url'>('presets');
  const [imageDraftUrl, setImageDraftUrl] = useState('');
  const [isUploading, setIsUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Fabric details modal state
  const [editingFabric, setEditingFabric] = useState<any | null>(null);
  const [showAddFabricModal, setShowAddFabricModal] = useState(false);
  const [fabricFormData, setFabricFormData] = useState({
    nameEn: '',
    nameBn: '',
    gender: 'men' as 'men' | 'women' | 'kids',
    pricePerGaz: 450,
    colorName: '',
    materialCategory: 'cotton',
    stockGaz: 80,
    lowStockThresholdGaz: 15,
    inStock: true,
    image: ''
  });

  // Form states for Garment Add / Edit
  const [nameEn, setNameEn] = useState('');
  const [nameBn, setNameBn] = useState('');
  const [basePrice, setBasePrice] = useState('1200');
  const [recommendedGaz, setRecommendedGaz] = useState('2.5');
  const [standardDays, setStandardDays] = useState('5');
  const [gender, setGender] = useState('men');
  const [categoryEn, setCategoryEn] = useState('Traditional');

  // Schema Editor state
  const [customFields, setCustomFields] = useState<{ id: string; text: string }[]>([]);
  const [newFieldName, setNewFieldName] = useState('');
  const newSchemaFieldInputRef = useRef<HTMLInputElement>(null);

  const triggerToast = (message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3500);
  };

  const activeLibraries = studioLibraries || libraries;
  const fabricCategories = (activeLibraries.categories || [])
    .filter((c) => (c.scope === 'fabric' || c.scope === 'all') && c.active !== false)
    .sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));

  const formatMaterialLabel = (slug: string) => {
    const matched = (activeLibraries.categories || []).find(
      (c) => (c.scope === 'fabric' || c.scope === 'all') && c.slug.toLowerCase() === (slug || '').toLowerCase()
    );
    return matched ? matched.name_en : (slug || '').replace(/[_-]+/g, ' ').replace(/\b\w/g, (ch) => ch.toUpperCase());
  };

  const loadCatalogData = async () => {
    setLoading(true);
    try {
      const [res, libRes] = await Promise.all([
        adminApi.getCatalog(),
        productStudioApi.getLibraries().catch(() => null)
      ]);
      if (res.garments) setGarmentsList(res.garments);
      if (res.fabrics) setFabricsList(res.fabrics);
      if (libRes?.libraries) setStudioLibraries(libRes.libraries);
      if (libRes?.usage) setLibraryUsage(libRes.usage);
    } catch (err: any) {
      console.error('Failed to load catalog data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCatalogData();
  }, []);

  useEffect(() => {
    if (!managingOptionsGarment && !previewOptionLightbox) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (previewOptionLightbox) {
        setPreviewOptionLightbox(null);
      } else if (
        managingOptionsGarment &&
        !addingOptionToGroup &&
        !editingOptionDetails &&
        !showAddGroupModal &&
        !editingOptionItem
      ) {
        setManagingOptionsGarment(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    managingOptionsGarment,
    previewOptionLightbox,
    addingOptionToGroup,
    editingOptionDetails,
    showAddGroupModal,
    editingOptionItem
  ]);

  const toggleGarmentActive = async (id: string) => {
    const item = garmentsList.find(g => g.id === id);
    if (!item) return;
    const nextActive = item.active === false ? true : false;

    // Optimistic UI update
    setGarmentsList(prev => prev.map(g => g.id === id ? { ...g, active: nextActive } : g));

    try {
      await adminApi.updateGarment(id, { active: nextActive });
      triggerToast(nextActive ? 'Garment style enabled!' : 'Garment style disabled!', 'success');
    } catch (err: any) {
      setGarmentsList(prev => prev.map(g => g.id === id ? { ...g, active: !nextActive } : g));
      triggerToast(err.message || 'Failed to update garment active state', 'error');
    }
  };

  const toggleFabricStock = async (id: string) => {
    const item = fabricsList.find(f => f.id === id);
    if (!item) return;
    const nextInStock = !item.inStock;

    // Optimistic UI update
    setFabricsList(prev => prev.map(f => f.id === id ? { ...f, inStock: nextInStock } : f));

    try {
      await adminApi.updateFabric(id, { inStock: nextInStock });
      await refreshCatalog();
      triggerToast(nextInStock ? 'Fabric marked as In-Stock!' : 'Fabric marked as Out-of-Stock!', 'success');
    } catch (err: any) {
      setFabricsList(prev => prev.map(f => f.id === id ? { ...f, inStock: !nextInStock } : f));
      triggerToast(err.message || 'Failed to update fabric stock state', 'error');
    }
  };

  // Open Fabric Photo Modal
  const handleOpenFabricPhotoModal = (fabric: any) => {
    setEditingFabricPhoto(fabric);
    setImageDraftUrl(fabric.image || '/images/fabrics/giza-egyptian-cotton.jpg');
    setPhotoTab('presets');
  };

  // Save Fabric Photo
  const handleSaveFabricPhoto = async () => {
    if (!editingFabricPhoto) return;
    if (!imageDraftUrl.trim()) {
      triggerToast('Please provide an image URL or choose a preset', 'error');
      return;
    }

    const fabricId = editingFabricPhoto.id;
    const newUrl = imageDraftUrl.trim();

    // Optimistic update
    setFabricsList(prev => prev.map(f => f.id === fabricId ? { ...f, image: newUrl, swatchImage: newUrl } : f));
    setIsSubmitting(true);

    try {
      await adminApi.updateFabric(fabricId, { image: newUrl, swatchImage: newUrl });
      triggerToast('Fabric picture updated successfully!', 'success');
      setEditingFabricPhoto(null);
    } catch (err: any) {
      triggerToast(err.message || 'Failed to update fabric picture', 'error');
      // Revert if error
      loadCatalogData();
    } finally {
      setIsSubmitting(false);
    }
  };

  // Open Garment Photo Modal
  const handleOpenGarmentPhotoModal = (garment: any) => {
    setEditingGarmentPhoto(garment);
    setImageDraftUrl(garment.image || '/images/garments/panjabi-kurta.jpg');
    setPhotoTab('presets');
  };

  // Save Garment Photo
  const handleSaveGarmentPhoto = async () => {
    if (!editingGarmentPhoto) return;
    if (!imageDraftUrl.trim()) {
      triggerToast('Please provide an image URL or choose a preset', 'error');
      return;
    }

    const garmentId = editingGarmentPhoto.id;
    const newUrl = imageDraftUrl.trim();

    // Optimistic update
    setGarmentsList(prev => prev.map(g => g.id === garmentId ? { ...g, image: newUrl } : g));
    setIsSubmitting(true);

    try {
      await adminApi.updateGarment(garmentId, { image: newUrl });
      triggerToast('Garment style picture updated successfully!', 'success');
      setEditingGarmentPhoto(null);
    } catch (err: any) {
      triggerToast(err.message || 'Failed to update garment picture', 'error');
      loadCatalogData();
    } finally {
      setIsSubmitting(false);
    }
  };

  // Handle Image File Upload (for either Fabric or Garment)
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      triggerToast('Please select a valid image file (JPG, PNG, WebP)', 'error');
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      triggerToast('Image file size must be under 5MB', 'error');
      return;
    }

    setIsUploading(true);
    try {
      const res = await uploadApi.uploadImage(file, file.name);
      if (res.url) {
        setImageDraftUrl(res.url);
        triggerToast('Image uploaded successfully! Click "Save Picture" to apply.', 'success');
      }
    } catch (err: any) {
      console.warn('API upload fallback to base64 data URL', err);
      // Fallback: Read as Data URL directly
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          setImageDraftUrl(reader.result);
          triggerToast('Image loaded! Click "Save Picture" to apply.', 'success');
        }
      };
      reader.readAsDataURL(file);
    } finally {
      setIsUploading(false);
    }
  };

  // Open Edit Fabric Details Modal
  const handleOpenEditFabric = (f: any) => {
    setEditingFabric(f);
    setFabricFormData({
      nameEn: f.nameEn || '',
      nameBn: f.nameBn || '',
      gender: f.gender === 'women' ? 'women' : f.gender === 'kids' ? 'kids' : 'men',
      pricePerGaz: f.pricePerGaz || 450,
      colorName: f.colorName || '',
      materialCategory: f.materialCategory || 'cotton',
      stockGaz: f.stockGaz !== undefined ? Number(f.stockGaz) : 85,
      lowStockThresholdGaz: f.lowStockThresholdGaz !== undefined ? Number(f.lowStockThresholdGaz) : 15,
      inStock: f.inStock !== false,
      image: f.image || ''
    });
  };

  const handleCreateNewFabric = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      const res = await adminApi.createFabric({
        nameEn: fabricFormData.nameEn,
        nameBn: fabricFormData.nameBn || fabricFormData.nameEn,
        gender: fabricFormData.gender,
        pricePerGaz: Number(fabricFormData.pricePerGaz) || 450,
        colorName: fabricFormData.colorName || 'Ivory Cream',
        materialCategory: fabricFormData.materialCategory || 'cotton',
        stockGaz: Number(fabricFormData.stockGaz) || 80,
        lowStockThresholdGaz: Number(fabricFormData.lowStockThresholdGaz) || 15,
        image: fabricFormData.image || '/images/fabrics/giza-egyptian-cotton.jpg'
      });
      if (res.fabric) {
        setFabricsList(prev => [res.fabric, ...prev]);
      }
      await refreshCatalog();
      setShowAddFabricModal(false);
      triggerToast('New fabric roll added to inventory!', 'success');
    } catch (err: any) {
      triggerToast(err.message || 'Failed to add fabric', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Save Fabric Details
  const handleSaveFabricDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingFabric) return;

    const price = Number(fabricFormData.pricePerGaz);
    const stockGazNum = Number(fabricFormData.stockGaz);
    if (isNaN(price) || price < 0) {
      triggerToast('Price per gaz must be a positive number', 'error');
      return;
    }

    setIsSubmitting(true);
    try {
      await adminApi.updateFabric(editingFabric.id, {
        nameEn: fabricFormData.nameEn,
        nameBn: fabricFormData.nameBn,
        gender: fabricFormData.gender,
        pricePerGaz: price,
        colorName: fabricFormData.colorName,
        materialCategory: fabricFormData.materialCategory,
        stockGaz: stockGazNum,
        lowStockThresholdGaz: Number(fabricFormData.lowStockThresholdGaz) || 15,
        inStock: stockGazNum > 0 ? fabricFormData.inStock : false,
        image: fabricFormData.image
      });

      setFabricsList(prev => prev.map(f => f.id === editingFabric.id ? {
        ...f,
        ...fabricFormData,
        pricePerGaz: price,
        stockGaz: stockGazNum,
        inStock: stockGazNum > 0 ? fabricFormData.inStock : false,
        pricePerMeter: Math.round(price * 1.0936)
      } : f));
      await refreshCatalog();

      triggerToast('Fabric details & yardage stock updated!', 'success');
      setEditingFabric(null);
    } catch (err: any) {
      triggerToast(err.message || 'Failed to update fabric', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleOpenAdd = () => {
    setNameEn('');
    setNameBn('');
    setBasePrice('1200');
    setRecommendedGaz('2.5');
    setStandardDays('5');
    setShowAddGarmentModal(true);
  };

  const handleCreateGarment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nameEn.trim()) {
      triggerToast('Please enter the garment name in English', 'error');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await adminApi.createGarment({
        nameEn: nameEn.trim(),
        nameBn: nameBn.trim() || nameEn.trim(),
        categoryEn,
        categoryBn: categoryEn,
        gender,
        basePrice: Number(basePrice) || 1200,
        recommendedFabricGaz: Number(recommendedGaz) || 2.5,
        standardDays: Number(standardDays) || 5,
        expressDays: Math.max(2, (Number(standardDays) || 5) - 2),
        expressPriceExtra: 500,
        image: '/images/garments/panjabi-kurta.jpg',
        popular: true,
        active: true,
        measurementSchema: ['Chest / বুকে', 'Waist / কোমর', 'Length / দৈর্ঘ্য', 'Shoulder / কাঁধ', 'Sleeve / হাতা']
      });
      if (res.garment) {
        setGarmentsList(prev => [res.garment, ...prev]);
      }
      setShowAddGarmentModal(false);
      triggerToast(t('New garment style saved to catalog!', 'নতুন পোশাক ক্যাটালগে সেভ হয়েছে!'), 'success');
    } catch (err: any) {
      triggerToast(err.message || 'Failed to create garment style', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSaveEditGarment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingGarment) return;

    const priceNum = Number(basePrice);
    const gazNum = Number(recommendedGaz);
    const daysNum = Number(standardDays);

    if (isNaN(priceNum) || priceNum < 0) {
      triggerToast('Price must be a positive number', 'error');
      return;
    }
    if (isNaN(gazNum) || gazNum < 0) {
      triggerToast('Fabric required must be a positive number', 'error');
      return;
    }
    if (isNaN(daysNum) || daysNum < 1) {
      triggerToast('Delivery days must be at least 1 day', 'error');
      return;
    }

    setIsSubmitting(true);
    try {
      await adminApi.updateGarment(editingGarment.id, {
        basePrice: priceNum,
        recommendedFabricGaz: gazNum,
        standardDays: daysNum
      });
      setGarmentsList(prev => prev.map(g => g.id === editingGarment.id ? {
        ...g,
        basePrice: priceNum,
        recommendedFabricGaz: gazNum,
        standardDays: daysNum
      } : g));
      setEditingGarment(null);
      triggerToast('Garment pricing updated successfully!', 'success');
    } catch (err: any) {
      triggerToast(err.message || 'Failed to save changes', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const makeCatalogPromptRow = (text: string) => ({
    id: `cf_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    text
  });

  const handleOpenSchema = (g: any) => {
    setSchemaGarment(g);
    const initialPrompts: string[] = Array.isArray(g.measurementSchema)
      ? g.measurementSchema
      : Array.isArray(g.measurement_schema?.fields)
        ? g.measurement_schema.fields.map((f: any) => formatPromptFromField(f)).filter(Boolean)
        : Array.isArray(g.measurementFields)
          ? g.measurementFields.map((f: any) => formatPromptFromField(f)).filter(Boolean)
          : ['Chest / বুকে', 'Waist / কোমর', 'Length / দৈর্ঘ্য', 'Shoulder / কাঁধ', 'Sleeve / হাতা'];
    setCustomFields(initialPrompts.map(makeCatalogPromptRow));
    setNewFieldName('');
  };

  const handleAddFieldToSchema = () => {
    const val = newFieldName.trim();
    if (!val) {
      newSchemaFieldInputRef.current?.focus();
      triggerToast(t('Enter a measurement field name before adding', 'যোগ করার আগে মাপের নাম লিখুন'), 'error');
      return;
    }
    if (customFields.some((f) => f.text.trim().toLowerCase() === val.toLowerCase())) {
      newSchemaFieldInputRef.current?.focus();
      triggerToast(t(`"${val}" is already in this schema`, `"${val}" ইতিমধ্যেই রয়েছে`), 'error');
      return;
    }
    setCustomFields((prev) => [...prev, makeCatalogPromptRow(val)]);
    setNewFieldName('');
    requestAnimationFrame(() => newSchemaFieldInputRef.current?.focus());
  };

  const handleRemoveFieldFromSchema = (id: string) => {
    setCustomFields((prev) => prev.filter((f) => f.id !== id));
  };

  const handleSaveSchema = async () => {
    if (!schemaGarment) return;
    if (customFields.some((f) => !f.text.trim())) {
      triggerToast(t('Please fill or remove blank measurement rows', 'খালি সারি পূরণ করুন অথবা মুছে ফেলুন'), 'error');
      return;
    }
    setIsSubmitting(true);
    try {
      const synced = syncMeasurementPromptsToFields(
        customFields.map((f) => f.text.trim()),
        schemaGarment.measurementFields,
        schemaGarment.measurement_schema
      );
      await adminApi.updateGarment(schemaGarment.id, {
        measurementSchema: synced.measurementSchema,
        measurementFields: synced.measurementFields,
        measurement_schema: synced.measurement_schema
      });
      setGarmentsList(prev =>
        prev.map(g =>
          g.id === schemaGarment.id
            ? {
                ...g,
                measurementSchema: synced.measurementSchema,
                measurementFields: synced.measurementFields,
                measurement_schema: synced.measurement_schema
              }
            : g
        )
      );
      setSchemaGarment(null);
      triggerToast(t('Measurement schema saved!', 'মেজারমেন্ট স্কিমা সেভ হয়েছে!'), 'success');
    } catch (err: any) {
      triggerToast(err.message || 'Failed to save measurement schema', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Option and Category Management Handlers
  const handleCreateOption = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!managingOptionsGarment || !addingOptionToGroup) return;
    if (!newOptionForm.labelEn.trim()) {
      triggerToast('Please enter an option name in English', 'error');
      return;
    }

    const optionId = `opt_${newOptionForm.labelEn.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_${Date.now() % 10000}`;
    const newOption = {
      id: optionId,
      labelEn: newOptionForm.labelEn.trim(),
      labelBn: newOptionForm.labelBn.trim() || newOptionForm.labelEn.trim(),
      priceDelta: Number(newOptionForm.priceDelta) || 0,
      image: newOptionForm.image.trim() || undefined
    };

    try {
      await addCustomizationOption(managingOptionsGarment.id, addingOptionToGroup.groupId, newOption);

      const updateList = (list: any[]) => list.map(g => {
        if (g.id !== managingOptionsGarment.id) return g;
        return {
          ...g,
          customizationGroups: (g.customizationGroups || []).map((grp: any) => {
            if (grp.id !== addingOptionToGroup.groupId) return grp;
            const opts = [...(grp.options || []), newOption];
            return {
              ...grp,
              options: opts,
              defaultOptionId: newOptionForm.isDefault ? optionId : grp.defaultOptionId
            };
          })
        };
      });

      setGarmentsList(prev => updateList(prev));
      setManagingOptionsGarment((prev: any) => prev ? updateList([prev])[0] : null);
      setAddingOptionToGroup(null);
      setNewOptionForm({ labelEn: '', labelBn: '', priceDelta: 0, image: '', isDefault: false });
      triggerToast(t('New style option added successfully!', 'নতুন স্টাইল অপশন যোগ করা হয়েছে!'), 'success');
    } catch (err: any) {
      triggerToast(err.message || 'Failed to add option', 'error');
    }
  };

  const handleDeleteOption = async (groupId: string, optionId: string, optionLabel: string) => {
    if (!managingOptionsGarment) return;
    const grp = managingOptionsGarment.customizationGroups?.find((g: any) => g.id === groupId);
    if (grp && (grp.options?.length || 0) <= 1) {
      triggerToast(t('Each category must have at least one style option', 'প্রতিটি ক্যাটাগরিতে অন্তত একটি অপশন থাকতে হবে'), 'error');
      return;
    }

    try {
      await removeCustomizationOption(managingOptionsGarment.id, groupId, optionId);

      const updateList = (list: any[]) => list.map(g => {
        if (g.id !== managingOptionsGarment.id) return g;
        return {
          ...g,
          customizationGroups: (g.customizationGroups || []).map((grpItem: any) => {
            if (grpItem.id !== groupId) return grpItem;
            const rem = (grpItem.options || []).filter((o: any) => o.id !== optionId);
            return {
              ...grpItem,
              options: rem,
              defaultOptionId: grpItem.defaultOptionId === optionId ? (rem[0]?.id || '') : grpItem.defaultOptionId
            };
          })
        };
      });

      setGarmentsList(prev => updateList(prev));
      setManagingOptionsGarment((prev: any) => prev ? updateList([prev])[0] : null);
      triggerToast(t(`Removed "${optionLabel}" option`, `"${optionLabel}" অপশনটি মুছে ফেলা হয়েছে`), 'success');
    } catch (err: any) {
      triggerToast(err.message || 'Failed to remove option', 'error');
    }
  };

  const handleSaveEditOption = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!managingOptionsGarment || !editingOptionDetails) return;

    const updates = {
      labelEn: editOptionForm.labelEn.trim(),
      labelBn: editOptionForm.labelBn.trim() || editOptionForm.labelEn.trim(),
      priceDelta: Number(editOptionForm.priceDelta) || 0
    };

    try {
      await updateCustomizationOption(managingOptionsGarment.id, editingOptionDetails.groupId, editingOptionDetails.option.id, updates);

      const updateList = (list: any[]) => list.map(g => {
        if (g.id !== managingOptionsGarment.id) return g;
        return {
          ...g,
          customizationGroups: (g.customizationGroups || []).map((grp: any) => {
            if (grp.id !== editingOptionDetails.groupId) return grp;
            return {
              ...grp,
              options: (grp.options || []).map((o: any) => o.id === editingOptionDetails.option.id ? { ...o, ...updates } : o),
              defaultOptionId: editOptionForm.isDefault ? editingOptionDetails.option.id : grp.defaultOptionId
            };
          })
        };
      });

      setGarmentsList(prev => updateList(prev));
      setManagingOptionsGarment((prev: any) => prev ? updateList([prev])[0] : null);
      setEditingOptionDetails(null);
      triggerToast(t('Option details updated successfully!', 'অপশনের বিবরণ সেভ হয়েছে!'), 'success');
    } catch (err: any) {
      triggerToast(err.message || 'Failed to update option details', 'error');
    }
  };

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!managingOptionsGarment) return;
    if (!newGroupForm.titleEn.trim() || !newGroupForm.firstOptionLabelEn.trim()) {
      triggerToast('Please provide a category title and at least one initial option name', 'error');
      return;
    }

    const groupId = `grp_${newGroupForm.titleEn.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_${Date.now() % 10000}`;
    const firstOptId = `opt_${newGroupForm.firstOptionLabelEn.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_${Date.now() % 10000}`;

    const newGroup = {
      id: groupId,
      titleEn: newGroupForm.titleEn.trim(),
      titleBn: newGroupForm.titleBn.trim() || newGroupForm.titleEn.trim(),
      defaultOptionId: firstOptId,
      options: [
        {
          id: firstOptId,
          labelEn: newGroupForm.firstOptionLabelEn.trim(),
          labelBn: newGroupForm.firstOptionLabelBn.trim() || newGroupForm.firstOptionLabelEn.trim(),
          priceDelta: Number(newGroupForm.firstOptionPriceDelta) || 0,
          image: newGroupForm.firstOptionImage.trim() || undefined
        }
      ]
    };

    try {
      await addCustomizationGroup(managingOptionsGarment.id, newGroup);

      const updateList = (list: any[]) => list.map(g => {
        if (g.id !== managingOptionsGarment.id) return g;
        return {
          ...g,
          customizationGroups: [...(g.customizationGroups || []), newGroup]
        };
      });

      setGarmentsList(prev => updateList(prev));
      setManagingOptionsGarment((prev: any) => prev ? updateList([prev])[0] : null);
      setShowAddGroupModal(false);
      setNewGroupForm({
        titleEn: '',
        titleBn: '',
        firstOptionLabelEn: '',
        firstOptionLabelBn: '',
        firstOptionPriceDelta: 0,
        firstOptionImage: ''
      });
      triggerToast(t('New component category added successfully!', 'নতুন ক্যাটাগরি তৈরি হয়েছে!'), 'success');
    } catch (err: any) {
      triggerToast(err.message || 'Failed to add group', 'error');
    }
  };

  const handleDeleteGroup = async (groupId: string, groupTitle: string) => {
    if (!managingOptionsGarment) return;

    try {
      await removeCustomizationGroup(managingOptionsGarment.id, groupId);

      const updateList = (list: any[]) => list.map(g => {
        if (g.id !== managingOptionsGarment.id) return g;
        return {
          ...g,
          customizationGroups: (g.customizationGroups || []).filter((grp: any) => grp.id !== groupId)
        };
      });

      setGarmentsList(prev => updateList(prev));
      setManagingOptionsGarment((prev: any) => prev ? updateList([prev])[0] : null);
      triggerToast(t(`Removed "${groupTitle}" category`, `"${groupTitle}" ক্যাটাগরি মুছে ফেলা হয়েছে`), 'success');
    } catch (err: any) {
      triggerToast(err.message || 'Failed to remove category', 'error');
    }
  };

  const handleResetOptionsToDefault = async () => {
    if (!managingOptionsGarment) return;

    try {
      await resetGarmentCustomizationsToDefault(managingOptionsGarment.id);

      const original = GARMENTS_DATA.find(g => g.id === managingOptionsGarment.id);
      if (original) {
        const updateList = (list: any[]) => list.map(g => {
          if (g.id !== managingOptionsGarment.id) return g;
          return {
            ...g,
            customizationGroups: original.customizationGroups
          };
        });
        setGarmentsList(prev => updateList(prev));
        setManagingOptionsGarment((prev: any) => prev ? updateList([prev])[0] : null);
        triggerToast(t('Reset all customizations to factory template!', 'ফ্যাক্টরি ডিফল্ট অপশন ফিরিয়ে আনা হয়েছে!'), 'success');
      }
    } catch (err: any) {
      triggerToast(err.message || 'Failed to reset customizations', 'error');
    }
  };

  return (
    <div className="space-y-6">
      {toast && (
        <ViewportPortal lockScroll={false}>
          <div className={`fixed bottom-4 right-4 z-50 flex items-center gap-2 px-4 py-3 rounded-xl border text-xs font-semibold shadow-lg transition-all animate-stepFadeIn ${
            toast.type === 'success' 
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800' 
              : 'bg-red-50 border-red-200 text-red-800'
          }`}>
            <Check className="w-4 h-4 shrink-0" />
            <span>{toast.message}</span>
          </div>
        </ViewportPortal>
      )}

      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold font-serif-title text-slate-950 flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-indigo-700" />
            <span>{t('Garment Styles & Fabric Catalog Inventory', 'পোশাক ও ফ্যাব্রিক ক্যাটালগ স্টক')}</span>
          </h1>
          <p className="text-xs text-slate-600 mt-1">
            {t('Manage bespoke tailoring patterns, base stitching charges, measurement schemas, and fabric inventory pictures.', 'সেলাই রেট, পোশাক মেজারমেন্ট স্কিমা, কাপড়ের ছবি ও স্টক নিয়ন্ত্রণ করুন।')}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={loadCatalogData}
            className="p-2 text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors"
            title="Refresh Catalog"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            onClick={() => {
              setFabricFormData({
                nameEn: '',
                nameBn: '',
                gender: fabricAudienceFilter === 'women' ? 'women' : fabricAudienceFilter === 'kids' ? 'kids' : 'men',
                pricePerGaz: 480,
                colorName: 'Ivory Cream',
                materialCategory: 'cotton',
                stockGaz: 80,
                lowStockThresholdGaz: 15,
                inStock: true,
                image: '/images/fabrics/giza-egyptian-cotton.jpg'
              });
              setShowAddFabricModal(true);
            }}
            className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white font-semibold text-xs rounded-xl shadow-xs flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{t('Add Fabric Roll', 'নতুন কাপড় যোগ করুন')}</span>
          </button>
          <button
            onClick={handleOpenAdd}
            className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs rounded-xl shadow-xs flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{t('Add New Garment', 'নতুন পোশাক যোগ করুন')}</span>
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-200 pb-2 text-xs font-semibold">
        <button
          onClick={() => setActiveTab('garments')}
          className={`px-4 py-2 rounded-xl transition-colors cursor-pointer ${
            activeTab === 'garments' ? 'bg-indigo-600 text-white' : 'text-slate-700 hover:text-slate-900 bg-slate-100'
          }`}
        >
          {t('Tailoring Garments', 'পোশাকের ধরন')} ({garmentsList.length})
        </button>
        <button
          onClick={() => setActiveTab('fabrics')}
          className={`px-4 py-2 rounded-xl transition-colors cursor-pointer ${
            activeTab === 'fabrics' ? 'bg-indigo-600 text-white' : 'text-slate-700 hover:text-slate-900 bg-slate-100'
          }`}
        >
          {t('Fabric Inventory Rolls', 'কাপড়ের রোল ও স্টক')} ({fabricsList.length})
        </button>
      </div>

      {activeTab === 'garments' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {garmentsList.map((g) => {
            const isActive = g.active !== false;
            return (
              <div key={g.id} className={`bg-white rounded-2xl border p-4 space-y-3 transition-all shadow-xs ${
                isActive ? 'border-slate-200' : 'border-slate-300 opacity-60'
              }`}>
                <div className="flex gap-3">
                  <div className="relative group shrink-0">
                    <img
                      src={g.image}
                      alt={g.nameEn}
                      loading="lazy"
                      className="w-16 h-16 rounded-xl object-cover border border-slate-200 bg-slate-50"
                      onError={(e) => { (e.target as HTMLImageElement).src = '/images/garments/panjabi-kurta.jpg'; }}
                    />
                    <button
                      onClick={() => handleOpenGarmentPhotoModal(g)}
                      className="absolute inset-0 bg-slate-950/70 text-white rounded-xl flex flex-col items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer p-1"
                      title="Change garment photo"
                    >
                      <Camera className="w-4 h-4" />
                      <span className="text-[9px] font-bold mt-0.5">Photo</span>
                    </button>
                  </div>

                  <div className="space-y-1 flex-1 min-w-0">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] uppercase font-bold text-indigo-700">{g.gender} • {g.categoryEn}</span>
                      <button
                        onClick={() => toggleGarmentActive(g.id)}
                        className={`text-[10px] px-2 py-0.5 rounded font-bold border ${
                          isActive ? 'bg-emerald-50 text-green-700 border-emerald-200' : 'bg-red-50 text-red-700 border-red-200'
                        }`}
                        title="Toggle Active Status"
                      >
                        {isActive ? 'Active' : 'Disabled'}
                      </button>
                    </div>
                    <h3 className="text-sm font-bold text-slate-950 leading-tight truncate">{g.nameEn}</h3>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold font-mono text-green-700">৳{g.basePrice}</span>
                      <span className="text-[11px] text-slate-600 font-medium">({g.standardDays} days)</span>
                    </div>
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-200 flex items-center justify-between text-xs">
                  <span className="text-slate-600 font-medium">{g.recommendedFabricGaz} Gaz Fabric</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => handleOpenGarmentPhotoModal(g)}
                      className="px-2 py-1 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors"
                      title={t('Change Garment Picture', 'পোশাকের ছবি পরিবর্তন')}
                    >
                      <Camera className="w-3 h-3 text-amber-700" />
                      <span>{t('Picture', 'ছবি')}</span>
                    </button>
                    <button
                      onClick={() => setManagingOptionsGarment(g)}
                      className="px-2 py-1 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors"
                      title={t('Customize Component / Style Option Pictures', 'অপশনগুলোর ছবি কাস্টমাইজ করুন')}
                    >
                      <SlidersHorizontal className="w-3 h-3 text-blue-700" />
                      <span>{t('Options', 'অপশন')}</span>
                    </button>
                    <button
                      onClick={() => handleOpenSchema(g)}
                      className="px-2 py-1 bg-slate-100 text-slate-700 hover:bg-slate-200 rounded-lg text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                      title="Edit Measurement Schema"
                    >
                      <Ruler className="w-3 h-3 text-indigo-700" />
                      <span>Schema</span>
                    </button>
                    <button
                      onClick={() => {
                        setEditingGarment(g);
                        setBasePrice(String(g.basePrice));
                        setRecommendedGaz(String(g.recommendedFabricGaz));
                        setStandardDays(String(g.standardDays));
                      }}
                      className="px-2 py-1 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 rounded-lg text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <Edit3 className="w-3 h-3 text-indigo-700" />
                      <span>Edit</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="space-y-4">
          {/* Audience Filter Tabs for Fabric Inventory Rolls */}
          <div
            className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-xl border border-slate-200 text-xs"
            role="tablist"
            aria-label={t('Filter fabric rolls by audience', 'কাপড়ের শ্রেণি অনুযায়ী ফিল্টার')}
          >
            {(
              [
                { id: 'all' as const, label: t('All', 'সব'), count: fabricsList.length },
                { id: 'men' as const, label: t("Men's", 'পুরুষ'), count: fabricsList.filter(f => (f.gender || 'men') === 'men').length },
                { id: 'women' as const, label: t("Women's", 'নারী'), count: fabricsList.filter(f => f.gender === 'women').length },
                { id: 'kids' as const, label: t("Kids'", 'ছোটদের'), count: fabricsList.filter(f => f.gender === 'kids').length },
              ]
            ).map((tab) => {
              const active = fabricAudienceFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setFabricAudienceFilter(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    active ? 'bg-indigo-600 text-white shadow-2xs' : 'text-slate-700 hover:bg-white'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold tabular-nums ${
                      active ? 'bg-indigo-700 text-white' : 'bg-slate-200 text-slate-700'
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          {fabricsList.filter(f => fabricAudienceFilter === 'all' || (f.gender || 'men') === fabricAudienceFilter).length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-2">
              <p className="text-sm font-semibold text-slate-800">
                {t('No fabric rolls assigned to this audience yet.', 'এই শ্রেণির জন্য এখনো কোনো কাপড় যোগ করা হয়নি।')}
              </p>
              <button
                type="button"
                onClick={() => setFabricAudienceFilter('all')}
                className="text-xs font-bold text-indigo-700 hover:underline cursor-pointer"
              >
                {t('Show all fabric rolls', 'সব কাপড় দেখুন')}
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {fabricsList
                .filter(f => fabricAudienceFilter === 'all' || (f.gender || 'men') === fabricAudienceFilter)
                .map((f) => (
                <div key={f.id} className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 shadow-xs">
                  <div className="flex gap-3">
                    <div className="relative group shrink-0">
                      <img
                        src={f.image}
                        alt={f.nameEn}
                        loading="lazy"
                        className="w-16 h-16 rounded-xl object-cover border border-slate-200 bg-slate-50"
                        onError={(e) => { (e.target as HTMLImageElement).src = '/images/fabrics/giza-egyptian-cotton.jpg'; }}
                      />
                      <button
                        onClick={() => handleOpenFabricPhotoModal(f)}
                        className="absolute inset-0 bg-slate-950/70 text-white rounded-xl flex flex-col items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer p-1"
                        title={t('Click to change picture', 'ছবি পরিবর্তন করতে ক্লিক করুন')}
                      >
                        <Camera className="w-4 h-4" />
                        <span className="text-[9px] font-bold mt-0.5">{t('Change', 'বদল')}</span>
                      </button>
                    </div>

                    <div className="space-y-1 flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] uppercase font-bold text-indigo-700 truncate">
                          {(f.gender || 'men')} · {formatMaterialLabel(f.materialCategory)} · {f.pattern}
                        </span>
                        <button
                          onClick={() => toggleFabricStock(f.id)}
                          className={`px-2 py-0.5 rounded text-[10px] font-bold border cursor-pointer shrink-0 ${
                            f.inStock ? 'bg-emerald-50 text-green-700 border-emerald-200' : 'bg-red-50 text-red-700 border-red-200'
                          }`}
                        >
                          {f.inStock ? 'In Stock' : 'Out of Stock'}
                        </button>
                      </div>
                      <h3 className="text-sm font-bold text-slate-950 leading-tight truncate">{f.nameEn}</h3>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold font-mono tabular-nums text-green-700">৳{f.pricePerGaz} / গজ</span>
                        <span className="text-[10px] font-mono text-slate-600 font-semibold truncate">({f.colorName})</span>
                      </div>
                      <div className="flex items-center gap-1.5 pt-0.5">
                        <span className={`text-[10px] font-mono tabular-nums font-bold px-2 py-0.5 rounded border ${
                          (f.stockGaz ?? 85) <= (f.lowStockThresholdGaz ?? 15)
                            ? 'bg-amber-50 text-amber-800 border-amber-200'
                            : 'bg-slate-100 text-slate-800 border-slate-200'
                        }`}>
                          Roll Stock: {f.stockGaz ?? 85} Gaz
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-slate-200 flex items-center justify-between text-xs">
                    <span className="text-[11px] text-slate-500 font-mono truncate max-w-[100px]">{f.sku || f.id}</span>
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => handleOpenFabricPhotoModal(f)}
                        className="px-2.5 py-1 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors"
                        title={t('Change Fabric Picture', 'কাপড়ের ছবি পরিবর্তন')}
                      >
                        <Camera className="w-3.5 h-3.5 text-amber-700" />
                        <span>{t('Change Picture', 'ছবি বদলান')}</span>
                      </button>
                      <button
                        onClick={() => handleOpenEditFabric(f)}
                        className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors"
                      >
                        <Edit3 className="w-3.5 h-3.5 text-indigo-700" />
                        <span>{t('Edit', 'এডিট')}</span>
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Fabric Picture Modal */}
      {editingFabricPhoto && (
        <ModalShell
          onClose={() => setEditingFabricPhoto(null)}
          maxWidthClass="max-w-xl"
          icon={<Camera className="w-5 h-5 text-indigo-700" />}
          title={t('Update Fabric Picture', 'কাপড়ের ছবি পরিবর্তন')}
          subtitle={`${editingFabricPhoto.nameEn} (${editingFabricPhoto.colorName})`}
          bodyClassName="p-5 sm:p-6 space-y-5"
          footer={
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingFabricPhoto(null)}
                className="px-4 py-2 bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 font-bold rounded-xl text-xs transition-colors cursor-pointer"
              >
                {t('Cancel', 'বাতিল')}
              </button>
              <button
                type="button"
                onClick={handleSaveFabricPhoto}
                disabled={isSubmitting}
                className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl text-xs shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                <span>{t('Save Fabric Picture', 'ছবি সংরক্ষণ করুন')}</span>
              </button>
            </div>
          }
        >
          {/* Current & Preview Banner */}
          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 flex flex-col sm:flex-row items-center gap-4">
            <div className="relative shrink-0">
              <img
                src={imageDraftUrl}
                alt="Fabric Preview"
                loading="lazy"
                className="w-24 h-24 rounded-xl object-cover border-2 border-indigo-600 shadow-sm bg-white"
                onError={(e) => { (e.target as HTMLImageElement).src = '/images/fabrics/giza-egyptian-cotton.jpg'; }}
              />
              <span className="absolute -bottom-2 -right-2 bg-indigo-600 text-white text-[9px] font-bold px-2 py-0.5 rounded-full shadow-xs">
                Active
              </span>
            </div>
            <div className="space-y-1 text-xs text-center sm:text-left min-w-0">
              <h4 className="font-bold text-slate-900">{editingFabricPhoto.nameEn}</h4>
              <p className="text-slate-500 font-mono text-[11px] truncate max-w-xs">{imageDraftUrl}</p>
              <div className="flex flex-wrap gap-1.5 pt-1 justify-center sm:justify-start">
                <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 font-bold text-[10px]">
                  {editingFabricPhoto.materialCategory}
                </span>
                <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 font-bold text-[10px]">
                  ৳{editingFabricPhoto.pricePerGaz} / গজ
                </span>
              </div>
            </div>
          </div>

          {/* Method Tabs */}
          <div className="flex border-b border-slate-200 gap-2 text-xs font-bold overflow-x-auto">
            <button
              type="button"
              onClick={() => setPhotoTab('presets')}
              className={`pb-2.5 px-3 border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                photoTab === 'presets'
                  ? 'border-indigo-600 text-indigo-700'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              {t('Atelier Presets Swatches', 'প্রিসেট টেক্সচার')}
            </button>
            <button
              type="button"
              onClick={() => setPhotoTab('upload')}
              className={`pb-2.5 px-3 border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                photoTab === 'upload'
                  ? 'border-indigo-600 text-indigo-700'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              {t('Upload File', 'ডিভাইস থেকে আপলোড')}
            </button>
            <button
              type="button"
              onClick={() => setPhotoTab('url')}
              className={`pb-2.5 px-3 border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                photoTab === 'url'
                  ? 'border-indigo-600 text-indigo-700'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              {t('Direct URL', 'ছবি লিংক (URL)')}
            </button>
          </div>

          {/* Tab 1: Presets Swatches */}
          {photoTab === 'presets' && (
            <div className="space-y-3">
              <p className="text-xs text-slate-600">
                {t('Click on any atelier swatch below to apply it to this fabric:', 'নিচের যেকোনো ফেব্রিক টেক্সচারে ক্লিক করে সিলেক্ট করুন:')}
              </p>
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
                {ATELIER_FABRIC_PRESETS.map((preset) => {
                  const isSelected = imageDraftUrl === preset.url;
                  return (
                    <button
                      key={preset.url}
                      type="button"
                      onClick={() => setImageDraftUrl(preset.url)}
                      className={`p-1.5 rounded-xl border text-left transition-all relative group cursor-pointer ${
                        isSelected
                          ? 'border-indigo-600 bg-indigo-50/60 ring-2 ring-indigo-600/30'
                          : 'border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      <img
                        src={preset.url}
                        alt={preset.name}
                        loading="lazy"
                        className="w-full h-16 object-cover rounded-lg mb-1 border border-slate-100"
                      />
                      <p className="text-[10px] font-bold text-slate-900 leading-tight truncate">{preset.name}</p>
                      <p className="text-[9px] text-slate-500 truncate">{preset.category}</p>
                      {isSelected && (
                        <div className="absolute top-2 right-2 bg-indigo-600 text-white rounded-full p-0.5 shadow-sm">
                          <Check className="w-3 h-3" />
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Tab 2: Upload File */}
          {photoTab === 'upload' && (
            <div className="space-y-4">
              <input
                type="file"
                ref={fileInputRef}
                onChange={handleFileUpload}
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
              />
              <div
                onClick={() => fileInputRef.current?.click()}
                className="border-2 border-dashed border-slate-300 hover:border-indigo-600 hover:bg-indigo-50/30 rounded-2xl p-6 text-center cursor-pointer transition-colors space-y-2"
              >
                <div className="w-12 h-12 rounded-full bg-indigo-50 text-indigo-700 flex items-center justify-center mx-auto">
                  {isUploading ? <Loader2 className="w-6 h-6 animate-spin" /> : <Upload className="w-6 h-6" />}
                </div>
                <div>
                  <p className="text-xs font-bold text-slate-800">
                    {isUploading ? t('Uploading image...', 'আপলোড হচ্ছে...') : t('Click or drag image file here', 'এখানে ক্লিক করে ছবি নির্বাচন করুন')}
                  </p>
                  <p className="text-[10px] text-slate-500 mt-1">
                    JPG, PNG, or WebP (Max 5MB)
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Tab 3: Custom URL */}
          {photoTab === 'url' && (
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  {t('Fabric Image URL', 'ছবির ওয়েব লিংক / পাথ')}:
                </label>
                <input
                  type="text"
                  value={imageDraftUrl}
                  onChange={(e) => setImageDraftUrl(e.target.value)}
                  placeholder="https://... or /images/fabrics/..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-600 font-mono text-xs"
                />
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setImageDraftUrl('/images/fabrics/giza-egyptian-cotton.jpg')}
                  className="text-[11px] text-indigo-700 hover:underline font-semibold cursor-pointer"
                >
                  Reset to Default Giza Cotton
                </button>
              </div>
            </div>
          )}
        </ModalShell>
      )}

      {/* Garment Picture Modal */}
      {editingGarmentPhoto && (
        <ModalShell
          onClose={() => setEditingGarmentPhoto(null)}
          maxWidthClass="max-w-xl"
          icon={<Camera className="w-5 h-5 text-indigo-700" />}
          title={t('Update Garment Style Picture', 'পোশাকের ছবি পরিবর্তন')}
          subtitle={editingGarmentPhoto.nameEn}
          bodyClassName="p-5 sm:p-6 space-y-5"
          footer={
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingGarmentPhoto(null)}
                className="px-4 py-2 bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 font-bold rounded-xl text-xs transition-colors cursor-pointer"
              >
                {t('Cancel', 'বাতিল')}
              </button>
              <button
                type="button"
                onClick={handleSaveGarmentPhoto}
                disabled={isSubmitting}
                className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl text-xs shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                <span>{t('Save Garment Picture', 'ছবি সংরক্ষণ করুন')}</span>
              </button>
            </div>
          }
        >
          {/* Current & Preview Banner */}
          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 flex flex-col sm:flex-row items-center gap-4">
            <div className="relative shrink-0">
              <img
                src={imageDraftUrl}
                alt="Garment Preview"
                loading="lazy"
                className="w-24 h-24 rounded-xl object-cover border-2 border-indigo-600 shadow-sm bg-white"
                onError={(e) => { (e.target as HTMLImageElement).src = '/images/garments/panjabi-kurta.jpg'; }}
              />
              <span className="absolute -bottom-2 -right-2 bg-indigo-600 text-white text-[9px] font-bold px-2 py-0.5 rounded-full shadow-xs">
                Active
              </span>
            </div>
            <div className="space-y-1 text-xs text-center sm:text-left min-w-0">
              <h4 className="font-bold text-slate-900">{editingGarmentPhoto.nameEn}</h4>
              <p className="text-slate-500 font-mono text-[11px] truncate max-w-xs">{imageDraftUrl}</p>
              <div className="flex flex-wrap gap-1.5 pt-1 justify-center sm:justify-start">
                <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 font-bold text-[10px]">
                  {editingGarmentPhoto.gender}
                </span>
                <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 font-bold text-[10px]">
                  ৳{editingGarmentPhoto.basePrice}
                </span>
              </div>
            </div>
          </div>

          {/* Method Tabs */}
          <div className="flex border-b border-slate-200 gap-2 text-xs font-bold overflow-x-auto">
            <button
              type="button"
              onClick={() => setPhotoTab('presets')}
              className={`pb-2.5 px-3 border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                photoTab === 'presets'
                  ? 'border-indigo-600 text-indigo-700'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              {t('Garment Style Presets', 'পোশাকের প্রিসেট')}
            </button>
            <button
              type="button"
              onClick={() => setPhotoTab('upload')}
              className={`pb-2.5 px-3 border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                photoTab === 'upload'
                  ? 'border-indigo-600 text-indigo-700'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              {t('Upload File', 'ডিভাইস থেকে আপলোড')}
            </button>
            <button
              type="button"
              onClick={() => setPhotoTab('url')}
              className={`pb-2.5 px-3 border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                photoTab === 'url'
                  ? 'border-indigo-600 text-indigo-700'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              {t('Direct URL', 'ছবি লিংক (URL)')}
            </button>
          </div>

          {/* Tab 1: Presets */}
          {photoTab === 'presets' && (
            <div className="space-y-3">
              <p className="text-xs text-slate-600">
                {t('Click on any preset below to apply to this garment style:', 'যেকোনো পোশাকে ক্লিক করে সিলেক্ট করুন:')}
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {ATELIER_GARMENT_PRESETS.map((preset) => {
                  const isSelected = imageDraftUrl === preset.url;
                  return (
                    <button
                      key={preset.url}
                      type="button"
                      onClick={() => setImageDraftUrl(preset.url)}
                      className={`p-2 rounded-xl border text-left transition-all relative group cursor-pointer ${
                        isSelected
                          ? 'border-indigo-600 bg-indigo-50/60 ring-2 ring-indigo-600/30'
                          : 'border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      <img
                        src={preset.url}
                        alt={preset.name}
                        loading="lazy"
                        className="w-full h-20 object-cover rounded-lg mb-1 border border-slate-100"
                      />
                      <p className="text-[11px] font-bold text-slate-900 leading-tight truncate">{preset.name}</p>
                      <p className="text-[10px] text-slate-500">{preset.category}</p>
                      {isSelected && (
                        <div className="absolute top-2 right-2 bg-indigo-600 text-white rounded-full p-0.5 shadow-sm">
                          <Check className="w-3 h-3" />
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Tab 2: Upload File */}
          {photoTab === 'upload' && (
            <div className="space-y-4">
              <input
                type="file"
                ref={fileInputRef}
                onChange={handleFileUpload}
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
              />
              <div
                onClick={() => fileInputRef.current?.click()}
                className="border-2 border-dashed border-slate-300 hover:border-indigo-600 hover:bg-indigo-50/30 rounded-2xl p-6 text-center cursor-pointer transition-colors space-y-2"
              >
                <div className="w-12 h-12 rounded-full bg-indigo-50 text-indigo-700 flex items-center justify-center mx-auto">
                  {isUploading ? <Loader2 className="w-6 h-6 animate-spin" /> : <Upload className="w-6 h-6" />}
                </div>
                <div>
                  <p className="text-xs font-bold text-slate-800">
                    {isUploading ? t('Uploading image...', 'আপলোড হচ্ছে...') : t('Click or drag image file here', 'এখানে ক্লিক করে ছবি নির্বাচন করুন')}
                  </p>
                  <p className="text-[10px] text-slate-500 mt-1">
                    JPG, PNG, or WebP (Max 5MB)
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Tab 3: Custom URL */}
          {photoTab === 'url' && (
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  {t('Garment Image URL', 'ছবির ওয়েব লিংক / পাথ')}:
                </label>
                <input
                  type="text"
                  value={imageDraftUrl}
                  onChange={(e) => setImageDraftUrl(e.target.value)}
                  placeholder="https://... or /images/garments/..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-600 font-mono text-xs"
                />
              </div>
            </div>
          )}
        </ModalShell>
      )}

      {/* Edit Fabric Details Modal */}
      {editingFabric && (
        <ModalShell
          onClose={() => setEditingFabric(null)}
          onSubmit={handleSaveFabricDetails}
          maxWidthClass="max-w-lg"
          title={t('Edit Fabric Details', 'কাপড়ের তথ্য সম্পাদনা')}
          bodyClassName="p-5 sm:p-6 space-y-3.5 text-xs"
          footer={
            <div className="flex justify-end gap-2 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setEditingFabric(null)}
                className="px-3.5 py-2 bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 rounded-xl cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl shadow-xs disabled:opacity-50 cursor-pointer"
              >
                Save Details & Stock
              </button>
            </div>
          }
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-slate-600 font-semibold block mb-1">Fabric Name (English):</label>
              <input
                type="text"
                required
                value={fabricFormData.nameEn}
                onChange={(e) => setFabricFormData({ ...fabricFormData, nameEn: e.target.value })}
                className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
            </div>

            <div>
              <label className="text-slate-600 font-semibold block mb-1">Fabric Name (Bengali):</label>
              <input
                type="text"
                value={fabricFormData.nameBn}
                onChange={(e) => setFabricFormData({ ...fabricFormData, nameBn: e.target.value })}
                className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-slate-600 font-semibold block mb-1">Primary Audience:</label>
              <select
                value={fabricFormData.gender}
                onChange={(e) => setFabricFormData({ ...fabricFormData, gender: e.target.value as 'men' | 'women' | 'kids' })}
                className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
              >
                <option value="men">Men&apos;s (পুরুষ)</option>
                <option value="women">Women&apos;s (নারী)</option>
                <option value="kids">Kids&apos; (ছোটদের)</option>
              </select>
            </div>
            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label className="text-slate-600 font-semibold block">Material Category:</label>
                {canManageOptions && (
                  <button
                    type="button"
                    onClick={() => setManageFabricCatOpen(true)}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-700 hover:underline cursor-pointer"
                  >
                    <Settings2 className="w-3 h-3" />
                    {t('Manage', 'ম্যানেজ')}
                  </button>
                )}
              </div>
              <select
                value={fabricFormData.materialCategory}
                onChange={(e) => setFabricFormData({ ...fabricFormData, materialCategory: e.target.value })}
                className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
              >
                {fabricFormData.materialCategory &&
                  !fabricCategories.some((c) => c.slug.toLowerCase() === fabricFormData.materialCategory.toLowerCase()) && (
                    <option value={fabricFormData.materialCategory}>{fabricFormData.materialCategory}</option>
                  )}
                {fabricCategories.map((c) => (
                  <option key={c.id} value={c.slug}>
                    {c.name_en} ({c.name_bn})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-slate-600 font-semibold block mb-1">Price per Gaz (BDT):</label>
              <input
                type="number"
                required
                min={0}
                value={fabricFormData.pricePerGaz}
                onChange={(e) => setFabricFormData({ ...fabricFormData, pricePerGaz: Number(e.target.value) })}
                className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-mono font-bold text-slate-950 focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
            </div>
            <div>
              <label className="text-slate-600 font-semibold block mb-1">Color Name:</label>
              <input
                type="text"
                value={fabricFormData.colorName}
                onChange={(e) => setFabricFormData({ ...fabricFormData, colorName: e.target.value })}
                className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
            </div>
          </div>

          <div>
            <label className="text-slate-600 font-semibold block mb-1">Image URL:</label>
            <div className="flex gap-2 items-center">
              <input
                type="text"
                value={fabricFormData.image}
                onChange={(e) => setFabricFormData({ ...fabricFormData, image: e.target.value })}
                className="flex-1 p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
              <img
                src={fabricFormData.image}
                alt="Preview"
                loading="lazy"
                className="w-9 h-9 rounded-lg object-cover border border-slate-200 shrink-0"
                onError={(e) => { (e.target as HTMLImageElement).src = '/images/fabrics/giza-egyptian-cotton.jpg'; }}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-slate-600 font-semibold block mb-1">Available Stock (Gaz / গজ):</label>
              <input
                type="number"
                step="0.5"
                min={0}
                required
                value={fabricFormData.stockGaz}
                onChange={(e) => setFabricFormData({ ...fabricFormData, stockGaz: Number(e.target.value) })}
                className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-mono font-bold text-emerald-800 focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
            </div>
            <div>
              <label className="text-slate-600 font-semibold block mb-1">Low Stock Alert (Gaz):</label>
              <input
                type="number"
                min={1}
                value={fabricFormData.lowStockThresholdGaz}
                onChange={(e) => setFabricFormData({ ...fabricFormData, lowStockThresholdGaz: Number(e.target.value) })}
                className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
            </div>
          </div>

          <div className="flex items-center gap-2 pt-1">
            <input
              type="checkbox"
              id="inStockCheck"
              checked={fabricFormData.inStock}
              onChange={(e) => setFabricFormData({ ...fabricFormData, inStock: e.target.checked })}
              className="w-4 h-4 text-indigo-600 rounded"
            />
            <label htmlFor="inStockCheck" className="text-slate-700 font-semibold cursor-pointer">
              In Stock (স্টকে মজুত আছে)
            </label>
          </div>
        </ModalShell>
      )}

      {/* Add New Fabric Roll Modal */}
      {showAddFabricModal && (
        <ModalShell
          onClose={() => setShowAddFabricModal(false)}
          onSubmit={handleCreateNewFabric}
          maxWidthClass="max-w-lg"
          title={t('Add New Fabric Roll to Inventory', 'নতুন কাপড়ের রোল যোগ করুন')}
          bodyClassName="p-5 sm:p-6 space-y-3.5 text-xs"
          footer={
            <div className="flex justify-end gap-2 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setShowAddFabricModal(false)}
                className="px-3.5 py-2 bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 rounded-xl cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl shadow-xs cursor-pointer disabled:opacity-50"
              >
                Create Fabric Roll
              </button>
            </div>
          }
        >
          <div>
            <label className="text-slate-600 font-semibold block mb-1">Fabric Name (English):</label>
            <input
              type="text"
              required
              placeholder="e.g. Royal Giza Cotton"
              value={fabricFormData.nameEn}
              onChange={(e) => setFabricFormData({ ...fabricFormData, nameEn: e.target.value })}
              className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs text-slate-900"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-slate-600 font-semibold block mb-1">Price per Gaz (BDT):</label>
              <input
                type="number"
                required
                min={0}
                value={fabricFormData.pricePerGaz}
                onChange={(e) => setFabricFormData({ ...fabricFormData, pricePerGaz: Number(e.target.value) })}
                className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-mono font-bold text-slate-950"
              />
            </div>
            <div>
              <label className="text-slate-600 font-semibold block mb-1">Initial Roll Stock (Gaz):</label>
              <input
                type="number"
                required
                min={1}
                value={fabricFormData.stockGaz}
                onChange={(e) => setFabricFormData({ ...fabricFormData, stockGaz: Number(e.target.value) })}
                className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-mono font-bold text-emerald-800"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="text-slate-600 font-semibold block mb-1">Primary Audience:</label>
              <select
                value={fabricFormData.gender}
                onChange={(e) => setFabricFormData({ ...fabricFormData, gender: e.target.value as 'men' | 'women' | 'kids' })}
                className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs text-slate-900"
              >
                <option value="men">Men&apos;s (পুরুষ)</option>
                <option value="women">Women&apos;s (নারী)</option>
                <option value="kids">Kids&apos; (ছোটদের)</option>
              </select>
            </div>
            <div>
              <label className="text-slate-600 font-semibold block mb-1">Color Name:</label>
              <input
                type="text"
                value={fabricFormData.colorName}
                onChange={(e) => setFabricFormData({ ...fabricFormData, colorName: e.target.value })}
                className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs text-slate-900"
              />
            </div>
            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label className="text-slate-600 font-semibold block">Category:</label>
                {canManageOptions && (
                  <button
                    type="button"
                    onClick={() => setManageFabricCatOpen(true)}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-700 hover:underline cursor-pointer"
                  >
                    <Settings2 className="w-3 h-3" />
                    {t('Manage', 'ম্যানেজ')}
                  </button>
                )}
              </div>
              <select
                value={fabricFormData.materialCategory}
                onChange={(e) => setFabricFormData({ ...fabricFormData, materialCategory: e.target.value })}
                className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs text-slate-900"
              >
                {fabricFormData.materialCategory &&
                  !fabricCategories.some((c) => c.slug.toLowerCase() === fabricFormData.materialCategory.toLowerCase()) && (
                    <option value={fabricFormData.materialCategory}>{fabricFormData.materialCategory}</option>
                  )}
                {fabricCategories.map((c) => (
                  <option key={c.id} value={c.slug}>
                    {c.name_en} ({c.name_bn})
                  </option>
                ))}
              </select>
            </div>
          </div>
        </ModalShell>
      )}

      {/* Add New Garment Modal */}
      {showAddGarmentModal && (
        <ModalShell
          onClose={() => setShowAddGarmentModal(false)}
          onSubmit={handleCreateGarment}
          maxWidthClass="max-w-lg"
          title="Add New Bespoke Garment Style"
          bodyClassName="p-5 sm:p-6 space-y-3.5 text-xs"
          footer={
            <div className="flex justify-end gap-2 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setShowAddGarmentModal(false)}
                className="px-3.5 py-2 bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 rounded-xl cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl shadow-xs cursor-pointer"
              >
                Create Garment
              </button>
            </div>
          }
        >
          <div>
            <label className="text-slate-600 font-semibold block mb-1">Garment Name (English):</label>
            <input
              type="text"
              value={nameEn}
              onChange={(e) => setNameEn(e.target.value)}
              placeholder="e.g. Executive Blazer"
              required
              className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs text-slate-900 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-600"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-slate-600 font-semibold block mb-1">Base Stitching Fee (BDT):</label>
              <input
                type="number"
                value={basePrice}
                onChange={(e) => setBasePrice(e.target.value)}
                required
                className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-mono font-bold text-slate-950 focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
            </div>
            <div>
              <label className="text-slate-600 font-semibold block mb-1">Fabric Gaz Needed:</label>
              <input
                type="number"
                step="0.1"
                value={recommendedGaz}
                onChange={(e) => setRecommendedGaz(e.target.value)}
                required
                className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-slate-600 font-semibold block mb-1">Standard Delivery Days:</label>
              <input
                type="number"
                value={standardDays}
                onChange={(e) => setStandardDays(e.target.value)}
                required
                className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
            </div>
            <div>
              <label className="text-slate-600 font-semibold block mb-1">Gender Segment:</label>
              <select
                value={gender}
                onChange={(e) => setGender(e.target.value)}
                className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs text-slate-900 font-medium focus:outline-none"
              >
                <option value="men">Men's Tailoring</option>
                <option value="women">Women's Tailoring</option>
                <option value="kids">Kids' Tailoring (ছোটদের)</option>
              </select>
            </div>
          </div>
        </ModalShell>
      )}

      {/* Edit Garment Price/Days Modal */}
      {editingGarment && (
        <ModalShell
          onClose={() => setEditingGarment(null)}
          onSubmit={handleSaveEditGarment}
          maxWidthClass="max-w-md"
          title={`Edit Pricing & Terms: ${editingGarment.nameEn}`}
          bodyClassName="p-5 sm:p-6 space-y-3.5 text-xs"
          footer={
            <div className="flex justify-end gap-2 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setEditingGarment(null)}
                className="px-3.5 py-2 bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 rounded-xl cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl shadow-xs cursor-pointer"
              >
                Save Price
              </button>
            </div>
          }
        >
          <div>
            <label className="text-slate-600 font-semibold block mb-1">Stitching Base Fee (BDT):</label>
            <input
              type="number"
              value={basePrice}
              onChange={(e) => setBasePrice(e.target.value)}
              className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-mono font-bold text-slate-950 focus:outline-none focus:ring-2 focus:ring-indigo-600"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-slate-600 font-semibold block mb-1">Recommended Fabric Gaz:</label>
              <input
                type="number"
                step="0.1"
                value={recommendedGaz}
                onChange={(e) => setRecommendedGaz(e.target.value)}
                className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
            </div>

            <div>
              <label className="text-slate-600 font-semibold block mb-1">Standard Delivery Days:</label>
              <input
                type="number"
                value={standardDays}
                onChange={(e) => setStandardDays(e.target.value)}
                className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
            </div>
          </div>
        </ModalShell>
      )}

      {/* Measurement Schema Editor Modal */}
      {schemaGarment && (
        <ModalShell
          onClose={() => setSchemaGarment(null)}
          maxWidthClass="max-w-md"
          title={`Measurement Schema Editor: ${schemaGarment.nameEn}`}
          subtitle="Configure required measurement specs for this style"
          bodyClassName="p-5 sm:p-6 space-y-3 text-xs"
          footer={
            <div className="flex justify-end gap-2 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setSchemaGarment(null)}
                className="px-3.5 py-2 bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 rounded-xl cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveSchema}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl cursor-pointer"
              >
                Save Schema
              </button>
            </div>
          }
        >
          <div className="space-y-1.5">
            {customFields.length === 0 ? (
              <div className="p-4 text-center rounded-xl border border-dashed border-slate-200 bg-slate-50 text-slate-500">
                {t('No measurement prompts configured. Add a field below.', 'কোনো মাপ নির্ধারিত নেই। নিচে নতুন ফিল্ড যোগ করুন।')}
              </div>
            ) : (
              customFields.map((field) => (
                <div key={field.id} className="flex items-center justify-between gap-2 p-2.5 bg-slate-50 rounded-xl border border-slate-200">
                  <input
                    type="text"
                    value={field.text}
                    onChange={(e) =>
                      setCustomFields((prev) =>
                        prev.map((item) => (item.id === field.id ? { ...item, text: e.target.value } : item))
                      )
                    }
                    className="flex-1 font-semibold text-slate-950 bg-transparent focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => handleRemoveFieldFromSchema(field.id)}
                    className="text-red-700 hover:text-red-800 text-xs cursor-pointer p-1 font-semibold shrink-0"
                  >
                    Remove
                  </button>
                </div>
              ))
            )}
          </div>

          <div className="flex gap-2 pt-2 border-t border-slate-200">
            <input
              ref={newSchemaFieldInputRef}
              type="text"
              value={newFieldName}
              onChange={(e) => setNewFieldName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddFieldToSchema();
                }
              }}
              placeholder="e.g. Collar / কলার"
              className="flex-1 p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
            />
            <button
              type="button"
              onClick={handleAddFieldToSchema}
              className="px-3.5 py-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded-xl font-semibold cursor-pointer shrink-0"
            >
              Add Field
            </button>
          </div>
        </ModalShell>
      )}

      {/* Garment Customization Options Manager Modal */}
      {managingOptionsGarment && (
        <ViewportPortal>
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/70 backdrop-blur-xs overscroll-contain animate-fadeIn"
            onClick={(e) => {
              if (e.target === e.currentTarget) setManagingOptionsGarment(null);
            }}
            role="dialog"
            aria-modal="true"
          >
            <div 
              className="bg-white rounded-2xl max-w-4xl w-full max-h-[92dvh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden animate-modalPop"
              onClick={(e) => e.stopPropagation()}
            >
            {/* Modal Header */}
            <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50 shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow-xs shrink-0">
                  <SlidersHorizontal className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-blue-100 text-blue-800">
                      {t('Garment Options & Artwork', 'অপশন ও ফটো ম্যানেজমেন্ট')}
                    </span>
                    <span className="text-xs text-slate-500 font-medium">
                      {managingOptionsGarment.nameEn}
                    </span>
                  </div>
                  <h3 className="text-base sm:text-lg font-bold text-slate-900 mt-0.5">
                    {t('Customization Components & Options', 'স্টাইল অপশন কাস্টমাইজেশন ও ব্যবস্থাপনা')}
                  </h3>
                </div>
              </div>

              {/* Action Buttons: Add Category Group & Reset to Default */}
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowAddGroupModal(true)}
                  className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all shadow-xs cursor-pointer"
                  title={t('Add new customizable component group (e.g. Lapel, Lining, Pocket)', 'নতুন কম্পোনেন্ট ক্যাটাগরি যোগ করুন')}
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{t('Add Category', 'নতুন ক্যাটাগরি')}</span>
                </button>

                <button
                  type="button"
                  onClick={handleResetOptionsToDefault}
                  className="px-2.5 py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-xl text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                  title={t('Reset options back to factory default template', 'ফ্যাক্টরি ডিফল্টে ফিরিয়ে নিন')}
                >
                  <RotateCcw className="w-3.5 h-3.5 text-slate-600" />
                  <span className="hidden sm:inline">{t('Reset Defaults', 'রিসেট')}</span>
                </button>

                <button
                  onClick={() => setManagingOptionsGarment(null)}
                  className="p-1.5 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-200 transition-colors cursor-pointer ml-1"
                  aria-label="Close"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Modal Content */}
            <div className="p-4 sm:p-6 overflow-y-auto space-y-6 flex-1">
              <div className="flex items-center justify-between text-xs text-slate-600 bg-blue-50/70 p-3 rounded-xl border border-blue-200">
                <p>
                  {t(
                    'Customize every aspect of this garment: add new cut/style options, remove unwanted ones, adjust additional stitching charges (৳), and assign custom photos.',
                    'পোশাকটির প্রতিটি অংশ কাস্টমাইজ করুন: নতুন স্টাইল অপশন যোগ করুন, অপ্রয়োজনীয় অপশন মুছুন, সেলাই চার্জ (৳) পরিবর্তন করুন এবং ফটো সেট করুন।'
                  )}
                </p>
              </div>

              {(managingOptionsGarment.customizationGroups || []).map((group: any) => (
                <div key={group.id} className="bg-slate-50 rounded-xl border border-slate-200 p-4 space-y-3.5">
                  {/* Category Header */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2.5 border-b border-slate-200">
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full bg-blue-600 shrink-0"></span>
                      <h4 className="text-sm font-bold text-slate-900">
                        {t(group.titleEn, group.titleBn)}
                      </h4>
                      <span className="text-[11px] text-slate-500 font-medium ml-1">
                        ({group.options?.length || 0} {t('options', 'টি অপশন')})
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      {/* Add Option to this Category */}
                      <button
                        type="button"
                        onClick={() => {
                          setAddingOptionToGroup({
                            groupId: group.id,
                            groupTitleEn: group.titleEn,
                            groupTitleBn: group.titleBn
                          });
                        }}
                        className="px-2.5 py-1 bg-blue-100 hover:bg-blue-200 text-blue-800 rounded-lg text-xs font-bold flex items-center gap-1 transition-colors cursor-pointer"
                        title={t('Add a new style option to this category', 'এই ক্যাটাগরিতে নতুন অপশন যোগ করুন')}
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>{t('Add Option', 'অপশন যোগ')}</span>
                      </button>

                      {/* Delete this whole Category */}
                      <button
                        type="button"
                        onClick={() => handleDeleteGroup(group.id, group.titleEn)}
                        className="p-1 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                        title={t('Delete this component category', 'এই পুরো ক্যাটাগরি মুছে ফেলুন')}
                      >
                        <Trash2 className="w-4 h-4 text-red-600" />
                      </button>
                    </div>
                  </div>

                  {/* Options Grid */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                    {(group.options || []).map((opt: any) => {
                      const isDefault = group.defaultOptionId === opt.id;

                      return (
                        <div
                          key={opt.id}
                          className="bg-white rounded-xl border border-slate-200 p-2 text-left transition-all hover:shadow-xs group flex flex-col justify-between"
                        >
                          {/* Image Box */}
                          <div className="w-full aspect-[4/3] rounded-lg overflow-hidden bg-slate-100 relative mb-2 flex items-center justify-center border border-slate-200">
                            <CustomizationOptionArt
                              optionId={opt.id}
                              customImage={opt.image}
                              isSelected={true}
                              className="w-full h-full"
                            />

                            {/* Hover controls: Preview & Change Photo */}
                            <div className="absolute inset-0 bg-blue-900/60 text-white flex items-center justify-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                              <button
                                type="button"
                                onClick={() => {
                                  setPreviewOptionLightbox({
                                    groupId: group.id,
                                    groupTitleEn: group.titleEn,
                                    groupTitleBn: group.titleBn,
                                    option: opt
                                  });
                                }}
                                className="p-2 rounded-lg bg-white/95 hover:bg-white text-slate-900 shadow-xs transition-colors cursor-pointer"
                                title={t('Preview large image', 'বড় ছবি দেখুন')}
                                aria-label={t('Preview option image', 'অপশন ছবি দেখুন')}
                              >
                                <ZoomIn className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingOptionItem({
                                    groupId: group.id,
                                    groupTitleEn: group.titleEn,
                                    groupTitleBn: group.titleBn,
                                    option: opt
                                  });
                                }}
                                className="px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white shadow-xs flex items-center gap-1 text-[10px] font-bold transition-colors cursor-pointer"
                                title={t('Change photo for this option', 'এই অপশনের ছবি পরিবর্তন')}
                              >
                                <Camera className="w-3.5 h-3.5" />
                                <span>{t('Change', 'বদলান')}</span>
                              </button>
                            </div>

                            {/* Badges */}
                            <div className="absolute top-1 left-1 right-1 flex items-center justify-between pointer-events-none">
                              {isDefault ? (
                                <span className="text-[8px] font-bold px-1.5 py-0.5 rounded bg-emerald-700 text-white shadow-xs">
                                  {t('Default', 'ডিফল্ট')}
                                </span>
                              ) : <span />}

                              {opt.image && (
                                <span className="text-[8px] font-bold px-1.5 py-0.5 rounded bg-blue-600 text-white shadow-xs">
                                  {t('Photo', 'ছবি')}
                                </span>
                              )}
                            </div>
                          </div>

                          {/* Label & Price */}
                          <div className="mb-2">
                            <p className="text-xs font-bold text-slate-900 truncate" title={opt.labelEn}>
                              {t(opt.labelEn, opt.labelBn)}
                            </p>
                            <p className="text-[10px] font-semibold text-slate-500 mt-0.5">
                              {opt.priceDelta === 0 ? t('Included (৳0)', 'অন্তর্ভুক্ত (৳০)') : `+৳${opt.priceDelta}`}
                            </p>
                          </div>

                          {/* Action Controls for Admin */}
                          <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingOptionDetails({
                                  groupId: group.id,
                                  option: opt
                                });
                                setEditOptionForm({
                                  labelEn: opt.labelEn,
                                  labelBn: opt.labelBn,
                                  priceDelta: opt.priceDelta || 0,
                                  isDefault: group.defaultOptionId === opt.id
                                });
                              }}
                              className="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-[10px] font-bold flex items-center gap-1 cursor-pointer transition-colors"
                              title={t('Edit Option Name & Price', 'নাম ও মূল্য পরিবর্তন')}
                            >
                              <Edit2 className="w-3 h-3 text-slate-600" />
                              <span>{t('Edit', 'এডিট')}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                setEditingOptionItem({
                                  groupId: group.id,
                                  groupTitleEn: group.titleEn,
                                  groupTitleBn: group.titleBn,
                                  option: opt
                                });
                              }}
                              className="px-2 py-1 bg-blue-50 hover:bg-blue-100 text-blue-700 rounded-lg text-[10px] font-bold flex items-center gap-1 cursor-pointer transition-colors"
                              title={t('Change option photo', 'ছবি পরিবর্তন')}
                            >
                              <Camera className="w-3 h-3 text-blue-600" />
                              <span>{t('Photo', 'ছবি')}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleDeleteOption(group.id, opt.id, opt.labelEn)}
                              className="p-1 hover:bg-red-50 text-slate-400 hover:text-red-700 rounded-lg transition-colors cursor-pointer"
                              title={t('Delete this option', 'অপশনটি মুছে ফেলুন')}
                            >
                              <Trash2 className="w-3.5 h-3.5 text-red-600" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            {/* Modal Footer */}
            <div className="p-4 border-t border-slate-200 bg-slate-50 flex items-center justify-between shrink-0">
              <span className="text-xs text-slate-500">
                {managingOptionsGarment.customizationGroups?.length || 0} {t('customization categories configured', 'টি ক্যাটাগরি কনফিগার করা আছে')}
              </span>
              <button
                type="button"
                onClick={() => setManagingOptionsGarment(null)}
                className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer"
              >
                {t('Done & Close', 'সম্পন্ন ও বন্ধ করুন')}
              </button>
            </div>
          </div>
          </div>
        </ViewportPortal>
      )}

      {/* Modal: Add New Option to a Category */}
      {addingOptionToGroup && managingOptionsGarment && (
        <ModalShell
          onClose={() => setAddingOptionToGroup(null)}
          onSubmit={handleCreateOption}
          maxWidthClass="max-w-lg"
          zIndexClass="z-[60]"
          backdropClassName="bg-slate-950/70 backdrop-blur-xs"
          title={t('Add New Style Option', 'নতুন স্টাইল অপশন যোগ করুন')}
          subtitle={t(addingOptionToGroup.groupTitleEn, addingOptionToGroup.groupTitleBn)}
          bodyClassName="p-5 sm:p-6 space-y-3.5"
          footer={
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAddingOptionToGroup(null)}
                className="px-4 py-2 bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 rounded-xl text-xs font-semibold cursor-pointer"
              >
                {t('Cancel', 'বাতিল')}
              </button>
              <button
                type="submit"
                className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer"
              >
                {t('Add Option', 'অপশন যোগ করুন')}
              </button>
            </div>
          }
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                {t('Option Name (English)', 'অপশনের নাম (ইংরেজি)')} *
              </label>
              <input
                type="text"
                required
                value={newOptionForm.labelEn}
                onChange={(e) => setNewOptionForm({ ...newOptionForm, labelEn: e.target.value })}
                placeholder="e.g. Wing Tip Collar"
                className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                {t('Option Name (Bengali)', 'অপশনের নাম (বাংলা)')}
              </label>
              <input
                type="text"
                value={newOptionForm.labelBn}
                onChange={(e) => setNewOptionForm({ ...newOptionForm, labelBn: e.target.value })}
                placeholder="যেমন: উইং টিপ কলার"
                className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                {t('Additional Charge (৳ BDT)', 'অতিরিক্ত সেলাই চার্জ (৳)')}
              </label>
              <input
                type="number"
                min="0"
                step="10"
                value={newOptionForm.priceDelta}
                onChange={(e) => setNewOptionForm({ ...newOptionForm, priceDelta: Number(e.target.value) || 0 })}
                className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <p className="text-[10px] text-slate-500 mt-0.5">
                {t('Set 0 if included in base tailoring charge', 'বেস সেলাই মূল্যের অন্তর্ভুক্ত হলে ০ রাখুন')}
              </p>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                {t('Picture URL (Optional)', 'ছবির ওয়েব লিংক (ঐচ্ছিক)')}
              </label>
              <input
                type="url"
                value={newOptionForm.image}
                onChange={(e) => setNewOptionForm({ ...newOptionForm, image: e.target.value })}
                placeholder="https://images.unsplash.com/..."
                className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <p className="text-[10px] text-slate-500 mt-0.5">
                {t('Or upload from the photo manager after saving.', 'সেভ করার পরেও ছবি আপলোড করতে পারবেন।')}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 pt-1">
            <input
              type="checkbox"
              id="isDefaultOptionCheckbox"
              checked={newOptionForm.isDefault}
              onChange={(e) => setNewOptionForm({ ...newOptionForm, isDefault: e.target.checked })}
              className="w-4 h-4 text-blue-600 rounded border-slate-300 focus:ring-blue-500"
            />
            <label htmlFor="isDefaultOptionCheckbox" className="text-xs font-semibold text-slate-700 cursor-pointer">
              {t('Make this the default selected option', 'এই ক্যাটাগরির ডিফল্ট অপশন হিসেবে সেট করুন')}
            </label>
          </div>
        </ModalShell>
      )}

      {/* Modal: Edit Existing Option Details */}
      {editingOptionDetails && managingOptionsGarment && (
        <ModalShell
          onClose={() => setEditingOptionDetails(null)}
          onSubmit={handleSaveEditOption}
          maxWidthClass="max-w-lg"
          zIndexClass="z-[60]"
          backdropClassName="bg-slate-950/70 backdrop-blur-xs"
          title={t('Edit Option Details', 'অপশনের বিবরণ সম্পাদনা')}
          bodyClassName="p-5 sm:p-6 space-y-3.5"
          footer={
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingOptionDetails(null)}
                className="px-4 py-2 bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 rounded-xl text-xs font-semibold cursor-pointer"
              >
                {t('Cancel', 'বাতিল')}
              </button>
              <button
                type="submit"
                className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer"
              >
                {t('Save Changes', 'সংরক্ষণ করুন')}
              </button>
            </div>
          }
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                {t('Option Name (English)', 'অপশনের নাম (ইংরেজি)')} *
              </label>
              <input
                type="text"
                required
                value={editOptionForm.labelEn}
                onChange={(e) => setEditOptionForm({ ...editOptionForm, labelEn: e.target.value })}
                className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                {t('Option Name (Bengali)', 'অপশনের নাম (বাংলা)')}
              </label>
              <input
                type="text"
                value={editOptionForm.labelBn}
                onChange={(e) => setEditOptionForm({ ...editOptionForm, labelBn: e.target.value })}
                className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              {t('Additional Charge (৳ BDT)', 'অতিরিক্ত সেলাই চার্জ (৳)')}
            </label>
            <input
              type="number"
              min="0"
              step="10"
              value={editOptionForm.priceDelta}
              onChange={(e) => setEditOptionForm({ ...editOptionForm, priceDelta: Number(e.target.value) || 0 })}
              className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="flex items-center gap-2 pt-1">
            <input
              type="checkbox"
              id="editIsDefaultCheckbox"
              checked={editOptionForm.isDefault}
              onChange={(e) => setEditOptionForm({ ...editOptionForm, isDefault: e.target.checked })}
              className="w-4 h-4 text-blue-600 rounded border-slate-300 focus:ring-blue-500"
            />
            <label htmlFor="editIsDefaultCheckbox" className="text-xs font-semibold text-slate-700 cursor-pointer">
              {t('Set as default selection for this category', 'ডিফল্ট অপশন হিসেবে নির্বাচন করুন')}
            </label>
          </div>
        </ModalShell>
      )}

      {/* Modal: Add New Component Category Group */}
      {showAddGroupModal && managingOptionsGarment && (
        <ModalShell
          onClose={() => setShowAddGroupModal(false)}
          onSubmit={handleCreateGroup}
          maxWidthClass="max-w-lg"
          zIndexClass="z-[60]"
          backdropClassName="bg-slate-950/70 backdrop-blur-xs"
          title={t('Add New Component Category', 'নতুন কম্পোনেন্ট ক্যাটাগরি তৈরি')}
          bodyClassName="p-5 sm:p-6 space-y-4"
          footer={
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddGroupModal(false)}
                className="px-4 py-2 bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 rounded-xl text-xs font-semibold cursor-pointer"
              >
                {t('Cancel', 'বাতিল')}
              </button>
              <button
                type="submit"
                className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer"
              >
                {t('Create Category', 'ক্যাটাগরি তৈরি করুন')}
              </button>
            </div>
          }
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                {t('Category Title (English)', 'ক্যাটাগরি শিরোনাম (ইংরেজি)')} *
              </label>
              <input
                type="text"
                required
                value={newGroupForm.titleEn}
                onChange={(e) => setNewGroupForm({ ...newGroupForm, titleEn: e.target.value })}
                placeholder="e.g. Lapel Style, Lining"
                className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                {t('Category Title (Bengali)', 'ক্যাটাগরি শিরোনাম (বাংলা)')}
              </label>
              <input
                type="text"
                value={newGroupForm.titleBn}
                onChange={(e) => setNewGroupForm({ ...newGroupForm, titleBn: e.target.value })}
                placeholder="যেমন: ল্যাপেল স্টাইল"
                className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 space-y-3">
            <span className="text-xs font-bold text-slate-800 block">
              {t('Initial Default Option', 'প্রথম ডিফল্ট অপশন')}
            </span>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  {t('Option Name (English)', 'অপশনের নাম (ইংরেজি)')} *
                </label>
                <input
                  type="text"
                  required
                  value={newGroupForm.firstOptionLabelEn}
                  onChange={(e) => setNewGroupForm({ ...newGroupForm, firstOptionLabelEn: e.target.value })}
                  placeholder="e.g. Classic Notch"
                  className="w-full p-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  {t('Option Name (Bengali)', 'অপশনের নাম (বাংলা)')}
                </label>
                <input
                  type="text"
                  value={newGroupForm.firstOptionLabelBn}
                  onChange={(e) => setNewGroupForm({ ...newGroupForm, firstOptionLabelBn: e.target.value })}
                  placeholder="যেমন: ক্লাসিক নচ"
                  className="w-full p-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                {t('Additional Charge (৳)', 'অতিরিক্ত চার্জ (৳)')}
              </label>
              <input
                type="number"
                min="0"
                step="10"
                value={newGroupForm.firstOptionPriceDelta}
                onChange={(e) => setNewGroupForm({ ...newGroupForm, firstOptionPriceDelta: Number(e.target.value) || 0 })}
                className="w-full p-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>
        </ModalShell>
      )}

      {/* Editing Single Option Picture Modal */}
      {editingOptionItem && managingOptionsGarment && (
        <AdminOptionPictureModal
          isOpen={true}
          onClose={() => setEditingOptionItem(null)}
          garmentId={managingOptionsGarment.id}
          garmentNameEn={managingOptionsGarment.nameEn}
          garmentNameBn={managingOptionsGarment.nameBn}
          groupId={editingOptionItem.groupId}
          groupTitleEn={editingOptionItem.groupTitleEn}
          groupTitleBn={editingOptionItem.groupTitleBn}
          option={editingOptionItem.option}
          onSave={async (newImageUrl) => {
            await updateOptionImage(
              managingOptionsGarment.id,
              editingOptionItem.groupId,
              editingOptionItem.option.id,
              newImageUrl
            );
            // Update local garmentsList and managingOptionsGarment
            const updateList = (list: any[]) => list.map(g => {
              if (g.id !== managingOptionsGarment.id) return g;
              return {
                ...g,
                customizationGroups: (g.customizationGroups || []).map((grp: any) => {
                  if (grp.id !== editingOptionItem.groupId) return grp;
                  return {
                    ...grp,
                    options: (grp.options || []).map((o: any) => {
                      if (o.id !== editingOptionItem.option.id) return o;
                      return { ...o, image: newImageUrl || undefined };
                    })
                  };
                })
              };
            });
            setGarmentsList(prev => updateList(prev));
            setManagingOptionsGarment((prev: any) => prev ? updateList([prev])[0] : null);
          }}
          lang={lang}
        />
      )}

      {/* Option Photo Preview Lightbox (z-[60]) */}
      {previewOptionLightbox && managingOptionsGarment && (
        <ViewportPortal>
          <div
            className="fixed inset-0 z-[60] bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4 overscroll-contain animate-fadeIn"
            onClick={() => setPreviewOptionLightbox(null)}
            role="dialog"
            aria-modal="true"
          >
            <div
              className="w-full max-w-lg bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xl animate-modalPop"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3 bg-slate-50">
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-slate-900 truncate">
                    {t(previewOptionLightbox.option.labelEn, previewOptionLightbox.option.labelBn)}
                  </h3>
                  <div className="flex items-center gap-2 text-xs text-slate-500 mt-0.5">
                    <span className="truncate">{t(previewOptionLightbox.groupTitleEn, previewOptionLightbox.groupTitleBn)}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {previewOptionLightbox.option.priceDelta === 0
                        ? t('Included (৳0)', 'অন্তর্ভুক্ত (৳০)')
                        : `+৳${Number(previewOptionLightbox.option.priceDelta || 0).toLocaleString()}`}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setPreviewOptionLightbox(null)}
                  aria-label={t('Close preview', 'প্রিভিউ বন্ধ করুন')}
                  className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 bg-slate-50/70 flex items-center justify-center min-h-[260px]">
                <div className="w-full h-64 rounded-xl border border-slate-200 bg-white overflow-hidden flex items-center justify-center p-2">
                  <CustomizationOptionArt
                    optionId={previewOptionLightbox.option.id}
                    customImage={previewOptionLightbox.option.image}
                    isSelected={true}
                    className="w-full h-full object-contain"
                  />
                </div>
              </div>

              <div className="px-5 py-3 border-t border-slate-200 bg-white flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const target = previewOptionLightbox;
                    setPreviewOptionLightbox(null);
                    setEditingOptionItem({
                      groupId: target.groupId,
                      groupTitleEn: target.groupTitleEn,
                      groupTitleBn: target.groupTitleBn,
                      option: target.option
                    });
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-800 cursor-pointer"
                >
                  <Camera className="w-3.5 h-3.5 text-blue-600" />
                  <span>{t('Change Photo', 'ছবি বদলান')}</span>
                </button>

                {previewOptionLightbox.option.image && (
                  <button
                    type="button"
                    onClick={async () => {
                      const target = previewOptionLightbox;
                      setPreviewOptionLightbox(null);
                      await updateOptionImage(
                        managingOptionsGarment.id,
                        target.groupId,
                        target.option.id,
                        null
                      );
                      const updateList = (list: any[]) => list.map(g => {
                        if (g.id !== managingOptionsGarment.id) return g;
                        return {
                          ...g,
                          customizationGroups: (g.customizationGroups || []).map((grp: any) => {
                            if (grp.id !== target.groupId) return grp;
                            return {
                              ...grp,
                              options: (grp.options || []).map((o: any) =>
                                o.id === target.option.id ? { ...o, image: undefined } : o
                              )
                            };
                          })
                        };
                      });
                      setGarmentsList(prev => updateList(prev));
                      setManagingOptionsGarment((prev: any) => prev ? updateList([prev])[0] : null);
                      triggerToast(t('Custom option photo removed.', 'অপশনের কাস্টম ছবি মুছে ফেলা হয়েছে।'), 'success');
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-xs font-semibold text-rose-700 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{t('Remove Photo', 'ছবি মুছুন')}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setPreviewOptionLightbox(null)}
                  className="px-4 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer ml-auto"
                >
                  {t('Close', 'বন্ধ করুন')}
                </button>
              </div>
            </div>
          </div>
        </ViewportPortal>
      )}

      {manageFabricCatOpen && (
        <LibraryOptionsManagerModal
          title={t('Manage Fabric Material Categories', 'কাপড়ের ধরণ ম্যানেজ করুন')}
          subtitle={t(
            'Add, rename, or delete fabric categories across all drawers and storefront filters.',
            'ফেব্রিক ক্যাটাগরি যোগ, এডিট বা মুছুন।'
          )}
          mode="category"
          categoryScope="fabric"
          libraries={activeLibraries}
          usage={libraryUsage}
          canCreate={canCreateCat}
          canEdit={canEditCat}
          canDelete={canDeleteCat}
          selectedValue={fabricFormData.materialCategory}
          onSelectValue={(nextSlug) => setFabricFormData((prev) => ({ ...prev, materialCategory: nextSlug }))}
          onLibrariesUpdated={async (nextLibs, nextUsage) => {
            setStudioLibraries(nextLibs);
            if (nextUsage) setLibraryUsage(nextUsage);
            await refreshCatalog();
            const catRes = await adminApi.getCatalog().catch(() => null);
            if (catRes?.fabrics) setFabricsList(catRes.fabrics);
          }}
          onClose={() => setManageFabricCatOpen(false)}
        />
      )}
    </div>
  );
};
