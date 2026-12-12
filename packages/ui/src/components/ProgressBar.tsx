import {
  Label,
  ProgressBar as AriaProgressBar,
  type ProgressBarProps as AriaProgressBarProps,
} from "react-aria-components";
import "./components.css";

export interface ProgressBarProps extends AriaProgressBarProps {
  label: string;
}

/** Import, generation and streaming progress. Percentage is also rendered as text, not colour alone. */
export function ProgressBar({ label, value, isIndeterminate, ...props }: ProgressBarProps) {
  return (
    <AriaProgressBar
      {...props}
      value={value}
      isIndeterminate={isIndeterminate}
      className="am-progress"
    >
      {({ percentage, valueText }) => (
        <>
          <Label className="am-field__label">{label}</Label>
          <div className="am-progress__track">
            <div
              className="am-progress__fill"
              style={{ width: isIndeterminate ? "40%" : `${percentage ?? 0}%` }}
            />
          </div>
          <span className="am-progress__value">{isIndeterminate ? "Working…" : valueText}</span>
        </>
      )}
    </AriaProgressBar>
  );
}
