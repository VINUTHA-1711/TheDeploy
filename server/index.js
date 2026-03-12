require("dotenv").config();
const express = require("express");
const http = require("http");
const cors = require("cors");
const helmet = require("helmet");
const morgan = require("morgan");
const { Server } = require("socket.io");

const connectDB = require("./config/db");
const connectRedis = require("./config/redis");
const logger = require("./config/logger");
const errorHandler = require("./middleware/errorHandler");
const authMiddleware = require("./middleware/auth");
const rateLimiter = require("./middleware/rateLimiter");

// Routes
const projectRoutes = require("./routes/projects");
const deploymentRoutes = require("./routes/deployments");
const pipelineRoutes = require("./routes/pipelines");
const authRoutes = require("./routes/auth");
const analyticsRoutes = require("./routes/analytics");
const aiRoutes = require("./routes/ai");

const { initDeploymentAgent } = require("./services/deploymentAgent");
const { setupSocketHandlers } = require("./services/socketService");

const app = express();
const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: process.env.CLIENT_URL || "http://localhost:5173",
    methods: ["GET", "POST"],
  },
});

app.set("io", io);

app.use(helmet());
app.use(cors({ origin: process.env.CLIENT_URL || "http://localhost:5173", credentials: true }));
app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true }));
app.use(morgan("combined", { stream: { write: (msg) => logger.info(msg.trim()) } }));
app.use(rateLimiter);

app.get("/health", (req, res) => {
  res.json({ status: "ok", service: "TheDeploy API", version: "2.4.0", timestamp: new Date().toISOString(), uptime: process.uptime() });
});

app.use("/api/auth", authRoutes);
app.use("/api/projects", authMiddleware, projectRoutes);
app.use("/api/deployments", authMiddleware, deploymentRoutes);
app.use("/api/pipelines", authMiddleware, pipelineRoutes);
app.use("/api/analytics", authMiddleware, analyticsRoutes);
app.use("/api/ai", authMiddleware, aiRoutes);

app.use(errorHandler);

const PORT = process.env.PORT || 4000;

async function bootstrap() {
  try {
    await connectDB();
    await connectRedis();
    setupSocketHandlers(io);
    initDeploymentAgent(io);
    server.listen(PORT, () => {
      logger.info(`🚀 TheDeploy API running on port ${PORT}`);
    });
  } catch (err) {
    logger.error("Failed to start server:", err);
    process.exit(1);
  }
}

bootstrap();

process.on("SIGTERM", () => {
  server.close(() => process.exit(0));
});

module.exports = { app, io };