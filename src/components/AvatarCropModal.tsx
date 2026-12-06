import { RotateCcw, X } from "lucide-react";
import { motion } from "motion/react";
import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
} from "react";
import {
  DEFAULT_AVATAR_CROP,
  getAvatarImageStyle,
  type AvatarCrop,
} from "@/lib/avatar";
import { Button } from "./Button";

interface AvatarCropModalProps {
  file?: File | null;
  imageUrl?: string | null;
  initialCrop?: AvatarCrop;
  onCancel: () => void;
  onConfirm: (crop: AvatarCrop) => void;
}

const CROP_VIEW_SIZE = 280;

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

export function AvatarCropModal({
  file,
  imageUrl,
  initialCrop = DEFAULT_AVATAR_CROP,
  onCancel,
  onConfirm,
}: AvatarCropModalProps) {
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [crop, setCrop] = useState<AvatarCrop>(initialCrop);
  const [naturalSize, setNaturalSize] = useState<{
    w: number;
    h: number;
  } | null>(null);

  const dragRef = useRef<{
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);

  useEffect(() => {
    if (!file) {
      setObjectUrl(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setObjectUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onCancel();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onCancel]);

  const previewSrc = objectUrl || imageUrl || "";
  const isSquareAtMinZoom =
    crop.zoom <= 1.01 &&
    Boolean(naturalSize && Math.abs(naturalSize.w - naturalSize.h) <= 2);

  function handlePointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    if (e.currentTarget.setPointerCapture) {
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      originX: crop.x,
      originY: crop.y,
    };
  }

  function handlePointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag) return;

    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    const sensitivity = 100 / CROP_VIEW_SIZE;
    const nextX = clamp(drag.originX - dx * sensitivity, 0, 100);
    const nextY = clamp(drag.originY - dy * sensitivity, 0, 100);

    setCrop((prev) => ({
      ...prev,
      x: nextX,
      y: nextY,
    }));
  }

  function handlePointerUp(e: ReactPointerEvent<HTMLDivElement>) {
    if (
      e.currentTarget.hasPointerCapture &&
      e.currentTarget.hasPointerCapture(e.pointerId)
    ) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    dragRef.current = null;
  }

  function handleWheel(e: ReactWheelEvent<HTMLDivElement>) {
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.1 : -0.1;
    setCrop((prev) => ({
      ...prev,
      zoom: Number(clamp(prev.zoom + delta, 1, 3).toFixed(2)),
    }));
  }

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.16 }}
      onClick={onCancel}
      className="fixed inset-0 z-50 flex items-center justify-center bg-bg p-4"
    >
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 4 }}
        transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm space-y-5 border border-border-strong bg-surface p-5 sm:p-6"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-text">Crop square PFP</h2>
          <button
            type="button"
            aria-label="Cancel crop"
            onClick={onCancel}
            className="flex h-9 w-9 cursor-pointer items-center justify-center text-muted hover:text-text"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <p className="text-xs text-muted">
          {isSquareAtMinZoom
            ? "Image already fits 1:1. Zoom in to reposition."
            : "Drag to frame · Scroll or slide to zoom."}
        </p>

        <div className="flex justify-center">
          <div
            data-testid="crop-stage"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onWheel={handleWheel}
            style={{ width: CROP_VIEW_SIZE, height: CROP_VIEW_SIZE }}
            className="relative touch-none select-none overflow-hidden border border-text bg-bg cursor-grab active:cursor-grabbing"
          >
            {previewSrc ? (
              <img
                src={previewSrc}
                alt="Crop preview"
                draggable={false}
                onLoad={(e) => {
                  const target = e.currentTarget;
                  setNaturalSize({
                    w: target.naturalWidth,
                    h: target.naturalHeight,
                  });
                }}
                style={getAvatarImageStyle(null, crop)}
                className="pointer-events-none h-full w-full object-cover"
              />
            ) : null}

            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3"
            >
              <div className="border-r border-b border-border" />
              <div className="border-r border-b border-border" />
              <div className="border-b border-border" />
              <div className="border-r border-b border-border" />
              <div className="border-r border-b border-border" />
              <div className="border-b border-border" />
              <div className="border-r border-border" />
              <div className="border-r border-border" />
              <div />
            </div>
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs text-muted">
            <label htmlFor="crop-zoom">Zoom</label>
            <div className="flex items-center gap-3">
              <span className="font-mono tabular-nums">
                {crop.zoom.toFixed(2)}x
              </span>
              <button
                type="button"
                onClick={() => setCrop(DEFAULT_AVATAR_CROP)}
                className="inline-flex cursor-pointer items-center gap-1 text-muted hover:text-text"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                <span>Reset</span>
              </button>
            </div>
          </div>
          <input
            id="crop-zoom"
            type="range"
            min={1}
            max={3}
            step={0.05}
            value={crop.zoom}
            onChange={(e) =>
              setCrop((prev) => ({ ...prev, zoom: Number(e.target.value) }))
            }
            className="w-full accent-accent"
          />
        </div>

        <div className="flex flex-col gap-2.5 sm:flex-row">
          <Button
            type="button"
            variant="primary"
            onClick={() => onConfirm(crop)}
            className="w-full sm:flex-1"
          >
            Apply crop
          </Button>
          <Button
            type="button"
            variant="secondary"
            onClick={onCancel}
            className="w-full sm:w-auto"
          >
            Cancel
          </Button>
        </div>
      </motion.div>
    </motion.div>
  );
}
