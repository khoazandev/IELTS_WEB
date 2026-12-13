// Database Configuration with Connection Pooling and Optimization
const { PrismaClient } = require("@prisma/client");

// Create base Prisma Client with optimized configuration
const isDev = process.env.NODE_ENV === "development";
const basePrisma = new PrismaClient({
  log: [
    ...(isDev ? [{ level: "query", emit: "event" }] : []),
    { level: "error", emit: "stdout" },
    { level: "warn", emit: "stdout" },
  ],
  // Connection pooling configuration
  datasources: {
    db: {
      url: process.env.DATABASE_URL,
    },
  },
});

// 1. Query Logging Event Handler (development only)
if (isDev) {
  basePrisma.$on("query", (e) => {
    if (e.duration > 1000) {
      console.warn("⚠️ Slow query detected:", {
        query: e.query,
        duration: e.duration + "ms",
        timestamp: new Date().toISOString(),
      });
    }
  });
}

// 2. Extend with Custom Features using Prisma Client Extensions
const prisma = basePrisma
  .$extends({
    name: "error-handling",
    query: {
      $allModels: {
        async $allOperations({ operation, model, args, query }) {
          try {
            return await query(args);
          } catch (error) {
            console.error(
              `❌ Database error in ${model}.${operation}:`,
              error.message
            );
            throw error;
          }
        },
      },
    },
  })
  .$extends({
    name: "soft-delete",
    query: {
      user: {
        async delete({ args }) {
          // Convert delete to update with isActive flag
          return basePrisma.user.update({
            ...args,
            data: { isActive: false },
          });
        },
      },
    },
  });

module.exports = prisma;
