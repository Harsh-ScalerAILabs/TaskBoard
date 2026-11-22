// Shapes returned by the TaskBoard API (/api/v1). Keys match the API exactly.

export type Role = "admin" | "viewer" | "lead";

export type User = {
  id: number;
  name: string;
  email: string;
  role: Role;
  teamId: number | null;
};

export type Team = { id: number; name: string; section: string };

export type Member = {
  id: number;
  name: string;
  email: string;
  teamId: number;
  position: number;
  nameBold: number | boolean;
  copyOf: number | null;
  designationId?: number | null;
  employmentType?: string | null;
  joinedOn: string | null;
  section: string;
};

export type Designation = { id: number; name: string };
export type EmploymentType = { key: string; name: string };

export type WorkspaceState = {
  user: User;
  passwordLogin: boolean;
  allowedDomain: string;
  designations?: Designation[];
  employmentTypes?: EmploymentType[];
  categoryEditors?: Record<string, string[]>;
  pinnedSections?: string[];
  editableSections?: string[] | null;
  sections: string[];
  source: unknown;
  teams: Team[];
  members: Member[];
  assignments: Record<string, string>;
  priorities: Record<string, boolean>;
  revision: number;
};

export type MutationResult = {
  ok: boolean;
  revision: number;
  moves?: { memberId: number; from: number; to: number }[];
  slackConfigured?: boolean;
};

export type Account = {
  id: number;
  name: string;
  email: string;
  role: Role;
  teamId: number | null;
};

export type AdminPerson = {
  id: number;
  name: string;
  email: string;
  designationId: number | null;
  employmentType: string | null;
  sections: string[];
  memberIds: number[];
  access: Role | null;
  self?: boolean;
};

export type AdminPeople = {
  people: AdminPerson[];
  designations: Designation[];
};

export type AuditEvent = {
  id: number;
  actorName: string | null;
  action: string;
  created: string;
};

export type Notifications = {
  configured: boolean;
  missingEmails: number;
  counts: { status: string; count: number }[];
  items: {
    id: string;
    name: string;
    day: string;
    status: string;
    error: string | null;
  }[];
};

export type ActivityCell = {
  kind: "cell";
  sortid: number;
  created: string;
  actorName: string | null;
  notificationId: string;
  memberId: number;
  memberName: string | null;
  email: string;
  day: string;
  oldValue: string;
  newValue: string;
  oldPriority: number;
  newPriority: number;
  status: string;
  error: string | null;
};
export type ActivityField = {
  kind: "field";
  sortid: number;
  created: string;
  actorName: string | null;
  action: string;
  details: Record<string, unknown>;
};
export type ActivityPage = {
  items: (ActivityCell | ActivityField)[];
  next: string | null;
  configured?: boolean;
  slackError?: string | null;
  counts?: { status: string; count: number }[];
  failures?: { reason: string; count: number }[];
  missingEmails?: number;
  oldestWaiting?: string | null;
};
