import type { ComponentType, Ref } from "react";
import { Button as AriaButton, type ButtonProps as AriaButtonProps } from "react-aria-components";
import "./components.css";

export interface IconButtonProps extends Omit<AriaButtonProps, "children"> {
  /** Lucide icon component, e.g. `FolderOpen`. */
  icon: ComponentType<{ "aria-hidden"?: boolean; size?: number }>;
  /** Required: IconButton has no visible text, so the label is its only name for assistive tech. */
  label: string;
  variant?: "primary" | "secondary";
  ref?: Ref<HTMLButtonElement>;
}

/** A toolbar action with an icon and a mandatory accessible label (docs/ux/DESIGN_SYSTEM.md). */
export function IconButton({
  icon: Icon,
  label,
  variant = "secondary",
  className,
  ref,
  ...props
}: IconButtonProps) {
  return (
    <AriaButton
      {...props}
      ref={ref}
      aria-label={label}
      className={`am-icon-button am-icon-button--${variant}${typeof className === "string" ? ` ${className}` : ""}`}
    >
      <Icon aria-hidden size={18} />
    </AriaButton>
  );
}
