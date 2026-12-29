export type Table = 'fuel' | 'maintenance' | 'repairs' | 'parts' | 'expenses' | 'bikes' | 'reminders';
export type Rec = Record<string, any>;
export type Data = Record<Table, Rec[]>;
export const TABLES: Table[] = ['fuel', 'maintenance', 'repairs', 'parts', 'expenses', 'bikes', 'reminders'];
export const ID: Record<Table, string> = { fuel: 'Fuel_ID', maintenance: 'Maintenance_ID', repairs: 'Repair_ID', parts: 'Part_ID', expenses: 'Expense_ID', bikes: 'Bike_ID', reminders: 'Reminder_ID' };
export const PREFIX: Record<Table, string> = { fuel: 'FUE', maintenance: 'MNT', repairs: 'REP', parts: 'PRT', expenses: 'EXP', bikes: 'BIKE', reminders: 'REM' };
export const emptyData = (): Data => ({ fuel: [], maintenance: [], repairs: [], parts: [], expenses: [], bikes: [], reminders: [] });
