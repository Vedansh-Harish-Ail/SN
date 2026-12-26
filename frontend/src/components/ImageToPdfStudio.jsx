import { useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Camera,
  Check,
  Crop,
  FilePlus2,
  ImagePlus,
  Loader2,
  RotateCw,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { PDFDocument } from "pdf-lib";

function getBaseName(filename) {
  const raw = filename || "";
  const dot = raw.lastIndexOf(".");
  return dot > 0 ? raw.slice(0, dot) : raw;
}

async function rotateImageFile90(file) {
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.height;
  canvas.height = bitmap.width;
  const ctx = canvas.getContext("2d");
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate(Math.PI / 2);
  ctx.drawImage(bitmap, -bitmap.width / 2, -bitmap.height / 2);
  bitmap.close?.();
  const isPng = file.type === "image/png";
  const outType = isPng ? "image/png" : "image/jpeg";
  const blob = await new Promise((resolve) =>
    canvas.toBlob((b) => resolve(b), outType, 0.92)
  );
  return new File([blob], file.name, { type: outType });
}

async function cropImageFile(file, crop) {
  const bitmap = await createImageBitmap(file);
  const sx = Math.max(0, Math.round(crop.x * bitmap.width));
  const sy = Math.max(0, Math.round(crop.y * bitmap.height));
  const sw = Math.max(10, Math.round(crop.w * bitmap.width));
  const sh = Math.max(10, Math.round(crop.h * bitmap.height));

  const canvas = document.createElement("canvas");
  canvas.width = sw;
  canvas.height = sh;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, sw, sh);
  bitmap.close?.();

  const isPng = file.type === "image/png";
  const outType = isPng ? "image/png" : "image/jpeg";
  const blob = await new Promise((resolve) =>
    canvas.toBlob((b) => resolve(b), outType, 0.92)
  );
  return new File([blob], file.name, { type: outType });
}

async function fileToPdfEmbeddableBytes(file) {
  if (file.type === "image/jpeg" || file.type === "image/jpg") {
    return { kind: "jpg", bytes: new Uint8Array(await file.arrayBuffer()) };
  }
  if (file.type === "image/png") {
    return { kind: "png", bytes: new Uint8Array(await file.arrayBuffer()) };
  }
  // Convert WebP or other browser-supported image formats to JPEG via canvas for pdf-lib
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close?.();
  const blob = await new Promise((resolve) =>
    canvas.toBlob((b) => resolve(b), "image/jpeg", 0.92)
  );
  return { kind: "jpg", bytes: new Uint8Array(await blob.arrayBuffer()) };
}

export default function ImageToPdfStudio({ onUploadPdf, onError, disabled }) {
  const [pages, setPages] = useState([]);
  const [pdfName, setPdfName] = useState("");
  const [buildingPdf, setBuildingPdf] = useState(false);

  // Cropper state
  const [editingPageId, setEditingPageId] = useState(null);
  const [crop, setCrop] = useState({ x: 0.05, y: 0.05, w: 0.9, h: 0.9 });
  const [applyingCrop, setApplyingCrop] = useState(false);
  const cropStageRef = useRef(null);
  const dragStateRef = useRef(null);
  const pagesRef = useRef([]);

  useEffect(() => {
    pagesRef.current = pages;
  }, [pages]);

  useEffect(() => {
    return () => {
      pagesRef.current.forEach((p) => URL.revokeObjectURL(p.url));
    };
  }, []);

  const editingPage = pages.find((p) => p.id === editingPageId) || null;

  function handleAddImages(e) {
    const selected = Array.from(e.target.files || []).filter(Boolean);
    e.target.value = "";
    if (selected.length === 0) return;

    const added = selected.map((file, idx) => ({
      id: `${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 7)}`,
      file,
      url: URL.createObjectURL(file),
    }));

    setPages((prev) => {
      const next = [...prev, ...added];
      if (!pdfName.trim() && next.length > 0) {
        const firstBase = getBaseName(next[0].file.name);
        setPdfName(firstBase || "Scanned_Document");
      }
      return next;
    });
  }

  function handleRemovePage(id) {
    setPages((prev) => {
      const target = prev.find((p) => p.id === id);
      if (target) URL.revokeObjectURL(target.url);
      return prev.filter((p) => p.id !== id);
    });
    if (editingPageId === id) setEditingPageId(null);
  }

  function handleMovePage(index, direction) {
    setPages((prev) => {
      const target = index + direction;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(index, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  }

  function openCropper(page) {
    setEditingPageId(page.id);
    setCrop({ x: 0.05, y: 0.05, w: 0.9, h: 0.9 });
  }

  async function handleRotateEditingPage() {
    if (!editingPage || applyingCrop) return;
    try {
      setApplyingCrop(true);
      const rotated = await rotateImageFile90(editingPage.file);
      const nextUrl = URL.createObjectURL(rotated);
      setPages((prev) =>
        prev.map((p) => {
          if (p.id !== editingPage.id) return p;
          URL.revokeObjectURL(p.url);
          return { ...p, file: rotated, url: nextUrl };
        })
      );
      setCrop({ x: 0.05, y: 0.05, w: 0.9, h: 0.9 });
    } catch (err) {
      onError?.(err.message || "Could not rotate image.");
    } finally {
      setApplyingCrop(false);
    }
  }

  async function handleApplyCrop() {
    if (!editingPage || applyingCrop) return;
    try {
      setApplyingCrop(true);
      const cropped = await cropImageFile(editingPage.file, crop);
      const nextUrl = URL.createObjectURL(cropped);
      setPages((prev) =>
        prev.map((p) => {
          if (p.id !== editingPage.id) return p;
          URL.revokeObjectURL(p.url);
          return { ...p, file: cropped, url: nextUrl };
        })
      );
      setEditingPageId(null);
    } catch (err) {
      onError?.(err.message || "Could not crop image.");
    } finally {
      setApplyingCrop(false);
    }
  }

  function startDrag(mode, e) {
    e.preventDefault();
    e.stopPropagation();
    const el = cropStageRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    dragStateRef.current = {
      mode,
      startX: e.clientX,
      startY: e.clientY,
      rect,
      initial: { ...crop },
    };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  }

  function onDragMove(e) {
    const st = dragStateRef.current;
    if (!st) return;
    const dx = (e.clientX - st.startX) / Math.max(1, st.rect.width);
    const dy = (e.clientY - st.startY) / Math.max(1, st.rect.height);
    const { x, y, w, h } = st.initial;
    const minSize = 0.12;

    if (st.mode === "move") {
      setCrop({
        x: Math.min(1 - w, Math.max(0, x + dx)),
        y: Math.min(1 - h, Math.max(0, y + dy)),
        w,
        h,
      });
      return;
    }

    let nx = x;
    let ny = y;
    let nw = w;
    let nh = h;

    if (st.mode.includes("e")) {
      nw = Math.min(1 - x, Math.max(minSize, w + dx));
    }
    if (st.mode.includes("s")) {
      nh = Math.min(1 - y, Math.max(minSize, h + dy));
    }
    if (st.mode.includes("w")) {
      const clampedDx = Math.min(w - minSize, Math.max(-x, dx));
      nx = x + clampedDx;
      nw = w - clampedDx;
    }
    if (st.mode.includes("n")) {
      const clampedDy = Math.min(h - minSize, Math.max(-y, dy));
      ny = y + clampedDy;
      nh = h - clampedDy;
    }

    setCrop({ x: nx, y: ny, w: nw, h: nh });
  }

  function endDrag() {
    dragStateRef.current = null;
  }

  async function handleBuildAndUpload(e) {
    e.preventDefault();
    if (pages.length === 0 || buildingPdf || disabled) return;

    let cleanBase = pdfName.trim() || "Scanned_Document";
    if (cleanBase.toLowerCase().endsWith(".pdf")) {
      cleanBase = cleanBase.slice(0, -4).trim() || "Scanned_Document";
    }
    const finalPdfName = `${cleanBase}.pdf`;

    try {
      setBuildingPdf(true);
      const pdfDoc = await PDFDocument.create();

      for (const pageItem of pages) {
        const { kind, bytes } = await fileToPdfEmbeddableBytes(pageItem.file);
        const embedded =
          kind === "png" ? await pdfDoc.embedPng(bytes) : await pdfDoc.embedJpg(bytes);

        // Fit page cleanly to A4 width (595pt) while preserving exact photo aspect ratio
        const targetWidth = 595;
        const targetHeight = Math.max(
          100,
          Math.round((embedded.height / Math.max(1, embedded.width)) * targetWidth)
        );
        const page = pdfDoc.addPage([targetWidth, targetHeight]);
        page.drawImage(embedded, {
          x: 0,
          y: 0,
          width: targetWidth,
          height: targetHeight,
        });
      }

      const pdfBytes = await pdfDoc.save();
      const pdfFile = new File([pdfBytes], finalPdfName, {
        type: "application/pdf",
      });

      if (pdfFile.size > 25 * 1024 * 1024) {
        throw new Error("Generated PDF exceeds 25 MB. Try fewer pages or crop tighter.");
      }

      pages.forEach((p) => URL.revokeObjectURL(p.url));
      setPages([]);
      setPdfName("");
      onUploadPdf(pdfFile);
    } catch (err) {
      onError?.(err.message || "Failed to create PDF.");
    } finally {
      setBuildingPdf(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Camera + Gallery Picker Buttons */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="flex items-center justify-center gap-2.5 min-h-[54px] px-4 py-3 rounded-xl bg-[#4F46E5] text-white text-[15px] font-semibold cursor-pointer hover:bg-[#4338CA] active:scale-[0.98] transition">
          <Camera className="w-5 h-5 shrink-0" />
          <span>{pages.length > 0 ? "Add Page with Camera" : "Take Photo (Camera)"}</span>
          <input
            type="file"
            accept="image/*"
            capture="environment"
            disabled={disabled || buildingPdf}
            onChange={handleAddImages}
            className="hidden"
          />
        </label>

        <label className="flex items-center justify-center gap-2.5 min-h-[54px] px-4 py-3 rounded-xl border-2 border-[#4F46E5] bg-[#EEF2FF]/60 text-[#312E81] text-[15px] font-semibold cursor-pointer hover:bg-[#EEF2FF] active:scale-[0.98] transition">
          <ImagePlus className="w-5 h-5 shrink-0" />
          <span>{pages.length > 0 ? "Add from Gallery" : "Choose Photos (Gallery)"}</span>
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            multiple
            disabled={disabled || buildingPdf}
            onChange={handleAddImages}
            className="hidden"
          />
        </label>
      </div>

      {pages.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-6 text-center text-[14px] text-[#475569]">
          <FilePlus2 className="w-8 h-8 mx-auto mb-2 text-[#4F46E5]" />
          Capture photos with your camera or pick images from your gallery, crop &amp; arrange them, name the PDF, and upload straight to your vault.
        </div>
      ) : (
        <form onSubmit={handleBuildAndUpload} className="flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <span className="text-[15px] font-bold text-[#0F172A]">
              Pages ({pages.length})
            </span>
            <span className="text-[12px] text-[#475569]">
              Tap Crop to trim edges or rotate
            </span>
          </div>

          <div className="flex flex-col gap-2.5">
            {pages.map((page, index) => (
              <div
                key={page.id}
                className="flex items-center justify-between gap-2.5 p-2.5 rounded-xl border border-[#CBD5E1] bg-white"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src={page.url}
                    alt={`Page ${index + 1}`}
                    className="w-[48px] h-[56px] rounded-lg object-cover border border-[#E2E8F0] shrink-0 bg-[#F8FAFC]"
                  />
                  <div className="min-w-0">
                    <p className="text-[14px] font-bold text-[#0F172A]">
                      Page {index + 1}
                    </p>
                    <p className="text-[12px] text-[#475569] truncate max-w-[140px] sm:max-w-[260px]">
                      {page.file.name}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => openCropper(page)}
                    title="Crop & Rotate"
                    className="h-[36px] px-2.5 rounded-lg bg-[#EEF2FF] text-[#312E81] text-[13px] font-semibold hover:bg-[#E0E7FF] inline-flex items-center gap-1"
                  >
                    <Crop className="w-4 h-4" />
                    <span>Crop</span>
                  </button>
                  <button
                    type="button"
                    disabled={index === 0}
                    onClick={() => handleMovePage(index, -1)}
                    aria-label={`Move page ${index + 1} up`}
                    className="w-[34px] h-[36px] rounded-lg border border-[#E2E8F0] text-[#334155] hover:bg-[#F1F5F9] disabled:opacity-30 inline-flex items-center justify-center"
                  >
                    <ArrowUp className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    disabled={index === pages.length - 1}
                    onClick={() => handleMovePage(index, 1)}
                    aria-label={`Move page ${index + 1} down`}
                    className="w-[34px] h-[36px] rounded-lg border border-[#E2E8F0] text-[#334155] hover:bg-[#F1F5F9] disabled:opacity-30 inline-flex items-center justify-center"
                  >
                    <ArrowDown className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemovePage(page.id)}
                    aria-label={`Remove page ${index + 1}`}
                    className="w-[34px] h-[36px] rounded-lg border border-[#FECACA] text-[#B91C1C] hover:bg-[#FEE2E2] inline-flex items-center justify-center"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* PDF Naming (with locked .pdf extension) */}
          <div>
            <label className="block text-[14px] font-semibold text-[#0F172A] mb-1.5">
              PDF File Name
            </label>
            <div className="flex items-stretch rounded-xl border-2 border-[#CBD5E1] focus-within:border-[#4F46E5] overflow-hidden bg-white">
              <input
                type="text"
                required
                value={pdfName}
                onChange={(e) => setPdfName(e.target.value)}
                placeholder="e.g., Harish_Aadhaar"
                className="flex-1 min-w-0 h-[46px] px-3.5 text-[15px] focus:outline-none"
              />
              <span className="inline-flex items-center px-3.5 bg-[#F1F5F9] border-l border-[#E2E8F0] text-[14px] font-semibold text-[#475569] select-none shrink-0">
                .pdf
              </span>
            </div>
          </div>

          <button
            type="submit"
            disabled={disabled || buildingPdf || !pdfName.trim()}
            className="min-h-[50px] rounded-xl bg-[#4F46E5] px-5 py-3 text-[16px] font-semibold text-white hover:bg-[#4338CA] disabled:opacity-60 inline-flex items-center justify-center gap-2"
          >
            {buildingPdf ? (
              <Loader2 className="w-5 h-5 animate-spin" />
            ) : (
              <Upload className="w-5 h-5" />
            )}
            {buildingPdf
              ? "Creating PDF..."
              : `Create & Upload PDF (${pages.length} ${pages.length === 1 ? "page" : "pages"})`}
          </button>
        </form>
      )}

      {/* Interactive Crop & Rotate Modal */}
      {editingPage && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
          onClick={() => !applyingCrop && setEditingPageId(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-2xl bg-white border border-[#E2E8F0] p-4 shadow-2xl flex flex-col gap-3"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[17px] font-bold text-[#0F172A]">Crop &amp; Rotate</h3>
              <button
                type="button"
                disabled={applyingCrop}
                onClick={() => setEditingPageId(null)}
                className="w-9 h-9 rounded-lg hover:bg-[#F1F5F9] inline-flex items-center justify-center text-[#475569]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex justify-center bg-[#0F172A] rounded-xl p-2 overflow-hidden">
              <div
                ref={cropStageRef}
                onPointerMove={onDragMove}
                onPointerUp={endDrag}
                onPointerCancel={endDrag}
                className="relative inline-block select-none touch-none max-h-[56vh]"
              >
                <img
                  src={editingPage.url}
                  alt="Crop preview"
                  draggable={false}
                  className="max-h-[54vh] w-auto block pointer-events-none"
                />

                {/* Crop selection overlay */}
                <div
                  onPointerDown={(e) => startDrag("move", e)}
                  style={{
                    left: `${crop.x * 100}%`,
                    top: `${crop.y * 100}%`,
                    width: `${crop.w * 100}%`,
                    height: `${crop.h * 100}%`,
                    boxShadow: "0 0 0 9999px rgba(15, 23, 42, 0.55)",
                  }}
                  className="absolute border-2 border-white cursor-move"
                >
                  {/* 4 corner drag handles */}
                  <span
                    onPointerDown={(e) => startDrag("nw", e)}
                    className="absolute -top-2 -left-2 w-5 h-5 rounded-full bg-[#4F46E5] border-2 border-white cursor-nwse-resize"
                  />
                  <span
                    onPointerDown={(e) => startDrag("ne", e)}
                    className="absolute -top-2 -right-2 w-5 h-5 rounded-full bg-[#4F46E5] border-2 border-white cursor-nesw-resize"
                  />
                  <span
                    onPointerDown={(e) => startDrag("sw", e)}
                    className="absolute -bottom-2 -left-2 w-5 h-5 rounded-full bg-[#4F46E5] border-2 border-white cursor-nesw-resize"
                  />
                  <span
                    onPointerDown={(e) => startDrag("se", e)}
                    className="absolute -bottom-2 -right-2 w-5 h-5 rounded-full bg-[#4F46E5] border-2 border-white cursor-nwse-resize"
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={applyingCrop}
                  onClick={handleRotateEditingPage}
                  className="h-[40px] px-3.5 rounded-xl border border-[#CBD5E1] bg-white text-[14px] font-semibold text-[#0F172A] hover:bg-[#F1F5F9] inline-flex items-center gap-1.5"
                >
                  <RotateCw className="w-4 h-4" />
                  Rotate 90°
                </button>
                <button
                  type="button"
                  disabled={applyingCrop}
                  onClick={() => setCrop({ x: 0, y: 0, w: 1, h: 1 })}
                  className="h-[40px] px-3 rounded-xl border border-[#CBD5E1] bg-white text-[14px] font-semibold text-[#475569] hover:bg-[#F1F5F9]"
                >
                  Full
                </button>
              </div>

              <button
                type="button"
                disabled={applyingCrop}
                onClick={handleApplyCrop}
                className="h-[40px] px-4 rounded-xl bg-[#4F46E5] text-[14px] font-semibold text-white hover:bg-[#4338CA] disabled:opacity-60 inline-flex items-center gap-1.5"
              >
                {applyingCrop ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Check className="w-4 h-4" />
                )}
                Apply Crop
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
