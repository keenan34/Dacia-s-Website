import { RotateCcw, X } from "lucide-react";
import { motion } from "motion/react";
import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { Button } from "./Button";

interface AvatarCropModalProps {
  file: File;
  onCancel: () => void;
  onConfirm: (croppedFile: File) => void;
}

const CROP_VIEW_SIZE = 280;
const EXPORT_SIZE = 512;

export function AvatarCropModal({
  file,
  onCancel,
  onConfirm,
}: AvatarCropModalProps) {
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [naturalSize, setNaturalSize] = useState<{
    w: number;
    h: number;
  } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [exporting, setExporting] = useState(false);

  const imgRef = useRef<HTMLImageElement | null>(null);
  const dragRef = useRef<{
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);

  useEffect(() => {
    const url = URL.createObjectURL(file);
    setImageUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onCancel();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onCancel]);

  function getScaledDimensions(nextZoom: number) {
    if (!naturalSize) return { w: CROP_VIEW_SIZE, h: CROP_VIEW_SIZE };
    const baseScale = Math.max(
      CROP_VIEW_SIZE / naturalSize.w,
      CROP_VIEW_SIZE / naturalSize.h,
    );
    const scale = baseScale * nextZoom;
    return {
      w: naturalSize.w * scale,
      h: naturalSize.h * scale,
    };
  }

  function clampOffset(x: number, y: number, nextZoom: number) {
    const { w, h } = getScaledDimensions(nextZoom);
    const maxX = Math.max(0, (w - CROP_VIEW_SIZE) / 2);
    const maxY = Math.max(0, (h - CROP_VIEW_SIZE) / 2);
    return {
      x: Math.min(maxX, Math.max(-maxX, x)),
      y: Math.min(maxY, Math.max(-maxY, y)),
    };
  }

  function handlePointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      originX: offset.x,
      originY: offset.y,
    };
  }

  function handlePointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    if (!dragRef.current) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    setOffset(
      clampOffset(
        dragRef.current.originX + dx,
        dragRef.current.originY + dy,
        zoom,
      ),
    );
  }

  function handlePointerUp() {
    dragRef.current = null;
  }

  function handleZoomChange(nextZoom: number) {
    setZoom(nextZoom);
    setOffset((prev) => clampOffset(prev.x, prev.y, nextZoom));
  }

  async function handleConfirm() {
    const img = imgRef.current;
    if (!img || !naturalSize) return;

    setExporting(true);
    try {
      const canvas = document.createElement("canvas");
      canvas.width = EXPORT_SIZE;
      canvas.height = EXPORT_SIZE;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Canvas unavailable");

      const { w, h } = getScaledDimensions(zoom);
      const ratio = EXPORT_SIZE / CROP_VIEW_SIZE;
      const drawW = w * ratio;
      const drawH = h * ratio;
      const drawX = (EXPORT_SIZE - drawW) / 2 + offset.x * ratio;
      const drawY = (EXPORT_SIZE - drawH) / 2 + offset.y * ratio;

      ctx.fillStyle = "#0b0b0c";
      ctx.fillRect(0, 0, EXPORT_SIZE, EXPORT_SIZE);
      ctx.drawImage(img, drawX, drawY, drawW, drawH);

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/jpeg", 0.92),
      );
      if (!blob) throw new Error("Could not crop image");

      const baseName = file.name.replace(/\.[^.]+$/, "") || "avatar";
      const croppedFile = new File([blob], `${baseName}.jpg`, {
        type: "image/jpeg",
      });
      onConfirm(croppedFile);
    } finally {
      setExporting(false);
    }
  }

  const scaled = getScaledDimensions(zoom);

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
          Drag to reposition and use the slider to zoom.
        </p>

        <div className="flex justify-center">
          <div
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            style={{ width: CROP_VIEW_SIZE, height: CROP_VIEW_SIZE }}
            className="relative touch-none select-none overflow-hidden border border-text bg-bg cursor-grab active:cursor-grabbing"
          >
            {imageUrl ? (
              <img
                ref={imgRef}
                src={imageUrl}
                alt="Crop preview"
                draggable={false}
                onLoad={(e) => {
                  const target = e.currentTarget;
                  setNaturalSize({
                    w: target.naturalWidth,
                    h: target.naturalHeight,
                  });
                  setZoom(1);
                  setOffset({ x: 0, y: 0 });
                }}
                style={{
                  width: scaled.w,
                  height: scaled.h,
                  transform: `translate(${(CROP_VIEW_SIZE - scaled.w) / 2 + offset.x}px, ${(CROP_VIEW_SIZE - scaled.h) / 2 + offset.y}px)`,
                }}
                className="pointer-events-none max-w-none"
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
              <span className="font-mono tabular-nums">{zoom.toFixed(2)}x</span>
              <button
                type="button"
                onClick={() => {
                  setZoom(1);
                  setOffset({ x: 0, y: 0 });
                }}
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
            value={zoom}
            onChange={(e) => handleZoomChange(Number(e.target.value))}
            className="w-full accent-accent"
          />
        </div>

        <div className="flex flex-col gap-2.5 sm:flex-row">
          <Button
            type="button"
            variant="primary"
            isLoading={exporting}
            disabled={!naturalSize}
            onClick={() => void handleConfirm()}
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
