/**
 * INFRA-QUALITY-GUARD: 当たり判定の指定を TypeScript 型レベルで必須化した共通配置ヘルパー。
 * - Three.js と CollisionWorld は type-only import のため、循環参照・TDZ ゼロかつ Node 単体テスト可能。
 * - フットプリント 9 点最小高さ接地＋コライダー登録＋一括有効/無効/破棄管理（PlacementRegistry）を統合。
 */
import type * as THREE from 'three';
import type { CollisionWorld } from './collisionWorld';
import {
  computeGroundedPlacementY,
  sampleFootprintMinGroundY,
  type FootprintGroundSample,
  type GroundedPlacementOptions,
  type GroundedPlacementResult,
  type GroundHeightSampler,
} from './placementMath';

export {
  computeGroundedPlacementY,
  sampleFootprintMinGroundY,
  type FootprintGroundSample,
  type GroundedPlacementOptions,
  type GroundedPlacementResult,
  type GroundHeightSampler,
};

/** CollisionWorld のコライダー管理 API の最小構造型（モック差し替え・疎結合対応） */
export type PlacementCollisionTarget = Pick<
  CollisionWorld,
  'upsertCollider' | 'setColliderEnabled' | 'removeCollider'
>;

export interface BoxColliderSpec {
  readonly kind: 'box';
  readonly id: string;
  readonly halfW: number;
  readonly halfH: number;
  readonly halfD: number;
  readonly yawRad?: number;
  readonly offsetY?: number;
  readonly vehicleOnly?: boolean;
}

export interface CylinderColliderSpec {
  readonly kind: 'cylinder';
  readonly id: string;
  readonly radius: number;
  readonly height: number;
  readonly offsetY?: number;
  readonly vehicleOnly?: boolean;
}

export interface NoColliderSpec {
  readonly kind: 'none';
  /** 免除理由（空文字・空白のみは実行時エラー） */
  readonly reason: string;
}

export type PlacementColliderSpec =
  | BoxColliderSpec
  | CylinderColliderSpec
  | NoColliderSpec;

export interface PlaceGroundedObjectOptions {
  readonly object: THREE.Object3D;
  readonly parent?: THREE.Object3D;
  readonly collisionWorld: PlacementCollisionTarget;
  readonly sampleGroundY: GroundHeightSampler;
  readonly x: number;
  readonly z: number;
  readonly halfW: number;
  readonly halfD: number;
  readonly yawRad?: number;
  readonly pitchRad?: number;
  readonly rollRad?: number;
  readonly scale?: number;
  readonly grounding?: GroundedPlacementOptions;
  /** 必須: box / cylinder のいずれかで登録するか、非空理由付き none で明示免除すること */
  readonly collider: PlacementColliderSpec;
  readonly registry?: PlacementRegistry;
  readonly colliderIdsOut?: string[];
}

export interface PlaceGroundedObjectResult {
  readonly object: THREE.Object3D;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yawRad: number;
  readonly grounding: GroundedPlacementResult;
  readonly footprint: FootprintGroundSample;
  readonly colliderId: string | null;
}

export interface PlacementDisposeOptions {
  readonly removeObjectsFromParent?: boolean;
}

function assertNonEmptyText(value: string, label: string): void {
  if (value.trim().length === 0) {
    throw new Error(`[placementHelper] ${label} must be a non-empty string.`);
  }
}

/**
 * 配置したオブジェクトと登録済みコライダー ID を一括管理し、
 * エリア切替時の setAllCollidersEnabled や破棄時の dispose を漏れなく行うレジストリ。
 */
export class PlacementRegistry {
  private readonly collisionWorld: PlacementCollisionTarget;
  private readonly colliderIds: string[] = [];
  private readonly colliderIdSet = new Set<string>();
  private readonly objects: THREE.Object3D[] = [];

  constructor(collisionWorld: PlacementCollisionTarget) {
    this.collisionWorld = collisionWorld;
  }

  public registerColliderId(id: string): void {
    assertNonEmptyText(id, 'collider id');
    if (this.colliderIdSet.has(id)) return;
    this.colliderIdSet.add(id);
    this.colliderIds.push(id);
  }

  public trackObject(object: THREE.Object3D): void {
    this.objects.push(object);
  }

  public getColliderIds(): readonly string[] {
    return this.colliderIds;
  }

  public getColliderCount(): number {
    return this.colliderIds.length;
  }

  public setAllCollidersEnabled(enabled: boolean): void {
    for (let i = 0; i < this.colliderIds.length; i += 1) {
      this.collisionWorld.setColliderEnabled(this.colliderIds[i], enabled);
    }
  }

  public disposeColliders(): void {
    for (let i = 0; i < this.colliderIds.length; i += 1) {
      this.collisionWorld.removeCollider(this.colliderIds[i]);
    }
    this.colliderIds.length = 0;
    this.colliderIdSet.clear();
  }

  public dispose(options: PlacementDisposeOptions = {}): void {
    this.disposeColliders();
    if (options.removeObjectsFromParent !== false) {
      for (let i = 0; i < this.objects.length; i += 1) {
        const obj = this.objects[i];
        obj.parent?.remove(obj);
      }
    }
    this.objects.length = 0;
  }

  public placeGroundedObject(
    options: Omit<PlaceGroundedObjectOptions, 'collisionWorld' | 'registry'>,
  ): PlaceGroundedObjectResult {
    return placeGroundedObject({
      ...options,
      collisionWorld: this.collisionWorld,
      registry: this,
    });
  }
}

/**
 * 9 点フットプリント最小地面高さ接地・姿勢設定・必須コライダー登録を 1 セットで実行する。
 * CollisionWorld には円柱専用 API が無いため、`cylinder` は外接正方形 OBB（回転 0）へ安全変換する。
 */
export function placeGroundedObject(
  options: PlaceGroundedObjectOptions,
): PlaceGroundedObjectResult {
  const {
    object,
    parent,
    collisionWorld,
    sampleGroundY,
    x,
    z,
    halfW,
    halfD,
    yawRad = 0,
    pitchRad = 0,
    rollRad = 0,
    scale,
    grounding: groundingOptions,
    collider,
    registry,
    colliderIdsOut,
  } = options;

  if (collider.kind === 'none') {
    assertNonEmptyText(collider.reason, 'collider.reason when kind="none"');
  } else {
    assertNonEmptyText(collider.id, `collider.id when kind="${collider.kind}"`);
  }

  const footprint = sampleFootprintMinGroundY(
    sampleGroundY,
    x,
    z,
    halfW,
    halfD,
    yawRad,
  );
  const grounding = computeGroundedPlacementY(footprint, groundingOptions);

  object.position.set(x, grounding.y, z);
  object.rotation.set(pitchRad, yawRad, rollRad);
  if (scale !== undefined) {
    object.scale.setScalar(scale);
  }
  if (parent) {
    parent.add(object);
  }

  let colliderId: string | null = null;
  if (collider.kind === 'box') {
    const width = Math.max(0.2, collider.halfW * 2);
    const depth = Math.max(0.2, collider.halfD * 2);
    const minY = grounding.y + (collider.offsetY ?? 0);
    const maxY = minY + Math.max(0.2, collider.halfH * 2);
    const rotY = collider.yawRad ?? yawRad;
    collisionWorld.upsertCollider(
      collider.id,
      x,
      z,
      width,
      depth,
      rotY,
      minY,
      maxY,
      collider.vehicleOnly === true,
    );
    colliderId = collider.id;
  } else if (collider.kind === 'cylinder') {
    // 既存 CollisionWorld は 2D OBB のみのため、外接正方形 OBB（rotY=0）へ安全変換
    const side = Math.max(0.2, collider.radius * 2);
    const minY = grounding.y + (collider.offsetY ?? 0);
    const maxY = minY + Math.max(0.2, collider.height);
    collisionWorld.upsertCollider(
      collider.id,
      x,
      z,
      side,
      side,
      0,
      minY,
      maxY,
      collider.vehicleOnly === true,
    );
    colliderId = collider.id;
  }

  if (registry) {
    registry.trackObject(object);
    if (colliderId !== null) {
      registry.registerColliderId(colliderId);
    }
  }
  if (colliderId !== null && colliderIdsOut) {
    colliderIdsOut.push(colliderId);
  }

  return {
    object,
    x,
    y: grounding.y,
    z,
    yawRad,
    grounding,
    footprint,
    colliderId,
  };
}
