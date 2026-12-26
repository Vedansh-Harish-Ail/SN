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
  SwitchCamera,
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

  // Live in-app camera state
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraStatus, setCameraStatus] = useState("starting"); // starting | ready | error
  const [facingMode, setFacingMode] = useState("environment");
  const [capturing, setCapturing] = useState(false);
  const [cameraFlash, setCameraFlash] = useState(false);
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const nativeCameraInputRef = useRef(null);

  useEffect(() => {
    pagesRef.current = pages;
  }, [pages]);

  function stopCameraStream() {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  }

  useEffect(() => {
    return () => {
      stopCameraStream();
      pagesRef.current.forEach((p) => URL.revokeObjectURL(p.url));
    };
  }, []);

  useEffect(() => {
    if (!cameraOpen) {
      stopCameraStream();
      setCameraStatus("starting");
      return;
    }
    let cancelled = false;
    setCameraStatus("starting");
    async function startStream() {
      stopCameraStream();
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraOpen(false);
        nativeCameraInputRef.current?.click();
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: facingMode },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
          if (videoRef.current.videoWidth > 0) {
            setCameraStatus("ready");
          }
        }
      } catch {
        if (!cancelled) {
          setCameraStatus("error");
        }
      }
    }
    startStream();
    return () => {
      cancelled = true;
      stopCameraStream();
    };
  }, [cameraOpen, facingMode]);

  async function handleCameraShutter() {
    const video = videoRef.current;
    if (!video || capturing) return;
    const width = video.videoWidth;
    const height = video.videoHeight;
    if (!width || !height) {
      onError?.("Camera is still starting up. Wait a moment and tap again.");
      return;
    }
    try {
      setCapturing(true);
      setCameraFlash(true);
      setTimeout(() => setCameraFlash(false), 180);

      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(video, 0, 0, width, height);

      let blob = await new Promise((resolve) =>
        canvas.toBlob((b) => resolve(b), "image/jpeg", 0.92)
      );
      if (!blob) {
        const dataUrl = canvas.toDataURL("image/jpeg", 0.92);
        blob = await (await fetch(dataUrl)).blob();
      }
      if (!blob) throw new Error("Could not capture photo.");

      const timestamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
      const file = new File([blob], `Scan_${timestamp}.jpg`, { type: "image/jpeg" });
      const url = URL.createObjectURL(file);

      setPages((prev) => {
        const next = [
          ...prev,
          {
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            file,
            url,
          },
        ];
        if (!pdfName.trim()) {
          setPdfName(`Scan_${timestamp}`);
        }
        return next;
      });
    } catch (err) {
      onError?.(err.message || "Failed to capture photo.");
    } finally {
      setCapturing(false);
    }
  }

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
        <button
          type="button"
          disabled={disabled || buildingPdf}
          onClick={() => setCameraOpen(true)}
          className="flex items-center justify-center gap-2.5 min-h-[54px] px-4 py-3 rounded-xl bg-[#4F46E5] text-white text-[15px] font-semibold cursor-pointer hover:bg-[#4338CA] active:scale-[0.98] transition disabled:opacity-60"
        >
          <Camera className="w-5 h-5 shrink-0" />
          <span>{pages.length > 0 ? "Add Page with Camera" : "Take Photo (Camera)"}</span>
        </button>

        {/* Hidden native camera fallback if getUserMedia is unavailable/denied */}
        <input
          ref={nativeCameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          disabled={disabled || buildingPdf}
          onChange={handleAddImages}
          className="hidden"
        />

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

      {/* Live In-App Camera Modal */}
      {cameraOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950 flex flex-col justify-between p-4">
          <div className="flex items-center justify-between gap-2 text-white">
            <span className="text-[16px] font-bold">
              Scan Document {pages.length > 0 ? `(${pages.length} captured)` : ""}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  setFacingMode((m) => (m === "environment" ? "user" : "environment"))
                }
                aria-label="Switch camera"
                className="h-[40px] px-3 rounded-xl bg-white/15 hover:bg-white/25 text-white text-[13px] font-semibold inline-flex items-center gap-1.5"
              >
                <SwitchCamera className="w-4 h-4" />
                Flip
              </button>
              <button
                type="button"
                onClick={() => setCameraOpen(false)}
                className="h-[40px] px-3.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-[14px] font-semibold inline-flex items-center gap-1"
              >
                {pages.length > 0 ? (
                  <>
                    <Check className="w-4 h-4" />
                    Done
                  </>
                ) : (
                  <>
                    <X className="w-4 h-4" />
                    Close
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="relative flex-1 my-3 rounded-2xl overflow-hidden bg-black flex items-center justify-center">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              onLoadedMetadata={() => setCameraStatus("ready")}
              onPlaying={() => setCameraStatus("ready")}
              className="w-full h-full object-contain"
            />
            {cameraStatus !== "ready" && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-5 text-center text-white bg-slate-950/85">
                {cameraStatus === "starting" ? (
                  <>
                    <Loader2 className="w-8 h-8 animate-spin text-[#818CF8]" />
                    <p className="text-[15px] font-semibold">Starting camera...</p>
                    <p className="text-[12px] text-slate-300 max-w-xs">
                      If Android blocks the permission popup due to a floating bubble/overlay, close the bubble or tap below:
                    </p>
                  </>
                ) : (
                  <>
                    <p className="text-[15px] font-semibold text-amber-300">
                      In-app camera permission blocked or unavailable
                    </p>
                    <p className="text-[12px] text-slate-300 max-w-xs">
                      Close any floating bubbles/overlays and allow Camera, or use your phone&apos;s camera app below:
                    </p>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setCameraOpen(false);
                    nativeCameraInputRef.current?.click();
                  }}
                  className="mt-1 h-[42px] px-4 rounded-xl bg-[#4F46E5] text-white text-[14px] font-semibold hover:bg-[#4338CA] inline-flex items-center gap-2"
                >
                  <Camera className="w-4 h-4" />
                  Use Phone Camera App
                </button>
              </div>
            )}
            {cameraStatus === "ready" && pages.length > 0 && (
              <div className="absolute bottom-3 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-emerald-600/90 text-white text-[12px] font-semibold shadow">
                {pages.length} {pages.length === 1 ? "page" : "pages"} captured
              </div>
            )}
            {cameraFlash && (
              <div className="absolute inset-0 bg-white/80 pointer-events-none" />
            )}
          </div>

          <div className="flex items-center justify-center gap-5 pb-2">
            <button
              type="button"
              onClick={() => {
                setCameraOpen(false);
                nativeCameraInputRef.current?.click();
              }}
              className="h-[42px] px-3.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-[13px] font-semibold inline-flex items-center gap-1.5"
            >
              <Camera className="w-4 h-4" />
              Phone Cam
            </button>
            <button
              type="button"
              disabled={capturing || cameraStatus !== "ready"}
              onClick={handleCameraShutter}
              aria-label="Capture photo"
              className="w-[72px] h-[72px] rounded-full bg-white border-4 border-[#4F46E5] shadow-lg active:scale-90 transition flex items-center justify-center disabled:opacity-40"
            >
              <span className="w-[54px] h-[54px] rounded-full bg-[#4F46E5]" />
            </button>
          </div>
        </div>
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
