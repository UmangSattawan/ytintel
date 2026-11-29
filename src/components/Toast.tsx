import React, { useEffect } from "react";
import { CheckCircle2, AlertCircle, Info, X } from "lucide-react";

export interface ToastMessage {
  id: string;
  type: "success" | "error" | "info";
  title: string;
  description?: string;
  duration?: number;
}

interface ToastProps {
  toasts: ToastMessage[];
  onDismiss?: (id: string) => void;
  onClose?: (id: string) => void;
}

export const ToastContainer: React.FC<ToastProps> = ({ toasts, onDismiss, onClose }) => {
  if (toasts.length === 0) return null;
  const dismissHandler = onDismiss || onClose || (() => {});

  return (
    <div
      className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)] pointer-events-none"
      role="region"
      aria-label="Notifications"
    >
      {toasts.map((toast) => (
        <ToastItem key={toast.id} toast={toast} onDismiss={dismissHandler} />
      ))}
    </div>
  );
};

const ToastItem: React.FC<{ toast: ToastMessage; onDismiss?: (id: string) => void }> = ({
  toast,
  onDismiss,
}) => {
  useEffect(() => {
    const timer = setTimeout(() => {
      if (typeof onDismiss === "function") {
        onDismiss(toast.id);
      }
    }, toast.duration || 3200);
    return () => clearTimeout(timer);
  }, [toast, onDismiss]);

  const icons = {
    success: <CheckCircle2 className="w-4 h-4 text-[#16A34A] dark:text-[#4ADE80] shrink-0" />,
    error: <AlertCircle className="w-4 h-4 text-[#D92D20] dark:text-[#F87171] shrink-0" />,
    info: <Info className="w-4 h-4 text-[#62605B] dark:text-[#9A9891] shrink-0" />,
  };

  return (
    <div
      className="pointer-events-auto flex items-start justify-between gap-3 px-4 py-3 rounded-xl border border-[#E6E4DD] dark:border-[#232328] bg-white dark:bg-[#16161A] text-[#141413] dark:text-[#F4F3EF] shadow-lg transition-all animate-fadeIn"
      role="alert"
    >
      <div className="flex items-start gap-2.5 min-w-0">
        <div className="mt-0.5">{icons[toast.type]}</div>
        <div className="min-w-0">
          <p className="text-xs font-semibold leading-tight">{toast.title}</p>
          {toast.description && (
            <p className="text-[11px] text-[#62605B] dark:text-[#9A9891] mt-0.5 leading-snug truncate">
              {toast.description}
            </p>
          )}
        </div>
      </div>
      <button
        type="button"
        onClick={() => onDismiss?.(toast.id)}
        className="text-[#62605B] hover:text-[#141413] dark:text-[#9A9891] dark:hover:text-[#F4F3EF] transition-colors p-1 cursor-pointer"
        aria-label="Dismiss notification"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};
