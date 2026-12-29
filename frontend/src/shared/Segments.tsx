import type { Ref } from "react";

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
  icon?: string;
}

// Two choices side by side in one control. Native radios underneath: labels, arrows and group name.
export function Segments<T extends string>({
  name,
  legend,
  hideLegend = false,
  required = false,
  options,
  value,
  onChange,
  firstRef,
}: {
  name: string;
  legend: string;
  hideLegend?: boolean;
  required?: boolean;
  options: SegmentOption<T>[];
  value: T | "";
  onChange: (value: T) => void;
  firstRef?: Ref<HTMLInputElement>;
}) {
  return (
    <fieldset role="radiogroup" aria-required={required || undefined}>
      <legend className={hideLegend ? "sr-only" : "sheet-legend"}>{legend}</legend>
      <div className="sheet-segments">
        {options.map((option, index) => (
          <label key={option.value}>
            <input
              ref={index === 0 ? firstRef : undefined}
              type="radio"
              name={name}
              value={option.value}
              checked={value === option.value}
              onChange={() => onChange(option.value)}
              className="sr-only"
            />
            {option.icon && (
              <span className="material-symbols-outlined text-[22px]" aria-hidden="true">
                {option.icon}
              </span>
            )}
            <span>{option.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
