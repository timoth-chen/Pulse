import { Settings } from "lucide-react";
import { createRoot } from "react-dom/client";
import { Button } from "../../components/ui/button";

export function mountInvestmentActions(
  element: HTMLElement,
  actions: {
    add: (trigger: HTMLElement) => void;
    upload: () => void;
    settings: () => void;
  },
) {
  const root = createRoot(element);
  root.render(
    <>
      <Button
        id="invAddPosition"
        onClick={(event) => actions.add(event.currentTarget)}
      >
        Add holding
      </Button>
      <Button id="invUpload" variant="outline" onClick={actions.upload}>
        Import investments
      </Button>
      <Button
        id="invSettings"
        variant="outline"
        size="icon"
        aria-label="Investment settings"
        title="Investment settings"
        onClick={actions.settings}
      >
        <Settings aria-hidden />
      </Button>
    </>,
  );
}
