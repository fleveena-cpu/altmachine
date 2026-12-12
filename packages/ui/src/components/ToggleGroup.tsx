import {
  ToggleButton,
  ToggleButtonGroup,
  type ToggleButtonGroupProps,
} from "react-aria-components";
import "./components.css";

export interface ToggleGroupOption {
  id: string;
  label: string;
}

export interface ToggleGroupProps extends Omit<ToggleButtonGroupProps, "children"> {
  "aria-label": string;
  options: ToggleGroupOption[];
}

/** Single-select toggle (View/Edit, dimension units). Keyboard: arrow keys move focus, Space/Enter select. */
export function ToggleGroup({ options, selectionMode = "single", ...props }: ToggleGroupProps) {
  return (
    <ToggleButtonGroup {...props} selectionMode={selectionMode} className="am-toggle-group">
      {options.map((option) => (
        <ToggleButton key={option.id} id={option.id} className="am-toggle-group__button">
          {option.label}
        </ToggleButton>
      ))}
    </ToggleButtonGroup>
  );
}
