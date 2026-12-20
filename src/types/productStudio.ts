import { OptionGroupType, SizeChartEntry } from './readyMade';

export type LibraryScope = 'all' | 'ready_made' | 'accessories' | 'bespoke' | 'fabric';

export interface ProductLibraryCategory {
  id: string;
  slug: string;
  name_en: string;
  name_bn: string;
  scope: LibraryScope;
  description_en: string;
  description_bn: string;
  icon?: string;
  image_url?: string;
  sort_order: number;
  active: boolean;
}

export interface ProductLibrarySize {
  id: string;
  code: string;
  label_en: string;
  label_bn: string;
  group: 'adult' | 'kids' | 'numeric' | 'custom';
  default_measurements?: Partial<Omit<SizeChartEntry, 'size'>>;
  sort_order: number;
  active: boolean;
}

export interface ProductLibraryColor {
  id: string;
  name_en: string;
  name_bn: string;
  hex: string;
  family: string;
  sort_order: number;
  active: boolean;
}

export interface ProductLibraryDesignOption {
  id: string;
  label_en: string;
  label_bn: string;
  price_adjustment: number;
  image_url?: string;
  is_default?: boolean;
  active: boolean;
}

export interface ProductLibraryDesignTemplate {
  id: string;
  name_en: string;
  name_bn: string;
  scope: 'all' | 'ready_made' | 'bespoke';
  type: OptionGroupType | string;
  required: boolean;
  sort_order: number;
  options: ProductLibraryDesignOption[];
}

export type LibraryAttributeGroup =
  | 'fabric_pattern'
  | 'fabric_season'
  | 'fabric_opacity'
  | 'design_type'
  | 'color_family';

export interface ProductLibraryAttribute {
  id: string;
  group: LibraryAttributeGroup;
  key: string;
  name_en: string;
  name_bn: string;
  recommends_lining?: boolean;
  sort_order: number;
  active: boolean;
}

export interface ProductLibraries {
  categories: ProductLibraryCategory[];
  sizes: ProductLibrarySize[];
  colors: ProductLibraryColor[];
  design_templates: ProductLibraryDesignTemplate[];
  attributes: ProductLibraryAttribute[];
}

export interface LibraryUsageSummary {
  categories: Record<string, number>;
  attributes: Record<string, number>;
}

