import { motion } from "framer-motion";
import logoIcon from "../assets/logo-icon.svg";

export function AppSplashLoader({ message = "Opening Swami Nilaya..." }) {
  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col items-center justify-center p-6 text-center">
      <motion.div
        initial={{ opacity: 0, scale: 0.92 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.25 }}
        className="flex flex-col items-center gap-5"
      >
        <motion.div
          animate={{ scale: [1, 1.05, 1] }}
          transition={{ duration: 1.8, repeat: Infinity, ease: "easeInOut" }}
          className="w-20 h-20 rounded-2xl bg-white border-2 border-[#E2E8F0] shadow-md flex items-center justify-center p-3"
        >
          <img src={logoIcon} alt="Swami Nilaya" className="w-full h-full" />
        </motion.div>
        <div>
          <h1 className="text-[22px] font-bold text-[#0F172A]">Swami Nilaya</h1>
          <p className="mt-1 text-[15px] text-[#475569]">{message}</p>
        </div>
        <div className="w-40 h-1.5 rounded-full bg-[#E2E8F0] overflow-hidden">
          <motion.div
            className="h-full w-1/2 rounded-full bg-[#4F46E5]"
            animate={{ x: ["-100%", "200%"] }}
            transition={{ duration: 1.2, repeat: Infinity, ease: "easeInOut" }}
          />
        </div>
      </motion.div>
    </div>
  );
}

export function VaultSkeleton() {
  return (
    <div className="flex flex-col gap-6 animate-pulse" aria-busy="true" aria-label="Loading documents">
      {/* Header skeleton */}
      <div className="flex items-center justify-between gap-4">
        <div className="space-y-2 flex-1">
          <div className="h-8 w-44 rounded-xl bg-[#E2E8F0]" />
          <div className="h-5 w-64 max-w-full rounded-lg bg-[#E2E8F0]" />
        </div>
        <div className="hidden sm:block h-14 w-44 rounded-xl bg-[#E2E8F0]" />
      </div>

      {/* Switcher skeleton */}
      <div className="h-16 w-full rounded-2xl bg-white border border-[#E2E8F0] p-2 flex gap-2">
        <div className="h-full flex-1 sm:w-44 sm:flex-none rounded-xl bg-[#E2E8F0]" />
        <div className="h-full flex-1 sm:w-44 sm:flex-none rounded-xl bg-[#F1F5F9]" />
      </div>

      {/* Document card skeletons */}
      <div className="grid gap-3">
        {[1, 2, 3].map((item) => (
          <div
            key={item}
            className="bg-white rounded-2xl border-2 border-[#E2E8F0] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
          >
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-xl bg-[#E2E8F0] shrink-0" />
              <div className="space-y-2 flex-1">
                <div className="h-5 w-48 max-w-full rounded-lg bg-[#E2E8F0]" />
                <div className="h-4 w-32 rounded-lg bg-[#F1F5F9]" />
              </div>
            </div>
            <div className="grid grid-cols-2 sm:flex gap-2.5">
              <div className="h-12 sm:w-24 rounded-xl bg-[#E2E8F0]" />
              <div className="h-12 sm:w-32 rounded-xl bg-[#F1F5F9]" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
