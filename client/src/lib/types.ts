export type Role = 'admin' | 'staff';
export interface User { _id: string; name: string; username: string; role: Role; }

export type TripStatus = 'RUNNING' | 'COMPLETED';

export interface Trip {
  _id: string;
  date: string;
  vehicleNo: string;
  driverName: string;
  partyName: string;
  from: string;
  to: string;
  containerNo: string;
  weight: number;
  size: number;
  imEx: 'im' | 'ex' | '';
  freight: number;
  advanceReceived: number;
  exp: number;
  halting: number;
  driverAdvance: number;
  adblueLitre: number;
  adblueAmount: number;
  dieselLitres: number;
  dieselAmount: number;
  toll: number;
  driverBata: number;
  vehicleExpense: number;
  otherExpense: number;
  startKM: number;
  endKM: number;
  finalPayment: number;
  remarks: string;
  totalKM: number;
  mileage: number;
  totalExpense: number;
  driverBalance: number;
  remainingBalance: number;
  profit: number;
  status: TripStatus;
  createdAt: string;
}

export interface Repair {
  _id: string;
  date: string;
  vehicleNo: string;
  repairType: string;
  description: string;
  amount: number;
  remarks: string;
}

export interface DashboardData {
  cards: { revenue: number; expense: number; profit: number; pendingBalance: number; running: number; completed: number };
  series: { month: string; revenue: number; expense: number; profit: number }[];
  expenseBreakdown: { name: string; value: number }[];
  recent: Trip[];
}
