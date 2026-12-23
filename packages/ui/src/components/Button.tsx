import type { Ref } from "react";
import { Button as AriaButton, type ButtonProps as AriaButtonProps } from "react-aria-components";
import "./components.css";

export interface ButtonProps extends AriaButtonProps {
  variant?: "primary" | "secondary";
  ref?: Ref<HTMLButtonElement>;
}

/** Base button (T-02). Built on React Aria for keyboard and screen-reader support. */
export function Button({ variant = "secondary", className, ref, ...props }: ButtonProps) {
  return (
    <AriaButton
      {...props}
      ref={ref}
      className={`am-button am-button--${variant}${typeof className === "string" ? ` ${className}` : ""}`}
    />
  );
}
