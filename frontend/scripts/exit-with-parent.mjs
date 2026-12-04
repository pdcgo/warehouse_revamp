// Preloaded (`node --import`) into the extension's watch build that `npm run dev` starts (vite.config.ts →
// extensionDevWatch): the watcher exits when the dev server that started it is gone. Ctrl-C and `san dev run`'s
// process-tree stop end both anyway, but a dev server killed on its own (Task Manager, a crashed terminal) would leave a
// `vite build --watch` orphan rebuilding frontend/dist-extension/ forever — Windows does not end a child with its parent.
const parent = Number(process.env.SWX_PARENT_PID || process.ppid);

const timer = setInterval(() => {
  try {
    process.kill(parent, 0); // signal 0: only asks whether the process still exists
  } catch {
    process.exit(0);
  }
}, 2000);

// Never the reason this process stays alive: the watch build is.
timer.unref();
