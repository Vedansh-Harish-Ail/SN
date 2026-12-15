import { motion } from "framer-motion";

export default function UploadSuccessCheck({ filename }) {
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.92 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.95 }}
      transition={{ type: "spring", stiffness: 360, damping: 24 }}
      role="status"
      aria-live="polite"
      className="w-full overflow-hidden flex flex-col items-center justify-center gap-4 rounded-2xl border-2 border-[#86EFAC] bg-[#DCFCE7]/60 p-6 sm:p-10 text-center"
    >
      <div className="w-16 h-16 rounded-full bg-[#16A34A] flex items-center justify-center shadow-md shrink-0">
        <svg className="w-9 h-9 text-white" viewBox="0 0 24 24" fill="none">
          <motion.path
            d="M5 13l4 4L19 7"
            stroke="currentColor"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 0.4, ease: "easeOut", delay: 0.1 }}
          />
        </svg>
      </div>
      <div className="w-full min-w-0">
        <p className="text-[20px] font-bold text-[#14532D]">Upload Complete!</p>
        <p className="mt-1 text-[15px] text-[#15803D] [overflow-wrap:anywhere]">
          &ldquo;{filename}&rdquo; is safely encrypted in your vault.
        </p>
      </div>
    </motion.div>
  );
}
