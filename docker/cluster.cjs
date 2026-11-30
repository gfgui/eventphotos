// Starts the app's standalone server in APP_PROCESSES processes that share port 3000.
// A Node.js process runs JavaScript on one core: in the load test, with 150 guests browsing,
// the single process stayed at about one core while the notebook had 11 free, and the gallery
// slowed down. Each process is a whole copy of the app, photo worker included, and the
// operating system spreads the connections among them. The app keeps no state between
// requests (no Next.js cache), so any process can answer any request.
const cluster = require("node:cluster");
const os = require("node:os");

// "auto" takes half the cores, leaving the rest to Postgres, Garage and the image library,
// up to 4: each process takes about 750 MB under load, and in the load test 4 already
// answered 150 guests with room to spare.
function processCount(value = "auto") {
  if (value === "auto") {
    return Math.min(4, Math.max(1, Math.floor(os.availableParallelism() / 2)));
  }
  return Math.max(1, Number.parseInt(value, 10) || 1);
}

const processes = processCount(process.env.APP_PROCESSES);

if (processes === 1 || !cluster.isPrimary) {
  require("./server.js");
} else {
  console.log(`Starting ${processes} app processes`);
  const alive = new Set();
  let stopping = false;
  const start = () => alive.add(cluster.fork());

  for (let i = 0; i < processes; i++) start();

  cluster.on("exit", (worker, code, signal) => {
    alive.delete(worker);
    if (stopping) {
      if (alive.size === 0) process.exit(0);
      return;
    }
    // A process that crashed is replaced, after a pause so a crash on start doesn't spin.
    console.error(
      `App process ${worker.process.pid} stopped (${signal ?? code}), starting another`,
    );
    setTimeout(start, 1000);
  });

  // Docker stops the container with SIGTERM: each process finishes as it would on its own.
  for (const signal of ["SIGTERM", "SIGINT"]) {
    process.on(signal, () => {
      stopping = true;
      for (const worker of alive) worker.process.kill(signal);
      setTimeout(() => process.exit(0), 10_000).unref();
    });
  }
}
