import { useEffect } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Trash2 } from "lucide-react";

export default function DeleteConfirmModal({ doc, onCancel, onConfirm }) {
  useEffect(() => {
    if (!doc) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [doc, onCancel]);

  return (
    <AnimatePresence>
      {doc && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onCancel}
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-dialog-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/45 backdrop-blur-[2px] p-4"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: 12 }}
            transition={{ type: "spring", stiffness: 420, damping: 28 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-2xl"
          >
            <div className="flex flex-col items-center px-6 pt-7 pb-6 text-center">
              <div className="w-14 h-14 rounded-full bg-[#FEE2E2] text-[#B91C1C] flex items-center justify-center mb-4">
                <Trash2 className="w-7 h-7" />
              </div>
              <h2
                id="delete-dialog-title"
                className="text-[20px] font-bold text-[#0F172A] leading-snug"
              >
                Are you sure you want to delete?
              </h2>
              <p className="mt-2 text-[15px] text-[#475569] break-words max-w-full">
                &ldquo;{doc.original_filename}&rdquo; will be removed from your vault. You will have{" "}
                <span className="font-semibold text-[#0F172A]">10 seconds</span> to undo.
              </p>
            </div>

            <div className="grid grid-cols-2 border-t border-[#E2E8F0]">
              <button
                type="button"
                onClick={onCancel}
                className="min-h-[54px] px-4 py-3 text-[16px] font-semibold text-[#0F172A] hover:bg-[#F8FAFC] border-r border-[#E2E8F0] transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => onConfirm(doc)}
                className="min-h-[54px] px-4 py-3 text-[16px] font-bold text-[#B91C1C] hover:bg-[#FEE2E2]/60 transition-colors"
              >
                Yes, Delete
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
