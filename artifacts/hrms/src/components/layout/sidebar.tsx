import React from "react";
import { Link, useLocation } from "wouter";
import {
  LayoutDashboard,
  Users,
  Building2,
  CalendarClock,
  MapPin,
  BriefcaseBusiness,
  Banknote,
  GraduationCap,
  Settings,
  Car,
  LogOut,
  Receipt,
  ShieldCheck,
  UserCircle,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/lib/auth-context";
import { Button } from "@/components/ui/button";
import { useQueryClient } from "@tanstack/react-query";

// ── Role type helpers ─────────────────────────────────────────────────────────
type Role =
  | "SUPER_ADMIN"
  | "ADMIN"
  | "HR"
  | "MANAGER"
  | "TEAM_LEADER"
  | "EMPLOYEE"
  | "INTERN";

// visibleTo: which roles can see this nav item.
// If omitted, all roles can see it.
const ALL_NAV = [
  {
    name: "Dashboard",
    href: "/",
    icon: LayoutDashboard,
    // Admins, HR, Managers see the dashboard. Employees/Interns go to My Profile instead.
    visibleTo: ["SUPER_ADMIN", "ADMIN", "HR", "MANAGER", "TEAM_LEADER"] as Role[],
  },
  {
    name: "My Profile",
    href: "/profile",
    icon: UserCircle,
    // Employees, Interns, HR, and Managers can access their profile
    visibleTo: ["EMPLOYEE", "INTERN", "HR", "MANAGER", "TEAM_LEADER"] as Role[],
  },
  {
    name: "Directory",
    href: "/employees",
    icon: Users,
    visibleTo: ["SUPER_ADMIN", "ADMIN", "HR", "MANAGER", "TEAM_LEADER"] as Role[],
  },
  {
    name: "Users",
    href: "/users",
    icon: ShieldCheck,
    visibleTo: ["SUPER_ADMIN", "ADMIN", "HR"] as Role[],
  },
  {
    name: "Org Chart",
    href: "/departments",
    icon: Building2,
    visibleTo: ["SUPER_ADMIN", "ADMIN", "HR"] as Role[],
  },
  {
    name: "Attendance",
    href: "/attendance",
    icon: CalendarClock,
    // Everyone can mark attendance
  },
  {
    name: "Field Tracking",
    href: "/field-tracking",
    icon: MapPin,
    visibleTo: ["SUPER_ADMIN", "ADMIN", "MANAGER", "TEAM_LEADER"] as Role[],
  },
  {
    name: "Vendor Visits",
    href: "/visits",
    icon: BriefcaseBusiness,
    // All roles can log visits; employees log for themselves, managers for team
  },
  {
    name: "Time Off",
    href: "/leaves",
    icon: Car,
    // Everyone can apply for leaves
  },
  {
    name: "Expenses",
    href: "/expenses",
    icon: Receipt,
    // Everyone can submit expenses
  },
  {
    name: "Payroll",
    href: "/payroll",
    icon: Banknote,
    visibleTo: ["SUPER_ADMIN", "ADMIN", "HR"] as Role[],
  },
  {
    name: "Recruitment",
    href: "/recruitment",
    icon: GraduationCap,
    visibleTo: ["SUPER_ADMIN", "ADMIN", "HR"] as Role[],
  },
  {
    name: "Settings",
    href: "/settings",
    icon: Settings,
    visibleTo: ["SUPER_ADMIN", "ADMIN", "HR"] as Role[],
  },
] as const;

// ── Sidebar ───────────────────────────────────────────────────────────────────
interface SidebarProps {
  onClose?: () => void;
}

export function Sidebar({ onClose }: SidebarProps) {
  const [location] = useLocation();
  const { user, logout } = useAuth();
  const queryClient = useQueryClient();

  const role = (user?.role ?? "EMPLOYEE") as Role;

  // Filter nav items by role
  const navigation = ALL_NAV.filter((item) => {
    if (!("visibleTo" in item)) return true; // no restriction → show to all
    return (item.visibleTo as readonly Role[]).includes(role);
  });

  const handleLogout = () => {
    logout();
    queryClient.clear();
    if (onClose) onClose();
  };

  const initials = user
    ? (user.firstName?.[0] ?? user.name?.[0] ?? "?").toUpperCase() +
      (user.lastName?.[0] ?? user.name?.split(" ")[1]?.[0] ?? "").toUpperCase()
    : "?";

  const displayName =
    user?.firstName && user?.lastName
      ? `${user.firstName} ${user.lastName}`
      : (user?.name ?? "User");

  // Human-readable role label
  const roleLabel: Record<Role, string> = {
    SUPER_ADMIN: "Super Admin",
    ADMIN: "Admin",
    HR: "HR",
    MANAGER: "Manager",
    TEAM_LEADER: "Team Leader",
    EMPLOYEE: "Employee",
    INTERN: "Intern",
  };

  return (
    <div className="flex h-full w-full flex-col border-r bg-sidebar">
      {/* Logo */}
      <div className="flex h-14 items-center justify-between border-b px-4">
        <div className="flex items-center gap-2 font-bold text-lg text-primary tracking-tight">
          <img
            src="/Khushiilogo.png"
            alt="Khushii Developer HRM Logo"
            className="h-8 w-auto object-contain"
          />
          HRMS Pro
        </div>
        {onClose && (
          <button
            onClick={onClose}
            className="md:hidden p-1 rounded-md hover:bg-sidebar-accent hover:text-sidebar-foreground transition-colors"
            aria-label="Close sidebar"
          >
            <X className="h-5 w-5 text-sidebar-foreground/70 hover:text-sidebar-foreground" />
          </button>
        )}
      </div>

      {/* Navigation */}
      <div className="flex-1 overflow-y-auto py-4">
        <nav className="space-y-1 px-2">
          {navigation.map((item) => {
            const isActive =
              location === item.href ||
              (item.href !== "/" && location.startsWith(item.href));

            return (
              <Link
                key={item.name}
                href={item.href}
                onClick={onClose}
                className={cn(
                  "group flex items-center rounded-md px-3 py-2 text-sm font-medium transition-colors",
                  isActive
                    ? "bg-primary/10 text-primary"
                    : "text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-foreground"
                )}
              >
                <item.icon
                  className={cn(
                    "mr-3 h-4 w-4 flex-shrink-0",
                    isActive
                      ? "text-primary"
                      : "text-sidebar-foreground/50 group-hover:text-sidebar-foreground/70"
                  )}
                  aria-hidden="true"
                />
                {item.name}
              </Link>
            );
          })}
        </nav>
      </div>

      {/* User panel */}
      <div className="border-t p-4 space-y-3">
        <div className="flex items-center gap-3">
          <div className="h-9 w-9 rounded-full bg-primary/20 flex items-center justify-center text-primary font-medium text-sm shrink-0">
            {initials}
          </div>
          <div className="flex flex-col min-w-0">
            <span className="text-sm font-medium leading-none truncate">
              {displayName}
            </span>
            <span className="text-xs text-muted-foreground mt-1 truncate">
              {roleLabel[role] ?? role}
            </span>
          </div>
        </div>

        <Button
          variant="ghost"
          size="sm"
          className="w-full justify-start text-muted-foreground hover:text-destructive hover:bg-destructive/10"
          onClick={handleLogout}
        >
          <LogOut className="mr-2 h-4 w-4" />
          Sign out
        </Button>
      </div>
    </div>
  );
}
