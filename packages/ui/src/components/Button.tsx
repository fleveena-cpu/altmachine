import type { ComponentType, ReactNode, Ref } from "react";
import { Button as AriaButton, type ButtonProps as AriaButtonProps } from "react-aria-components";
import "./components.css";

export interface ButtonProps extends Omit<AriaButtonProps, "children"> {
  variant?: "primary" | "secondary";
  /** Optional leading icon (Lucide), shown next to the button's text (T-17). Decorative: the
   * visible text is still the button's accessible name, so this never needs its own label. */
  icon?: ComponentType<{ "aria-hidden"?: boolean; size?: number }>;
  children?: ReactNode;
  ref?: Ref<HTMLButtonElement>;
}

/** Base button (T-02). Built on React Aria for keyboard and screen-reader support. */
export function Button({
  variant = "secondary",
  icon: Icon,
  className,
  children,
  ref,
  ...props
}: ButtonProps) {
  return (
    <AriaButton
      {...props}
      ref={ref}
      className={`am-button am-button--${variant}${typeof className === "string" ? ` ${className}` : ""}`}
    >
      {Icon ? <Icon aria-hidden size={16} /> : null}
      {children}
    </AriaButton>
  );
}
