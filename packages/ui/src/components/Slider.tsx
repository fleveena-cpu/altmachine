import {
  Label,
  Slider as AriaSlider,
  SliderOutput,
  SliderThumb,
  SliderTrack,
  type SliderProps as AriaSliderProps,
} from "react-aria-components";
import "./components.css";

export interface SliderProps extends AriaSliderProps {
  label: string;
}

/** A single-thumb draggable range control (e.g. toolpath playback position). Percentage is also
 * rendered as text, not position alone. */
export function Slider({ label, ...props }: SliderProps) {
  return (
    <AriaSlider {...props} className="am-slider">
      <div className="am-slider__header">
        <Label className="am-field__label">{label}</Label>
        <SliderOutput className="am-slider__output" />
      </div>
      <SliderTrack className="am-slider__track">
        {({ state }) => (
          <>
            <div
              className="am-slider__fill"
              style={{ width: `${state.getThumbPercent(0) * 100}%` }}
            />
            <SliderThumb className="am-slider__thumb" />
          </>
        )}
      </SliderTrack>
    </AriaSlider>
  );
}
