import { useSyncExternalStore } from "react";

/**
 * 미디어 쿼리. 첫 렌더에서 window 를 바로 읽으면 서버가 그린 HTML 과 어긋나고, React 는 어긋난 속성을 고쳐 주지 않는다.
 * 이어받는 동안은 서버와 같은 false 로 그리고, 바로 실제 값으로 다시 그린다
 */
export function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const mq = window.matchMedia(query);
      mq.addEventListener("change", onChange);
      return () => mq.removeEventListener("change", onChange);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}
