import { Button as AriaButton, type ButtonProps as AriaButtonProps } from "react-aria-components";
import "./components.css";

export interface ButtonProps extends AriaButtonProps {
  variant?: "primary" | "secondary";
}

/** Base button (T-02). Built on React Aria for keyboard and screen-reader support. */
export function Button({ variant = "secondary", className, ...props }: ButtonProps) {
  return (
    <AriaButton
      {...props}
      className={`am-button am-button--${variant}${typeof className === "string" ? ` ${className}` : ""}`}
    />
  );
}
