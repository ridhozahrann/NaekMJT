export interface ScheduleWindow {
  start: string;
  end: string;
  from?: string;
}

export interface CorridorSchedule {
  weekday: ScheduleWindow;
  saturday?: ScheduleWindow;
  sunday?: ScheduleWindow;
  note?: string;
}

export interface Stop {
  id: string;
  name: string;
  lat: number | null;
  lng: number | null;
  inactive?: boolean;
  requiresReboarding?: boolean;
  sundayAvailableFrom?: string;
  approximateLocation?: boolean;
  osmNodeId?: number;
  connections?: ('rail' | 'terminal')[];
}

export interface Direction {
  id: string;
  label: string;
  stops: Stop[];
}

export interface Corridor {
  id: string;
  name: string;
  shortLabel: string;
  color: string;
  textColor: string;
  type: 'main' | 'feeder';
  schedule: CorridorSchedule;
  directions: Direction[];
}

export type TransferType = 'opposing' | 'nearby' | 'reboard';

export interface Transfer {
  fromStopId: string;
  toStopId: string;
  type: TransferType;
  walkMinutes: number;
  walkHint: string;
}

export interface RoutesData {
  corridors: Corridor[];
  transfers: Transfer[];
}

export interface Alias {
  keywords: string[];
  targetStopIds: string[];
  note: string;
}

export interface AliasesData {
  aliases: Alias[];
}

export interface StopNode {
  stop: Stop;
  corridor: Corridor;
  direction: Direction;
  index: number;
}

export type GraphEdge =
  | {
      kind: 'ride';
      from: string;
      to: string;
      weight: number;
      requiresReboarding?: boolean;
    }
  | {
      kind: 'transfer';
      from: string;
      to: string;
      weight: number;
      transfer: Transfer;
    };

export interface TransitGraph {
  nodes: Map<string, StopNode>;
  adjacency: Map<string, GraphEdge[]>;
}

export interface RideSegment {
  kind: 'ride';
  corridor: Corridor;
  direction: Direction;
  fromStop: Stop;
  toStop: Stop;
  intermediateStops: Stop[];
  stopCount: number;
}

export interface TransferSegment {
  kind: 'transfer';
  fromStop: Stop;
  toStop: Stop;
  transfer: Transfer;
}

export type RouteSegment = RideSegment | TransferSegment;

export interface RouteOption {
  id: string;
  label: string;
  segments: RouteSegment[];
  transferCount: number;
  totalStops: number;
  walkMinutes: number;
  totalWeight: number;
}

export interface SearchCorridorBadge {
  id: string;
  shortLabel: string;
  color: string;
  textColor: string;
}

export interface NearestStop {
  name: string;
  stopIds: string[];
  lat: number;
  lng: number;
  distanceMeters: number;
  walkMinutes: number;
  corridors: SearchCorridorBadge[];
}

export interface GeocodedPlace {
  displayName: string;
  shortName: string;
  lat: number;
  lng: number;
}

export interface MileInfo {
  role: 'origin' | 'destination';
  addressLabel: string;
  nearestStop: NearestStop;
  lat: number;
  lng: number;
  accuracyMeters?: number;
}

export interface SearchItem {
  id: string;
  kind: 'alias' | 'stop' | 'address';
  title: string;
  subtitle: string;
  keywords: string[];
  stopIds: string[];
  corridors: SearchCorridorBadge[];
  mileInfo?: MileInfo;
}

export interface RecentSearch {
  originTitle: string;
  originStopIds: string[];
  originMileInfo?: MileInfo;
  destinationTitle: string;
  destinationStopIds: string[];
  destinationMileInfo?: MileInfo;
  timestamp: number;
}

export interface FavoriteRoute {
  id: string;
  originTitle: string;
  originStopIds: string[];
  originMileInfo?: MileInfo;
  destinationTitle: string;
  destinationStopIds: string[];
  destinationMileInfo?: MileInfo;
  createdAt: number;
}
