export function compressImageFile(
  file: File,
  maxWidth = 1280,
  maxBytes = 320 * 1024
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read image file."));
    reader.onload = () => {
      const rawUrl = typeof reader.result === "string" ? reader.result : "";
      if (!rawUrl) {
        reject(new Error("Empty image file."));
        return;
      }
      const img = new Image();
      img.onerror = () => reject(new Error("Invalid image file."));
      img.onload = () => {
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(rawUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        for (const q of [0.82, 0.68, 0.55, 0.42]) {
          const out = canvas.toDataURL("image/jpeg", q);
          if (out.length <= maxBytes * 1.37) {
            resolve(out);
            return;
          }
        }
        resolve(canvas.toDataURL("image/jpeg", 0.35));
      };
      img.src = rawUrl;
    };
    reader.readAsDataURL(file);
  });
}

export type CropFocus = "top" | "center" | "bottom";

export const STUDIO_GALLERY_PHOTOS: { label: string; url: string }[] = [
  { label: "Express Wash", url: "/images/service-wash.jpg" },
  { label: "Snow Foam Studio", url: "/images/hero-studio-car.jpg" },
  { label: "Bike Care", url: "/images/service-bike.jpg" },
  { label: "Superbike Bay", url: "/images/hero-garage-bg.jpg" },
  { label: "Cabin Interior", url: "/images/service-interior.jpg" },
  { label: "Paint Correction", url: "/images/service-detailing.jpg" },
  { label: "Gloss Finish", url: "/images/after-paint.jpg" },
  { label: "Paint Inspection", url: "/images/before-paint.jpg" },
  { label: "Ceramic Studio", url: "/images/hero-garage.jpg" },
  { label: "Mechanic Bay", url: "/images/hero-mechanic-bay.jpg" },
  { label: "Engine Oil Pour", url: "/images/service-engine-oil.jpg" },
  { label: "Brake Overhaul", url: "/images/service-mechanical.jpg" },
  { label: "AC Cooling Service", url: "/images/service-ac.jpg" },
  { label: "Battery Diagnostics", url: "/images/service-battery.jpg" },
  { label: "OBD-II Scanner", url: "/images/service-obd.jpg" },
  { label: "3D Wheel Alignment", url: "/images/service-wheel.jpg" },
];

export function estimateDataUrlKb(url: string): number | null {
  if (!url.startsWith("data:image/")) return null;
  const idx = url.indexOf(",");
  if (idx === -1) return null;
  const bytes = Math.round(((url.length - idx - 1) * 3) / 4);
  return Math.max(1, Math.round(bytes / 1024));
}

export function autoCropServiceImage(
  file: File,
  targetW = 960,
  targetH = 540,
  maxBytes = 220 * 1024,
  focus: CropFocus = "center"
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read image file."));
    reader.onload = () => {
      const rawUrl = typeof reader.result === "string" ? reader.result : "";
      if (!rawUrl) {
        reject(new Error("Empty image file."));
        return;
      }
      const img = new Image();
      img.onerror = () => reject(new Error("Invalid image file."));
      img.onload = () => {
        const targetRatio = targetW / targetH;
        const srcRatio = img.width / img.height;
        let sx = 0;
        let sy = 0;
        let sw = img.width;
        let sh = img.height;

        if (srcRatio > targetRatio) {
          sw = Math.round(img.height * targetRatio);
          sx = Math.round((img.width - sw) / 2);
        } else if (srcRatio < targetRatio) {
          sh = Math.round(img.width / targetRatio);
          if (focus === "top") {
            sy = 0;
          } else if (focus === "bottom") {
            sy = Math.max(0, img.height - sh);
          } else {
            sy = Math.round((img.height - sh) / 2);
          }
        }

        const canvas = document.createElement("canvas");
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(rawUrl);
          return;
        }
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, targetW, targetH);
        for (const q of [0.85, 0.72, 0.58, 0.45]) {
          const out = canvas.toDataURL("image/jpeg", q);
          if (out.length <= maxBytes * 1.37) {
            resolve(out);
            return;
          }
        }
        resolve(canvas.toDataURL("image/jpeg", 0.35));
      };
      img.src = rawUrl;
    };
    reader.readAsDataURL(file);
  });
}
