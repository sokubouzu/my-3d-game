import * as THREE from 'three';
import { mergeSimpleGeometries } from '../world/infraGeometry';
import {
  createNormalizedBoneLookup,
  type LoadedPlayerModel,
} from './playerModel';
import type { PlayerOutfitDef } from './playerOutfitCatalog';

/**
 * HOME-12: クローゼット着替え用の超軽量スタイルアクセサリー（メガネ／サングラス／マフラー）。
 * - `player.glb` の `Head`（アイセンターローカル X=±0.062, Y=+0.148, Z=+0.232）および `Neck` へ
 *   `createNormalizedBoneLookup`（PHASE 5-FIX5a）経由でアタッチする。
 * - 全パーツをロード時1回だけ `mergeSimpleGeometries` で統合し、未装着時は `visible = false`（+0 DC）、
 *   最大でも +3 DC・追加テクスチャ 0・`castShadow = false` で M1 iPad Air 60FPS を維持する。
 */
export class PlayerOutfitAccessoriesController {
  private readonly eyewearGroup: THREE.Group | null;
  private readonly lensMesh: THREE.Mesh | null;
  private readonly clearLensMat: THREE.MeshStandardMaterial;
  private readonly sunLensMat: THREE.MeshStandardMaterial;
  private readonly frameMat: THREE.MeshStandardMaterial;
  private readonly scarfMesh: THREE.Mesh | null;
  private readonly scarfMat: THREE.MeshStandardMaterial;
  private readonly ownedGeos: THREE.BufferGeometry[] = [];

  constructor(player: LoadedPlayerModel) {
    const bones = createNormalizedBoneLookup(player.model);
    const headBone = bones.find('Head');
    const neckBone = bones.find('Neck');

    this.frameMat = new THREE.MeshStandardMaterial({
      color: 0x1e222b,
      roughness: 0.28,
      metalness: 0.58,
      envMapIntensity: 0.95,
    });
    this.clearLensMat = new THREE.MeshStandardMaterial({
      color: 0x93c5fd,
      roughness: 0.12,
      metalness: 0.18,
      envMapIntensity: 1.05,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.sunLensMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      roughness: 0.08,
      metalness: 0.35,
      envMapIntensity: 1.15,
      transparent: true,
      opacity: 0.84,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.scarfMat = new THREE.MeshStandardMaterial({
      color: 0xb45309,
      roughness: 0.9,
      metalness: 0.0,
      envMapIntensity: 0.72,
    });

    if (headBone) {
      const eyewearGroup = new THREE.Group();
      eyewearGroup.name = 'Home12_PlayerEyewear';
      // Head ボーン原点 (0, 1.3008, -0.0069) 基準で瞳中央 (X=±0.062, Y=1.45, Z=0.225) へフィット
      eyewearGroup.position.set(0, 0.148, 0.232);

      const frameParts: THREE.BufferGeometry[] = [];
      const rimL = new THREE.TorusGeometry(0.044, 0.0052, 8, 18);
      rimL.translate(0.062, 0, 0);
      frameParts.push(rimL);

      const rimR = new THREE.TorusGeometry(0.044, 0.0052, 8, 18);
      rimR.translate(-0.062, 0, 0);
      frameParts.push(rimR);

      const bridge = new THREE.CylinderGeometry(0.0042, 0.0042, 0.042, 8);
      bridge.rotateZ(Math.PI * 0.5);
      bridge.translate(0, 0.008, 0);
      frameParts.push(bridge);

      const templeL = new THREE.CylinderGeometry(0.0038, 0.0038, 0.16, 6);
      templeL.rotateX(Math.PI * 0.5);
      templeL.translate(0.114, 0.006, -0.082);
      frameParts.push(templeL);

      const templeR = new THREE.CylinderGeometry(0.0038, 0.0038, 0.16, 6);
      templeR.rotateX(Math.PI * 0.5);
      templeR.translate(-0.114, 0.006, -0.082);
      frameParts.push(templeR);

      const frameGeo = mergeSimpleGeometries(frameParts, true);
      this.ownedGeos.push(frameGeo);
      const frameMesh = new THREE.Mesh(frameGeo, this.frameMat);
      frameMesh.name = 'Home12_EyewearFrame';
      frameMesh.castShadow = false;
      frameMesh.receiveShadow = false;
      eyewearGroup.add(frameMesh);

      const lensParts: THREE.BufferGeometry[] = [];
      const lensL = new THREE.CircleGeometry(0.041, 16);
      lensL.translate(0.062, 0, -0.001);
      lensParts.push(lensL);

      const lensR = new THREE.CircleGeometry(0.041, 16);
      lensR.translate(-0.062, 0, -0.001);
      lensParts.push(lensR);

      const lensGeo = mergeSimpleGeometries(lensParts, true);
      this.ownedGeos.push(lensGeo);
      const lensMesh = new THREE.Mesh(lensGeo, this.clearLensMat);
      lensMesh.name = 'Home12_EyewearLenses';
      lensMesh.castShadow = false;
      lensMesh.receiveShadow = false;
      eyewearGroup.add(lensMesh);

      eyewearGroup.visible = false;
      headBone.add(eyewearGroup);
      this.eyewearGroup = eyewearGroup;
      this.lensMesh = lensMesh;
    } else {
      this.eyewearGroup = null;
      this.lensMesh = null;
    }

    if (neckBone) {
      // Neck ボーン原点 (0, 1.218, -0.016) 基準で首回りの柔らかな巻きマフラー（円環＋丸みのある垂れ2本）
      const scarfParts: THREE.BufferGeometry[] = [];

      const collar = new THREE.TorusGeometry(0.116, 0.03, 10, 22);
      collar.rotateX(Math.PI * 0.52);
      collar.translate(0, 0.025, 0.014);
      scarfParts.push(collar);

      const drapeL = new THREE.CylinderGeometry(0.026, 0.022, 0.18, 10);
      drapeL.rotateX(0.24);
      drapeL.rotateZ(0.1);
      drapeL.translate(0.042, -0.068, 0.122);
      scarfParts.push(drapeL);

      const drapeR = new THREE.CylinderGeometry(0.024, 0.02, 0.145, 10);
      drapeR.rotateX(0.26);
      drapeR.rotateZ(-0.14);
      drapeR.translate(-0.046, -0.056, 0.12);
      scarfParts.push(drapeR);

      const scarfGeo = mergeSimpleGeometries(scarfParts, true);
      this.ownedGeos.push(scarfGeo);
      const scarfMesh = new THREE.Mesh(scarfGeo, this.scarfMat);
      scarfMesh.name = 'Home12_PlayerScarf';
      scarfMesh.castShadow = false;
      scarfMesh.receiveShadow = true;
      scarfMesh.visible = false;
      neckBone.add(scarfMesh);
      this.scarfMesh = scarfMesh;
    } else {
      this.scarfMesh = null;
    }
  }

  public applyOutfit(outfit: PlayerOutfitDef): void {
    if (this.eyewearGroup && this.lensMesh) {
      if (outfit.eyewear === 'none') {
        this.eyewearGroup.visible = false;
      } else {
        this.eyewearGroup.visible = true;
        this.lensMesh.material =
          outfit.eyewear === 'sunglasses' ? this.sunLensMat : this.clearLensMat;
      }
    }

    if (this.scarfMesh) {
      if (outfit.scarfHex === null) {
        this.scarfMesh.visible = false;
      } else {
        this.scarfMat.color.setHex(outfit.scarfHex);
        this.scarfMesh.visible = true;
      }
    }
  }

  public dispose(): void {
    this.eyewearGroup?.parent?.remove(this.eyewearGroup);
    this.scarfMesh?.parent?.remove(this.scarfMesh);
    for (let i = 0; i < this.ownedGeos.length; i += 1) {
      this.ownedGeos[i].dispose();
    }
    this.ownedGeos.length = 0;
    this.frameMat.dispose();
    this.clearLensMat.dispose();
    this.sunLensMat.dispose();
    this.scarfMat.dispose();
  }
}
