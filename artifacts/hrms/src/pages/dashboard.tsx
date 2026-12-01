import React from "react";
import { format } from "date-fns";
import { Redirect } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import {
  useGetHrDashboard, useGetTodayAttendance, useGetPendingApprovals, useGetRecentActivity,
  useListAttendance, getListAttendanceQueryKey,
} from "@workspace/api-client-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Users, UserCheck, CalendarOff, Receipt, Clock, Calendar } from "lucide-react";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell } from "recharts";
import { useAuth } from "@/lib/auth-context";

const COLORS = [
  "hsl(var(--chart-1))",
  "hsl(var(--chart-2))",
  "hsl(var(--chart-3))",
  "hsl(var(--chart-4))",
  "hsl(var(--chart-5))"
];

export default function Dashboard() {
  const today = new Date();
  const greeting = today.getHours() < 12 ? "Good morning" : today.getHours() < 18 ? "Good afternoon" : "Good evening";
  const { user } = useAuth();
  const displayName = user?.firstName
    ? user.firstName
    : user?.name?.split(" ")[0] ?? "there";

  // EMPLOYEE and INTERN don't get a dashboard — redirect to their profile
  if (user?.role === "EMPLOYEE" || user?.role === "INTERN") {
    return <Redirect to="/profile" />;
  }

  const isManager = user?.role === "MANAGER" || user?.role === "TEAM_LEADER";

  // Admin/HR/SuperAdmin use the HR summary; managers don't need it
  const [presentDialogOpen, setPresentDialogOpen] = React.useState(false);

  const { data: dashboard, isLoading: isLoadingDash } = useGetHrDashboard({
    query: { enabled: !isManager },
  });
  const { data: attendance, isLoading: isLoadingAtt } = useGetTodayAttendance();
  const { data: pending, isLoading: isLoadingPend } = useGetPendingApprovals();
  const { data: activity, isLoading: isLoadingAct } = useGetRecentActivity();
  const { data: presentTodayList } = useListAttendance(
    { date: today.toISOString().split("T")[0] },
    { query: { queryKey: getListAttendanceQueryKey({ date: today.toISOString().split("T")[0] }) } }
  );

  // ── Auto-refresh dashboard every 2 minutes ──────────────────────────────
  const queryClient = useQueryClient();
  React.useEffect(() => {
    const id = setInterval(() => queryClient.invalidateQueries(), 2 * 60 * 1000);
    return () => clearInterval(id);
  }, [queryClient]);

  // Manager-specific dashboard — team-focused, no org-wide HR stats
  if (isManager) {
    return (
      <div className="space-y-6 animate-in fade-in duration-500">
        <div>
          <h2 className="text-3xl font-bold tracking-tight text-primary">{greeting}, {displayName}</h2>
          <p className="text-muted-foreground">{format(today, "EEEE, MMMM d, yyyy")}</p>
        </div>

        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Present Today</CardTitle>
              <UserCheck className="h-4 w-4 text-success" />
            </CardHeader>
            <CardContent>
              {isLoadingAtt ? <Skeleton className="h-8 w-20" /> : (
                <>
                  <button
                    type="button"
                    className="text-2xl font-bold text-success text-left hover:underline focus:outline-none"
                    onClick={() => setPresentDialogOpen(true)}
                    aria-label="View present employees"
                  >
                    {attendance?.presentCount || 0}
                  </button>
                  <p className="text-xs text-muted-foreground mt-1">{attendance?.lateCount || 0} late</p>
                </>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Absent Today</CardTitle>
              <Users className="h-4 w-4 text-destructive" />
            </CardHeader>
            <CardContent>
              {isLoadingAtt ? <Skeleton className="h-8 w-20" /> : (
                <>
                  <div className="text-2xl font-bold text-destructive">{attendance?.absentCount || 0}</div>
                  <p className="text-xs text-muted-foreground mt-1">Not checked in</p>
                </>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">On Leave Today</CardTitle>
              <CalendarOff className="h-4 w-4 text-orange-500" />
            </CardHeader>
            <CardContent>
              {isLoadingAtt ? <Skeleton className="h-8 w-20" /> : (
                <>
                  <div className="text-2xl font-bold text-orange-500">{attendance?.onLeaveCount || 0}</div>
                  <p className="text-xs text-muted-foreground mt-1">Approved leave</p>
                </>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Pending Approvals</CardTitle>
              <Clock className="h-4 w-4 text-warning" />
            </CardHeader>
            <CardContent>
              {isLoadingPend ? <Skeleton className="h-8 w-20" /> : (
                <>
                  <div className="text-2xl font-bold text-warning">{pending?.total || 0}</div>
                  <p className="text-xs text-muted-foreground mt-1">
                    {pending?.leaves || 0} leaves · {pending?.expenses || 0} expenses
                  </p>
                </>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Recent Activity */}
        <Card>
          <CardHeader>
            <CardTitle>Recent Activity</CardTitle>
            <CardDescription>Latest updates from your team</CardDescription>
          </CardHeader>
          <CardContent className="px-0">
            {isLoadingAct ? (
              <div className="space-y-4 px-6"><Skeleton className="h-12 w-full" /><Skeleton className="h-12 w-full" /></div>
            ) : (
              <div className="max-h-[300px] overflow-y-auto px-6 space-y-4">
                {(Array.isArray(activity) ? activity : []).map((item: any, i: number) => {
                  const Icon = item.type === "leave" ? Calendar : item.type === "expense" ? Receipt : Clock;
                  const colorClass = item.type === "leave" ? "text-warning bg-warning/10" : item.type === "expense" ? "text-destructive bg-destructive/10" : "text-primary bg-primary/10";
                  return (
                    <div key={item.id || i} className="flex items-start gap-4">
                      <div className={`h-8 w-8 rounded-full flex items-center justify-center shrink-0 ${colorClass}`}>
                        <Icon className="h-4 w-4" />
                      </div>
                      <div>
                        <p className="text-sm font-medium">{item.message}</p>
                        <p className="text-[10px] text-muted-foreground mt-1">
                          {item.timestamp ? new Date(item.timestamp).toLocaleString() : ""}
                        </p>
                      </div>
                    </div>
                  );
                })}
                {(!Array.isArray(activity) || activity.length === 0) && (
                  <div className="text-center text-muted-foreground text-sm py-4">No recent activity</div>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-in fade-in duration-500">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h2 className="text-3xl font-bold tracking-tight text-primary">{greeting}, {displayName}</h2>
          <p className="text-muted-foreground">{format(today, "EEEE, MMMM d, yyyy")}</p>
        </div>
      </div>

      {/* Stats Cards */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Employees</CardTitle>
            <Users className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            {isLoadingDash ? <Skeleton className="h-8 w-20" /> : (
              <>
                <div className="text-2xl font-bold" data-testid="text-total-employees">{dashboard?.totalEmployees || 0}</div>
                <p className="text-xs text-muted-foreground mt-1">
                  {dashboard?.openPositions || 0} open positions
                </p>
              </>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Present Today</CardTitle>
            <UserCheck className="h-4 w-4 text-success" />
          </CardHeader>
          <CardContent>
            {isLoadingDash ? <Skeleton className="h-8 w-20" /> : (
              <>
                <button
                  type="button"
                  className="text-2xl font-bold text-success text-left hover:underline focus:outline-none"
                  onClick={() => setPresentDialogOpen(true)}
                  aria-label="View present employees"
                >
                  {dashboard?.presentToday || 0}
                </button>
                <p className="text-xs text-muted-foreground mt-1">
                  {dashboard?.totalEmployees ? Math.round((dashboard.presentToday / dashboard.totalEmployees) * 100) : 0}% attendance
                </p>
                <p className="text-xs text-muted-foreground mt-2">Click the present total to view the employee list.</p>
              </>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">On Leave</CardTitle>
            <CalendarOff className="h-4 w-4 text-warning" />
          </CardHeader>
          <CardContent>
            {isLoadingDash ? <Skeleton className="h-8 w-20" /> : (
              <>
                <div className="text-2xl font-bold text-warning" data-testid="text-on-leave">{dashboard?.onLeaveToday || 0}</div>
                <p className="text-xs text-muted-foreground mt-1">
                  {dashboard?.pendingLeaves || 0} pending requests
                </p>
              </>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Pending Expenses</CardTitle>
            <Receipt className="h-4 w-4 text-destructive" />
          </CardHeader>
          <CardContent>
            {isLoadingDash ? <Skeleton className="h-8 w-20" /> : (
              <>
                <div className="text-2xl font-bold" data-testid="text-pending-expenses">₹{Number(dashboard?.pendingExpenses || 0).toLocaleString()}</div>
                <p className="text-xs text-muted-foreground mt-1">{(dashboard as any)?.pendingExpensesCount ?? 0} claims awaiting approval</p>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 grid-cols-1 md:grid-cols-3">
        <Card className="col-span-1">
          <CardHeader>
            <CardTitle>Today's HR Events</CardTitle>
            <CardDescription>Birthdays and anniversaries</CardDescription>
          </CardHeader>
          <CardContent>
            {isLoadingDash ? (
              <div className="space-y-4"><Skeleton className="h-10 w-full" /><Skeleton className="h-10 w-full" /></div>
            ) : (
              <div className="space-y-3">
                {(dashboard?.todayEvents || []).length > 0 ? (
                  (dashboard?.todayEvents || []).map((event, idx) => (
                    <div key={`${event.employeeId}-${event.type}-${idx}`} className="rounded-lg border border-border p-3">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <p className="text-sm font-medium">{event.employeeName}</p>
                          <p className="text-xs text-muted-foreground">{event.role}</p>
                        </div>
                        <Badge className="rounded-full px-2 py-1 text-xs uppercase" variant="outline">
                          {event.type}
                        </Badge>
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="text-sm text-muted-foreground">No birthdays or anniversaries today.</div>
                )}
              </div>
            )}
          </CardContent>
        </Card>
        {/* Today's Attendance Summary */}
        <Card className="col-span-1">
          <CardHeader>
            <CardTitle>Today's Attendance</CardTitle>
            <CardDescription>Live attendance tracking</CardDescription>
          </CardHeader>
          <CardContent>
            {isLoadingAtt ? (
              <div className="space-y-4"><Skeleton className="h-10 w-full" /><Skeleton className="h-10 w-full" /></div>
            ) : (
              <div className="space-y-4">
                <div className="flex justify-between items-center border-b pb-2">
                  <span className="text-sm font-medium">Present</span>
                  <Badge variant="outline" className="bg-success/10 text-success border-success/20">{attendance?.presentCount || 0}</Badge>
                </div>
                <div className="flex justify-between items-center border-b pb-2">
                  <span className="text-sm font-medium">Absent</span>
                  <Badge variant="outline" className="bg-destructive/10 text-destructive border-destructive/20">{attendance?.absentCount || 0}</Badge>
                </div>
                <div className="flex justify-between items-center border-b pb-2">
                  <span className="text-sm font-medium">Late</span>
                  <Badge variant="outline" className="bg-warning/10 text-warning border-warning/20">{attendance?.lateCount || 0}</Badge>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-sm font-medium">On Field</span>
                  <Badge variant="outline" className="bg-primary/10 text-primary border-primary/20">{attendance?.fieldCount || 0}</Badge>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Pending Approvals */}
        <Card className="col-span-1">
          <CardHeader>
            <CardTitle>Action Required</CardTitle>
            <CardDescription>Pending approvals</CardDescription>
          </CardHeader>
          <CardContent>
            {isLoadingPend ? (
              <div className="space-y-4"><Skeleton className="h-10 w-full" /><Skeleton className="h-10 w-full" /></div>
            ) : (
              <div className="flex flex-col items-center justify-center py-4 space-y-6">
                <div className="text-5xl font-bold text-primary">{pending?.total || 0}</div>
                <div className="grid grid-cols-2 gap-4 w-full">
                  <div className="flex flex-col items-center p-3 bg-muted rounded-lg">
                    <Calendar className="h-5 w-5 mb-2 text-warning" />
                    <span className="text-2xl font-bold">{pending?.leaves || 0}</span>
                    <span className="text-xs text-muted-foreground">Leaves</span>
                  </div>
                  <div className="flex flex-col items-center p-3 bg-muted rounded-lg">
                    <Receipt className="h-5 w-5 mb-2 text-destructive" />
                    <span className="text-2xl font-bold">{pending?.expenses || 0}</span>
                    <span className="text-xs text-muted-foreground">Expenses</span>
                  </div>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Recent Activity */}
        <Card className="col-span-1">
          <CardHeader>
            <CardTitle>Recent Activity</CardTitle>
            <CardDescription>Latest HR updates</CardDescription>
          </CardHeader>
          <CardContent className="px-0">
            {isLoadingAct ? (
              <div className="space-y-4 px-6"><Skeleton className="h-12 w-full" /><Skeleton className="h-12 w-full" /></div>
            ) : (
              <div className="max-h-[250px] overflow-y-auto px-6 space-y-4">
                {(Array.isArray(activity) ? activity : []).map((item: any, i: number) => {
                  const Icon = item.type === 'leave' ? Calendar : item.type === 'expense' ? Receipt : Clock;
                  const colorClass = item.type === 'leave' ? 'text-warning bg-warning/10' : item.type === 'expense' ? 'text-destructive bg-destructive/10' : 'text-primary bg-primary/10';
                  return (
                    <div key={item.id || i} className="flex items-start gap-4" data-testid={`activity-${item.id || i}`}>
                      <div className={`h-8 w-8 rounded-full flex items-center justify-center shrink-0 ${colorClass}`}>
                        <Icon className="h-4 w-4" />
                      </div>
                      <div>
                        <p className="text-sm font-medium">{item.message}</p>
                        <p className="text-[10px] text-muted-foreground mt-1">
                          {item.timestamp ? new Date(item.timestamp).toLocaleString() : ""}
                        </p>
                      </div>
                    </div>
                  )
                })}
                {(!Array.isArray(activity) || activity.length === 0) && (
                  <div className="text-center text-muted-foreground text-sm py-4">No recent activity</div>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-7">
        {/* Attendance Trend Chart */}
        <Card className="col-span-4">
          <CardHeader>
            <CardTitle>Attendance Trend</CardTitle>
            <CardDescription>Last 7 days</CardDescription>
          </CardHeader>
          <CardContent>
            {isLoadingDash ? <Skeleton className="h-[300px] w-full" /> : (
              <div className="h-[300px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={dashboard?.attendanceTrend || []}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
                    <XAxis dataKey="date" stroke="hsl(var(--muted-foreground))" fontSize={12} tickLine={false} axisLine={false} />
                    <YAxis stroke="hsl(var(--muted-foreground))" fontSize={12} tickLine={false} axisLine={false} />
                    <Tooltip
                      contentStyle={{ backgroundColor: 'hsl(var(--card))', borderColor: 'hsl(var(--border))', borderRadius: '8px' }}
                      itemStyle={{ color: 'hsl(var(--foreground))' }}
                    />
                    <Bar dataKey="present" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} name="Present" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Department Breakdown */}
        <Card className="col-span-3">
          <CardHeader>
            <CardTitle>Department Breakdown</CardTitle>
            <CardDescription>Employees by department</CardDescription>
          </CardHeader>
          <CardContent>
            {isLoadingDash ? <Skeleton className="h-[300px] w-full" /> : (
              <div className="h-[300px] w-full flex items-center justify-center">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={dashboard?.departmentBreakdown || []}
                      cx="50%"
                      cy="50%"
                      innerRadius={60}
                      outerRadius={100}
                      paddingAngle={2}
                      dataKey="count"
                      nameKey="department"
                    >
                      {(dashboard?.departmentBreakdown || []).map((entry: any, index: number) => (
                        <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{ backgroundColor: 'hsl(var(--card))', borderColor: 'hsl(var(--border))', borderRadius: '8px' }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <Dialog open={presentDialogOpen} onOpenChange={setPresentDialogOpen}>
        <DialogContent className="max-w-md sm:max-w-lg max-h-[70vh] overflow-hidden">
          <DialogHeader>
            <DialogTitle>Present Employees</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 pt-2 max-h-[55vh] overflow-y-auto pr-1">
            {presentTodayList ? (
              presentTodayList
                .filter((record: any) => ["Present", "WFH", "Outdoor Duty"].includes(record.status))
                .map((record: any) => (
                  <div key={record.id} className="rounded-lg border border-border p-3">
                    <p className="font-medium">{record.employeeName}</p>
                    <p className="text-xs text-muted-foreground">{record.status}</p>
                  </div>
                ))
            ) : (
              <div className="text-sm text-muted-foreground">Loading present employees…</div>
            )}
            {presentTodayList && presentTodayList.filter((record: any) => ["Present", "WFH", "Outdoor Duty"].includes(record.status)).length === 0 && (
              <div className="text-sm text-muted-foreground">No present employees found for today.</div>
            )}
          </div>
          <DialogFooter>
            <Button variant="secondary" onClick={() => setPresentDialogOpen(false)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
