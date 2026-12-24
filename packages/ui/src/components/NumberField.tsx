import {
  Input,
  Label,
  Text,
  NumberField as AriaNumberField,
  type NumberFieldProps as AriaNumberFieldProps,
} from "react-aria-components";
import "./components.css";

export interface NumberFieldProps extends Omit<AriaNumberFieldProps, "children"> {
  label: string;
  /** Unit shown next to the value, e.g. "mm", "mm/min", "%" or "RPM" (DESIGN_SYSTEM.md). */
  unit?: "mm" | "mm/min" | "%" | "RPM";
  errorMessage?: string;
  description?: string;
}

/** Numeric field with an mm, mm/min, % or RPM unit suffix. All lengths/feeds are millimetres internally. */
export function NumberField({
  label,
  unit,
  errorMessage,
  description,
  ...props
}: NumberFieldProps) {
  return (
    <AriaNumberField {...props} isInvalid={Boolean(errorMessage)} className="am-field">
      <Label className="am-field__label">
        {label}
        {unit ? <span className="am-field__unit"> ({unit})</span> : null}
      </Label>
      <div className="am-number-field__row">
        <Input className="am-field__input" />
        {unit ? (
          <span aria-hidden="true" className="am-number-field__suffix">
            {unit}
          </span>
        ) : null}
      </div>
      {description ? (
        <Text slot="description" className="am-field__hint">
          {description}
        </Text>
      ) : null}
      {errorMessage ? (
        <Text slot="errorMessage" className="am-field__error">
          {errorMessage}
        </Text>
      ) : null}
    </AriaNumberField>
  );
}
