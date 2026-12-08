import type { JSX as ReactJSX } from "react";

declare global {
  // dnd-kit 6 still refers to the global JSX namespace that React 19 moved.
  namespace JSX {
    type Element = ReactJSX.Element;
    type IntrinsicElements = ReactJSX.IntrinsicElements;
  }
}
