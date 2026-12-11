"use client";

import { useEffect, useRef, type PointerEvent } from "react";
import { colorOption, getProduct } from "@/catalog/query";
import { planLabel, planOrder } from "./floor-plan";
import type { PlannedItem } from "./PlannerScene";
import type { RoomSize } from "./planner";

type Props = {
  size: RoomSize;
  items: PlannedItem[];
  selected: string | null;
  overlaps: Set<string>;
  onSelect: (key: string | null) => void;
  onMove: (key: string, x: number, z: number) => void;
};

/**
 * 3D 를 못 그리는 기기의 내 방 — 위에서 내려다본 평면도. 좌표는 3D 와 같은 미터(가운데가 원점, 위쪽이 뒷벽)라
 * 배치 계산과 저장을 그대로 같이 쓴다. 키보드 · 화면 낭독기는 옆의 가구 목록으로 같은 일을 할 수 있다
 */
export function FloorPlan({ size, items, selected, overlaps, onSelect, onMove }: Props) {
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<{ key: string; dx: number; dz: number } | null>(null);
  const { width: W, depth: D } = size;
  const font = Math.max(W, D) * 0.032;
  const pad = font * 2.4;
  const current = items.find((it) => it.key === selected);

  // SVG 안에서는 touch-action: none 을 줘도 브라우저가 스크롤로 보고 끌기를 끊는다(pointercancel). 가구를 끄는 동안만
  // 직접 막는다. 빈 곳을 밀면 그대로 스크롤된다. React 의 onTouchMove 는 passive 라 막을 수 없다
  useEffect(() => {
    const el = svg.current;
    const block = (e: TouchEvent) => drag.current && e.preventDefault();
    el?.addEventListener("touchmove", block, { passive: false });
    return () => el?.removeEventListener("touchmove", block);
  }, []);

  /** 화면 좌표 → 방 좌표(m) */
  const toRoom = (e: PointerEvent) => {
    const m = svg.current?.getScreenCTM();
    return m ? new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse()) : null;
  };
  const start = (it: PlannedItem) => (e: PointerEvent<SVGGElement>) => {
    const p = toRoom(e);
    if (!p || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    onSelect(it.key);
    drag.current = { key: it.key, dx: it.position[0] - p.x, dz: it.position[2] - p.y };
  };
  const move = (e: PointerEvent) => {
    const d = drag.current;
    const p = d && toRoom(e);
    if (d && p) onMove(d.key, p.x + d.dx, p.y + d.dz);
  };
  const end = () => {
    drag.current = null;
  };

  return (
    <svg
      ref={svg}
      data-testid="floor-plan"
      role="img"
      aria-label={`위에서 본 방, 가로 ${W}m 세로 ${D}m, 가구 ${items.length}개`}
      viewBox={`${-W / 2 - pad} ${-D / 2 - pad} ${W + pad * 2} ${D + pad * 2}`}
      className="h-full w-full select-none"
      fontSize={font}
      onClick={(e) => !(e.target as Element).closest("[data-plan-item]") && onSelect(null)}
    >
      <defs>
        {/* 한 칸 50cm — 3D 바닥의 격자와 같다 */}
        <pattern id="plan-grid" x={-W / 2} y={-D / 2} width={0.5} height={0.5} patternUnits="userSpaceOnUse">
          <path d="M0.5 0H0V0.5" fill="none" stroke="#3d342b" strokeWidth={0.008} />
        </pattern>
      </defs>
      <rect data-testid="plan-floor" x={-W / 2} y={-D / 2} width={W} height={D} fill="#1d1813" />
      <rect x={-W / 2} y={-D / 2} width={W} height={D} fill="url(#plan-grid)" stroke="#8a7c6a" strokeWidth={0.04} />
      <g className="fill-muted" textAnchor="middle">
        <text y={-D / 2 - font * 0.9}>가로 {W}m</text>
        <text transform={`translate(${-W / 2 - font * 0.9} 0) rotate(-90)`}>세로 {D}m</text>
      </g>

      {planOrder(items).map((it) => {
        const p = getProduct(it.slug);
        if (!p) return null;
        const on = it.key === selected;
        const hanging = it.level === "ceiling";
        const [w, , d] = p.dimensionsMm.map((v) => v / 1000);
        const round = Math.abs(w - d) / Math.max(w, d) < 0.1 && (p.category === "table" || p.category === "lighting" || p.category === "decor");
        const back = p.category === "seating" || p.category === "bed" || p.category === "shelves";
        const shape = {
          fill: hanging ? "rgb(232 182 121 / 0.14)" : ((it.color && colorOption(it.slug, it.color)?.swatch) || "#4a3f33"),
          stroke: overlaps.has(it.key) ? "#e0604a" : on ? "#e8b679" : "#a39b8f",
          strokeWidth: on ? 0.045 : 0.02,
          strokeDasharray: hanging ? "0.08 0.06" : undefined,
        };
        // 이름은 돌리지 않는다 — 가구가 세로로 서면 좁아진 폭에 맞춘다
        const sideways = Math.abs(Math.sin(it.rotationY)) > 0.7;
        // 천장 조명은 대개 탁자 위에 겹친다 — 이름을 원 아래로 내려 탁자 이름을 가리지 않는다
        const label = on ? "" : hanging ? p.name.split(" ")[0] : planLabel(p.name, sideways ? d : w, font);
        return (
          <g
            key={it.key}
            data-plan-item
            data-testid={`plan-item-${it.key}`}
            transform={`translate(${it.position[0]} ${it.position[2]})`}
            className="cursor-grab touch-none active:cursor-grabbing"
            onPointerDown={start(it)}
            onPointerMove={move}
            onPointerUp={end}
            onPointerCancel={end}
          >
            {/* three 의 rotationY 는 위에서 볼 때 반시계, SVG 는 시계 방향이라 부호가 반대다 */}
            <g transform={`rotate(${(-it.rotationY * 180) / Math.PI})`}>
              {round ? <ellipse rx={w / 2} ry={d / 2} {...shape} /> : <rect x={-w / 2} y={-d / 2} width={w} height={d} rx={0.04} {...shape} />}
              {back && <line x1={-w / 2 + 0.06} x2={w / 2 - 0.06} y1={-d / 2 + 0.09} y2={-d / 2 + 0.09} stroke="#0b0a09" strokeOpacity={0.55} strokeWidth={0.07} strokeLinecap="round" />}
            </g>
            {label && <PlanText y={hanging ? d / 2 + font * 0.8 : 0}>{label}</PlanText>}
          </g>
        );
      })}
      {/* 고른 가구의 이름은 다른 가구에 가리지 않게 맨 위에, 벽 밖으로 나가지 않게 */}
      {current && <SelectedName item={current} width={W} font={font} />}
    </svg>
  );
}

function SelectedName({ item, width, font }: { item: PlannedItem; width: number; font: number }) {
  const name = getProduct(item.slug)?.name ?? "";
  const half = Math.min((name.length * font) / 2, width / 2);
  const x = Math.min(Math.max(item.position[0], -width / 2 + half), width / 2 - half);
  return (
    <g transform={`translate(${x} ${item.position[2]})`}>
      <PlanText>{name}</PlanText>
    </g>
  );
}

/** 어떤 색 위에서도 읽히게 글자 둘레를 배경색으로 두른다 */
function PlanText({ y, children }: { y?: number; children: string }) {
  return (
    <text y={y} textAnchor="middle" dominantBaseline="central" className="pointer-events-none fill-fg" stroke="#0b0a09" strokeWidth="0.25em" strokeLinejoin="round" paintOrder="stroke">
      {children}
    </text>
  );
}
