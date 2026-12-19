import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  acquireScrollLock,
  releaseScrollLock,
  registerOverlay,
  generateOverlayId,
} from '../../utils/modalStack';

export interface ViewportPortalProps {
  children: React.ReactNode;
  lockScroll?: boolean;
  /**
   * When provided, registers this portal on the centralized LIFO overlay stack so
   * Escape and the phone/browser Back button cleanly dismiss ONLY the topmost overlay.
   */
  onClose?: () => void;
  /** Optional custom Escape handler (e.g., close an inner info drawer before closing the modal) */
  onEscape?: () => void;
  closeOnEscape?: boolean;
  closeOnBack?: boolean;
}

/**
 * Renders overlays, guide modals, lightboxes, and floating viewport bars directly
 * inside document.body so ancestor CSS transforms, filters, or scroll containers
 * never hijack `position: fixed` viewport centering.
 */
export const ViewportPortal: React.FC<ViewportPortalProps> = ({
  children,
  lockScroll = true,
  onClose,
  onEscape,
  closeOnEscape = true,
  closeOnBack = true,
}) => {
  const overlayIdRef = useRef<string | null>(null);
  if (!overlayIdRef.current) {
    overlayIdRef.current = generateOverlayId();
  }

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const onEscapeRef = useRef(onEscape);
  onEscapeRef.current = onEscape;

  const hasCloseHandler = Boolean(onClose);
  const hasCustomEscape = Boolean(onEscape);

  useEffect(() => {
    if (!lockScroll) return;
    const id = overlayIdRef.current!;
    acquireScrollLock(id);
    return () => {
      releaseScrollLock(id);
    };
  }, [lockScroll]);

  useEffect(() => {
    if (!hasCloseHandler) return;
    const id = overlayIdRef.current!;
    return registerOverlay({
      id,
      onClose: () => onCloseRef.current?.(),
      onEscape: hasCustomEscape ? () => onEscapeRef.current?.() : undefined,
      closeOnEscape,
      closeOnBack,
    });
  }, [hasCloseHandler, hasCustomEscape, closeOnEscape, closeOnBack]);

  if (typeof document === 'undefined') return null;

  return createPortal(children, document.body);
};
