import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";

const ToastContext = createContext(null);

const VARIANT_STYLES = {
  success: {
    container: "bg-white border-[#86EFAC] text-[#14532D]",
    iconWrap: "bg-[#DCFCE7] text-[#15803D]",
    bar: "bg-[#16A34A]",
    Icon: CheckCircle2,
  },
  error: {
    container: "bg-white border-[#FCA5A5] text-[#7F1D1D]",
    iconWrap: "bg-[#FEE2E2] text-[#B91C1C]",
    bar: "bg-[#DC2626]",
    Icon: AlertCircle,
  },
  warning: {
    container: "bg-white border-[#FCD34D] text-[#78350F]",
    iconWrap: "bg-[#FEF3C7] text-[#B45309]",
    bar: "bg-[#D97706]",
    Icon: AlertTriangle,
  },
  info: {
    container: "bg-white border-[#C7D2FE] text-[#312E81]",
    iconWrap: "bg-[#EEF2FF] text-[#4F46E5]",
    bar: "bg-[#4F46E5]",
    Icon: Info,
  },
};

function ToastItem({ toast, onRemove }) {
  const duration = toast.duration ?? 4000;
  const style = VARIANT_STYLES[toast.type] || VARIANT_STYLES.info;
  const { Icon } = style;

  useEffect(() => {
    if (duration <= 0) return;
    const timer = setTimeout(onRemove, duration);
    return () => clearTimeout(timer);
  }, [duration, onRemove]);

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: -16, scale: 0.95 }}
      animate={
        toast.type === "error"
          ? { opacity: 1, y: 0, scale: 1, x: [0, -6, 6, -3, 3, 0] }
          : { opacity: 1, y: 0, scale: 1 }
      }
      exit={{ opacity: 0, x: 40, scale: 0.95 }}
      transition={{ type: "spring", stiffness: 420, damping: 28 }}
      role="status"
      aria-live="polite"
      className={`pointer-events-auto relative w-[340px] sm:w-[380px] overflow-hidden rounded-2xl border-2 p-4 shadow-lg ${style.container}`}
    >
      <div className="flex items-start gap-3">
        <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${style.iconWrap}`}>
          <Icon className="w-5 h-5" />
        </div>
        <div className="flex-1 min-w-0">
          {toast.title && (
            <p className="text-[15px] font-bold leading-snug">{toast.title}</p>
          )}
          <p className="text-[14px] font-medium leading-snug opacity-90">{toast.message}</p>
        </div>
        {toast.action && (
          <button
            type="button"
            onClick={() => {
              toast.action.onClick();
              onRemove();
            }}
            className="px-3 py-1.5 rounded-lg bg-[#0F172A] text-white text-[13px] font-bold hover:bg-slate-800 shrink-0"
          >
            {toast.action.label}
          </button>
        )}
        <button
          type="button"
          onClick={onRemove}
          aria-label="Dismiss notification"
          className="p-1 rounded-lg hover:bg-slate-100 text-slate-500 shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {duration > 0 && (
        <motion.div
          initial={{ scaleX: 1 }}
          animate={{ scaleX: 0 }}
          transition={{ duration: duration / 1000, ease: "linear" }}
          style={{ transformOrigin: "left" }}
          className={`absolute bottom-0 left-0 right-0 h-1 ${style.bar}`}
        />
      )}
    </motion.div>
  );
}

export function AnimatedToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);

  const addToast = useCallback((toast) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev, { ...toast, id }].slice(-4));
    return id;
  }, []);

  const removeToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  return (
    <ToastContext.Provider value={{ addToast, removeToast }}>
      {children}
      <div className="pointer-events-none fixed top-4 right-4 z-50 flex flex-col gap-2.5">
        <AnimatePresence mode="popLayout">
          {toasts.map((toast) => (
            <ToastItem
              key={toast.id}
              toast={toast}
              onRemove={() => removeToast(toast.id)}
            />
          ))}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error("useToast must be used within AnimatedToastProvider");
  }
  return ctx;
}
