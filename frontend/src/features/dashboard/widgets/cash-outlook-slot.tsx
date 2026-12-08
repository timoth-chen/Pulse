import { useEffect, useRef } from "react";
export function ForecastSlot({ surface }: { surface: HTMLElement }) {
  const slot = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const target = slot.current;
    const home = surface.parentElement;
    target?.append(surface);
    return () => {
      home?.append(surface);
    };
  }, [surface]);
  return <div ref={slot} className="pulse-forecast-slot" />;
}
