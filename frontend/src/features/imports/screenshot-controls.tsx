import { createRoot } from "react-dom/client";
import { Button } from "../../components/ui/button";
import { Checkbox } from "../../components/ui/checkbox";

export function mountScreenshotControls(
  host: HTMLElement,
  extract: () => Promise<void>,
  consent: (checked: boolean) => void,
) {
  const root = createRoot(host);
  return ({
    checked,
    busy,
    available,
  }: {
    checked: boolean;
    busy: boolean;
    available: boolean;
  }) => {
    root.render(
      <div className="tw:my-4 tw:grid tw:justify-items-start tw:gap-4">
        <label
          className="tw:flex tw:items-start tw:gap-3"
          id="screenshotConsentLabel"
          htmlFor="screenshotConsent"
        >
          <Checkbox
            id="screenshotConsent"
            aria-labelledby="screenshotConsentLabel"
            checked={checked}
            disabled={busy}
            onCheckedChange={consent}
          />
          <span>Send this transaction screenshot to OpenAI for extraction</span>
        </label>
        <Button
          id="extractScreenshot"
          disabled={busy || !available}
          onClick={() => void extract()}
        >
          Extract to preview
        </Button>
      </div>,
    );
  };
}
