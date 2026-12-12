import {
  Input,
  Label,
  Text,
  TextField as AriaTextField,
  type TextFieldProps as AriaTextFieldProps,
} from "react-aria-components";
import "./components.css";

export interface TextFieldProps extends Omit<AriaTextFieldProps, "children"> {
  label: string;
  placeholder?: string;
  errorMessage?: string;
  description?: string;
}

/** Labelled single-line text input (profile name, port path). */
export function TextField({
  label,
  placeholder,
  errorMessage,
  description,
  ...props
}: TextFieldProps) {
  return (
    <AriaTextField {...props} isInvalid={Boolean(errorMessage)} className="am-field">
      <Label className="am-field__label">{label}</Label>
      <Input placeholder={placeholder} className="am-field__input" />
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
    </AriaTextField>
  );
}
