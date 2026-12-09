export type NodeType = 'VEHICLE' | 'EMERGENCY' | 'TRAFFIC_SIGNAL' | 'TRAFFIC_SIGN';

export interface BaseNode {
  id: string;
  type: NodeType;
  lat: number;
  lng: number;
  distance?: number;
  bearing?: number;
  timeToReach?: number | null;
  alertPriority?: number | null;
}

export interface VehicleNode extends BaseNode {
  type: 'VEHICLE';
  vehicleNumber: string;
  speed: number; // m/s
  heading: number; // degrees
  timestamp: number;
}

export interface EmergencyNode extends BaseNode {
  type: 'EMERGENCY';
  vehicleNumber: string;
  emergencyType: 'AMBULANCE' | 'FIRE' | 'POLICE';
  speed: number;
  heading: number;
  sirenActive: boolean;
}

export interface TrafficSignalNode extends BaseNode {
  type: 'TRAFFIC_SIGNAL';
  state: 'RED' | 'YELLOW' | 'GREEN';
  remainingSeconds: number;
}

export interface TrafficSignNode extends BaseNode {
  type: 'TRAFFIC_SIGN';
  signType: 'SPEED_LIMIT_40' | 'SCHOOL_ZONE' | 'STOP' | 'SHARP_TURN';
}

export type AnyNode = VehicleNode | EmergencyNode | TrafficSignalNode | TrafficSignNode;

export interface ZoneAlert {
  id: string;
  type: NodeType;
  priority: number;
  distance: number;
  timeToReach: number | null;
  message: string;
  target: AnyNode;
}
