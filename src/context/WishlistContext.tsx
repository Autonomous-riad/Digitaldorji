import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { ReadyMadeProduct } from '../types/readyMade';

export interface WishlistItem {
  id: string;
  slug: string;
  department?: 'clothes' | 'ready_made' | 'accessories';
  name_en: string;
  name_bn: string;
  category: string;
  category_slug?: string;
  base_price: number;
  sale_price: number | null;
  primary_image?: string;
  savedAt: string;
}

interface WishlistContextType {
  items: WishlistItem[];
  wishlistCount: number;
  isWishlisted: (productId: string) => boolean;
  toggleWishlist: (product: ReadyMadeProduct | WishlistItem) => boolean;
  removeFromWishlist: (productId: string) => void;
  clearWishlist: () => void;
}

const STORAGE_KEY = 'dd_wishlist_v1';

const WishlistContext = createContext<WishlistContextType | undefined>(undefined);

function readStoredWishlist(): WishlistItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => x && typeof x.id === 'string' && typeof x.slug === 'string') : [];
  } catch {
    return [];
  }
}

export const WishlistProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [items, setItems] = useState<WishlistItem[]>(() => readStoredWishlist());

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    } catch {
      // Ignore storage quota / private mode issues
    }
  }, [items]);

  // Cross-tab wishlist sync
  useEffect(() => {
    const handleStorage = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY) {
        setItems(readStoredWishlist());
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  const isWishlisted = useCallback(
    (productId: string) => items.some((item) => item.id === productId),
    [items]
  );

  const toggleWishlist = useCallback((product: ReadyMadeProduct | WishlistItem): boolean => {
    let added = false;
    setItems((prev) => {
      const exists = prev.some((item) => item.id === product.id);
      if (exists) {
        added = false;
        return prev.filter((item) => item.id !== product.id);
      }
      added = true;
      const primaryImage =
        product.primary_image ||
        ('images' in product
          ? product.images?.find((img) => img.is_primary)?.image_url || product.images?.[0]?.image_url
          : undefined);
      const nextItem: WishlistItem = {
        id: product.id,
        slug: product.slug,
        department: product.department,
        name_en: product.name_en,
        name_bn: product.name_bn || product.name_en,
        category: product.category,
        category_slug: product.category_slug,
        base_price: product.base_price,
        sale_price: product.sale_price ?? null,
        primary_image: primaryImage,
        savedAt: new Date().toISOString(),
      };
      return [nextItem, ...prev];
    });
    return added;
  }, []);

  const removeFromWishlist = useCallback((productId: string) => {
    setItems((prev) => prev.filter((item) => item.id !== productId));
  }, []);

  const clearWishlist = useCallback(() => {
    setItems([]);
  }, []);

  return (
    <WishlistContext.Provider
      value={{
        items,
        wishlistCount: items.length,
        isWishlisted,
        toggleWishlist,
        removeFromWishlist,
        clearWishlist,
      }}
    >
      {children}
    </WishlistContext.Provider>
  );
};

export const useWishlist = (): WishlistContextType => {
  const ctx = useContext(WishlistContext);
  if (!ctx) {
    throw new Error('useWishlist must be used within WishlistProvider');
  }
  return ctx;
};
