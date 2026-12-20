import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useRef,
  useCallback,
  ReactNode,
} from 'react';
import {
  consumeModalPopstate,
  ensureBodyScrollUnlockedIfIdle,
  notifyRouteNavigationStarted,
} from '../utils/modalStack';

export type CatalogBasePath = '/catalog' | '/fabric-catalog' | '/ready-made' | '/accessories';

const NAV_STACK_STORAGE_KEY = 'digitaldorji_nav_stack_v1';
const CATALOG_URLS_STORAGE_KEY = 'digitaldorji_catalog_urls_v1';
const CATALOG_BASE_PATHS: readonly CatalogBasePath[] = [
  '/catalog',
  '/fabric-catalog',
  '/ready-made',
  '/accessories',
];

function splitUrl(rawUrl: string): {
  cleanPath: string;
  searchPart: string;
  fullUrl: string;
} {
  const withoutHash = (rawUrl || '/').split('#')[0] || '/';
  const qIdx = withoutHash.indexOf('?');
  const rawPath = qIdx >= 0 ? withoutHash.slice(0, qIdx) : withoutHash;
  const searchPart = qIdx >= 0 ? withoutHash.slice(qIdx) : '';
  const normalizedPath = rawPath
    ? rawPath.startsWith('/')
      ? rawPath
      : `/${rawPath}`
    : '/';
  return {
    cleanPath: normalizedPath,
    searchPart,
    fullUrl: `${normalizedPath}${searchPart}`,
  };
}

function isCatalogBasePath(path: string): path is CatalogBasePath {
  return (CATALOG_BASE_PATHS as readonly string[]).includes(path);
}

function shouldRememberCatalogUrl(cleanPath: string, searchPart: string): boolean {
  if (!isCatalogBasePath(cleanPath)) return false;
  if (cleanPath === '/fabric-catalog' && searchPart) {
    const params = new URLSearchParams(searchPart);
    if (params.get('mode') === 'picker') return false;
  }
  return true;
}

function loadSavedStack(): string[] | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = sessionStorage.getItem(NAV_STACK_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0 && parsed.every((x) => typeof x === 'string')) {
      return parsed;
    }
  } catch {
    // Ignore storage errors
  }
  return null;
}

function saveNavStack(stack: string[]) {
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.setItem(NAV_STACK_STORAGE_KEY, JSON.stringify(stack.slice(-60)));
  } catch {
    // Ignore storage errors
  }
}

function loadSavedCatalogUrls(): Partial<Record<CatalogBasePath, string>> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = sessionStorage.getItem(CATALOG_URLS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      return parsed as Partial<Record<CatalogBasePath, string>>;
    }
  } catch {
    // Ignore storage errors
  }
  return {};
}

function saveCatalogUrls(map: Partial<Record<CatalogBasePath, string>>) {
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.setItem(CATALOG_URLS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage errors
  }
}

interface RouterContextType {
  currentPath: string;
  search: string;
  fullUrl: string;
  previousUrl: string | null;
  canGoBack: boolean;
  navigate: (path: string, options?: { replace?: boolean; scroll?: boolean }) => void;
  replaceUrl: (fullUrl: string) => void;
  goBack: (fallbackPath?: string) => void;
  getCatalogUrl: (basePath: CatalogBasePath) => string;
  isAdminRoute: boolean;
  isCustomerRoute: boolean;
}

const RouterContext = createContext<RouterContextType | undefined>(undefined);

export const RouterProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const initialLocation = (() => {
    if (typeof window === 'undefined') {
      return { cleanPath: '/', searchPart: '', fullUrl: '/' };
    }
    return splitUrl(`${window.location.pathname || '/'}${window.location.search || ''}`);
  })();

  const routeStackRef = useRef<string[]>([initialLocation.fullUrl]);
  const stackIndexRef = useRef<number>(0);
  const lastCatalogUrlsRef = useRef<Partial<Record<CatalogBasePath, string>>>(
    loadSavedCatalogUrls()
  );

  // Synchronously reconcile stack on initial mount (handles refreshes inside an active session)
  const initializedRef = useRef(false);
  if (!initializedRef.current && typeof window !== 'undefined') {
    initializedRef.current = true;
    const savedStack = loadSavedStack();
    const stateIdx =
      typeof window.history.state?.__ddNavIdx === 'number'
        ? window.history.state.__ddNavIdx
        : null;

    if (savedStack && stateIdx !== null && stateIdx >= 0 && stateIdx < savedStack.length) {
      routeStackRef.current = [...savedStack];
      routeStackRef.current[stateIdx] = initialLocation.fullUrl;
      stackIndexRef.current = stateIdx;
    } else {
      routeStackRef.current = [initialLocation.fullUrl];
      stackIndexRef.current = 0;
      try {
        window.history.replaceState(
          {
            ...(window.history.state && typeof window.history.state === 'object'
              ? window.history.state
              : {}),
            __ddNavIdx: 0,
            __ddUrl: initialLocation.fullUrl,
          },
          '',
          initialLocation.fullUrl
        );
      } catch {
        // Ignore history restrictions
      }
    }

    saveNavStack(routeStackRef.current);

    if (shouldRememberCatalogUrl(initialLocation.cleanPath, initialLocation.searchPart)) {
      lastCatalogUrlsRef.current[initialLocation.cleanPath as CatalogBasePath] =
        initialLocation.fullUrl;
      saveCatalogUrls(lastCatalogUrlsRef.current);
    }
  }

  const [currentPath, setCurrentPath] = useState<string>(initialLocation.cleanPath);
  const [search, setSearch] = useState<string>(initialLocation.searchPart);
  const [navMeta, setNavMeta] = useState<{ canGoBack: boolean; previousUrl: string | null }>(() => ({
    canGoBack: stackIndexRef.current > 0,
    previousUrl:
      stackIndexRef.current > 0 ? routeStackRef.current[stackIndexRef.current - 1] ?? null : null,
  }));

  const refreshNavMeta = useCallback(() => {
    const idx = stackIndexRef.current;
    setNavMeta({
      canGoBack: idx > 0,
      previousUrl: idx > 0 ? routeStackRef.current[idx - 1] ?? null : null,
    });
  }, []);

  const rememberIfCatalog = useCallback((cleanPath: string, searchPart: string, fullUrl: string) => {
    if (shouldRememberCatalogUrl(cleanPath, searchPart)) {
      lastCatalogUrlsRef.current[cleanPath as CatalogBasePath] = fullUrl;
      saveCatalogUrls(lastCatalogUrlsRef.current);
    }
  }, []);

  useEffect(() => {
    const handlePopState = (event: PopStateEvent) => {
      if (consumeModalPopstate(event)) {
        return;
      }

      const next = splitUrl(`${window.location.pathname || '/'}${window.location.search || ''}`);
      const stateIdx =
        typeof event.state?.__ddNavIdx === 'number' ? event.state.__ddNavIdx : null;

      if (stateIdx !== null && stateIdx >= 0) {
        if (stateIdx >= routeStackRef.current.length) {
          routeStackRef.current[stateIdx] = next.fullUrl;
        } else {
          routeStackRef.current[stateIdx] = next.fullUrl;
        }
        stackIndexRef.current = stateIdx;
      } else {
        const matchedIdx = routeStackRef.current.lastIndexOf(
          next.fullUrl,
          Math.max(0, stackIndexRef.current - 1)
        );
        if (matchedIdx >= 0) {
          stackIndexRef.current = matchedIdx;
        } else if (stackIndexRef.current > 0) {
          stackIndexRef.current = stackIndexRef.current - 1;
          routeStackRef.current[stackIndexRef.current] = next.fullUrl;
        } else {
          routeStackRef.current = [next.fullUrl];
          stackIndexRef.current = 0;
        }
      }

      saveNavStack(routeStackRef.current);
      rememberIfCatalog(next.cleanPath, next.searchPart, next.fullUrl);
      setCurrentPath(next.cleanPath);
      setSearch(next.searchPart);
      refreshNavMeta();
      ensureBodyScrollUnlockedIfIdle();
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [refreshNavMeta, rememberIfCatalog]);

  const navigate = useCallback(
    (path: string, options?: { replace?: boolean; scroll?: boolean }) => {
      if (typeof window === 'undefined') return;

      const target = splitUrl(path);
      const liveFullUrl = splitUrl(
        `${window.location.pathname || '/'}${window.location.search || ''}`
      ).fullUrl;

      // Prevent duplicate history entries when navigating to the exact active URL
      if (!options?.replace && target.fullUrl === liveFullUrl) {
        setCurrentPath(target.cleanPath);
        setSearch(target.searchPart);
        if (options?.scroll !== false) {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
        return;
      }

      notifyRouteNavigationStarted();

      if (options?.replace) {
        const idx = stackIndexRef.current;
        window.history.replaceState(
          {
            ...(window.history.state && typeof window.history.state === 'object'
              ? window.history.state
              : {}),
            __ddModalId: undefined,
            __ddNavIdx: idx,
            __ddUrl: target.fullUrl,
          },
          '',
          target.fullUrl
        );
        routeStackRef.current[idx] = target.fullUrl;
      } else {
        const nextIdx = stackIndexRef.current + 1;
        window.history.pushState(
          {
            __ddNavIdx: nextIdx,
            __ddUrl: target.fullUrl,
          },
          '',
          target.fullUrl
        );
        routeStackRef.current = [
          ...routeStackRef.current.slice(0, stackIndexRef.current + 1),
          target.fullUrl,
        ];
        stackIndexRef.current = routeStackRef.current.length - 1;
      }

      saveNavStack(routeStackRef.current);
      rememberIfCatalog(target.cleanPath, target.searchPart, target.fullUrl);
      setCurrentPath(target.cleanPath);
      setSearch(target.searchPart);
      refreshNavMeta();

      if (options?.scroll !== false) {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    },
    [refreshNavMeta, rememberIfCatalog]
  );

  // Silent in-place URL update for catalog filters (preserves __ddNavIdx & filter memory without pushing)
  const replaceUrl = useCallback(
    (targetRawUrl: string) => {
      if (typeof window === 'undefined') return;
      const target = splitUrl(targetRawUrl);
      const liveFullUrl = splitUrl(
        `${window.location.pathname || '/'}${window.location.search || ''}`
      ).fullUrl;
      if (target.fullUrl === liveFullUrl) return;

      const idx = stackIndexRef.current;
      window.history.replaceState(
        {
          ...(window.history.state && typeof window.history.state === 'object'
            ? window.history.state
            : {}),
          __ddNavIdx: idx,
          __ddUrl: target.fullUrl,
        },
        '',
        target.fullUrl
      );
      routeStackRef.current[idx] = target.fullUrl;
      saveNavStack(routeStackRef.current);
      rememberIfCatalog(target.cleanPath, target.searchPart, target.fullUrl);
      setCurrentPath(target.cleanPath);
      setSearch(target.searchPart);
    },
    [rememberIfCatalog]
  );

  const getCatalogUrl = useCallback((basePath: CatalogBasePath): string => {
    return lastCatalogUrlsRef.current[basePath] || basePath;
  }, []);

  const goBack = useCallback(
    (fallbackPath: string = '/') => {
      if (typeof window === 'undefined') return;
      if (stackIndexRef.current > 0) {
        window.history.back();
        return;
      }
      const fallback = isCatalogBasePath(fallbackPath)
        ? getCatalogUrl(fallbackPath)
        : fallbackPath;
      navigate(fallback);
    },
    [getCatalogUrl, navigate]
  );

  const fullUrl = `${currentPath}${search}`;
  const isAdminRoute = currentPath.startsWith('/admin');
  const isCustomerRoute = currentPath.startsWith('/customer');

  return (
    <RouterContext.Provider
      value={{
        currentPath,
        search,
        fullUrl,
        previousUrl: navMeta.previousUrl,
        canGoBack: navMeta.canGoBack,
        navigate,
        replaceUrl,
        goBack,
        getCatalogUrl,
        isAdminRoute,
        isCustomerRoute,
      }}
    >
      {children}
    </RouterContext.Provider>
  );
};

export const useRouter = (): RouterContextType => {
  const context = useContext(RouterContext);
  if (!context) {
    throw new Error('useRouter must be used within a RouterProvider');
  }
  return context;
};

/**
 * Declarative redirect component that invokes navigation inside useEffect,
 * strictly preventing "Cannot update a component while rendering a different component" errors.
 */
export const Navigate: React.FC<{ to: string; replace?: boolean }> = ({ to, replace = true }) => {
  const { navigate } = useRouter();

  useEffect(() => {
    navigate(to, { replace });
  }, [to, replace, navigate]);

  return null;
};
