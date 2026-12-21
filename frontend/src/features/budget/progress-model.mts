export function describe(actual: number, available: number, mode = "expense") {
  const used = Math.max(0, Number(actual) || 0);
  const limit = Math.max(0, Number(available) || 0);
  const ratio = limit ? used / limit : used ? 1 : 0;
  const percent = Math.round(ratio * 100);
  const state =
    mode === "income"
      ? "income"
      : !limit
        ? used
          ? "unplanned"
          : "empty"
        : ratio > 1
          ? "over"
          : ratio === 1
            ? "used"
            : ratio >= 0.85
              ? "near"
              : "room";
  const blend = Math.max(0, Math.min(100, (ratio - 0.75) * 400));
  const display =
    percent === 100 && ratio !== 1
      ? ratio > 1
        ? ">100%"
        : "<100%"
      : `${percent}%`;
  const label =
    mode === "income"
      ? `${percent}% received`
      : !limit
        ? used
          ? "Spending without an allowance"
          : "No spending yet"
        : `${display} used${ratio > 1 ? " · over allowance" : ratio === 1 ? " · fully used, on plan" : ""}`;
  return {
    percent,
    display,
    blend,
    fill: Math.min(100, percent),
    state,
    label,
  };
}
