import express, { Application, Request, Response } from "express";
import http from "http";
import path from "path";
import { config } from "./config";

const { db }: any = require("zevbackv2");

const app: Application = express();

app.use((req, res, next) => {
  res.header("Access-Control-Allow-Origin", "*");
  res.header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, PATCH, OPTIONS");
  res.header("Access-Control-Allow-Headers", "Origin, X-Requested-With, Content-Type, Accept, Authorization");
  if (req.method === "OPTIONS") return res.sendStatus(200);
  next();
});

// Excel импорт (/baraas/import) 1000 хүртэл мөр нэг дор илгээдэг тул
// express-ийн үндсэн 100kb хязгаар хүрэлцэхгүй.
app.use(express.json({ limit: "5mb" }));

// Routes
import authRoutes from "./routes/authRoutes";
import projectRoutes from "./routes/projectRoutes";
import taskRoutes from "./routes/taskRoutes";
import taskTuukhRoutes from "./routes/taskTuukhRoutes";
import chatRoutes from "./routes/chatRoutes";
import baraaRoutes from "./routes/baraaRoutes";
import uilchluulegchRoutes from "./routes/uilchluulegchRoutes";
import subTaskRoutes from "./routes/subTaskRoutes";
import baiguullagaRoute from "./routes/dbRoute";
import medegdelRoutes from "./routes/medegdelRoutes";
import fcmTokenRoutes from "./routes/fcmTokenRoutes";
import taskStatusRoutes from "./routes/taskStatusRoutes";
import kpiRoutes from "./routes/kpiRoutes";
import fsmTurulRoutes from "./routes/fsmTurulRoutes";
import fsmTokhirgooRoutes from "./routes/fsmTokhirgooRoutes";
import chatbotRoutes from "./routes/chatbotRoutes";
import niiluulegchRoutes from "./routes/niiluulegchRoutes";

app.use(authRoutes);
app.use(projectRoutes);
app.use(taskRoutes);
app.use(taskTuukhRoutes);
app.use(chatRoutes);
app.use(baraaRoutes);
app.use(uilchluulegchRoutes);
app.use(subTaskRoutes);
app.use(baiguullagaRoute);
app.use(medegdelRoutes);
app.use(fcmTokenRoutes);
app.use(taskStatusRoutes);
app.use(kpiRoutes);
app.use(fsmTurulRoutes);
app.use(fsmTokhirgooRoutes);
app.use(niiluulegchRoutes);
app.use("/chatbot", chatbotRoutes);

app.use("/uploads", express.static(path.join(__dirname, "../uploads")));

// Алдааг HTML "Internal Server Error" биш JSON-оор буцаана — вэб/апп-ын toast
// дээр бодит шалтгаан харагдаж, pm2 log-д хаана унасан нь бичигдэнэ.
app.use((err: any, req: Request, res: Response, _next: any) => {
  console.error(`[Алдаа] ${req.method} ${req.originalUrl}:`, err);
  if (res.headersSent) return;
  const validation = err?.name === "ValidationError" || err?.name === "CastError";
  res.status(validation ? 400 : err?.status || 500).json({
    success: false,
    message: err?.message || "Серверийн алдаа",
  });
});


import { initSocket } from "./utils/socket";
import { loadAllFsmConnections } from "./utils/fsmConnection";
import { initializeFirebase } from "./services/fcmService";

const server = http.createServer(app);
const socketIO = initSocket(server);
if (socketIO) {
  console.log("[Server] ✅ Socket.IO initialized and ready");
} else {
  console.error("[Server] ❌ Socket.IO initialization failed");
}

async function start() {
  try {
    // Connect to main database (turees)
    await db.kholboltUusgey(
      app,
      process.env.BAAZ,
    );

    // Wait a moment for zevbackv2 to potentially set up FSM connections
    await new Promise(resolve => setTimeout(resolve, 1000));

    // Check what zevbackv2 has set up
    console.log("[Startup] Checking zevbackv2 connection structure...");
    if (db.erunkhiiKholbolt) {
      console.log("[Startup] db.erunkhiiKholbolt keys:", Object.keys(db.erunkhiiKholbolt));
      if (db.erunkhiiKholbolt.kholboltFSM) {
        console.log("[Startup] kholboltFSM already exists from zevbackv2!");
      } else {
        console.log("[Startup] kholboltFSM not found, will attempt to create it");
      }
    }

    await loadAllFsmConnections();

    // Initialize Firebase Admin SDK for push notifications
    console.log("[Startup] Initializing Firebase...");
    initializeFirebase();
    console.log("[Startup] Firebase initialization completed");

    // Start task status scheduler (checks every minute)
    const { startTaskStatusScheduler } = require("./utils/taskStatusScheduler");
    const schedulerInterval = process.env.TASK_STATUS_CHECK_INTERVAL 
      ? parseInt(process.env.TASK_STATUS_CHECK_INTERVAL) 
      : 1; // Default updated to 1 minute for better responsiveness
    startTaskStatusScheduler(schedulerInterval);
    console.log(`[Startup] ✅ Task status scheduler started (checking every ${schedulerInterval} minutes)`);

    server.listen(config.PORT, () => {
      console.log(
        `Server is running on http://localhost:${config.PORT} and connected via zevbackv2`,
      );
    });
  } catch (err) {
    console.error("[startup] Failed to start service:", err);
    process.exit(1);
  }
}

start();

export default app;

