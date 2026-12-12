import { createContext } from "react";

/**
 * 장면 안의 모델이 처음 화면에 그려질 때 부르는 신호. Stage3D 가 캔버스 안에 넣어 준다.
 * 바깥에서는 이 신호를 받아 덮어 둔 제품 사진을 걷는다.
 * 이 파일은 three 를 import 하지 않아야 한다(첫 화면 번들에 들어간다)
 */
export const StageReadyContext = createContext<() => void>(() => {});
