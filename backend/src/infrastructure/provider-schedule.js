'use strict';

function scheduleProviderJob(run, { intervalMs, startupMs, notBefore = 0 }) {
  const holdMs = notBefore - Date.now();
  const repeat = () => setInterval(run, intervalMs).unref();

  if (holdMs > 0) {
    setTimeout(() => {
      run();
      repeat();
    }, Math.max(startupMs, holdMs)).unref();
    return;
  }

  repeat();
  setTimeout(run, startupMs).unref();
}

module.exports = { scheduleProviderJob };
