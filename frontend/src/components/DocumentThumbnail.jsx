import { useEffect, useState } from "react";
import { FileSpreadsheet, FileText, Image as ImageIcon, Loader2 } from "lucide-react";
import { apiFetch } from "../services/apiClient";
import {
  getCachedThumbnail,
  getOfflineDocument,
  saveCachedThumbnail,
} from "../services/offlineStore";

// Cache presigned or object thumbnail URLs in memory for the current session.
const thumbnailUrlCache = new Map();

function isLowBandwidthConnection() {
  const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  if (!conn) return false;
  if (conn.saveData) return true;
  return conn.effectiveType === "slow-2g" || conn.effectiveType === "2g";
}

async function createTinyThumbnailBlob(blob) {
  if (typeof createImageBitmap !== "function") return blob;
  try {
    const bitmap = await createImageBitmap(blob);
    const maxDim = 96;
    const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      bitmap.close?.();
      return blob;
    }
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close?.();
    const out = await new Promise((resolve) =>
      canvas.toBlob((res) => resolve(res), "image/webp", 0.72)
    );
    return out || blob;
  } catch {
    return blob;
  }
}

function getFileTypeMeta(doc) {
  const mime = (doc.mime_type || "").toLowerCase();
  const name = (doc.original_filename || "").toLowerCase();

  if (mime === "application/pdf" || name.endsWith(".pdf")) {
    return {
      kind: "pdf",
      badge: "PDF",
      badgeClass: "bg-[#DC2626] text-white",
      bgClass: "bg-[#FEF2F2] border-[#FECACA]",
      Icon: FileText,
      iconClass: "text-[#DC2626]",
    };
  }
  if (mime.startsWith("image/") || /\.(png|jpe?g|webp|gif)$/i.test(name)) {
    return {
      kind: "image",
      badge: "IMG",
      badgeClass: "bg-[#2563EB] text-white",
      bgClass: "bg-[#EFF6FF] border-[#BFDBFE]",
      Icon: ImageIcon,
      iconClass: "text-[#2563EB]",
    };
  }
  if (mime.includes("word") || /\.(docx?|rtf)$/i.test(name)) {
    return {
      kind: "word",
      badge: "DOC",
      badgeClass: "bg-[#1D4ED8] text-white",
      bgClass: "bg-[#EFF6FF] border-[#BFDBFE]",
      Icon: FileText,
      iconClass: "text-[#1D4ED8]",
    };
  }
  if (mime.includes("sheet") || mime.includes("excel") || /\.(xlsx?|csv)$/i.test(name)) {
    return {
      kind: "sheet",
      badge: "XLS",
      badgeClass: "bg-[#15803D] text-white",
      bgClass: "bg-[#F0FDF4] border-[#BBF7D0]",
      Icon: FileSpreadsheet,
      iconClass: "text-[#15803D]",
    };
  }
  return {
    kind: "other",
    badge: "FILE",
    badgeClass: "bg-[#475569] text-white",
    bgClass: "bg-[#F8FAFC] border-[#CBD5E1]",
    Icon: FileText,
    iconClass: "text-[#475569]",
  };
}

export default function DocumentThumbnail({ doc, isOpening, getToken, online }) {
  const meta = getFileTypeMeta(doc);
  const [thumbUrl, setThumbUrl] = useState(() => thumbnailUrlCache.get(doc.id) || "");

  useEffect(() => {
    if (meta.kind !== "image") return undefined;

    let cancelled = false;
    let createdObjectUrl = "";

    async function loadThumbnail() {
      const cached = thumbnailUrlCache.get(doc.id);
      if (cached) {
        setThumbUrl(cached);
        return;
      }

      try {
        const cachedThumbBlob = await getCachedThumbnail(doc.id);
        if (cachedThumbBlob && !cancelled) {
          createdObjectUrl = URL.createObjectURL(cachedThumbBlob);
          setThumbUrl(createdObjectUrl);
          return;
        }
      } catch {
        // Ignore IndexedDB thumbnail read errors
      }

      try {
        const offlineHit = await getOfflineDocument(doc.id);
        if (offlineHit?.blob && !cancelled) {
          const tiny = await createTinyThumbnailBlob(offlineHit.blob);
          saveCachedThumbnail(doc.id, tiny).catch(() => {});
          createdObjectUrl = URL.createObjectURL(tiny);
          setThumbUrl(createdObjectUrl);
          return;
        }
      } catch {
        // Ignore IndexedDB read errors and fall back to network if online
      }

      if (!online || isLowBandwidthConnection()) return;

      try {
        const data = await apiFetch(`/documents/${doc.id}/download-url`, getToken);
        if (!cancelled && data?.download_url) {
          try {
            const imgRes = await fetch(data.download_url);
            if (imgRes.ok) {
              const rawBlob = await imgRes.blob();
              const tiny = await createTinyThumbnailBlob(rawBlob);
              saveCachedThumbnail(doc.id, tiny).catch(() => {});
              if (!cancelled) {
                createdObjectUrl = URL.createObjectURL(tiny);
                setThumbUrl(createdObjectUrl);
              }
              return;
            }
          } catch {
            // CORS or fetch error fallback: use presigned URL directly
          }
          thumbnailUrlCache.set(doc.id, data.download_url);
          if (!cancelled) setThumbUrl(data.download_url);
        }
      } catch {
        // Keep clean icon fallback if thumbnail URL fails
      }
    }

    loadThumbnail();

    return () => {
      cancelled = true;
      if (createdObjectUrl) {
        URL.revokeObjectURL(createdObjectUrl);
      }
    };
  }, [doc.id, meta.kind, getToken, online]);

  const Icon = meta.Icon;

  return (
    <div
      className={`relative w-[46px] h-[46px] rounded-xl border overflow-hidden flex items-center justify-center shrink-0 ${meta.bgClass}`}
    >
      {meta.kind === "image" && thumbUrl ? (
        <img
          src={thumbUrl}
          alt=""
          loading="lazy"
          className="w-full h-full object-cover"
          onError={() => {
            thumbnailUrlCache.delete(doc.id);
            setThumbUrl("");
          }}
        />
      ) : meta.kind === "pdf" ? (
        <div className="w-[30px] h-[36px] rounded-[4px] bg-white border border-[#FECACA] shadow-[0_1px_2px_rgba(0,0,0,0.06)] flex flex-col justify-center gap-[3px] px-[5px]">
          <span className="block h-[2.5px] w-full rounded-full bg-[#FCA5A5]" />
          <span className="block h-[2.5px] w-4/5 rounded-full bg-[#CBD5E1]" />
          <span className="block h-[2.5px] w-full rounded-full bg-[#CBD5E1]" />
          <span className="block h-[2.5px] w-3/5 rounded-full bg-[#CBD5E1]" />
        </div>
      ) : (
        <Icon className={`w-[22px] h-[22px] ${meta.iconClass}`} />
      )}

      {/* Corner file-type badge */}
      <span
        className={`absolute bottom-[2px] right-[2px] px-[4px] py-[1px] rounded-[4px] text-[9px] font-extrabold leading-none tracking-tight shadow-sm ${meta.badgeClass}`}
      >
        {meta.badge}
      </span>

      {isOpening && (
        <div className="absolute inset-0 bg-white/80 flex items-center justify-center">
          <Loader2 className="w-[18px] h-[18px] animate-spin text-[#4F46E5]" />
        </div>
      )}
    </div>
  );
}
