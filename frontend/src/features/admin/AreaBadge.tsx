import { panelMessages } from "./messages";

// Always next to the app name, so the panel is never mistaken for the staff app.
export function AreaBadge() {
  return (
    <span className="whitespace-nowrap rounded-full bg-on-surface px-2.5 py-0.5 font-label-md text-label-md text-surface-container-lowest">
      {panelMessages.area}
    </span>
  );
}
