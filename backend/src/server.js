// Server Entry Point
require("dotenv").config();

const app = require("./app");
const { appConfig } = require("./config/app.config");
const prisma = require("./config/database.config");

const PORT = appConfig.port;
let server;

async function startServer() {
  try {
    // Test database connection
    await prisma.$connect();
    console.log("✅ Database connected successfully");

    // Start server
    server = app.listen(PORT, () => {
      console.log(`🚀 Server running on port ${PORT}`);
      console.log(`📝 Environment: ${appConfig.env}`);
      console.log(`🔗 API URL: http://localhost:${PORT}${appConfig.apiPrefix}`);
    });
  } catch (error) {
    console.error("❌ Failed to start server:", error);
    await prisma.$disconnect();
    process.exit(1);
  }
}

async function shutdown(signal) {
  console.log(`\n🛑 Received ${signal}, shutting down server...`);
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  await prisma.$disconnect();
  process.exit(0);
}

// Handle graceful shutdown
process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

startServer();
