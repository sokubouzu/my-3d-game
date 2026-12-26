import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import type {
  ControlMode,
  IslandPlayStatusSnapshot,
} from '../engine/scene';
import { isTouchCapableDevice } from '../input/inputManager';
import {
  formatYen,
  getKonbiniShelfZone,
  type BankStatusSnapshot,
  type BaysideCruiseStatusSnapshot,
  type HomeGarageStatusSnapshot,
  type KonbiniShopStatusSnapshot,
  type PlaygroundStatusSnapshot,
  type StreetLifeStatusSnapshot,
  type TrainTransitStatusSnapshot,
} from '../gameplay';
import type { NpcDialogueStatusSnapshot } from '../data/npcDialogues';
import {
  DRIVE_SPEED_MODE_CONFIGS,
  type DriveSpeedMode,
  type VehicleDamageState,
  type VehicleGear,
  type VehicleType,
} from '../vehicle';

export interface TouchControlsProps {
  controlMode: ControlMode;
  canEnterVehicle: boolean;
  canExitVehicle: boolean;
  activeVehicleName: string | null;
  activeVehicleType: VehicleType | null;
  activeVehicleDamageImmune: boolean;
  nearbyVehicleName: string | null;
  vehicleSpeedKmh: number;
  vehicleGear: VehicleGear;
  vehicleSpeedMode: DriveSpeedMode;
  vehicleSpeedLimitKmh: number;
  vehicleHp: number;
  vehicleDamageState: VehicleDamageState;
  onMoveChange: (x: number, y: number) => void;
  onLookDelta: (dx: number, dy: number) => void;
  onSprintChange: (active: boolean) => void;
  onJump: () => void;
  onInteract: () => void;
  onVehicleSteerChange: (steer: number) => void;
  onVehicleThrottleChange: (throttle: number) => void;
  onVehicleBrakeChange: (brake: number) => void;
  onCycleVehicleSpeedMode: () => void;
  onRingBicycleBell: () => void;
  /** 5-F2: 犬なで・自販機・ベンチのコンテキスト状態 */
  streetLife: StreetLifeStatusSnapshot;
  onStreetInteract: () => void;
  /** 5-F3c-2: さくら中央公園 遊具プレイのコンテキスト＆アクション状態 */
  playground: PlaygroundStatusSnapshot;
  onPlaygroundInteract: () => void;
  onPlaygroundActionChange: (active: boolean) => void;
  /** 5-HOME1: 主人公の自宅ベッド＆マイガレージのコンテキスト状態 */
  homeGarage: HomeGarageStatusSnapshot;
  onHomeGarageInteract: () => void;
  /** 5-NPC3a: 一般市民NPC近接会話プロンプト＆状態 */
  npcDialogue: NpcDialogueStatusSnapshot;
  onNpcTalk: () => void;
  /** 5-ATM1: 北通りコンビニ店内 ATM 近接＆モーダル状態 */
  bank: BankStatusSnapshot;
  onAtmInteract: () => void;
  /** 5-KONBINI2 / 5-KONBINI3a: 北通りコンビニ 棚＆レジ近接＆カゴ・モーダル状態 */
  konbiniShop: KonbiniShopStatusSnapshot;
  onKonbiniShelfInteract: () => void;
  onKonbiniShopInteract: () => void;
  /** 6-TRAIN1a: 駅券売機＆電車乗車ポイント近接状態 */
  trainTransit: TrainTransitStatusSnapshot;
  onTrainInteract: () => void;
  /** 6-BAYSIDE2: 竹芝ベイサイド 東京湾遊覧船クルーズ近接・乗船状態 */
  baysideCruise: BaysideCruiseStatusSnapshot;
  onCruiseInteract: () => void;
  /** 6-ISLAND1b / 6-ISLAND2a: しおかぜじま 宝探し・双眼鏡・水上バイクドック近接状態 */
  islandPlay: IslandPlayStatusSnapshot;
  onInspectIslandTreasure: () => void;
  onEnterIslandBinoculars: () => void;
  onOpenIslandWatercraftMenu: () => void;
  onOpenIslandFishingModal: (tab: 'shop' | 'sell' | 'bbq' | 'dex') => void;
  onStartIslandFishing: () => void;
  onInteractKuroshio: () => void;
  /** PHASE 6-BUDDY1: 近未来AI相棒ドローン「カッチョ」同行状態＆ふれあい操作 */
  buddyEnabled: boolean;
  onBuddyPet: () => void;
  onBuddyTalk: () => void;
  onHorn: () => void;
}

const STICK_MAX_RADIUS = 46;
const MIN_VARIABLE_THROTTLE = 0.25;

function computeVariableThrottle(
  clientY: number,
  rect: { top: number; height: number },
): number {
  if (rect.height <= 1) return 1;
  // 上下端付近(8%)で 100% / 25% に確実に到達できるようわずかにマージンを設定
  const pad = rect.height * 0.08;
  const usableHeight = Math.max(1, rect.height - pad * 2);
  const normalizedFromBottom = Math.max(
    0,
    Math.min(1, (rect.top + rect.height - pad - clientY) / usableHeight),
  );
  return (
    MIN_VARIABLE_THROTTLE + normalizedFromBottom * (1 - MIN_VARIABLE_THROTTLE)
  );
}

/**
 * 1-C / 2-B / 2-C / 3-A: iPad 横画面（ランドスケープ）向けマルチタッチ操作 UI。
 * - タッチ対応端末（'ontouchstart' in window || navigator.maxTouchPoints > 0）では、
 *   マウスやキーボードイベントが発生しても絶対にタッチ UI を非表示にしない。
 * - 徒歩スティック（ベースリング＋ノブ）および運転ステアリング UI は条件付きアンマウントや
 *   opacity: 0 を行わず常時マウントし、マルチタッチや touchcancel / pointercancel 発生時も
 *   ノブ位置を原点へ戻すだけで描画自体を絶対に消さない。
 */
export function TouchControls({
  controlMode,
  canEnterVehicle,
  canExitVehicle,
  activeVehicleName,
  activeVehicleType,
  activeVehicleDamageImmune,
  nearbyVehicleName,
  vehicleSpeedKmh,
  vehicleGear,
  vehicleSpeedMode,
  vehicleSpeedLimitKmh,
  vehicleHp,
  vehicleDamageState,
  onMoveChange,
  onLookDelta,
  onSprintChange,
  onJump,
  onInteract,
  onVehicleSteerChange,
  onVehicleThrottleChange,
  onVehicleBrakeChange,
  onCycleVehicleSpeedMode,
  onRingBicycleBell,
  streetLife,
  onStreetInteract,
  playground,
  onPlaygroundInteract,
  onPlaygroundActionChange,
  homeGarage,
  onHomeGarageInteract,
  npcDialogue,
  onNpcTalk,
  bank,
  onAtmInteract,
  konbiniShop,
  onKonbiniShelfInteract,
  onKonbiniShopInteract,
  trainTransit,
  onTrainInteract,
  baysideCruise,
  onCruiseInteract,
  islandPlay,
  onInspectIslandTreasure,
  onEnterIslandBinoculars,
  onOpenIslandWatercraftMenu,
  onOpenIslandFishingModal,
  onStartIslandFishing,
  onInteractKuroshio,
  buddyEnabled,
  onBuddyPet,
  onBuddyTalk,
  onHorn,
}: TouchControlsProps) {
  // タッチ対応端末フラグ（常に UI を保持し、マウス/キーボード入力で絶対に非表示にしない）
  const isTouchDeviceRef = useRef<boolean>(isTouchCapableDevice());

  const stickBaseRef = useRef<HTMLDivElement | null>(null);
  const stickPointerIdRef = useRef<number | null>(null);
  const stickCenterRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const [knobOffset, setKnobOffset] = useState<{ x: number; y: number }>({
    x: 0,
    y: 0,
  });
  const [stickActive, setStickActive] = useState(false);

  const lookPointerIdRef = useRef<number | null>(null);
  const lastLookPosRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  const sprintPointerIdRef = useRef<number | null>(null);
  const [sprintPressed, setSprintPressed] = useState(false);
  const [jumpPressed, setJumpPressed] = useState(false);

  // 5-F3c-2: 公園遊具アクションボタン（こぐ/ゆらす/加速）ポインタ管理
  const playgroundActionPointerIdRef = useRef<number | null>(null);
  const [playgroundActionPressed, setPlaygroundActionPressed] = useState(false);

  // 運転モード用ポインタ管理（マルチタッチ同時押し対応）
  const steerLeftPointerIdRef = useRef<number | null>(null);
  const steerRightPointerIdRef = useRef<number | null>(null);
  const accelPointerIdRef = useRef<number | null>(null);
  const accelRectRef = useRef<{ top: number; height: number }>({
    top: 0,
    height: 152,
  });
  const brakePointerIdRef = useRef<number | null>(null);

  const [steerLeftPressed, setSteerLeftPressed] = useState(false);
  const [steerRightPressed, setSteerRightPressed] = useState(false);
  const [accelPressed, setAccelPressed] = useState(false);
  const [accelThrottle, setAccelThrottle] = useState(0);
  const [brakePressed, setBrakePressed] = useState(false);

  const emitSteerState = useCallback(
    (leftActive: boolean, rightActive: boolean) => {
      const steer = (rightActive ? 1 : 0) - (leftActive ? 1 : 0);
      onVehicleSteerChange(steer);
    },
    [onVehicleSteerChange],
  );

  const resetStick = useCallback(() => {
    stickPointerIdRef.current = null;
    setStickActive(false);
    setKnobOffset({ x: 0, y: 0 });
    onMoveChange(0, 0);
  }, [onMoveChange]);

  const resetAllActivePointers = useCallback(() => {
    resetStick();

    lookPointerIdRef.current = null;

    sprintPointerIdRef.current = null;
    setSprintPressed(false);
    onSprintChange(false);
    setJumpPressed(false);

    playgroundActionPointerIdRef.current = null;
    setPlaygroundActionPressed(false);
    onPlaygroundActionChange(false);

    steerLeftPointerIdRef.current = null;
    steerRightPointerIdRef.current = null;
    setSteerLeftPressed(false);
    setSteerRightPressed(false);
    onVehicleSteerChange(0);

    accelPointerIdRef.current = null;
    setAccelPressed(false);
    setAccelThrottle(0);
    onVehicleThrottleChange(0);

    brakePointerIdRef.current = null;
    setBrakePressed(false);
    onVehicleBrakeChange(0);
  }, [
    resetStick,
    onSprintChange,
    onPlaygroundActionChange,
    onVehicleSteerChange,
    onVehicleThrottleChange,
    onVehicleBrakeChange,
  ]);

  const isWatercraftRiding = islandPlay.watercraft.riding;
  const isFishingActive = islandPlay.fishing.active;
  const isWatercraftControlsActive =
    isWatercraftRiding && islandPlay.watercraft.sharkAttackPhase === 'none';
  const isDriveControlsActive = controlMode === 'vehicle' || isWatercraftControlsActive;

  // モード切替時に押しっぱなしポインタ状態だけを安全にリセット（UI のマウント・表示は維持）
  useEffect(() => {
    resetAllActivePointers();
  }, [controlMode, isWatercraftControlsActive, resetAllActivePointers]);

  // 5-F3c-2: 遊具プレイ終了時にアクションボタン押下状態を確実に解除
  useEffect(() => {
    if (!playground.isPlaying) {
      playgroundActionPointerIdRef.current = null;
      setPlaygroundActionPressed(false);
      onPlaygroundActionChange(false);
    }
  }, [playground.isPlaying, onPlaygroundActionChange]);

  // 5-ATM1 / 5-KONBINI2 / HOME-07B / HOME-12: モーダル・シャワー入浴演出中はタッチスティック・視点スワイプ等の押しっぱなし状態を確実に解除
  useEffect(() => {
    if (
      bank.modalOpen ||
      konbiniShop.modalOpen ||
      homeGarage.activeModal !== 'none' ||
      homeGarage.isShowerActive
    ) {
      resetAllActivePointers();
    }
  }, [
    bank.modalOpen,
    konbiniShop.modalOpen,
    homeGarage.activeModal,
    homeGarage.isShowerActive,
    resetAllActivePointers,
  ]);

  // マルチタッチ・touchcancel・pointercancel・Safari ジェスチャー割り込みに対する保護
  useEffect(() => {
    const releasePointerById = (pointerId: number) => {
      if (stickPointerIdRef.current === pointerId) {
        resetStick();
      }
      if (lookPointerIdRef.current === pointerId) {
        lookPointerIdRef.current = null;
      }
      if (sprintPointerIdRef.current === pointerId) {
        sprintPointerIdRef.current = null;
        setSprintPressed(false);
        onSprintChange(false);
      }
      if (playgroundActionPointerIdRef.current === pointerId) {
        playgroundActionPointerIdRef.current = null;
        setPlaygroundActionPressed(false);
        onPlaygroundActionChange(false);
      }
      if (steerLeftPointerIdRef.current === pointerId) {
        steerLeftPointerIdRef.current = null;
        setSteerLeftPressed(false);
        emitSteerState(false, steerRightPointerIdRef.current !== null);
      }
      if (steerRightPointerIdRef.current === pointerId) {
        steerRightPointerIdRef.current = null;
        setSteerRightPressed(false);
        emitSteerState(steerLeftPointerIdRef.current !== null, false);
      }
      if (accelPointerIdRef.current === pointerId) {
        accelPointerIdRef.current = null;
        setAccelPressed(false);
        setAccelThrottle(0);
        onVehicleThrottleChange(0);
      }
      if (brakePointerIdRef.current === pointerId) {
        brakePointerIdRef.current = null;
        setBrakePressed(false);
        onVehicleBrakeChange(0);
      }
    };

    const handleGlobalPointerEnd = (event: PointerEvent) => {
      releasePointerById(event.pointerId);
    };

    const handleGlobalTouchCancel = () => {
      // touchcancel 発生時は入力値とノブ位置のみ安全に原点復帰し、UI 描画自体は絶対に消さない
      resetAllActivePointers();
    };

    const handleWindowBlur = () => {
      resetAllActivePointers();
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        resetAllActivePointers();
      }
    };

    const preventSafariGesture = (event: Event) => {
      event.preventDefault();
    };

    window.addEventListener('pointerup', handleGlobalPointerEnd);
    window.addEventListener('pointercancel', handleGlobalPointerEnd);
    window.addEventListener('touchcancel', handleGlobalTouchCancel, {
      passive: true,
    });
    window.addEventListener('blur', handleWindowBlur);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    // iPadOS Safari のマルチタッチ時ピンチ・ジェスチャーによる touchcancel を抑止
    window.addEventListener('gesturestart', preventSafariGesture, {
      passive: false,
    });
    window.addEventListener('gesturechange', preventSafariGesture, {
      passive: false,
    });
    window.addEventListener('gestureend', preventSafariGesture, {
      passive: false,
    });

    return () => {
      window.removeEventListener('pointerup', handleGlobalPointerEnd);
      window.removeEventListener('pointercancel', handleGlobalPointerEnd);
      window.removeEventListener('touchcancel', handleGlobalTouchCancel);
      window.removeEventListener('blur', handleWindowBlur);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('gesturestart', preventSafariGesture);
      window.removeEventListener('gesturechange', preventSafariGesture);
      window.removeEventListener('gestureend', preventSafariGesture);
    };
  }, [
    resetStick,
    resetAllActivePointers,
    emitSteerState,
    onSprintChange,
    onPlaygroundActionChange,
    onVehicleThrottleChange,
    onVehicleBrakeChange,
  ]);

  const updateStickPosition = (clientX: number, clientY: number) => {
    const dx = clientX - stickCenterRef.current.x;
    const dy = clientY - stickCenterRef.current.y;
    const dist = Math.hypot(dx, dy);
    const clampedDist = Math.min(dist, STICK_MAX_RADIUS);
    const angle = Math.atan2(dy, dx);
    const offsetX = dist > 0.001 ? Math.cos(angle) * clampedDist : 0;
    const offsetY = dist > 0.001 ? Math.sin(angle) * clampedDist : 0;

    setKnobOffset({ x: offsetX, y: offsetY });
    onMoveChange(offsetX / STICK_MAX_RADIUS, -offsetY / STICK_MAX_RADIUS);
  };

  const handleStickDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (controlMode !== 'foot') return;
    if (stickPointerIdRef.current !== null) return;
    event.preventDefault();
    event.stopPropagation();

    const base = stickBaseRef.current;
    if (base) {
      const rect = base.getBoundingClientRect();
      stickCenterRef.current = {
        x: rect.left + rect.width * 0.5,
        y: rect.top + rect.height * 0.5,
      };
    } else {
      stickCenterRef.current = { x: event.clientX, y: event.clientY };
    }

    stickPointerIdRef.current = event.pointerId;
    setStickActive(true);
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // ignore
    }
    updateStickPosition(event.clientX, event.clientY);
  };

  const handleStickMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (stickPointerIdRef.current !== event.pointerId) return;
    event.preventDefault();
    updateStickPosition(event.clientX, event.clientY);
  };

  const handleStickUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (stickPointerIdRef.current !== event.pointerId) return;
    event.preventDefault();
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // ignore
    }
    resetStick();
  };

  const handleLookDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (lookPointerIdRef.current !== null) return;
    event.preventDefault();
    lookPointerIdRef.current = event.pointerId;
    lastLookPosRef.current = { x: event.clientX, y: event.clientY };
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // ignore
    }
  };

  const handleLookMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (lookPointerIdRef.current !== event.pointerId) return;
    event.preventDefault();
    const dx = event.clientX - lastLookPosRef.current.x;
    const dy = event.clientY - lastLookPosRef.current.y;
    lastLookPosRef.current = { x: event.clientX, y: event.clientY };
    onLookDelta(dx, dy);
  };

  const handleLookUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (lookPointerIdRef.current !== event.pointerId) return;
    event.preventDefault();
    lookPointerIdRef.current = null;
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // ignore
    }
  };

  const handleSprintDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (controlMode !== 'foot') return;
    if (sprintPointerIdRef.current !== null) return;
    event.preventDefault();
    event.stopPropagation();
    sprintPointerIdRef.current = event.pointerId;
    setSprintPressed(true);
    onSprintChange(true);
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // ignore
    }
  };

  const handleSprintUp = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (sprintPointerIdRef.current !== event.pointerId) return;
    event.preventDefault();
    event.stopPropagation();
    sprintPointerIdRef.current = null;
    setSprintPressed(false);
    onSprintChange(false);
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // ignore
    }
  };

  const handleJumpDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (controlMode !== 'foot') return;
    event.preventDefault();
    event.stopPropagation();
    setJumpPressed(true);
    onJump();
  };

  const handleJumpUp = (event: ReactPointerEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setJumpPressed(false);
  };

  const handleInteractDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    onInteract();
  };

  const handleSteerLeftDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (!isDriveControlsActive) return;
    if (steerLeftPointerIdRef.current !== null) return;
    event.preventDefault();
    event.stopPropagation();
    steerLeftPointerIdRef.current = event.pointerId;
    setSteerLeftPressed(true);
    emitSteerState(true, steerRightPointerIdRef.current !== null);
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // ignore
    }
  };

  const handleSteerLeftUp = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (steerLeftPointerIdRef.current !== event.pointerId) return;
    event.preventDefault();
    event.stopPropagation();
    steerLeftPointerIdRef.current = null;
    setSteerLeftPressed(false);
    emitSteerState(false, steerRightPointerIdRef.current !== null);
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // ignore
    }
  };

  const handleSteerRightDown = (
    event: ReactPointerEvent<HTMLButtonElement>,
  ) => {
    if (!isDriveControlsActive) return;
    if (steerRightPointerIdRef.current !== null) return;
    event.preventDefault();
    event.stopPropagation();
    steerRightPointerIdRef.current = event.pointerId;
    setSteerRightPressed(true);
    emitSteerState(steerLeftPointerIdRef.current !== null, true);
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // ignore
    }
  };

  const handleSteerRightUp = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (steerRightPointerIdRef.current !== event.pointerId) return;
    event.preventDefault();
    event.stopPropagation();
    steerRightPointerIdRef.current = null;
    setSteerRightPressed(false);
    emitSteerState(steerLeftPointerIdRef.current !== null, false);
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // ignore
    }
  };

  const handleSpeedModeDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (controlMode !== 'vehicle') return;
    event.preventDefault();
    event.stopPropagation();
    onCycleVehicleSpeedMode();
  };

  const handleBellDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (controlMode !== 'vehicle') return;
    event.preventDefault();
    event.stopPropagation();
    onRingBicycleBell();
  };

  const handleStreetInteractDown = (
    event: ReactPointerEvent<HTMLButtonElement>,
  ) => {
    if (controlMode !== 'foot') return;
    event.preventDefault();
    event.stopPropagation();
    onStreetInteract();
  };

  const handlePlaygroundInteractDown = (
    event: ReactPointerEvent<HTMLButtonElement>,
  ) => {
    if (controlMode !== 'foot') return;
    event.preventDefault();
    event.stopPropagation();
    onPlaygroundInteract();
  };

  const handleHomeGarageInteractDown = (
    event: ReactPointerEvent<HTMLButtonElement>,
  ) => {
    event.preventDefault();
    event.stopPropagation();
    onHomeGarageInteract();
  };

  const handleNpcTalkDown = (
    event: ReactPointerEvent<HTMLButtonElement>,
  ) => {
    if (controlMode !== 'foot') return;
    event.preventDefault();
    event.stopPropagation();
    onNpcTalk();
  };

  const handleAtmInteractDown = (
    event: ReactPointerEvent<HTMLButtonElement>,
  ) => {
    if (controlMode !== 'foot') return;
    event.preventDefault();
    event.stopPropagation();
    onAtmInteract();
  };

  const handleKonbiniShelfInteractDown = (
    event: ReactPointerEvent<HTMLButtonElement>,
  ) => {
    if (controlMode !== 'foot') return;
    event.preventDefault();
    event.stopPropagation();
    onKonbiniShelfInteract();
  };

  const handleKonbiniShopInteractDown = (
    event: ReactPointerEvent<HTMLButtonElement>,
  ) => {
    if (controlMode !== 'foot') return;
    event.preventDefault();
    event.stopPropagation();
    onKonbiniShopInteract();
  };

  const handleTrainInteractDown = (
    event: ReactPointerEvent<HTMLButtonElement>,
  ) => {
    if (controlMode !== 'foot') return;
    event.preventDefault();
    event.stopPropagation();
    onTrainInteract();
  };

  const handleCruiseInteractDown = (
    event: ReactPointerEvent<HTMLButtonElement>,
  ) => {
    if (controlMode !== 'foot') return;
    event.preventDefault();
    event.stopPropagation();
    onCruiseInteract();
  };

  const handlePlaygroundActionDown = (
    event: ReactPointerEvent<HTMLButtonElement>,
  ) => {
    if (controlMode !== 'foot' || !playground.isPlaying) return;
    if (playgroundActionPointerIdRef.current !== null) return;
    event.preventDefault();
    event.stopPropagation();
    playgroundActionPointerIdRef.current = event.pointerId;
    setPlaygroundActionPressed(true);
    onPlaygroundActionChange(true);
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // ignore
    }
  };

  const handlePlaygroundActionUp = (
    event: ReactPointerEvent<HTMLButtonElement>,
  ) => {
    if (playgroundActionPointerIdRef.current !== event.pointerId) return;
    event.preventDefault();
    event.stopPropagation();
    playgroundActionPointerIdRef.current = null;
    setPlaygroundActionPressed(false);
    onPlaygroundActionChange(false);
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // ignore
    }
  };

  const handleHornDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (controlMode !== 'vehicle') return;
    event.preventDefault();
    event.stopPropagation();
    onHorn();
  };

  const handleAccelDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (!isDriveControlsActive) return;
    if (accelPointerIdRef.current !== null) return;
    event.preventDefault();
    event.stopPropagation();

    const rect = event.currentTarget.getBoundingClientRect();
    accelRectRef.current = { top: rect.top, height: rect.height };
    const throttle = computeVariableThrottle(
      event.clientY,
      accelRectRef.current,
    );

    accelPointerIdRef.current = event.pointerId;
    setAccelPressed(true);
    setAccelThrottle(throttle);
    onVehicleThrottleChange(throttle);
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // ignore
    }
  };

  const handleAccelMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (accelPointerIdRef.current !== event.pointerId) return;
    event.preventDefault();
    event.stopPropagation();
    const throttle = computeVariableThrottle(
      event.clientY,
      accelRectRef.current,
    );
    setAccelThrottle(throttle);
    onVehicleThrottleChange(throttle);
  };

  const handleAccelUp = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (accelPointerIdRef.current !== event.pointerId) return;
    event.preventDefault();
    event.stopPropagation();
    accelPointerIdRef.current = null;
    setAccelPressed(false);
    setAccelThrottle(0);
    onVehicleThrottleChange(0);
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // ignore
    }
  };

  const handleBrakeDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (!isDriveControlsActive) return;
    if (brakePointerIdRef.current !== null) return;
    event.preventDefault();
    event.stopPropagation();
    brakePointerIdRef.current = event.pointerId;
    setBrakePressed(true);
    onVehicleBrakeChange(1);
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // ignore
    }
  };

  const handleBrakeUp = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (brakePointerIdRef.current !== event.pointerId) return;
    event.preventDefault();
    event.stopPropagation();
    brakePointerIdRef.current = null;
    setBrakePressed(false);
    onVehicleBrakeChange(0);
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // ignore
    }
  };

  const isFootMode = controlMode === 'foot';
  const isVehicleMode = controlMode === 'vehicle';
  const isBicycle = activeVehicleType === 'bicycle';
  const hideDurabilityGauge = activeVehicleDamageImmune || isBicycle;

  return (
    <div
      className="touch-layer"
      data-touch-device={isTouchDeviceRef.current ? 'true' : 'false'}
      data-control-mode={controlMode}
      aria-label="Touch Controls"
    >
      {/* 画面右半分ドラッグ: カメラ回転（クルーズ中は全画面ドラッグ見回し対応） */}
      <div
        className={`camera-drag-zone${baysideCruise.isCruising ? ' is-cruise-full' : ''}`}
        onPointerDown={handleLookDown}
        onPointerMove={handleLookMove}
        onPointerUp={handleLookUp}
        onPointerCancel={handleLookUp}
        onLostPointerCapture={handleLookUp}
      />

      {/* 徒歩モード UI（常時マウント・opacity:0 廃止・ベースリング＆ノブ固定表示・クルーズ/双眼鏡/水上バイク中は非表示） */}
      <div
        className={`touch-mode-panel ${isFootMode && !baysideCruise.isCruising && !islandPlay.binocularsActive && !isWatercraftRiding && !isFishingActive ? 'is-mode-active' : 'is-mode-inactive'}`}
        aria-hidden={!isFootMode || baysideCruise.isCruising || islandPlay.binocularsActive || isWatercraftRiding || isFishingActive}
      >
        {/* 徒歩: 画面左下 移動バーチャルスティック */}
        <div
          ref={stickBaseRef}
          className={`virtual-stick-base${stickActive ? ' is-active' : ''}`}
          onPointerDown={handleStickDown}
          onPointerMove={handleStickMove}
          onPointerUp={handleStickUp}
          onPointerCancel={handleStickUp}
          onLostPointerCapture={handleStickUp}
          role="slider"
          aria-label="Movement Stick"
          aria-valuemin={-1}
          aria-valuemax={1}
          aria-valuenow={
            Math.round(
              (Math.hypot(knobOffset.x, knobOffset.y) / STICK_MAX_RADIUS) * 100,
            ) / 100
          }
        >
          <div className="virtual-stick-ring" />
          <div
            className="virtual-stick-knob"
            style={{
              transform: `translate3d(${knobOffset.x}px, ${knobOffset.y}px, 0)`,
            }}
          />
        </div>

        {/* PHASE 6-BUDDY1: カッチョふれあいミニボタン（左下スティック右横の安全空き領域・運転/釣り/水上バイク/双眼鏡/モーダル中は自動非表示） */}
        {buddyEnabled &&
          isFootMode &&
          !playground.isPlaying &&
          !npcDialogue.active &&
          !baysideCruise.isCruising &&
          !baysideCruise.ticketModalOpen &&
          !trainTransit.isInTransit &&
          !trainTransit.ticketModalOpen &&
          !islandPlay.binocularsActive &&
          !islandPlay.bookOpen &&
          islandPlay.discoveryCard === null &&
          !islandPlay.watercraft.menuOpen &&
          !isWatercraftRiding &&
          !isFishingActive &&
          islandPlay.fishing.modalTab === 'none' &&
          !islandPlay.kuroshio.notebookOpen &&
          islandPlay.kuroshio.eventModal === null &&
          !islandPlay.kuroshio.puzzleOpen &&
          !islandPlay.kuroshio.unlockCinematicActive &&
          !islandPlay.kuroshio.newspaperOpen &&
          !islandPlay.kuroshio.tvNewsOpen &&
          !bank.modalOpen &&
          !konbiniShop.modalOpen &&
          !streetLife.isSittingOnBench &&
          !homeGarage.isSittingOnHomeSeat &&
          !homeGarage.isShowerActive && (
            <div
              className="buddy-action-cluster"
              aria-label="カッチョ ふれあいボタン"
            >
              <button
                type="button"
                className="buddy-mini-btn is-pet"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  onBuddyPet();
                }}
                aria-label="カッチョを なでる (K)"
                title="カッチョを なでる（K）"
              >
                <span className="buddy-mini-icon" aria-hidden="true">
                  ✋
                </span>
                <span className="buddy-mini-label">なでる</span>
              </button>
              <button
                type="button"
                className="buddy-mini-btn is-talk"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  onBuddyTalk();
                }}
                aria-label="カッチョと はなす (L)"
                title="カッチョと はなす（L）"
              >
                <span className="buddy-mini-icon" aria-hidden="true">
                  💬
                </span>
                <span className="buddy-mini-label">はなす</span>
              </button>
            </div>
          )}

        {/* 徒歩: 車両近接時の乗車ボタン */}
        {isFootMode && !playground.isPlaying && !npcDialogue.active && canEnterVehicle && (
          <button
            type="button"
            className="interact-btn interact-btn-enter"
            onPointerDown={handleInteractDown}
            aria-label="Enter Vehicle"
          >
            <span className="interact-btn-main">乗る</span>
            <span className="interact-btn-key">
              {nearbyVehicleName ? `${nearbyVehicleName} (E/F)` : 'E / F'}
            </span>
          </button>
        )}

        {/* 5-F2 / 6-BAYSIDE-LIFE1: 徒歩 犬なで / 自販機購入 / ベンチ・テラス席座る・立つ コンテキストボタン */}
        {isFootMode &&
          !playground.isPlaying &&
          !npcDialogue.active &&
          !baysideCruise.isCruising &&
          !baysideCruise.ticketModalOpen &&
          !trainTransit.isInTransit &&
          !trainTransit.ticketModalOpen &&
          !islandPlay.binocularsActive &&
          !islandPlay.bookOpen &&
          islandPlay.discoveryCard === null &&
          streetLife.promptKind !== 'none' && (
            <button
              type="button"
              className={`street-interact-btn is-kind-${streetLife.promptKind}${
                canEnterVehicle ||
                baysideCruise.nearbyKind !== 'none' ||
                trainTransit.nearbyKind !== 'none' ||
                islandPlay.nearbyTreasureId !== null ||
                islandPlay.nearbyBinoculars
                  ? ' is-stacked-above-enter'
                  : ''
              }`}
              onPointerDown={handleStreetInteractDown}
              aria-label={streetLife.promptLabel}
            >
              <span className="street-interact-main">{streetLife.promptLabel}</span>
              {streetLife.promptSubLabel && (
                <span className="street-interact-sub">{streetLife.promptSubLabel}</span>
              )}
            </button>
          )}

        {/* 6-ISLAND1b: しおかぜじま 宝物至近ボタン */}
        {isFootMode &&
          !playground.isPlaying &&
          !npcDialogue.active &&
          !baysideCruise.isCruising &&
          !baysideCruise.ticketModalOpen &&
          !trainTransit.isInTransit &&
          !trainTransit.ticketModalOpen &&
          !islandPlay.binocularsActive &&
          !islandPlay.bookOpen &&
          islandPlay.discoveryCard === null &&
          islandPlay.nearbyTreasureId !== null && (
            <button
              type="button"
              className="island-treasure-interact-btn"
              onPointerDown={(e) => {
                e.stopPropagation();
                e.preventDefault();
                onInspectIslandTreasure();
              }}
              aria-label={islandPlay.nearbyTreasureVerb || 'たからを しらべる'}
            >
              <span className="street-interact-main">
                {islandPlay.nearbyTreasureVerb === 'たからばこを あける'
                  ? '🏴‍☠️ たからばこを あける'
                  : '💎 たからを しらべる'}
              </span>
              <span className="street-interact-sub">
                {islandPlay.nearbyTreasureName
                  ? `${islandPlay.nearbyTreasureName} (E/F)`
                  : 'E / F'}
              </span>
            </button>
          )}

        {/* 6-ISLAND1b: しおかぜ灯台 双眼鏡ボタン */}
        {isFootMode &&
          !playground.isPlaying &&
          !npcDialogue.active &&
          !baysideCruise.isCruising &&
          !baysideCruise.ticketModalOpen &&
          !trainTransit.isInTransit &&
          !trainTransit.ticketModalOpen &&
          !islandPlay.binocularsActive &&
          !islandPlay.bookOpen &&
          islandPlay.discoveryCard === null &&
          !islandPlay.kuroshio.notebookOpen &&
          islandPlay.kuroshio.eventModal === null &&
          !islandPlay.kuroshio.puzzleOpen &&
          !islandPlay.kuroshio.unlockCinematicActive &&
          !islandPlay.kuroshio.newspaperOpen &&
          !islandPlay.kuroshio.tvNewsOpen &&
          islandPlay.nearbyBinoculars && (
            <button
              type="button"
              className={`island-binoculars-interact-btn${
                islandPlay.nearbyTreasureId !== null ? ' is-stacked-1' : ''
              }`}
              onPointerDown={(e) => {
                e.stopPropagation();
                e.preventDefault();
                onEnterIslandBinoculars();
              }}
              aria-label="そうがんきょうを のぞく"
            >
              <span className="street-interact-main">🔭 そうがんきょうを のぞく</span>
              <span className="street-interact-sub">
                ふじさん・サメ・いりえ を みる (E/F)
              </span>
            </button>
          )}

        {/* 6-ISLAND3a / 3c / 3d: 黒潮号ミステリー 展示スタンド／記念ボード／夜の森石碑／封印石碑／宝物庫／竹芝＆街ボードボタン */}
        {isFootMode &&
          !playground.isPlaying &&
          !npcDialogue.active &&
          !baysideCruise.isCruising &&
          !baysideCruise.ticketModalOpen &&
          !trainTransit.isInTransit &&
          !trainTransit.ticketModalOpen &&
          !islandPlay.binocularsActive &&
          !islandPlay.bookOpen &&
          islandPlay.discoveryCard === null &&
          !islandPlay.watercraft.menuOpen &&
          !isWatercraftRiding &&
          !isFishingActive &&
          islandPlay.fishing.modalTab === 'none' &&
          !islandPlay.kuroshio.notebookOpen &&
          islandPlay.kuroshio.eventModal === null &&
          !islandPlay.kuroshio.puzzleOpen &&
          !islandPlay.kuroshio.unlockCinematicActive &&
          !islandPlay.kuroshio.newspaperOpen &&
          !islandPlay.kuroshio.tvNewsOpen &&
          islandPlay.kuroshio.nearbyKind !== 'none' && (
            <button
              type="button"
              className={`island-kuroshio-interact-btn${
                islandPlay.nearbyTreasureId !== null || islandPlay.nearbyBinoculars
                  ? ' is-stacked-1'
                  : ''
              }`}
              onPointerDown={(e) => {
                e.stopPropagation();
                e.preventDefault();
                onInteractKuroshio();
              }}
              aria-label={islandPlay.kuroshio.nearbyVerb || 'しらべる'}
            >
              <span className="street-interact-main">
                {islandPlay.kuroshio.nearbyKind === 'takeshiba_board' ||
                islandPlay.kuroshio.nearbyKind === 'city_news_vision'
                  ? '📰 ごうがい を よむ'
                  : islandPlay.kuroshio.nearbyKind === 'prologue_stand'
                    ? islandPlay.kuroshio.stage === 'completed'
                      ? '📰 ごうがい を よむ'
                      : '📜 きろく を よむ'
                    : islandPlay.kuroshio.nearbyKind === 'forest_stone'
                      ? '🪨 せきひ を しらべる'
                      : islandPlay.kuroshio.stage === 'completed'
                        ? '👑 ほうもつこ を みる'
                        : islandPlay.kuroshio.stage === 'final_vault'
                          ? '🔓 ふういん を とく'
                          : '⚓ ふういん を しらべる'}
              </span>
              <span className="street-interact-sub">
                {islandPlay.kuroshio.nearbyLabel} (E/F)
              </span>
            </button>
          )}

        {/* 6-ISLAND2a: 桟橋 水上バイク係留ドック搭乗ボタン */}
        {isFootMode &&
          !playground.isPlaying &&
          !npcDialogue.active &&
          !baysideCruise.isCruising &&
          !baysideCruise.ticketModalOpen &&
          !trainTransit.isInTransit &&
          !trainTransit.ticketModalOpen &&
          !islandPlay.binocularsActive &&
          !islandPlay.bookOpen &&
          islandPlay.discoveryCard === null &&
          !islandPlay.watercraft.menuOpen &&
          !isWatercraftRiding &&
          islandPlay.watercraft.nearbyDock && (
            <button
              type="button"
              className="island-watercraft-interact-btn"
              onPointerDown={(e) => {
                e.stopPropagation();
                e.preventDefault();
                onOpenIslandWatercraftMenu();
              }}
              aria-label="すいじょうバイクに のる"
            >
              <span className="street-interact-main">🚤 すいじょうバイクに のる</span>
              <span className="street-interact-sub">
                フリーライド ＆ 3コース チャレンジ (E/F)
              </span>
            </button>
          )}

        {/* 6-ISLAND2b: つりぐや・うみべBBQ・3釣りスポット 近接ボタン */}
        {isFootMode &&
          !playground.isPlaying &&
          !npcDialogue.active &&
          !baysideCruise.isCruising &&
          !baysideCruise.ticketModalOpen &&
          !trainTransit.isInTransit &&
          !trainTransit.ticketModalOpen &&
          !islandPlay.binocularsActive &&
          !islandPlay.bookOpen &&
          islandPlay.discoveryCard === null &&
          !islandPlay.watercraft.menuOpen &&
          !isWatercraftRiding &&
          !isFishingActive &&
          islandPlay.fishing.modalTab === 'none' &&
          islandPlay.fishing.nearbyKind !== 'none' && (
            <button
              type="button"
              className={`island-fishing-interact-btn is-kind-${islandPlay.fishing.nearbyKind}${
                islandPlay.watercraft.nearbyDock ? ' is-stacked-1' : ''
              }`}
              onPointerDown={(e) => {
                e.stopPropagation();
                e.preventDefault();
                if (islandPlay.fishing.nearbyKind === 'shop') {
                  onOpenIslandFishingModal('shop');
                } else if (islandPlay.fishing.nearbyKind === 'bbq') {
                  onOpenIslandFishingModal('bbq');
                } else {
                  onStartIslandFishing();
                }
              }}
              aria-label={islandPlay.fishing.nearbySpotLabel || 'うみづり'}
            >
              <span className="street-interact-main">
                {islandPlay.fishing.nearbyKind === 'shop'
                  ? '🎣 しおかぜ つりぐや'
                  : islandPlay.fishing.nearbyKind === 'bbq'
                    ? '🔥 うみべ BBQ キッチン'
                    : '🎣 つりを はじめる！'}
              </span>
              <span className="street-interact-sub">
                {islandPlay.fishing.nearbyKind === 'shop'
                  ? 'レンタル・こうにゅう・かいとり・すいぞくかん (E/F)'
                  : islandPlay.fishing.nearbyKind === 'bbq'
                    ? 'つった さかな を やいて バフ ゲット！ (E/F)'
                    : `${islandPlay.fishing.nearbySpotLabel} (E/F)`}
              </span>
            </button>
          )}

        {/* 5-F3c-2: 公園遊具 近接インタラクトボタン（ブランコ・すべり台・スプリング木馬） */}
        {isFootMode &&
          !playground.isPlaying &&
          !npcDialogue.active &&
          playground.promptKind !== null && (
            <button
              type="button"
              className={`playground-interact-btn is-kind-${playground.promptKind}${
                canEnterVehicle && streetLife.promptKind !== 'none'
                  ? ' is-stacked-2'
                  : canEnterVehicle || streetLife.promptKind !== 'none'
                    ? ' is-stacked-1'
                    : ''
              }`}
              onPointerDown={handlePlaygroundInteractDown}
              aria-label={playground.promptLabel}
            >
              <span className="street-interact-main">{playground.promptLabel}</span>
              {playground.promptSubLabel && (
                <span className="street-interact-sub">{playground.promptSubLabel}</span>
              )}
            </button>
          )}

        {/* 5-HOME1 / 5-HOME3: 主人公の自宅ベッド・生活ギミック（TV/水道/冷蔵庫/トイレ/浴室）・マイガレージ管理ボタン（徒歩時） */}
        {isFootMode &&
          !playground.isPlaying &&
          !npcDialogue.active &&
          homeGarage.promptKind !== 'none' &&
          homeGarage.promptKind !== 'garage_store' && (
            <button
              type="button"
              className={`home-interact-btn is-kind-${homeGarage.promptKind}${
                canEnterVehicle ? ' is-stacked-above-enter' : ''
              }`}
              onPointerDown={handleHomeGarageInteractDown}
              aria-label={homeGarage.promptLabel}
            >
              <span className="street-interact-main">{homeGarage.promptLabel}</span>
              {homeGarage.promptSubLabel && (
                <span className="street-interact-sub">{homeGarage.promptSubLabel}</span>
              )}
            </button>
          )}

        {/* 5-NPC3a / 6-BAYSIDE-LIFE1: NPC近接時の「はなす / 話しかける」ボタン（他ボタンと非重複段違い配置） */}
        {isFootMode &&
          !playground.isPlaying &&
          !npcDialogue.active &&
          !baysideCruise.isCruising &&
          !baysideCruise.ticketModalOpen &&
          !trainTransit.isInTransit &&
          !trainTransit.ticketModalOpen &&
          !islandPlay.binocularsActive &&
          !islandPlay.bookOpen &&
          islandPlay.discoveryCard === null &&
          npcDialogue.canTalk && (
            <button
              type="button"
              className={`npc-talk-btn${
                npcDialogue.nearbyNpcKind === 'important' ? ' is-important' : ''
              }${
                (canEnterVehicle ? 1 : 0) +
                  (streetLife.promptKind !== 'none' ? 1 : 0) +
                  (playground.promptKind !== null ? 1 : 0) +
                  (homeGarage.promptKind !== 'none' &&
                  homeGarage.promptKind !== 'garage_store'
                    ? 1
                    : 0) +
                  (baysideCruise.nearbyKind !== 'none' ? 1 : 0) +
                  (trainTransit.nearbyKind !== 'none' ? 1 : 0) +
                  (islandPlay.nearbyTreasureId !== null ? 1 : 0) +
                  (islandPlay.nearbyBinoculars ? 1 : 0) >=
                2
                  ? ' is-stacked-2'
                  : canEnterVehicle ||
                      streetLife.promptKind !== 'none' ||
                      playground.promptKind !== null ||
                      baysideCruise.nearbyKind !== 'none' ||
                      trainTransit.nearbyKind !== 'none' ||
                      islandPlay.nearbyTreasureId !== null ||
                      islandPlay.nearbyBinoculars ||
                      (homeGarage.promptKind !== 'none' &&
                        homeGarage.promptKind !== 'garage_store')
                    ? ' is-stacked-1'
                    : ''
              }`}
              onPointerDown={handleNpcTalkDown}
              aria-label={`${npcDialogue.nearbySpeakerName}に話しかける`}
            >
              <span className="street-interact-main">
                {npcDialogue.nearbyNpcKind === 'important' &&
                npcDialogue.nearbySpeakerName
                  ? `💬 ${npcDialogue.nearbySpeakerName}に話しかける`
                  : trainTransit.activeArea === 'takeshiba' ||
                      trainTransit.activeArea === 'island'
                    ? '💬 はなす'
                    : '💬 話しかける'}
              </span>
              <span className="street-interact-sub">
                {npcDialogue.nearbySpeakerName
                  ? `${npcDialogue.nearbySpeakerName} (E/F)`
                  : 'E / F'}
              </span>
            </button>
          )}

        {/* 5-ATM1: 北通りコンビニ店内 ATM 近接時の「ATMを使う」ボタン */}
        {isFootMode &&
          !playground.isPlaying &&
          !npcDialogue.active &&
          !bank.modalOpen &&
          !konbiniShop.modalOpen &&
          bank.canUseAtm && (
            <button
              type="button"
              className={`atm-interact-btn${
                npcDialogue.canTalk || canEnterVehicle ? ' is-stacked-1' : ''
              }`}
              onPointerDown={handleAtmInteractDown}
              aria-label="ATMを使う"
            >
              <span className="street-interact-main">🏧 ATMを使う</span>
              <span className="street-interact-sub">北通りコンビニ 銀行ATM</span>
            </button>
          )}

        {/* 5-KONBINI3a: 北通りコンビニ店内 陳列棚ゾーン接近時の「棚を見る」ボタン */}
        {(() => {
          const shelfZone =
            isFootMode &&
            !playground.isPlaying &&
            !npcDialogue.active &&
            !bank.modalOpen &&
            !konbiniShop.modalOpen &&
            !konbiniShop.canOpenShop &&
            !bank.canUseAtm
              ? getKonbiniShelfZone(konbiniShop.nearbyShelfZoneId)
              : null;
          if (!shelfZone) return null;
          return (
            <button
              type="button"
              className={`konbini-shelf-interact-btn${
                npcDialogue.canTalk || canEnterVehicle ? ' is-stacked-1' : ''
              }`}
              onPointerDown={handleKonbiniShelfInteractDown}
              aria-label={shelfZone.promptLabel}
            >
              <span className="street-interact-main">{shelfZone.promptLabel}</span>
              <span className="street-interact-sub">{shelfZone.promptSubLabel}</span>
            </button>
          );
        })()}

        {/* 5-KONBINI2 / 5-KONBINI3a: 北通りコンビニ店内 レジ前接近時の状況連動ボタン */}
        {isFootMode &&
          !playground.isPlaying &&
          !npcDialogue.active &&
          !bank.modalOpen &&
          !konbiniShop.modalOpen &&
          konbiniShop.canOpenShop && (
            <button
              type="button"
              className={`konbini-shop-interact-btn${
                konbiniShop.basketTotalCount > 0 ? ' is-has-basket' : ''
              }${
                bank.canUseAtm || npcDialogue.canTalk || canEnterVehicle
                  ? ' is-stacked-1'
                  : ''
              }`}
              onPointerDown={handleKonbiniShopInteractDown}
              aria-label={
                konbiniShop.basketTotalCount > 0
                  ? `レジで会計する（${konbiniShop.basketTotalCount}点・${formatYen(konbiniShop.basketTotalYen)}）`
                  : 'もちもの／レジ'
              }
            >
              <span className="street-interact-main">
                {konbiniShop.basketTotalCount > 0
                  ? `💴 レジで会計する（${konbiniShop.basketTotalCount}点・${formatYen(konbiniShop.basketTotalYen)}）`
                  : '🛒 もちもの／レジ'}
              </span>
              <span className="street-interact-sub">北通りコンビニ レジ</span>
            </button>
          )}

        {/* 6-TRAIN1b: 駅券売機／自動改札／動く電車乗車ポイント近接時の操作ボタン */}
        {isFootMode &&
          !playground.isPlaying &&
          !npcDialogue.active &&
          !bank.modalOpen &&
          !konbiniShop.modalOpen &&
          !trainTransit.ticketModalOpen &&
          !trainTransit.isInTransit &&
          trainTransit.nearbyKind !== 'none' && (() => {
            const hasTicket = trainTransit.currentDirectionTickets > 0;
            const isTrainStopped =
              trainTransit.stationTrainState === 'stopped' ||
              trainTransit.stationTrainState === 'arrived_stay';
            const isReadyBoard =
              trainTransit.nearbyKind === 'train_boarding' &&
              hasTicket &&
              isTrainStopped;
            const isWaitingTrain =
              trainTransit.nearbyKind === 'train_boarding' &&
              hasTicket &&
              !isTrainStopped;

            let mainText = '';
            let subText = '';
            let ariaText = '';

            if (trainTransit.nearbyKind === 'ticket_machine') {
              mainText = `🎫 ① きっぷを かう（${formatYen(trainTransit.ticketFareYen)}）`;
              subText = `${trainTransit.currentTicketLabel} (E/F)`;
              ariaText = '券売機できっぷを買う';
            } else if (trainTransit.nearbyKind === 'ticket_gate') {
              if (hasTicket) {
                mainText = '🚪 ② かいさつを とおる（ピッ！）';
                subText = `🎫 ${trainTransit.currentTicketLabel} (E/F)`;
                ariaText = '自動改札を通る';
              } else {
                mainText = '🚪 ② きっぷを かってね！';
                subText = 'すぐよこの ① きっぷうりば で かえるよ';
                ariaText = 'きっぷが必要です';
              }
            } else {
              // train_boarding
              if (isReadyBoard) {
                mainText = `🚃 ③ ${trainTransit.currentTicketLabel} に のる！`;
                subText = `🎫 きっぷ ${trainTransit.currentDirectionTickets}まい (E/F)`;
                ariaText = `${trainTransit.currentTicketLabel}の電車に乗る`;
              } else if (isWaitingTrain) {
                mainText = '🚃 でんしゃが まもなく つきます…';
                subText = 'ホームで すこし まってね';
                ariaText = '電車がまもなく到着します';
              } else {
                mainText = '🚃 でんしゃに のる（きっぷが ひつよう）';
                subText = '① きっぷうりば で かってね';
                ariaText = 'きっぷを購入してください';
              }
            }

            return (
              <button
                type="button"
                className={`train-interact-btn${
                  isReadyBoard
                    ? ' is-ready-board'
                    : isWaitingTrain
                      ? ' is-waiting-train'
                      : ''
                }`}
                onPointerDown={handleTrainInteractDown}
                aria-label={ariaText}
              >
                <span className="street-interact-main">{mainText}</span>
                <span className="street-interact-sub">{subText}</span>
              </button>
            );
          })()}

        {/* 6-BAYSIDE2: 竹芝ふなつきば 乗船券売所／遊覧船乗船ポイント近接時の操作ボタン */}
        {isFootMode &&
          !playground.isPlaying &&
          !npcDialogue.active &&
          !bank.modalOpen &&
          !konbiniShop.modalOpen &&
          !trainTransit.ticketModalOpen &&
          !trainTransit.isInTransit &&
          !baysideCruise.ticketModalOpen &&
          !baysideCruise.isCruising &&
          !islandPlay.binocularsActive &&
          !islandPlay.bookOpen &&
          islandPlay.discoveryCard === null &&
          baysideCruise.nearbyKind !== 'none' && (() => {
            const kind = baysideCruise.nearbyKind;
            const isBooth = kind === 'ticket_booth';
            const isIslandDesk = kind === 'island_ticket_desk';
            const isIslandBoard = kind === 'island_boarding';
            const hasCruiseTicket = isIslandBoard
              ? baysideCruise.islandReturnTickets > 0
              : baysideCruise.tickets > 0;
            const isReadyBoard = !isBooth && !isIslandDesk && hasCruiseTicket;
            const isNightNext =
              baysideCruise.nextBoardingCourseId === 'night_fireworks';
            const isIslandNext =
              baysideCruise.nextBoardingCourseId === 'island_ferry';
            const courseShortLabel = isNightNext
              ? '🎆 やけい＆はなび'
              : isIslandNext
                ? '🏝️ しおかぜじま'
                : '🐬 イルカ＆クジラ';
            const mainText = isBooth
              ? `⚓ ゆうらんせん・しま航路（${formatYen(baysideCruise.ticketFareYen)}）`
              : isIslandDesk
                ? `🎫 たけしば ゆき きっぷ（${formatYen(baysideCruise.ticketFareYen)}）`
                : isIslandBoard
                  ? isReadyBoard
                    ? '🚢 たけしば へ かえる！'
                    : '🚢 たけしば ゆき（きっぷが ひつよう）'
                  : isReadyBoard
                    ? `⛵ ふねに のる！（${courseShortLabel}）`
                    : '⛵ ふねに のる（チケットが ひつよう）';
            const subText = isBooth
              ? '3コースえらべる きっぷうりば (E/F)'
              : isIslandDesk
                ? 'しまの あんないじょ / むりょうきっぷあり (E/F)'
                : isIslandBoard
                  ? isReadyBoard
                    ? `かえりきっぷ ${baysideCruise.islandReturnTickets}まい (E/F)`
                    : 'しまの あんないじょ で もらってね'
                  : isReadyBoard
                    ? isNightNext
                      ? `よる に きりかえ出航！ チケット ${baysideCruise.tickets}まい (E/F)`
                      : isIslandNext
                        ? `しおかぜじま へ しゅっぱつ！ チケット ${baysideCruise.tickets}まい (E/F)`
                        : `🐬 イルカ＆クジラびん！ チケット ${baysideCruise.tickets}まい (E/F)`
                    : 'さんばし いりぐち で かってね';
            const ariaText = isBooth
              ? 'ゆうらんせん・しま航路チケットを買う'
              : isIslandDesk
                ? 'たけしば行きのきっぷを買う'
                : isIslandBoard
                  ? 'たけしば行きの船に乗る'
                  : '船に乗る';
            return (
              <button
                type="button"
                className={`train-interact-btn cruise-interact-btn${
                  isReadyBoard ? ' is-ready-board' : ''
                }`}
                onPointerDown={handleCruiseInteractDown}
                aria-label={ariaText}
              >
                <span className="street-interact-main">{mainText}</span>
                <span className="street-interact-sub">{subText}</span>
              </button>
            );
          })()}

        {/* 5-F3c-2: 公園遊具プレイ中の「おりる」ボタン＆専用操作ボタン（こぐ/ゆらす/加速） */}
        {isFootMode && playground.isPlaying ? (
          <>
            <button
              type="button"
              className="playground-exit-btn"
              onPointerDown={handlePlaygroundInteractDown}
              aria-label="遊具からおりる"
            >
              <span className="street-interact-main">おりる</span>
              <span className="street-interact-sub">
                {playground.activeLabel ? `${playground.activeLabel} (E/F)` : 'E / F'}
              </span>
            </button>

            {playground.actionButtonLabel && (
              <div className="playground-action-wrap">
                <button
                  type="button"
                  className={`playground-action-btn${
                    playgroundActionPressed ? ' is-pressed' : ''
                  }`}
                  onPointerDown={handlePlaygroundActionDown}
                  onPointerUp={handlePlaygroundActionUp}
                  onPointerCancel={handlePlaygroundActionUp}
                  onLostPointerCapture={handlePlaygroundActionUp}
                  aria-label={playground.actionButtonLabel}
                >
                  <span className="playground-action-main">
                    {playground.actionButtonLabel}
                  </span>
                  {playground.actionButtonSub && (
                    <span className="playground-action-sub">
                      {playground.actionButtonSub}
                    </span>
                  )}
                </button>
              </div>
            )}
          </>
        ) : (
          /* 徒歩: 画面右下 ダッシュ・ジャンプボタン */
          <div
            className={`action-buttons${
              streetLife.isSittingOnBench ||
              homeGarage.isSittingOnHomeSeat ||
              homeGarage.isShowerActive
                ? ' is-dimmed'
                : ''
            }`}
          >
            <button
              type="button"
              className={`action-btn action-btn-sprint${sprintPressed ? ' is-pressed' : ''}`}
              onPointerDown={handleSprintDown}
              onPointerUp={handleSprintUp}
              onPointerCancel={handleSprintUp}
              onLostPointerCapture={handleSprintUp}
              aria-label="Dash"
            >
              <span className="action-btn-label">DASH</span>
            </button>

            <button
              type="button"
              className={`action-btn action-btn-jump${jumpPressed ? ' is-pressed' : ''}`}
              onPointerDown={handleJumpDown}
              onPointerUp={handleJumpUp}
              onPointerCancel={handleJumpUp}
              aria-label="Jump"
            >
              <span className="action-btn-label">JUMP</span>
            </button>
          </div>
        )}
      </div>

      {/* 運転モード UI（常時マウント・opacity:0 廃止・左右ステアリング固定表示・水上バイク搭乗中も共用） */}
      <div
        className={`touch-mode-panel ${isDriveControlsActive ? 'is-mode-active' : 'is-mode-inactive'}`}
        aria-hidden={!isDriveControlsActive}
      >
        {/* 運転: 画面左下 左右ステアリングボタン */}
        <div className="drive-steer-group" aria-label="Steering Controls">
          <button
            type="button"
            className={`drive-steer-btn${steerLeftPressed ? ' is-pressed' : ''}`}
            onPointerDown={handleSteerLeftDown}
            onPointerUp={handleSteerLeftUp}
            onPointerCancel={handleSteerLeftUp}
            onLostPointerCapture={handleSteerLeftUp}
            aria-label="Steer Left"
          >
            <span className="drive-steer-arrow">◀</span>
            <span className="drive-steer-sub">LEFT</span>
          </button>

          <button
            type="button"
            className={`drive-steer-btn${steerRightPressed ? ' is-pressed' : ''}`}
            onPointerDown={handleSteerRightDown}
            onPointerUp={handleSteerRightUp}
            onPointerCancel={handleSteerRightUp}
            onLostPointerCapture={handleSteerRightUp}
            aria-label="Steer Right"
          >
            <span className="drive-steer-arrow">▶</span>
            <span className="drive-steer-sub">RIGHT</span>
          </button>
        </div>

        {/* 運転: 画面右下 降車ボタン + ガレージ保管 + 走行モード + デジタルスピードメーター＆耐久度 + ブレーキ/バック + アクセルペダル */}
        <div className="drive-right-controls">
          {isWatercraftControlsActive && (
            <button
              type="button"
              className={`watercraft-boost-btn${sprintPressed || islandPlay.watercraft.isBoosting ? ' is-pressed' : ''}${
                islandPlay.watercraft.boostGauge >= 12 ? ' is-ready' : ' is-low'
              }`}
              onPointerDown={handleSprintDown}
              onPointerUp={handleSprintUp}
              onPointerCancel={handleSprintUp}
              onLostPointerCapture={handleSprintUp}
              aria-label="ターボブースト"
            >
              <span className="watercraft-boost-main">⚡ BOOST</span>
              <span className="watercraft-boost-sub">
                {islandPlay.watercraft.boostGauge}% (Shift)
              </span>
            </button>
          )}

          {isVehicleMode && homeGarage.promptKind === 'garage_store' && (
            <button
              type="button"
              className="drive-garage-store-btn"
              onPointerDown={handleHomeGarageInteractDown}
              aria-label="マイガレージに保管"
            >
              <span className="interact-btn-main">{homeGarage.promptLabel}</span>
              <span className="interact-btn-key">{homeGarage.promptSubLabel}</span>
            </button>
          )}

          {isVehicleMode && (
          <button
            type="button"
            className={`interact-btn interact-btn-exit${
              vehicleDamageState === 'burning'
                ? ' is-emergency'
                : canExitVehicle
                  ? ''
                  : ' is-disabled'
            }`}
            onPointerDown={canExitVehicle ? handleInteractDown : undefined}
            disabled={!canExitVehicle}
            aria-label={vehicleDamageState === 'burning' ? 'Emergency Exit Vehicle' : 'Exit Vehicle'}
          >
            <span className="interact-btn-main">
              {vehicleDamageState === 'burning' ? '脱出！' : '降りる'}
            </span>
            <span className="interact-btn-key">
              {vehicleDamageState === 'burning'
                ? '爆発直前 (E/F)'
                : canExitVehicle
                  ? 'E / F'
                  : '停車で降車'}
            </span>
          </button>
          )}

          {/* 3-F / 5-F1: 自転車乗車時はワンタップ「ベル」ボタン、車・バイク時は走行モード（速度リミッター）切替ボタン */}
          {isVehicleMode &&
            (isBicycle ? (
              <button
                type="button"
                className="drive-bell-btn"
                onPointerDown={handleBellDown}
                aria-label="自転車のベルを鳴らす（チリンチリン）"
              >
                <span className="drive-bell-left">
                  <span className="drive-bell-icon" aria-hidden="true">
                    <svg
                      viewBox="0 0 24 24"
                      width="16"
                      height="16"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.1"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
                      <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                    </svg>
                  </span>
                  <span className="drive-bell-label">ベル</span>
                </span>
                <span className="drive-bell-key">BELL (H)</span>
              </button>
            ) : (
              <button
                type="button"
                className={`drive-speed-mode-btn is-mode-${vehicleSpeedMode.toLowerCase()}`}
                onPointerDown={handleSpeedModeDown}
                aria-label={`走行モード切替 現在 ${vehicleSpeedMode} ${DRIVE_SPEED_MODE_CONFIGS[vehicleSpeedMode].label} 上限 ${vehicleSpeedLimitKmh}km/h`}
              >
                <span className="drive-speed-mode-left">
                  <span className="drive-speed-mode-code">{vehicleSpeedMode}</span>
                  <span className="drive-speed-mode-label">
                    {DRIVE_SPEED_MODE_CONFIGS[vehicleSpeedMode].label}
                  </span>
                </span>
                <span className="drive-speed-mode-limit">
                  {vehicleSpeedLimitKmh} km/h
                </span>
              </button>
            ))}

          {/* 5-F2: 車・バイク乗車中のクラクションボタン（歩行者・ハトへの合図、H キー併設） */}
          {isVehicleMode && !isBicycle && (
            <button
              type="button"
              className="drive-horn-btn"
              onPointerDown={handleHornDown}
              aria-label="クラクションを鳴らす"
            >
              <span className="drive-horn-icon" aria-hidden="true">📣</span>
              <span className="drive-horn-label">クラクション</span>
              <span className="drive-horn-key">H</span>
            </button>
          )}

          {/* 3-C / 5-B / 5-F1: 乗車中のみ画面右下（ペダルUIの上）にデジタル速度計・ギア・（無敵車両除く）車両耐久度インジケーター */}
          {isVehicleMode && (
            <div
              className={`drive-speedometer${
                hideDurabilityGauge ? '' : ` is-health-${vehicleDamageState}`
              }`}
              aria-label={
                hideDurabilityGauge
                  ? `${activeVehicleName ?? 'Vehicle'} Speedometer ${vehicleSpeedKmh} km/h`
                  : `${activeVehicleName ?? 'Vehicle'} Speedometer ${vehicleSpeedKmh} km/h, Vehicle durability ${vehicleHp}%`
              }
            >
              {activeVehicleName && (
                <div className="drive-vehicle-name" title={activeVehicleName}>
                  {activeVehicleName}
                </div>
              )}
              <div className="drive-speedometer-row">
                <span
                  className={`drive-gear drive-gear-${vehicleGear.toLowerCase()}`}
                >
                  {vehicleGear}
                </span>
                <span className="drive-speed-value">{vehicleSpeedKmh}</span>
                <span className="drive-speed-unit">km/h</span>
              </div>
              <div className="drive-speed-bar" aria-hidden="true">
                <div
                  className={`drive-speed-bar-fill drive-speed-bar-${vehicleGear.toLowerCase()}`}
                  style={{
                    width: `${Math.min(
                      100,
                      Math.round(
                        (vehicleSpeedKmh /
                          Math.max(
                            isBicycle ? 28 : 45,
                            vehicleSpeedLimitKmh,
                          )) *
                          100,
                      ),
                    )}%`,
                  }}
                />
              </div>

              {/* 5-B / 5-F1: 自転車（無敵仕様）では耐久ゲージを完全に除外 */}
              {!hideDurabilityGauge && (
                <div className="drive-health-panel">
                  <div className="drive-health-header">
                    <span
                      className={`drive-health-icon is-state-${vehicleDamageState}`}
                      aria-hidden="true"
                    >
                      {activeVehicleType === 'bike' ? (
                        <svg
                          viewBox="0 0 24 24"
                          width="14"
                          height="14"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2.1"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <circle cx="5.5" cy="17.5" r="3.5" />
                          <circle cx="18.5" cy="17.5" r="3.5" />
                          <path d="M15 6h2l2 5.5" />
                          <path d="M5.5 17.5L10 11h5l3.5 6.5" />
                          <path d="M10 11l-1.5-3H6" />
                        </svg>
                      ) : (
                        <svg
                          viewBox="0 0 24 24"
                          width="14"
                          height="14"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2.1"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <path d="M5 11l2-5h10l2 5" />
                          <rect x="3" y="11" width="18" height="6" rx="2" />
                          <circle cx="7" cy="17" r="1.5" />
                          <circle cx="17" cy="17" r="1.5" />
                        </svg>
                      )}
                    </span>
                    <span className="drive-health-status">
                      {vehicleDamageState === 'burning'
                        ? '発火危険!'
                        : vehicleDamageState === 'heavy'
                          ? vehicleHp <= 30
                            ? 'エンジン不調'
                            : '重破'
                          : vehicleDamageState === 'light'
                            ? '損傷'
                            : '良好'}
                    </span>
                    <span className="drive-health-pct">{vehicleHp}%</span>
                  </div>
                  <div className="drive-health-bar" aria-hidden="true">
                    <div
                      className={`drive-health-bar-fill is-state-${vehicleDamageState}`}
                      style={{ width: `${Math.max(0, Math.min(100, vehicleHp))}%` }}
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="drive-pedal-group">
            <button
              type="button"
              className={`drive-pedal drive-pedal-brake${brakePressed ? ' is-pressed' : ''}`}
              onPointerDown={handleBrakeDown}
              onPointerUp={handleBrakeUp}
              onPointerCancel={handleBrakeUp}
              onLostPointerCapture={handleBrakeUp}
              aria-label="Brake or Reverse"
            >
              <span className="drive-pedal-title">BRAKE</span>
              <span className="drive-pedal-sub">長押し: バック</span>
            </button>

            <button
              type="button"
              className={`drive-pedal drive-pedal-accel${accelPressed ? ' is-pressed' : ''}`}
              onPointerDown={handleAccelDown}
              onPointerMove={handleAccelMove}
              onPointerUp={handleAccelUp}
              onPointerCancel={handleAccelUp}
              onLostPointerCapture={handleAccelUp}
              aria-label="Accelerate"
            >
              <div
                className={`drive-pedal-throttle-fill${accelPressed ? ' is-visible' : ''}`}
                style={{
                  height: `${Math.round(accelThrottle * 100)}%`,
                }}
                aria-hidden="true"
              />
              <span className="drive-pedal-title">ACCEL</span>
              <span className="drive-pedal-sub">
                {accelPressed
                  ? `${Math.round(accelThrottle * 100)}%`
                  : isBicycle
                    ? 'ペダル (上:速/下:弱)'
                    : '上:全開 / 下:弱'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
