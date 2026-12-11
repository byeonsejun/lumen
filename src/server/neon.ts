import { neonConfig } from "@neondatabase/serverless";

/**
 * CI 에서만 쓴다. Neon 드라이버는 WebSocket 으로만 DB 에 붙으므로, 일반 Postgres 앞에 중계(tests/support/pg-ws-proxy.mjs)를
 * 세우고 그 주소를 NEON_WS_PROXY 로 준다. 값이 없으면(로컬 · 운영) 아무것도 바꾸지 않는다
 */
export function configureNeon() {
  const proxy = process.env.NEON_WS_PROXY;
  if (!proxy) return;
  neonConfig.wsProxy = proxy;
  neonConfig.useSecureWebSocket = false;
  neonConfig.pipelineConnect = false;
}
