export type Role = 'admin' | 'staff';
export interface User { _id: string; name: string; username: string; role: Role; }

export type TripStatus = 'Booking' | 'Vehicle Started' | 'In Transit' | 'Delivered' | 'Completed' | 'Cancelled';
export const TRIP_STATUSES: TripStatus[] = ['Booking', 'Vehicle Started', 'In Transit', 'Delivered', 'Completed', 'Cancelled'];

type Amt = number | null;
export interface Trip {
  _id: string;
  date: string;
  billNo: string;
  vehicleNo: string;
  driverName: string;
  containerNo: string;
  partyName: string;
  from: string; to: string;
  weight: string; size: Amt; imEx: 'IM' | 'EX' | '';
  partyFreight: Amt; vehicleFreight: Amt;
  advanceReceived: Amt; driverAdvance: Amt;
  loadingExp: Amt; unloadingExp: Amt; rBalance: Amt; halting: Amt;
  fuelLitres: Amt; fuelRate: Amt; fuelAmount: Amt;
  driverHalting: Amt; toll: Amt; vehicleExpense: Amt; otherExpense: Amt;
  driverBataOverride: Amt; driverExpOverride: Amt; vehicleBalanceOverride: Amt;
  kmBefore: Amt; kmAfter: Amt;
  remainingReceived: Amt; repairCost: Amt;
  remarks: string;
  invoiceId?: string | null;
  // computed (server)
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

