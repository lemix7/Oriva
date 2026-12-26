import { Queue } from "bullmq";
import connection from "../config/redis.ts";

const emailQueue = new Queue("emailQueue", {
  connection,
  defaultJobOptions: {
    attempts: 3,
    ...(process.env.RUN_EMAIL_WORKER === "true" && {
      removeOnComplete: true,
      removeOnFail: { age: 24 * 60 * 60, count: 100 },
    }),
    backoff: {
      type: "exponential",
      delay: 1000,
    },
  },
});

emailQueue.on("error", (error) => {
  console.error(`Email queue error: ${error.message}`);
});

export default emailQueue;
