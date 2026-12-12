"use client";

import dynamic from "next/dynamic";
import { loadStage3D } from "@/three/idle";
import Image from "next/image";
import { useCallback, useState } from "react";
import type { Product } from "@/catalog/types";
import { colorOption } from "@/catalog/query";
import { posterUrl } from "@/three/models";
import { useQuality } from "@/three/quality/store";
import { useColorParam } from "./useColorParam";

// 데스크톱에서는 비율 대신 화면 높이에 맞춘다 — 4:3 이면 넓은 화면에서 뷰어 아래가 통째로 비었다
const STAGE_CLASS =
  "aspect-square w-full overflow-hidden rounded-sm bg-[radial-gradient(ellipse_at_50%_40%,#231e19,#0b0a09_70%)] sm:aspect-[4/3] lg:aspect-auto lg:h-[clamp(460px,calc(100svh-12rem),780px)]";

// 로딩 중에도 같은 크기를 잡아 레이아웃이 밀리지 않게 한다 (CLS)
const Stage3D = dynamic(loadStage3D, {
  ssr: false,
  loading: () => <div className={STAGE_CLASS} />,
});
const ViewerScene = dynamic(() => import("./ViewerScene").then((m) => m.ViewerScene), { ssr: false });

export function ProductViewer({ product }: { product: Product }) {
  const [showDims, setShowDims] = useState(false);
  const [color] = useColorParam(product.slug);
  const recolor = colorOption(product.slug, color)?.recolor;
  // 3D 는 load 뒤에 시작하고 모델까지 받아야 보인다 — 그동안은 같은 자리에 제품 사진을 둔다.
  // 상품을 옮겨 다니면 캔버스는 그대로라 어느 상품의 모델이 그려졌는지로 판단한다
  const [readyId, setReadyId] = useState<string | null>(null);
  const id = product.polyhavenId;
  const onReady = useCallback(() => setReadyId(id), [id]);
  // 3D 를 못 쓰는 기기에서는 이 사진을 그대로 둔다 — Stage3D 의 대체 사진은 원본이라 늦게 뜬다
  const noRender = useQuality((s) => s.backend === "none");
  const ready = readyId === id && !noRender;
  return (
    <div className="relative">
      <div className="relative">
        <Stage3D poster={posterUrl(id, 1024)} posterAlt={product.name} className={STAGE_CLASS} onReady={onReady} fallback={<div data-testid="stage-fallback" className={STAGE_CLASS} />}>
          <ViewerScene product={product} showDims={showDims} recolor={recolor} />
        </Stage3D>
        <Image
          data-testid="stage-poster"
          src={posterUrl(id, 1024)}
          alt={product.name}
          aria-hidden={ready}
          fill
          priority
          sizes="(min-width: 1024px) 680px, 100vw"
          className={`pointer-events-none object-contain p-[12%] transition-[opacity,visibility] duration-500 ${ready ? "invisible opacity-0" : ""}`}
        />
      </div>
      <div className="absolute left-3 top-3 flex gap-2">
        <button
          type="button"
          aria-pressed={showDims}
          onClick={() => setShowDims((v) => !v)}
          className={`rounded-full border px-3 py-1.5 text-xs backdrop-blur ${showDims ? "border-accent text-accent" : "border-fg/25 text-fg/80"}`}
        >
          치수 보기
        </button>
      </div>
      <p className="mt-2 text-xs text-muted">드래그해서 돌려 보고, 스크롤·핀치로 확대해요</p>
    </div>
  );
}
