import React, { useRef, useState } from "react";
import { ImagePlus, Images, X } from "lucide-react";
import {
  autoCropServiceImage,
  estimateDataUrlKb,
  STUDIO_GALLERY_PHOTOS,
  type CropFocus,
} from "../utils/imageCompress";

interface PhotoCropUploaderProps {
  label: string;
  imageUrl: string;
  altText?: string;
  onChange: (nextUrl: string) => void;
  onError?: (msg: string) => void;
}

export const PhotoCropUploader: React.FC<PhotoCropUploaderProps> = ({
  label,
  imageUrl,
  altText = "Photo preview",
  onChange,
  onError,
}) => {
  const [uploading, setUploading] = useState(false);
  const [focus, setFocus] = useState<CropFocus>("center");
  const [showGallery, setShowGallery] = useState(false);
  const lastFileRef = useRef<File | null>(null);

  const processFile = async (file: File, nextFocus: CropFocus) => {
    setUploading(true);
    onError?.("");
    try {
      const cropped = await autoCropServiceImage(file, 960, 540, 220 * 1024, nextFocus);
      onChange(cropped);
    } catch (err) {
      onError?.(err instanceof Error ? err.message : "Failed to process image.");
    } finally {
      setUploading(false);
    }
  };

  const handleFocusChange = (nextFocus: CropFocus) => {
    setFocus(nextFocus);
    if (lastFileRef.current) {
      void processFile(lastFileRef.current, nextFocus);
    }
  };

  const sizeKb = imageUrl ? estimateDataUrlKb(imageUrl) : null;

  return (
    <div className="space-y-2 rounded-xl border border-white/10 bg-[#0B0D12]/60 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-[#94A3B8]">
          {label}
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowGallery((v) => !v)}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#CBD5E1] hover:text-white"
          >
            <Images className="h-3 w-3 text-[#EF233C]" />
            {showGallery ? "Hide Gallery" : "Studio Gallery"}
          </button>
          {imageUrl && (
            <button
              type="button"
              onClick={() => {
                lastFileRef.current = null;
                onChange("");
              }}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-400 hover:text-rose-300"
            >
              <X className="h-3 w-3" /> Remove
            </button>
          )}
        </div>
      </div>

      {imageUrl && (
        <div className="space-y-1.5">
          <div className="aspect-[16/9] w-full overflow-hidden rounded-lg border border-white/10 bg-[#151820]">
            <img
              src={imageUrl}
              alt={altText}
              className="h-full w-full object-cover"
              onError={(e) => {
                const img = e.currentTarget;
                if (!img.dataset.fallback) {
                  img.dataset.fallback = "1";
                  img.src = "/images/hero-garage.jpg";
                }
              }}
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-[#94A3B8]">
            <span className="font-mono-num rounded bg-white/5 px-2 py-0.5 text-[#CBD5E1]">
              {sizeKb ? `960×540 • 16:9 • ~${sizeKb} KB` : "16:9 • Studio Asset"}
            </span>
            <div className="inline-flex items-center gap-1">
              <span className="text-[#6B7075]">Crop Focus:</span>
              {(["top", "center", "bottom"] as CropFocus[]).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => handleFocusChange(f)}
                  className={`rounded px-1.5 py-0.5 capitalize transition-colors ${
                    focus === f
                      ? "bg-[#EF233C] font-semibold text-white"
                      : "bg-white/5 text-[#CBD5E1] hover:bg-white/10"
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {showGallery && (
        <div className="grid max-h-40 grid-cols-4 gap-1.5 overflow-y-auto rounded-lg border border-white/10 bg-[#151820] p-2">
          {STUDIO_GALLERY_PHOTOS.map((item) => (
            <button
              key={item.url}
              type="button"
              onClick={() => {
                lastFileRef.current = null;
                onChange(item.url);
                setShowGallery(false);
              }}
              title={item.label}
              className={`group relative aspect-[16/9] overflow-hidden rounded border transition-all ${
                imageUrl === item.url
                  ? "border-[#EF233C] ring-1 ring-[#EF233C]"
                  : "border-white/10 hover:border-white/40"
              }`}
            >
              <img
                src={item.url}
                alt={item.label}
                loading="lazy"
                className="h-full w-full object-cover"
              />
              <span className="absolute inset-x-0 bottom-0 truncate bg-black/70 px-1 py-0.5 text-[9px] text-white">
                {item.label}
              </span>
            </button>
          ))}
        </div>
      )}

      <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-white/20 bg-[#151820] px-3 py-2 text-xs font-medium text-[#CBD5E1] hover:border-[#EF233C]/60">
        <ImagePlus className="h-4 w-4 text-[#EF233C]" />
        <span>
          {uploading
            ? "Cropping & Optimizing..."
            : imageUrl
              ? "Replace Photo"
              : "Upload Photo (16:9 Auto-Crop)"}
        </span>
        <input
          type="file"
          accept="image/*"
          className="hidden"
          disabled={uploading}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (!file) return;
            lastFileRef.current = file;
            void processFile(file, focus);
          }}
        />
      </label>
    </div>
  );
};
