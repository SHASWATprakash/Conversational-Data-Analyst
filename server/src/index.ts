import "dotenv/config";
import express from "express";
import { getDatabase } from "./db.js";

const app = express();
const database = getDatabase();
const port = Number(process.env.PORT ?? 4000);

app.use(express.json());
app.get("/health", (_request, response) => {
  response.json({ status: "ok", database: database.open ? "connected" : "closed" });
});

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
