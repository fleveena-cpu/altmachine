import type { ReactNode } from "react";
import { X } from "lucide-react";
import { Button } from "react-aria-components";
import "./components.css";
import { StatusBadge, type StatusTone } from "./StatusBadge";

export interface ToastProps {
  tone: StatusTone;
  message: string;
  onDismiss?: () => void;
}

/**
 * Non-blocking result (saved, sent). Lives in an `aria-live="polite"` region so screen
 * readers announce it without stealing focus; the tone is always paired with the
 * StatusBadge symbol, never colour alone.
 */
export function Toast({ tone, message, onDismiss }: ToastProps) {
  return (
    <div className="am-toast" role="status">
      <StatusBadge tone={tone} label={message} />
      {onDismiss ? (
        <Button aria-label="Dismiss" onPress={onDismiss} className="am-toast__dismiss">
          <X aria-hidden size={16} />
        </Button>
      ) : null}
    </div>
  );
}

/** Container that announces its toast children politely without a layout jump. */
export function ToastRegion({ children }: { children: ReactNode }) {
  return (
    <div className="am-toast-region" aria-live="polite" aria-atomic="true">
      {children}
    </div>
  );
}
