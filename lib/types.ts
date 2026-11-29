export type RoomStatus = "available" | "occupied" | "checkin" | "checkout" | "cleaning" | "maintenance";
export type RoomCategory = string;
export type BookingSource = string;
export type BookingStatus = "new" | "confirmed" | "checkedin" | "checkedout" | "cancelled";
export type TxType = "payment" | "refund" | "service" | "encashment" | "expense";
export type CatalogKind = "service" | "expense";
export type PaymentMethod = string;
export type ServiceCat = "breakfast" | "laundry" | "slippers" | "minibar" | "parking" | "transfer_srv" | "sauna" | "extra";
export type UserRole = "owner" | "manager" | "admin" | "staff";
export type MigRegStatus = "not_required" | "pending" | "submitted" | "overdue";

export interface Hotel {
  id: string;
  name: string;
  city: string;
  address: string;
  stars: number;
  phone: string;
  email: string;
  legalName: string;
  website: string;
  aiEnabled?: boolean;
}

export interface StaffMember {
  id: string;
  userId?: string | null;
  name: string;
  role: UserRole;
  position: string;
  initials: string;
  hotelIds: string[];
  dayShiftRate?: number;
  nightShiftRate?: number;
  hkShiftRate?: number;
  hasAccount?: boolean;
}

export type RoomKind = "private" | "dorm";
export type DormGender = "male" | "female" | "mixed";

export interface Bed {
  id: string;
  roomId: string;
  hotelId: string;
  label: string;
  status: RoomStatus;
}

export interface Room {
  id: string;
  hotelId: string;
  number: string;
  kind: RoomKind;
  dormGender: DormGender | null;
  category: RoomCategory;
  floor: number;
  status: RoomStatus;
  price: number;
  amenities: string[];
}

export interface RoomCategoryDef {
  id: string;
  code: string;
  label: string;
  sortOrder: number;
  active: boolean;
}

export interface GuestDocument {
  id: string;
  type: string;
  name: string;
  size: string;
  pages: number;
  filePath?: string;
  uploadedAt: string;
}

export interface Guest {
  id: string;
  name: string;
  lastName: string;
  firstName: string;
  middleName: string;
  gender: "M" | "F";
  birthDate: string;
  birthPlace: string;
  phone: string;
  email: string;
  country: string;
  nationality: string;
  isForeigner: boolean;
  docType: string;
  docSeries: string;
  docNumber: string;
  docIssuedBy: string;
  docIssuedDate: string;
  docDivisionCode: string;
  docExpiry: string;
  registrationAddress: string;
  arrivalPurpose: string;
  entryDate: string;
  visa: Record<string, string> | null;
  migrationCard: Record<string, string> | null;
  migRegRequired: boolean;
  migRegStatus: MigRegStatus;
  migRegDeadline: string;
  migRegSubmittedAt: string;
  migRegNotifNumber: string;
  visits: number;
  preferences: string;
  vip: boolean;
  flagged: boolean;
  blacklisted: boolean;
  flagReason: string;
  totalSpent: number;
  regCardSigned: boolean;
  documents: GuestDocument[];
}

export interface Booking {
  id: string;
  hotelId: string;
  roomId: string;
  bedId?: string | null;
  guestId: string | null;
  guestName: string;
  checkIn: Date;
  checkOut: Date;
  checkInHour: number;
  checkOutHour: number;
  source: BookingSource;
  channelId?: string | null;
  status: BookingStatus;
  amount: number;
  guests: number;
  paid: number;
  discountPercent?: number;
  discountPerNight?: number;
  earlyCheckInFee?: number;
  lateCheckOutFee?: number;
  notes: string;
  checkedInAt?: Date | string | null;
  checkedOutAt?: Date | string | null;
  createdAt?: Date | string | null;
}

export interface StayAmendment {
  id: string;
  bookingId: string;
  prevCheckOut: Date | string;
  prevAmount: number;
  prevNights: number;
  newCheckOut: Date | string;
  newAmount: number;
  nightDelta: number;
  amountDelta: number;
  createdAt: Date | string;
}

export type OrganizationStayStatus = "active" | "completed" | "cancelled";
export type OrganizationStayRoomStatus = "active" | "checked_out";

export interface OrganizationDocument {
  id: string;
  name: string;
  filePath: string;
  mimeType: string;
  size: string;
  uploadedAt: string;
  /** Паспорт сотрудника; null — документ самой организации. */
  employeeId?: string | null;
}

export interface OrganizationEmployee {
  id: string;
  fullName: string;
  note: string;
}

export interface Organization {
  id: string;
  name: string;
  inn: string;
  contactPerson: string;
  phone: string;
  email: string;
  notes: string;
  skipWeeklyCleaning: boolean;
  totalSpent: number;
  documents: OrganizationDocument[];
  employees: OrganizationEmployee[];
  createdAt?: string;
}

export interface OrganizationStayRoom {
  id: string;
  organizationStayId: string;
  roomId: string;
  roomNumber: string;
  bedId?: string | null;
  checkIn: Date;
  checkOut: Date;
  status: OrganizationStayRoomStatus;
  checkedOutAt?: Date | null;
}

export interface OrganizationStay {
  id: string;
  organizationId: string;
  hotelId: string;
  checkIn: Date;
  checkOut: Date;
  status: OrganizationStayStatus;
  amount: number;
  paid: number;
  notes: string;
  rooms: OrganizationStayRoom[];
  createdAt?: string;
}

export interface PaymentMethodDef {
  id: string;
  code: string;
  label: string;
  color: string;
  bg: string;
  icon: string;
  sortOrder: number;
  active: boolean;
}

export interface CatalogItem {
  id: string;
  kind: CatalogKind;
  category: ServiceCat;
  name: string;
  price: number;
  icon: string;
  active: boolean;
}

export interface HotelDiscountRule {
  id: string;
  hotelId: string;
  name: string;
  minNights: number;
  discountPercent: number;
  discountPerNight: number;
  paymentMethod: string | null;
  active: boolean;
  sortOrder: number;
}

export interface TransactionCategoryDef {
  id: string;
  code: string;
  label: string;
  sortOrder: number;
}

export type NoteColumnType = "text" | "link" | "document" | "folder";

export interface NoteColumn {
  id: string;
  name: string;
  type: NoteColumnType;
}

export interface NoteFileRef {
  name: string;
  path: string;
  size: number;
}

export type NoteCellValue = string | NoteFileRef | NoteFileRef[] | null;

export interface NoteRow {
  id: string;
  cells: Record<string, NoteCellValue>;
}

export interface NoteTable {
  id: string;
  pageId: string;
  title: string;
  columns: NoteColumn[];
  rows: NoteRow[];
  sortOrder: number;
}

export interface NotePage {
  id: string;
  title: string;
  sortOrder: number;
  tables: NoteTable[];
}

export interface NoteCard {
  id: string;
  title: string;
  body: string;
  color: string;
  pinned: boolean;
  sortOrder: number;
  updatedAt: string;
}

export type IncidentType =
  | "rule_violation"
  | "property_damage"
  | "public_order"
  | "access_control"
  | "intoxication"
  | "other";

export type IncidentStatus = "open" | "resolved";

export type IncidentAttachmentKind =
  | "guest_explanation"
  | "rule_violation_act"
  | "property_damage_act"
  | "photo"
  | "other";

export interface IncidentAttachment {
  id: string;
  kind: IncidentAttachmentKind;
  name: string;
  filePath: string;
  mimeType: string;
  size: string;
  uploadedAt: string;
}

export interface Incident {
  id: string;
  hotelId: string;
  occurredAt: string;
  type: IncidentType;
  status: IncidentStatus;
  guestName: string;
  roomNumber: string;
  location: string;
  description: string;
  actionsTaken: string;
  policeCalled: boolean;
  witnesses: string;
  damageAmount: number;
  createdByName: string;
  attachments: IncidentAttachment[];
  createdAt: string;
  updatedAt: string;
}

export interface BookingSourceDef {
  id: string;
  code: string;
  label: string;
  color: string;
  bg: string;
  text: string;
  border: string;
  sortOrder: number;
  active: boolean;
}

export interface Transaction {
  id: string;
  hotelId: string;
  date: Date;
  type: TxType;
  category: string;
  paymentMethod: PaymentMethod;
  amount: number;
  bookingId?: string | null;
  organizationId?: string | null;
  organizationStayId?: string | null;
  guestName?: string | null;
  note?: string | null;
  roomNumber?: string | null;
  channelId?: string | null;
  cancelledAt?: Date | null;
  cancelledByUserId?: string | null;
  paymentNights?: number | null;
  discountRuleId?: string | null;
  discountPercentApplied?: number | null;
  discountPerNightApplied?: number | null;
  paymentGroupId?: string | null;
  stayExtra?: string | null;
}

export interface ServiceItem {
  id: string;
  kind?: CatalogKind;
  category: ServiceCat;
  name: string;
  price: number;
  icon: string;
  active?: boolean;
}

export type HkTaskStatus = "pending" | "in_progress" | "done";
export type HkPriority = "normal" | "high";
export type HkTaskCategory = "checkout" | "relocation" | "scheduled";
export type ChannelSyncStatus = "ok" | "err";

export interface HkTask {
  id: string;
  hotelId: string;
  roomId?: string | null;
  bedId?: string | null;
  bookingId?: string | null;
  organizationStayId?: string | null;
  organizationStayRoomId?: string | null;
  roomNumber: string;
  type: string;
  category: HkTaskCategory;
  assignee: string;
  priority: HkPriority;
  status: HkTaskStatus;
  time: string;
  est: string;
  dueOn?: string | null;
  resetsCycle?: boolean;
  createdAt?: string;
  completedAt?: string | null;
  updatedAt?: string;
}

export interface Channel {
  id: string;
  hotelId: string;
  name: string;
  code: string;
  color: string;
  status: ChannelSyncStatus;
  inventory: number;
  rate: number;
  commission: number;
  bookingsMonth: number;
  revenueMonth: number;
  lastSyncMin: number;
}
