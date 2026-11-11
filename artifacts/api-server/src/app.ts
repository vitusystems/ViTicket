import express, { type Express } from "express";
import cookieParser from "cookie-parser";
import pinoHttp from "pino-http";
import router from "./routes";
import { logger } from "./lib/logger";
import { TicketingError } from "./lib/ticketing";

const app: Express = express();
app.set("trust proxy", 1);

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);
if (!process.env.SESSION_SECRET) throw new Error("SESSION_SECRET is required.");
app.use(cookieParser(process.env.SESSION_SECRET));
app.use(express.json({ limit: "64kb" }));
app.use(express.urlencoded({ extended: true }));

app.use("/api", router);
app.use((err: unknown, req: express.Request, res: express.Response, _next: express.NextFunction) => {
  if (err instanceof TicketingError) {
    res.status(err.status).json({ error: err.message });
    return;
  }
  if (err instanceof Error && err.name === "ZodError") {
    res.status(400).json({ error: "Please check the form fields and try again." });
    return;
  }
  req.log.error({ err }, "Request failed");
  res.status(500).json({ error: "Something went wrong. Please try again." });
});

export default app;
