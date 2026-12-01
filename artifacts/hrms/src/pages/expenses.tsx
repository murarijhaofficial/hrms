import { useState, useMemo, useRef, useCallback, useEffect } from "react";
import { format } from "date-fns";
import { useQueryClient } from "@tanstack/react-query";
import {
  useListExpenses, useCreateExpense, useApproveExpense,
  useListEmployees, getListExpensesQueryKey,
} from "@workspace/api-client-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import { IndianRupee, FileText, CheckCircle, Paperclip, ExternalLink, Camera } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { PaginationBar, usePagination } from "@/components/ui/pagination-bar";
import { SearchableEmployeeSelect } from "@/components/ui/searchable-employee-select";

export default function ExpensesPage() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const role = user?.role ?? "";

  const isEmployee = role === "EMPLOYEE" || role === "INTERN";
  // Expense approval: only MANAGER and TEAM_LEADER approve expenses
  const canApprove = ["MANAGER", "TEAM_LEADER"].includes(role);
  const isManager = role === "MANAGER" || role === "TEAM_LEADER";

  const [month, setMonth] = useState(format(new Date(), "yyyy-MM"));
  // Employees locked to their own ID
  const [employeeId, setEmployeeId] = useState<string>(
    isEmployee && user?.employeeId ? user.employeeId.toString() : "all"
  );
  const [status, setStatus] = useState<string>("all");

  const [isSubmitDialog, setIsSubmitDialog] = useState(false);
  const [submitData, setSubmitData] = useState({
    employeeId: isEmployee && user?.employeeId ? user.employeeId.toString() : "",
    category: "Food", amount: "", date: format(new Date(), "yyyy-MM-dd"),
    description: "", isAutoTravel: false, km: "", rate: "5",
    billPhoto: "" as string,  // base64 or empty
  });
  const [previewPhoto, setPreviewPhoto] = useState<string | null>(null);

  // Camera capture states and refs
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // Reset form and camera states when dialog is opened/closed
  useEffect(() => {
    if (!isSubmitDialog) {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      setCameraActive(false);
      setCameraError(false);
    } else {
      // Reset form when dialog opens
      setSubmitData({
        employeeId: isEmployee && user?.employeeId ? user.employeeId.toString() : "",
        category: "Food", amount: "", date: format(new Date(), "yyyy-MM-dd"),
        description: "", isAutoTravel: false, km: "", rate: "5",
        billPhoto: "" as string,
      });
    }
  }, [isSubmitDialog, isEmployee, user?.employeeId]);

  // Cleanup camera stream on unmount
  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const startCamera = useCallback(async () => {
    setCameraError(false);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
    } catch (err) {
      console.error("Camera access error:", err);
      setCameraError(true);
    }
  }, []);

  useEffect(() => {
    if (cameraActive && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
      videoRef.current.play().catch((err) => console.error("Error playing video:", err));
    }
  }, [cameraActive]);

  const capturePhoto = useCallback(() => {
    if (videoRef.current && canvasRef.current) {
      const ctx = canvasRef.current.getContext("2d");
      if (!ctx) return;
      canvasRef.current.width = videoRef.current.videoWidth;
      canvasRef.current.height = videoRef.current.videoHeight;
      ctx.drawImage(videoRef.current, 0, 0);
      const dataUrl = canvasRef.current.toDataURL("image/jpeg", 0.8);
      setSubmitData((d) => ({ ...d, billPhoto: dataUrl }));
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
      setCameraActive(false);
    }
  }, []);

  // ── Pagination ──────────────────────────────────────────────────────────
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const queryParams = { 
    month: month, 
    employeeId: employeeId !== "all" ? Number(employeeId) : undefined,
    status: status !== "all" ? status : undefined
  };

  const { data: rawExpenses, isLoading } = useListExpenses(queryParams, {
    query: { queryKey: getListExpensesQueryKey(queryParams) }
  });

  const { data: allEmployeesRaw } = useListEmployees();

  // Managers see only their team's employees; employees see no dropdown
  const allEmployees = (allEmployeesRaw || []) as any[];
  const employees = isEmployee
    ? []
    : isManager && user?.employeeId
    ? allEmployees.filter((e: any) => e.managerId === user.employeeId)
    : allEmployees;

  // Filter expenses by role
  const expenses = useMemo(() => {
    if (!rawExpenses) return [];
    // Employees see only their own
    if (isEmployee && user?.employeeId) {
      return (rawExpenses as any[]).filter((exp: any) => exp.employeeId === user.employeeId);
    }
    // Managers see only their team
    if (isManager && user?.employeeId) {
      const teamIds = new Set(
        allEmployees.filter((e: any) => e.managerId === user.employeeId).map((e: any) => e.id)
      );
      return (rawExpenses as any[]).filter((exp: any) => teamIds.has(exp.employeeId));
    }
    return rawExpenses as any[];
  }, [rawExpenses, isEmployee, isManager, user?.employeeId, allEmployees]);


  const pagedExpenses = usePagination(expenses, page, pageSize);

  const createExpense = useCreateExpense({
    mutation: {
      onSuccess: () => {
        toast({ title: "Expense submitted successfully" });
        setIsSubmitDialog(false);
        queryClient.invalidateQueries({ queryKey: getListExpensesQueryKey() });
      },
      onError: (err) => toast({ title: "Failed to submit", description: String(err), variant: "destructive" })
    }
  });

  const approveExpense = useApproveExpense({
    mutation: {
      onSuccess: () => {
        toast({ title: "Expense approved" });
        queryClient.invalidateQueries({ queryKey: getListExpensesQueryKey() });
      },
      onError: (err) => toast({ title: "Failed to approve", description: String(err), variant: "destructive" })
    }
  });

  const handleSubmit = () => {
    const empId = isEmployee && user?.employeeId ? user.employeeId : Number(submitData.employeeId);
    if (!empId) { toast({ title: "Select an employee", variant: "destructive" }); return; }

    if (!submitData.billPhoto || submitData.billPhoto.trim() === "") {
      toast({ title: "Receipt photo is required", description: "Please capture a photo of the receipt using the camera.", variant: "destructive" });
      return;
    }

    let finalAmount = Number(submitData.amount);
    if (submitData.isAutoTravel) finalAmount = Number(submitData.km) * Number(submitData.rate);

    createExpense.mutate({
      data: {
        employeeId: empId,
        category: submitData.category as any,
        amount: finalAmount,
        date: submitData.date,
        description: submitData.description,
        billPhoto: submitData.billPhoto,
        isAutoTravel: submitData.isAutoTravel,
        travelKm: submitData.isAutoTravel ? Number(submitData.km) : undefined,
        travelRate: submitData.isAutoTravel ? Number(submitData.rate) : undefined
      }
    });
  };

  const handleApprove = (id: number) => {
    approveExpense.mutate({ id, data: { action: 'approve' } });
  };

  const getStatusColor = (status: string) => {
    switch (status.toLowerCase()) {
      case "manager approved": return "bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-400";
      case "accounts approved": return "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400";
      case "rejected": return "bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-400";
      case "pending": return "bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-400";
      default: return "bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-300";
    }
  };

  const stats = useMemo(() => {
    if (!expenses || expenses.length === 0) return { pendingAmount: 0, claims: 0, approved: 0 };
    return expenses.reduce((acc: any, exp: any) => {
      acc.claims += 1;
      if (exp.status === "Pending") acc.pendingAmount += Number(exp.amount) || 0;
      if (exp.status === "Manager Approved" || exp.status === "Accounts Approved") acc.approved += 1;
      return acc;
    }, { pendingAmount: 0, claims: 0, approved: 0 });
  }, [expenses]);

  return (
    <div className="flex-1 space-y-4 p-4 md:p-8 pt-6">
      <div className="flex items-center justify-between">
        <h2 className="text-3xl font-bold tracking-tight">Expenses</h2>
        <Dialog open={isSubmitDialog} onOpenChange={setIsSubmitDialog}>
          <DialogTrigger asChild>
            <Button data-testid="button-submit-expense">Submit Expense</Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Submit New Expense</DialogTitle>
            </DialogHeader>
            <div className="grid gap-4 py-4">
              {/* Employee selector — hidden for regular employees (auto-filled) */}
              {!isEmployee && (
                <div className="grid gap-2">
                  <Label htmlFor="emp">Employee</Label>
                  <SearchableEmployeeSelect
                    employees={employees}
                    value={submitData.employeeId}
                    onValueChange={(v) => setSubmitData({ ...submitData, employeeId: v })}
                    placeholder="Search employee..."
                  />
                </div>
              )}
              <div className="grid grid-cols-2 gap-4">
                <div className="grid gap-2">
                  <Label htmlFor="date">Date</Label>
                  <Input id="date" type="date" value={submitData.date} onChange={e => setSubmitData({...submitData, date: e.target.value})} />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="category">Category</Label>
                  <Select value={submitData.category} onValueChange={v => setSubmitData({...submitData, category: v})}>
                    <SelectTrigger id="category"><SelectValue placeholder="Category" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Fuel">Fuel</SelectItem>
                      <SelectItem value="Food">Food</SelectItem>
                      <SelectItem value="Hotel">Hotel</SelectItem>
                      <SelectItem value="Toll">Toll</SelectItem>
                      <SelectItem value="Parking">Parking</SelectItem>
                      <SelectItem value="Miscellaneous">Miscellaneous</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              
              <div className="flex items-center space-x-2 py-2">
                <Switch id="auto-travel" checked={submitData.isAutoTravel} onCheckedChange={c => setSubmitData({...submitData, isAutoTravel: c})} />
                <Label htmlFor="auto-travel">Auto-calculate Travel (KM × Rate)</Label>
              </div>

              {submitData.isAutoTravel ? (
                <div className="grid grid-cols-2 gap-4 bg-muted/50 p-3 rounded-md">
                  <div className="grid gap-2">
                    <Label htmlFor="km">KM Travelled</Label>
                    <Input id="km" type="number" value={submitData.km} onChange={e => setSubmitData({...submitData, km: e.target.value})} />
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor="rate">Per KM Rate (₹)</Label>
                    <Input id="rate" type="number" value={submitData.rate} onChange={e => setSubmitData({...submitData, rate: e.target.value})} />
                  </div>
                  <div className="col-span-2 text-sm text-right font-medium">
                    Calculated: ₹{(Number(submitData.km) || 0) * (Number(submitData.rate) || 0)}
                  </div>
                </div>
              ) : (
                <div className="grid gap-2">
                  <Label htmlFor="amount">Amount (₹)</Label>
                  <Input id="amount" type="number" value={submitData.amount} onChange={e => setSubmitData({...submitData, amount: e.target.value})} />
                </div>
              )}
              
              <div className="grid gap-2">
                <Label htmlFor="description">Description</Label>
                <Input id="description" value={submitData.description} onChange={e => setSubmitData({...submitData, description: e.target.value})} />
              </div>

              {/* Receipt Photo Capture */}
              <div className="grid gap-2">
                <Label className="flex items-center gap-1 font-medium">
                  Receipt Photo <span className="text-destructive">*</span>
                </Label>

                {submitData.billPhoto ? (
                  <div className="space-y-3">
                    <div className="relative rounded-lg overflow-hidden bg-muted aspect-video flex items-center justify-center border">
                      <img src={submitData.billPhoto} alt="Receipt Preview" className="w-full h-full object-cover" />
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="w-full"
                      onClick={() => {
                        setSubmitData(d => ({ ...d, billPhoto: "" }));
                        startCamera();
                      }}
                    >
                      Retake Photo
                    </Button>
                  </div>
                ) : !cameraActive ? (
                  <div className="space-y-2">
                    {cameraError && (
                      <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-sm text-amber-700 text-center">
                        Camera not available or access denied.
                      </div>
                    )}
                    <Button type="button" onClick={startCamera} className="w-full" variant="outline">
                      <Camera className="h-4 w-4 mr-2" /> Open Camera
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="relative rounded-lg overflow-hidden bg-black aspect-video border">
                      <video ref={videoRef} className="w-full h-full object-cover" muted playsInline autoPlay />
                      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                        <div className="border-2 border-dashed border-white/40 rounded-lg w-[85%] h-[85%]" />
                      </div>
                    </div>
                    <canvas ref={canvasRef} className="hidden" />
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        className="flex-1"
                        onClick={() => {
                          streamRef.current?.getTracks().forEach((t) => t.stop());
                          streamRef.current = null;
                          setCameraActive(false);
                        }}
                      >
                        Cancel
                      </Button>
                      <Button type="button" onClick={capturePhoto} className="flex-1">
                        <Camera className="h-4 w-4 mr-2" /> Capture
                      </Button>
                    </div>
                  </div>
                )}
                <p className="text-xs text-muted-foreground text-center">Receipt photo is mandatory and must be captured from camera.</p>
              </div>
            </div>
            <DialogFooter>
              <Button onClick={handleSubmit} disabled={createExpense.isPending} data-testid="submit-expense-btn">Submit</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Pending Amount</CardTitle>
            <IndianRupee className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">₹{stats.pendingAmount.toFixed(2)}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Claims</CardTitle>
            <FileText className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.claims}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Approved This Month</CardTitle>
            <CheckCircle className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.approved}</div>
          </CardContent>
        </Card>
      </div>

      <div className="flex flex-wrap items-center gap-4 py-4">
        <div className="flex items-center gap-2">
          <Select
            value={month.split("-")[1]}
            onValueChange={(val) => {
              const yearPart = month.split("-")[0];
              setMonth(`${yearPart}-${val}`);
            }}
          >
            <SelectTrigger className="w-[125px]">
              <SelectValue placeholder="Month" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="01">January</SelectItem>
              <SelectItem value="02">February</SelectItem>
              <SelectItem value="03">March</SelectItem>
              <SelectItem value="04">April</SelectItem>
              <SelectItem value="05">May</SelectItem>
              <SelectItem value="06">June</SelectItem>
              <SelectItem value="07">July</SelectItem>
              <SelectItem value="08">August</SelectItem>
              <SelectItem value="09">September</SelectItem>
              <SelectItem value="10">October</SelectItem>
              <SelectItem value="11">November</SelectItem>
              <SelectItem value="12">December</SelectItem>
            </SelectContent>
          </Select>

          <Select
            value={month.split("-")[0]}
            onValueChange={(val) => {
              const monthPart = month.split("-")[1];
              setMonth(`${val}-${monthPart}`);
            }}
          >
            <SelectTrigger className="w-[95px]">
              <SelectValue placeholder="Year" />
            </SelectTrigger>
            <SelectContent>
              {Array.from({ length: 6 }, (_, i) => {
                const y = String(new Date().getFullYear() - 3 + i);
                return (
                  <SelectItem key={y} value={y}>
                    {y}
                  </SelectItem>
                );
              })}
            </SelectContent>
          </Select>
        </div>
        {!isEmployee && (
          <SearchableEmployeeSelect
            employees={employees}
            value={employeeId}
            onValueChange={setEmployeeId}
            placeholder="Filter by employee..."
            className="w-[200px]"
            allowAll
          />
        )}
        <Select value={status} onValueChange={setStatus}>
          <SelectTrigger className="w-[160px]">
            <SelectValue placeholder="All Status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Status</SelectItem>
            <SelectItem value="Pending">Pending</SelectItem>
            <SelectItem value="Manager Approved">Manager Approved</SelectItem>
            <SelectItem value="Accounts Approved">Accounts Approved</SelectItem>
            <SelectItem value="Rejected">Rejected</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <Card>
        <Table data-testid="table-expenses">
          <TableHeader>
            <TableRow>
              <TableHead>Employee</TableHead>
              <TableHead>Date</TableHead>
              <TableHead>Category</TableHead>
              <TableHead>Description</TableHead>
              <TableHead>Amount</TableHead>
              <TableHead>Receipt</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <TableRow><TableCell colSpan={8} className="text-center py-6">Loading...</TableCell></TableRow>
            ) : pagedExpenses.length === 0 ? (
              <TableRow><TableCell colSpan={8} className="text-center py-6 text-muted-foreground">No expenses found</TableCell></TableRow>
            ) : (
              pagedExpenses.map((expense: any) => (
                <TableRow key={expense.id} data-testid={`row-expense-${expense.id}`}>
                  <TableCell className="font-medium">{expense.employeeName || `EMP #${expense.employeeId}`}</TableCell>
                  <TableCell>{format(new Date(expense.date), "dd MMM yyyy")}</TableCell>
                  <TableCell>{expense.category}</TableCell>
                  <TableCell className="max-w-[150px] truncate" title={expense.description}>{expense.description || "—"}</TableCell>
                  <TableCell className="font-medium">₹{Number(expense.amount).toFixed(2)}</TableCell>
                  <TableCell>
                    {expense.billPhoto ? (
                      <button
                        type="button"
                        onClick={() => setPreviewPhoto(expense.billPhoto)}
                        className="text-xs text-primary underline underline-offset-2 cursor-pointer hover:text-primary/80 transition-colors bg-transparent border-0 p-0"
                      >
                        View
                      </button>
                    ) : (
                      <span className="text-xs text-muted-foreground">—</span>
                    )}
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline" className={getStatusColor(expense.status)}>{expense.status}</Badge>
                  </TableCell>
                  <TableCell>
                    {canApprove && expense.status === "Pending" && (
                      <Button size="sm" variant="outline" className="text-blue-600 border-blue-200 hover:bg-blue-50"
                        onClick={() => handleApprove(expense.id)} disabled={approveExpense.isPending}
                        data-testid={`btn-approve-${expense.id}`}>
                        Approve
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
        <PaginationBar
          page={page} pageSize={pageSize} total={expenses.length}
          onPageChange={setPage}
          onPageSizeChange={(s) => { setPageSize(s); setPage(1); }}
        />
      </Card>

      {/* Bill Preview Dialog */}
      <Dialog open={!!previewPhoto} onOpenChange={(open) => !open && setPreviewPhoto(null)}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Bill / Receipt Preview</DialogTitle>
          </DialogHeader>
          <div className="flex flex-col items-center justify-center p-2 min-h-[200px]">
            {previewPhoto && (
              previewPhoto.startsWith("data:application/pdf") ? (
                <iframe
                  src={previewPhoto}
                  title="Bill PDF Preview"
                  className="w-full h-[60vh] border rounded-md"
                />
              ) : (
                <img
                  src={previewPhoto}
                  alt="Bill Preview"
                  className="max-w-full max-h-[60vh] object-contain rounded-md shadow-md"
                />
              )
            )}
          </div>
          <DialogFooter className="sm:justify-between gap-2">
            {previewPhoto && (
              <a
                href={previewPhoto}
                download={`bill_${Date.now()}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                <Button type="button" variant="outline">
                  Open in New Tab / Download
                </Button>
              </a>
            )}
            <Button type="button" onClick={() => setPreviewPhoto(null)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
