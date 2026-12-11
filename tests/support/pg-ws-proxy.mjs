// CI 전용 — Neon 드라이버의 WebSocket 을 일반 Postgres(localhost:5432)로 그대로 이어 준다.
// 공개 저장소에 dev DB 비밀번호를 두지 않고도 DB 테스트를 돌리기 위한 것이라, 로컬 주소로만 열고 대상도 고정한다
import { connect } from "node:net";
import { createWebSocketStream, WebSocketServer } from "ws";

const port = Number(process.env.PG_WS_PROXY_PORT ?? 5488);
const server = new WebSocketServer({ host: "127.0.0.1", port });
server.on("connection", (ws) => {
  const client = createWebSocketStream(ws);
  const pg = connect(5432, "127.0.0.1");
  client.pipe(pg).pipe(client);
  client.on("error", () => pg.destroy());
  pg.on("error", (e) => {
    console.error("[pg-ws-proxy]", e.message);
    ws.terminate();
  });
});
server.on("listening", () => console.log(`[pg-ws-proxy] 127.0.0.1:${port} → 127.0.0.1:5432`));
