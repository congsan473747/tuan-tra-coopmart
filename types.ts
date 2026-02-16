
export interface PatrolLog {
  id: string;
  timestamp: string;
  locationName: string;
  latitude: number | null;
  longitude: number | null;
  photoUrl: string;
  notes: string;
  status: 'Completed' | 'Alert';
}

export interface Checkpoint {
  id: string;
  name: string;
  description: string;
}

export interface GeolocationState {
  lat: number | null;
  lng: number | null;
  error: string | null;
}
