export {
  BIKE_VEHICLE_CONFIG,
  CITY_BUS_VEHICLE_CONFIG,
  CLASSIC_CAR_VEHICLE_CONFIG,
  DRIVABLE_VEHICLES,
  HERO_VEHICLE_CONFIG,
  PARK_BICYCLE_VEHICLE_CONFIG,
  SPORTS_CAR_VEHICLE_CONFIG,
  STATION_BICYCLE_VEHICLE_CONFIG,
  SUPERCAR_GOBLIN_VEHICLE_CONFIG,
  SUPERCAR_VEHICLE_CONFIG,
  TOURIST_BUS_VEHICLE_CONFIG,
  isTwoWheeledVehicle,
  type BicycleCrankConfig,
  type BicycleForkSteerConfig,
  type BikeRiderMountConfig,
  type HeroVehicleConfig,
  type MergedWheelSplitConfig,
  type VehicleAudioProfile,
  type VehicleCameraProfile,
  type VehicleHandlingSpec,
  type VehicleLeanConfig,
  type VehicleType,
  type WheelNodeBinding,
  type WheelSlot,
} from './vehicleConfig';
export {
  disposeSharedVehicleTemplates,
  type VehicleMaterialSanitizeProfile,
} from './vehicleAssetCache';
export {
  loadHeroVehicle,
  type BicycleCrankRig,
  type LoadedHeroVehicle,
  type SteeringWheelRig,
  type VehicleDimensions,
  type VehicleRig,
  type WheelRig,
} from './vehicleModel';
export {
  DRIVE_SPEED_MODE_CONFIGS,
  DRIVE_SPEED_MODE_ORDER,
  VehicleController,
  type BicycleRideState,
  type DriveSpeedMode,
  type DriveSpeedModeConfig,
  type VehicleControlInput,
  type VehicleDamageState,
  type VehicleDamageTickResult,
  type VehicleGear,
  type VehicleImpactEvent,
  type VehicleTelemetry,
} from './vehicleController';
export { VehicleDamageEffects } from './vehicleDamageEffects';
export {
  VehicleDamageVisualController,
  type CustomVehiclePaintSpec,
} from './vehicleDamageVisuals';
export type { VehicleLightLayout } from './vehicleLights';
