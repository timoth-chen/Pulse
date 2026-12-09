"use strict";

function cashBufferStatus({ minimum, buffer = 0, complete }) {
  const differenceCents = Math.round(minimum * 100) - Math.round(buffer * 100);
  let status;
  if (Math.round(minimum * 100) < 0) status = "negative";
  else if (!complete) status = "incomplete";
  else if (differenceCents < 0) status = "below";
  else if (differenceCents > 0) status = "above";
  else status = "at";
  return { status, difference: differenceCents / 100 };
}

module.exports = { cashBufferStatus };
