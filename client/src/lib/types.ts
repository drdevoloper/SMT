export type Role = 'admin' | 'staff';
export interface User { _id: string; name: string; username: string; role: Role; }

export type TripStatus = 'Booking' | 'Vehicle Started' | 'In Transit' | 'Delivered' | 'Completed' | 'Cancelled';
export const TRIP_STATUSES: TripStatus[] = ['Booking', 'Vehicle Started', 'In Transit', 'Delivered', 'Completed', 'Cancelled'];

export interface Trip {
  _id: string;
  date: string;
  vehicleNo: string;
  driverName: string;
  containerNo: string;
  partyName: string;
  from: string; to: string;
  weight: string; size: number; imEx: 'IM' | 'EX' | '';
  partyFreight: number; vehicleFreight: number;
  advanceReceived: number; driverAdvance: number;
  loadingExp: number; unloadingExp: number; rBalance: number; halting: number;
  fuelLitres: number; fuelRate: number; fuelAmount: number;
  driverHalting: number; toll: number; vehicleExpense: number; otherExpense: number;
  driverBataOverride: number | null;
  kmBefore: number; kmAfter: number;
  remainingReceived: number; repairCost: number;
  remarks: string;
  // computed
  driverBata: number; partyBalance: number; tripExpense: number; vehicleBalance: number;
  driverExp: number; driverBalance: number; totalKM: number; mileage: number;
  brokerage: number; profit: number; netProfit: number; pendingBalance: number;
  status: TripStatus; fyStartYear: number; createdAt: string;
}

export interface Service {
  _id: string; date: string; vehicleNo: string; serviceType: string;
  description: string; amount: number; odometer: number; nextDueDate?: string; remarks: string;
}
export const SERVICE_TYPES = ['Tyre','Engine','Oil','Insurance','FC','Permit','Road Tax','Battery','Maintenance','Repairs','Workshop','Other'];

export interface Driver {
  _id: string; name: string; phone: string; license: string; licenseExpiry?: string;
  address: string; emergencyContact: string; joiningDate?: string; assignedVehicle: string;
  advanceBalance: number; status: 'Active' | 'Inactive'; remarks: string;
}
export interface Vehicle {
  _id: string; vehicleNo: string; owner: string; vehicleType: string; rcNumber: string;
  insuranceExpiry?: string; permitExpiry?: string; fcExpiry?: string; roadTaxExpiry?: string;
  mileage: number; currentKM: number; status: string; remarks: string;
}

export interface DashboardData {
  fy: { startYear: number; label: string };
  cards: {
    todayTrips: number; pendingTrips: number; completedTrips: number;
    revenue: number; vehicleFreight: number; profit: number; outstanding: number;
    advanceReceived: number; pendingBalance: number; serviceExpense: number;
    tripExpense: number; driverExpense: number; netProfit: number;
  };
  series: { month: string; revenue: number; expense: number; service: number; profit: number; trips: number }[];
  expenseBreakdown: { name: string; value: number }[];
  topCustomers: { name: string; revenue: number; trips: number }[];
  topDrivers: { name: string; trips: number; earning: number }[];
  vehicleUtil: { vehicleNo: string; trips: number; revenue: number }[];
  recent: Trip[];
}
