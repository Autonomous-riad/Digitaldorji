import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

let activeScrollLockCount = 0;
let previousBodyOverflow = '';
let previousBodyPaddingRight = '';

function acquireBodyScrollLock() {
  if (typeof document === 'undefined') return;
  if (activeScrollLockCount === 0) {
    previousBodyOverflow = document.body.style.overflow;
    previousBodyPaddingRight = document.body.style.paddingRight;
    const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;
    document.body.style.overflow = 'hidden';
    if (scrollbarWidth > 0) {
      document.body.style.paddingRight = `${scrollbarWidth}px`;
    }
  }
  activeScrollLockCount += 1;
}

function releaseBodyScrollLock() {
  if (typeof document === 'undefined' || activeScrollLockCount === 0) return;
  activeScrollLockCount -= 1;
  if (activeScrollLockCount === 0) {
    document.body.style.overflow = previousBodyOverflow;
    document.body.style.paddingRight = previousBodyPaddingRight;
  }
}

export interface ViewportPortalProps {
  children: React.ReactNode;
  lockScroll?: boolean;
}

/**
 * Renders overlays, guide modals, lightboxes, and floating viewport bars directly
 * inside document.body so ancestor CSS transforms, filters, or scroll containers
 * never hijack `position: fixed` viewport centering.
 */
export const ViewportPortal: React.FC<ViewportPortalProps> = ({
  children,
  lockScroll = true,
}) => {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!mounted || !lockScroll) return;
    acquireBodyScrollLock();
    return () => {
      releaseBodyScrollLock();
    };
  }, [mounted, lockScroll]);

  if (!mounted || typeof document === 'undefined') return null;

  return createPortal(children, document.body);
};
