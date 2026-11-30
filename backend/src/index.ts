import { runKTVServer } from "@/ktvServer";
import { Storage } from "@/storage";
import { ArchiveStore } from "@/archiveStore";
import ktvLogger from "@/logger";
process.env.NODE_ENV ||= "production";
ktvLogger.info("Node Env is: ", process.env.NODE_ENV);
ktvLogger.info("Debug Mode is: ", process.env.DEBUG_MODE);

const storage = new Storage(process.env.REDIS_URL);
// 房间存档层（SQLite，只读维度）；live 维度仍走 Redis
const archiveStore = new ArchiveStore();
// 启动 KTV Koa 服务器
const KTVServer = runKTVServer(storage, archiveStore);
const koaApp = KTVServer.app;
koaApp.use(async (ctx) => {
  ctx.status = 404;
  ctx.body = "404 Not Found - 路径错误";
});
const port: number = parseInt(process.env.PORT || "5823");
const host: string = process.env.HOST || "localhost";

if (isNaN(port)) {
  ktvLogger.error("port is not a number");
  process.exit(1);
}

const server = koaApp.listen(port, host, () => {
  ktvLogger.info(`Backend HTTP Server running on http://${host}:${port}`);
});

function shutdown(signal: string) {
  ktvLogger.info(`[shutdown] ${signal}`);
  storage.close();
  archiveStore.close();
  KTVServer.close();
  server.close(() => {
    ktvLogger.info("server closed");
    process.exit(0);
  });

  setTimeout(() => {
    ktvLogger.warn("force exit");
    process.exit(1);
  }, 2000);
}

["SIGINT", "SIGTERM", "SIGUSR2"].forEach((sig) => {
  process.on(sig, shutdown);
});
