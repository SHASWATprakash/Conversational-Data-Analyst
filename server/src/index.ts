import "dotenv/config";
import { getDatabase } from "./db.js";
import { createApp } from "./app.js";

const database = getDatabase();
const port = Number(process.env.PORT ?? 4000);
const app = createApp(database);

const server = app.listen(port, () => {
  console.log(`Server listening on http://localhost:${port}`);
});

function closeServer(): void {
  server.close(() => {
    database.close();
    process.exit(0);
  });
}

process.on("SIGINT", closeServer);
process.on("SIGTERM", closeServer);
