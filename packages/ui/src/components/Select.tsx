import { ChevronDown } from "lucide-react";
import {
  Button,
  Label,
  ListBox,
  ListBoxItem,
  Popover,
  Select as AriaSelect,
  SelectValue,
  Text,
  type SelectProps as AriaSelectProps,
} from "react-aria-components";
import "./components.css";

export interface SelectOption {
  id: string;
  label: string;
}

export interface SelectProps<T extends SelectOption = SelectOption> extends Omit<
  AriaSelectProps<T>,
  "children"
> {
  label: string;
  options: T[];
  errorMessage?: string;
  description?: string;
}

/** Machine/profile/port picker. Always labelled; error is shown as text, never colour alone. */
export function Select<T extends SelectOption>({
  label,
  options,
  errorMessage,
  description,
  ...props
}: SelectProps<T>) {
  return (
    <AriaSelect {...props} isInvalid={Boolean(errorMessage)} className="am-field">
      <Label className="am-field__label">{label}</Label>
      <Button className="am-select__trigger">
        <SelectValue />
        <ChevronDown aria-hidden size={16} />
      </Button>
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
      <Popover className="am-select__popover">
        <ListBox className="am-select__listbox" items={options}>
          {(option) => (
            <ListBoxItem id={option.id} className="am-select__item">
              {option.label}
            </ListBoxItem>
          )}
        </ListBox>
      </Popover>
    </AriaSelect>
  );
}
