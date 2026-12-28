import { useState, type ComponentProps } from "react";
import { messages } from "./messages";

// A password field with a button to show or hide what was typed.
export function PasswordInput({ className, ...input }: ComponentProps<"input">) {
  const [shown, setShown] = useState(false);
  return (
    <div className="relative flex items-center">
      <input
        {...input}
        type={shown ? "text" : "password"}
        className={className + " pl-3.5 pr-12"}
      />
      <button
        type="button"
        aria-label={shown ? messages.hidePassword : messages.showPassword}
        className="absolute right-0.5 flex h-11 min-h-[44px] w-11 min-w-[44px] items-center justify-center p-0 rounded-lg text-on-surface-variant transition-[background-color,transform] duration-150 ease-out hover:bg-surface-container active:scale-95"
        onClick={() => setShown((s) => !s)}
      >
        <span className="material-symbols-outlined text-[22px]" aria-hidden="true">
          {shown ? "visibility_off" : "visibility"}
        </span>
      </button>
    </div>
  );
}
