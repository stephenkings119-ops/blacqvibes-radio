import { createClient } from "@supabase/supabase-js";
import { createApp } from "./app.js";
import { loadConfig } from "./config.js";
import { createRadioSnapshotCollector } from "./analytics.js";

const config = loadConfig();
const adminClient = createClient(
  config.supabaseUrl,
  config.serviceRoleKey,
  {
    auth: {
      autoRefreshToken: false,
      detectSessionInUrl: false,
      persistSession: false,
    },
  },
);
const app = await createApp({ config, adminClient });
const radioSnapshotCollector = createRadioSnapshotCollector({ adminClient, config, log: app.log });

try {
  await app.listen({ host: "0.0.0.0", port: config.port });
  radioSnapshotCollector.start();
} catch (error) {
  app.log.error({ code: error.code || "server_start_failed" }, "Server startup failed");
  process.exitCode = 1;
}

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, async () => {
    radioSnapshotCollector.stop();
    await app.close();
    process.exit(0);
  });
}
