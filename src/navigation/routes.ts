import { Ionicons } from "@expo/vector-icons";
import { Href } from "expo-router";
import { Role } from "../types/task";

type IconName = keyof typeof Ionicons.glyphMap;

export interface NavItem {
  label: string;
  href: Href;
  icon: IconName;
  activeIcon: IconName;
  /** Pathnames this item stays highlighted for. */
  match: RegExp;
}

export interface NavSection {
  title?: string;
  items: NavItem[];
}

const HOME: NavItem = { label: "Home", href: "/home", icon: "home-outline", activeIcon: "home", match: /^\/home$/ };
const TASKS: NavItem = {
  label: "Tasks",
  href: "/my-tasks",
  icon: "checkmark-circle-outline",
  activeIcon: "checkmark-circle",
  match: /^\/(my-tasks|task\/.*)?$/,
};
const ATTENDANCE: NavItem = {
  label: "My attendance",
  href: "/attendance",
  icon: "time-outline",
  activeIcon: "time",
  match: /^\/attendance(\/(check-in|check-out|face-.*))?$/,
};
const APPROVALS: NavItem = {
  label: "Approvals",
  href: "/attendance/admin/approvals",
  icon: "document-text-outline",
  activeIcon: "document-text",
  match: /^\/attendance\/admin\/approvals$/,
};
const TEAM: NavItem = { label: "Team", href: "/team", icon: "people-outline", activeIcon: "people", match: /^\/team$/ };
const SETTINGS: NavItem = {
  label: "Settings",
  href: "/more",
  icon: "settings-outline",
  activeIcon: "settings",
  match: /^\/(more|settings\/(?!joining-details).*)$/,
};

/** Only lists what the role can open; each screen still enforces its own access. */
export function sidebarSections(role: Role): NavSection[] {
  const isManager = role === "manager";
  const isAdmin = isManager || role === "hr";

  return [
    {
      items: [
        HOME,
        TASKS,
        ...(isManager
          ? [
              {
                label: "Delegated",
                href: "/delegated" as Href,
                icon: "arrow-redo-outline" as IconName,
                activeIcon: "arrow-redo" as IconName,
                match: /^\/delegated$/,
              },
              TEAM,
            ]
          : []),
      ],
    },
    {
      title: "Time",
      items: [
        ATTENDANCE,
        ...(isAdmin
          ? [
              {
                label: "Team attendance",
                href: "/attendance/admin" as Href,
                icon: "pulse-outline" as IconName,
                activeIcon: "pulse" as IconName,
                match: /^\/attendance\/admin(\/blocked-attempts)?$/,
              },
              APPROVALS,
              {
                label: "Leave",
                href: "/attendance/admin/leave" as Href,
                icon: "calendar-outline" as IconName,
                activeIcon: "calendar" as IconName,
                match: /^\/attendance\/admin\/leave$/,
              },
              {
                label: "Reports",
                href: "/attendance/admin/reports" as Href,
                icon: "bar-chart-outline" as IconName,
                activeIcon: "bar-chart" as IconName,
                match: /^\/attendance\/admin\/reports$/,
              },
            ]
          : []),
      ],
    },
    {
      title: isAdmin ? "Company" : undefined,
      items: [
        ...(isAdmin
          ? [
              {
                label: "Employees",
                href: "/attendance/admin/employees" as Href,
                icon: "id-card-outline" as IconName,
                activeIcon: "id-card" as IconName,
                match: /^\/(attendance\/admin\/employees|employee\/.*)$/,
              },
              {
                label: "Joining details",
                href: "/settings/joining-details" as Href,
                icon: "document-text-outline" as IconName,
                activeIcon: "document-text" as IconName,
                match: /^\/settings\/joining-details$/,
              },
            ]
          : []),
        SETTINGS,
      ],
    },
  ];
}

export function bottomBarItems(role: Role): NavItem[] {
  const middle = role === "manager" ? [TEAM] : role === "hr" ? [APPROVALS] : [];
  return [HOME, TASKS, { ...ATTENDANCE, label: "Attendance" }, ...middle, { ...SETTINGS, label: "More" }];
}

interface PageMeta {
  title: string;
  /** Reading width: lists and dashboards are wide, forms and details narrow. */
  width?: "wide" | "narrow" | "full";
  /** Where the header's back arrow goes when there is no history. */
  parent?: Href;
}

const ADMIN = "/attendance/admin" as Href;
const PAGES: [RegExp, PageMeta][] = [
  [/^\/home$/, { title: "Home" }],
  [/^\/$/, { title: "Overview" }],
  [/^\/my-tasks$/, { title: "Tasks" }],
  [/^\/delegated$/, { title: "Delegated" }],
  [/^\/team$/, { title: "Team" }],
  [/^\/more$/, { title: "Settings", width: "narrow" }],
  [/^\/notifications$/, { title: "Notifications", width: "narrow", parent: "/home" }],
  [/^\/profile$/, { title: "Profile", width: "narrow", parent: "/home" }],
  [/^\/employee\//, { title: "Employee", width: "narrow", parent: "/home" }],
  [/^\/settings\/joining-details$/, { title: "Joining details", width: "narrow", parent: "/more" }],
  [/^\/settings\/invite$/, { title: "Invite employees", width: "narrow", parent: "/more" }],
  [/^\/settings\/whatsapp$/, { title: "WhatsApp notifications", width: "narrow", parent: "/more" }],
  [/^\/settings\/web-access$/, { title: "Web access", width: "narrow", parent: "/more" }],
  [/^\/task\/new$/, { title: "New task", width: "narrow", parent: "/my-tasks" }],
  [/^\/task\/edit\//, { title: "Edit task", width: "narrow", parent: "/my-tasks" }],
  [/^\/task\//, { title: "Task", width: "narrow", parent: "/my-tasks" }],
  [/^\/attendance$/, { title: "My attendance" }],
  [/^\/attendance\/check-in$/, { title: "Check in", width: "narrow", parent: "/attendance" }],
  [/^\/attendance\/check-out$/, { title: "Check out", width: "narrow", parent: "/attendance" }],
  [/^\/attendance\/face-enroll$/, { title: "Register face", width: "full", parent: "/attendance" }],
  [/^\/attendance\/face-verify$/, { title: "Verify face", width: "full", parent: "/attendance" }],
  [/^\/attendance\/admin$/, { title: "Team attendance" }],
  [/^\/attendance\/admin\/approvals$/, { title: "Approvals" }],
  [/^\/attendance\/admin\/reports$/, { title: "Reports" }],
  [/^\/attendance\/admin\/employees$/, { title: "Employees" }],
  [/^\/attendance\/admin\/offices$/, { title: "Offices", parent: ADMIN }],
  [/^\/attendance\/admin\/shifts$/, { title: "Shifts", parent: ADMIN }],
  [/^\/attendance\/admin\/calendar$/, { title: "Calendar", parent: ADMIN }],
  [/^\/attendance\/admin\/leave$/, { title: "Leave" }],
  [/^\/attendance\/admin\/blocked-attempts$/, { title: "Blocked attempts", parent: ADMIN }],
  [/^\/attendance\/admin\/audit-log$/, { title: "Audit log", parent: ADMIN }],
];

export function pageMeta(pathname: string): PageMeta {
  return PAGES.find(([pattern]) => pattern.test(pathname))?.[1] ?? { title: "", width: "full" };
}
