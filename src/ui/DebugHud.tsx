import { useState } from 'react';
import type { EngineStatus } from '../engine/scene';
import { formatTimeAttackMs } from '../gameplay';
import {
  DEBUG_WARP_TARGETS,
  type DebugWarpTargetId,
} from '../gameplay/debugWarpLogic';
import { WEATHER_LABELS } from '../world/weather';

export interface DebugHudProps {
  status: EngineStatus;
  onDebugWarp?: (targetId: DebugWarpTargetId) => void;
  onToggleBuddyEnabled?: (enabled: boolean) => void;
}

/**
 * 画面左上: 開閉可能な軽量 FPS・状態表示 HUD。
 */
export function DebugHud({
  status,
  onDebugWarp,
  onToggleBuddyEnabled,
}: DebugHudProps) {
  const [expanded, setExpanded] = useState(false);

  const stateLabel =
    status.controlMode === 'vehicle'
      ? `DRIVE ${status.vehicleSpeedKmh}km/h`
      : status.playerState.toUpperCase();
  const fpsLabel = status.fps > 0 ? `${status.fps} FPS` : '-- FPS';

  return (
    <aside className="hud-container" aria-label="Engine Status">
      <button
        type="button"
        className="hud-toggle"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
      >
        <span className="hud-badge-fps">{fpsLabel}</span>
        <span className="hud-badge-state">{stateLabel}</span>
        <span className="hud-toggle-icon">{expanded ? '▲' : '▼'}</span>
      </button>

      {expanded && (
        <div className="hud-details">
          <div className="hud-title">my-3d-game (PHASE 7-ZF1)</div>
          <div className="hud-buddy-row">
            <span>
              🤖 カッチョ: {status.buddy.enabled ? '同行ON' : 'OFF'} | Lv.
              {status.buddy.bondLevel} ({status.buddy.petCount}回) [{status.buddy.emotion}]
            </span>
            {onToggleBuddyEnabled && (
              <button
                type="button"
                className={`hud-warp-btn${status.buddy.enabled ? ' is-active' : ''}`}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => onToggleBuddyEnabled(!status.buddy.enabled)}
              >
                {status.buddy.enabled ? '同行 ON' : '同行 OFF'}
              </button>
            )}
          </div>
          {onDebugWarp && (
            <div className="hud-warp-section" aria-label="エリアワープ">
              <div className="hud-warp-title">
                🧭 エリアワープ（開発・実機テスト用）
              </div>
              <div className="hud-warp-grid">
                {DEBUG_WARP_TARGETS.map((target) => {
                  const isCurrentArea =
                    status.trainTransit.activeArea === target.area &&
                    target.id !== 'takeshiba_vr_arena';
                  return (
                    <button
                      key={target.id}
                      type="button"
                      className={`hud-warp-btn${
                        isCurrentArea ? ' is-active' : ''
                      }`}
                      title={target.shortDesc}
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={() => {
                        setExpanded(false);
                        onDebugWarp(target.id);
                      }}
                    >
                      {target.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          <div>
            API: {status.isWebGL2 ? 'WebGL2' : 'WebGL1'} | DPR:{' '}
            {status.dpr.toFixed(2)} | Area: {status.trainTransit.activeAreaLabel} |
            Time: {status.timeOfDay.toUpperCase()} |
            Weather: {WEATHER_LABELS[status.weather].ja} ({status.weather.toUpperCase()}) | Audio:{' '}
            {status.audioMuted
              ? 'Muted'
              : status.audioUnlocked
                ? 'ON'
                : 'Tap to Unlock'}
          </div>
          <div>
            DRACO: {status.dracoReady ? 'Ready' : 'Init...'} | Home:{' '}
            {status.homeGarage.isInsideHome
              ? status.homeGarage.isOnSecondFloor
                ? 'Indoor 2F'
                : 'Indoor 1F'
              : status.homeGarage.isInsideGarage
                ? 'Garage'
                : 'Outdoor'}
            {status.homeGarage.isShoesOff ? ' (靴脱ぎ)' : ''} | Garage:{' '}
            {status.homeGarage.storedCount}/{status.homeGarage.maxSlots} | Save:{' '}
            {status.homeGarage.lastSavedAtLabel}
          </div>
          <div>
            Rank: Lv.{status.missionLoop.cityRankLevel} {status.missionLoop.cityRankTitle} | Mission:{' '}
            {status.missionLoop.activeMissionKind !== 'none'
              ? `${status.missionLoop.activeMissionTitle} (${status.missionLoop.currentStepIndex + 1}/${status.missionLoop.totalSteps})`
              : 'Idle'}
          </div>
          <div>
            Mode:{' '}
            {status.controlMode === 'vehicle'
              ? `Driving (${status.activeVehicleName ?? 'Vehicle'})`
              : status.homeGarage.isShowerActive
                ? 'Showering (Home 2F)'
                : status.homeGarage.isSittingOnHomeSeat
                  ? `Sitting (${status.homeGarage.activeHomeSeatLabel ?? 'Home'})`
                  : status.playground.isPlaying
                    ? `Playground (${status.playground.activeLabel ?? 'Play'} / ${status.playground.activePhase})`
                    : status.streetLife.isSittingOnBench
                      ? `Bench Scenic (${status.streetLife.activeBenchLabel ?? 'Bench'})`
                      : 'On Foot'}
            {status.controlMode === 'vehicle'
              ? status.activeVehicleDamageImmune
                ? ` | ${status.vehicleSpeedKmh} km/h (${status.vehicleGear}) | 無敵 (破損なし)`
                : ` | ${status.vehicleSpeedKmh} km/h (${status.vehicleGear}) | HP ${status.vehicleHp}% (${status.vehicleDamageState.toUpperCase()})`
              : status.streetLife.drinkBuffRemainingSec > 0
                ? ` | Drink Buff ${Math.ceil(status.streetLife.drinkBuffRemainingSec)}s`
                : status.homeGarage.refreshBuffRemainingSec > 0
                  ? ` | Refresh ${Math.ceil(status.homeGarage.refreshBuffRemainingSec)}s`
                  : ''}
          </div>
          <div>
            Wallet: ¥{status.wallet.balance.toLocaleString('en-US')} | Wanted: ★
            {status.police.wantedLevel} ({status.police.phase.toUpperCase()} /{' '}
            {status.police.activeCruiserCount} cars)
          </div>
          <div>
            Coins: 累計 {status.coins.totalCollected} ({status.coins.fieldCollectedCount}/
            {status.coins.totalFieldCoins}) | Spots: {status.streetLife.discoveredSpotCount}/
            {status.streetLife.totalSpotCount} | TA Best:{' '}
            {status.timeAttack.bestTimeMs !== null
              ? formatTimeAttackMs(status.timeAttack.bestTimeMs)
              : '--:--.--'}
          </div>
          <div>
            Player:{' '}
            {status.playerLoaded
              ? `OK (${status.playerHeight.toFixed(2)}m, ${status.jointCount} bones)`
              : status.playerError
                ? `Error: ${status.playerError}`
                : 'Loading...'}
          </div>
          <div>
            Vehicles: {status.drivableVehicleCount}/{status.drivableVehicleTotal}
            {status.heroVehicleLoaded
              ? ` OK (${status.heroVehicleWheels} wheels)`
              : status.heroVehicleError
                ? ` Error: ${status.heroVehicleError}`
                : ' Loading...'}
          </div>
          <div>
            AI Traffic: {status.trafficLoadedCount}/{status.trafficTotalCount}{' '}
            | NPCs: {status.pedestrianActivePoolCount} 3D / {status.pedestrianLoadedCount}
            /{status.pedestrianTotalCount} sim | Dogs: {status.dogLoadedCount}/
            {status.dogTotalCount}
          </div>
          <div>
            Wildlife: Sky Birds {status.skyBirdCount} / Pigeons {status.pigeonCount} | Signal:{' '}
            {status.trafficLightLabel}
          </div>
          <div>
            City: {status.cityLoadedCount}/{status.cityTotalCount} GLB
            {status.cityFailedCount > 0
              ? ` (${status.cityFailedCount} err)`
              : ''}{' '}
            | Colliders: {status.colliderCount}
          </div>
          <div>
            Env: Sky={status.envStatus.sky} / Road={status.envStatus.asphalt}
          </div>
          <div>
            Anim: {status.animationName} ({status.speed.toFixed(2)} m/s)
          </div>
          <div>
            Pos: ({status.position.x.toFixed(1)}, {status.position.y.toFixed(2)}
            , {status.position.z.toFixed(1)})
          </div>
          <div className="hud-hint">
            PC: WASD / Shift / Space(Jump・Brake) / E・F(乗降・街歩き) / H(クラクション・ベル)
          </div>
        </div>
      )}
    </aside>
  );
}
