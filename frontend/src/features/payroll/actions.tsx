import { Plus } from "lucide-react";
import { createRoot } from "react-dom/client";
import { Button } from "../../components/ui/button";

export function mountPayrollActions(
  host: HTMLElement,
  { manual, upload }: { manual: () => void; upload: () => void },
) {
  createRoot(host).render(
    <div className="tw:mb-5 tw:flex tw:flex-wrap tw:gap-2">
      <Button variant="outline" onClick={manual}>
        Add manually
      </Button>
      <Button onClick={upload}>
        <Plus aria-hidden />
        Upload pay stub
      </Button>
    </div>,
  );
}
