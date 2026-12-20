export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

export interface Bounds2D {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface Bounds3D extends Bounds2D {
  height: number;
}

export type ZoneId =
  | 'zone1_entrance'
  | 'zone2_central_tcl'
  | 'zone3_roast_cooked'
  | 'zone4_butcher_pink'
  | 'zone5_sundries_alley'
  | 'zone6_utility_forbidden';

export interface MicroZoneConfig {
  id: ZoneId;
  index: number;
  nameZh: string;
  nameEn: string;
  bounds: Bounds2D;
  floorStyle: string;
  ceilingStyle: string;
  lighting: {
    dominantHex: string;
    secondaryHex: string;
    ambientHex: string;
    fogHex: string;
    fogDensity: number;
  };
  audioProfile: {
    baseHumHz: number;
    reverb: string;
    ambientTag: string;
  };
  midnightNotes: string;
}

export type BlockKind =
  | 'island_stall'
  | 'perimeter_stall'
  | 'utility_room'
  | 'shuttered_stall'
  | 'pillar'
  | 'lift_platform';

export type CardinalFace = 'north' | 'south' | 'east' | 'west';

export interface MapBlockConfig {
  id: string;
  zoneId: ZoneId;
  stallCodes: string[];
  signName: string;
  secondarySign?: string;
  kind: BlockKind;
  bounds: Bounds3D;
  signFace: CardinalFace;
  corrugatedColors?: string[];
  tileStyle: string;
  hasGlassPartition?: boolean;
  hasRollerShutter?: boolean;
  shutterDropRatio?: number;
  cageLightColors?: string[];
  stallTag?: string;
  specialFixture?: string;
}

export interface MapLandmarkConfig {
  id: string;
  zoneId: ZoneId;
  type: string;
  position?: Vec3Like;
  rotationY?: number;
  radius?: number;
  colorHex?: string;
  bounds?: Bounds2D;
  heightY?: number;
  instances?: Array<{
    x: number;
    y: number;
    z: number;
    rotationY?: number;
    stackCount?: number;
    stamp?: string;
  }>;
  details?: string;
}

export type InteractableType =
  | 'inspect_map'
  | 'clue'
  | 'item'
  | 'breaker'
  | 'lore'
  | 'exit_keypad';

export interface MapInteractableConfig {
  id: string;
  zoneId: ZoneId;
  type: InteractableType;
  position: Vec3Like;
  radius: number;
  promptZh: string;
  titleZh: string;
  bodyZh: string;
  unlocksMapOverlay?: boolean;
  clueDigitIndex?: number;
  clueDigitValue?: string;
  itemId?: string;
  requiresItemId?: string;
  lockedMessageZh?: string;
  requiredCode?: string;
  requiresBreaker?: boolean;
}

export interface MapAnomalyConfig {
  id: string;
  zoneId: ZoneId;
  triggerCondition: string;
  description: string;
}

export interface MCPFreshMapData {
  schemaVersion: string;
  meta: {
    title: string;
    subtitle: string;
    dimensions: {
      width: number;
      depth: number;
      ceilingHeight: number;
    };
    coordinateSystem: {
      origin: string;
      xAxis: string;
      zAxis: string;
      yAxis: string;
    };
    player: {
      spawn: Vec3Like;
      spawnYawRad: number;
      radius: number;
      eyeHeight: number;
      walkSpeed: number;
      sprintSpeed: number;
    };
    midnightTime: string;
    escapeCodeDigits: number;
  };
  microZones: MicroZoneConfig[];
  blocks: MapBlockConfig[];
  landmarks: MapLandmarkConfig[];
  interactables: MapInteractableConfig[];
  anomalies: MapAnomalyConfig[];
}
