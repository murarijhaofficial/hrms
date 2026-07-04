import { useState } from "react";
import { format } from "date-fns";
import { useQueryClient } from "@tanstack/react-query";
import { Plus, ShieldOff } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SearchableEmployeeSelect } from "@/components/ui/searchable-employee-select";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/lib/auth-context";
import {
  useListPayroll, useGeneratePayroll, useListSalaryStructures, useCreateSalaryStructure,
  useListEmployees,
  getListPayrollQueryKey, getListSalaryStructuresQueryKey
} from "@workspace/api-client-react";

export default function PayrollPage() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { user } = useAuth();

  // Hard guard — only SUPER_ADMIN, ADMIN, HR can access payroll
  if (!["SUPER_ADMIN", "ADMIN", "HR"].includes(user?.role ?? "")) {
    return (
      <div className="flex flex-col items-center justify-center h-[50vh] gap-3 text-muted-foreground">
        <ShieldOff className="h-10 w-10 opacity-40" />
        <p className="text-lg font-medium">Access Denied</p>
        <p className="text-sm">You don't have permission to view payroll.</p>
      </div>
    );
  }
  const [month, setMonth] = useState<string>(format(new Date(), "yyyy-MM"));

  const [isStructureDialog, setIsStructureDialog] = useState(false);
  const [structureData, setStructureData] = useState({
    employeeId: "", basic: "", hra: "", specialAllowance: "", conveyance: "",
    telephoneReimbursement: "", medicalAllowance: "", educationAllowance: "",
    gradeAllowance: "", specialAssistance: "", employeePf: "", employerPf: "",
    effectiveFrom: format(new Date(), "yyyy-MM-dd")
  });
  const [selectedPayslip, setSelectedPayslip] = useState<any | null>(null);

  const { data: payroll } = useListPayroll({ month });
  const { data: structures } = useListSalaryStructures();
  const { data: employees } = useListEmployees();

  const generatePayroll = useGeneratePayroll({
    mutation: {
      onSuccess: () => {
        toast({ title: "Payroll generated successfully" });
        queryClient.invalidateQueries({ queryKey: getListPayrollQueryKey() });
      },
      onError: (err) => toast({ title: "Failed to generate payroll", description: String(err), variant: "destructive" })
    }
  });

  const createStructure = useCreateSalaryStructure({
    mutation: {
      onSuccess: () => {
        toast({ title: "Salary structure saved" });
        setIsStructureDialog(false);
        setStructureData({
          employeeId: "", basic: "", hra: "", specialAllowance: "", conveyance: "",
          telephoneReimbursement: "", medicalAllowance: "", educationAllowance: "",
          gradeAllowance: "", specialAssistance: "", employeePf: "", employerPf: "",
          effectiveFrom: format(new Date(), "yyyy-MM-dd")
        });
        queryClient.invalidateQueries({ queryKey: getListSalaryStructuresQueryKey() });
      },
      onError: (err) => toast({ title: "Failed to save structure", description: String(err), variant: "destructive" })
    }
  });

  const handleCreateStructure = () => {
    createStructure.mutate({
      data: {
        employeeId: Number(structureData.employeeId),
        basic: Number(structureData.basic),
        hra: Number(structureData.hra) || undefined,
        specialAllowance: Number(structureData.specialAllowance) || undefined,
        conveyance: Number(structureData.conveyance) || undefined,
        telephoneReimbursement: Number(structureData.telephoneReimbursement) || undefined,
        medicalAllowance: Number(structureData.medicalAllowance) || undefined,
        educationAllowance: Number(structureData.educationAllowance) || undefined,
        gradeAllowance: Number(structureData.gradeAllowance) || undefined,
        specialAssistance: Number(structureData.specialAssistance) || undefined,
        employeePf: Number(structureData.employeePf) || undefined,
        employerPf: Number(structureData.employerPf) || undefined,
        effectiveFrom: structureData.effectiveFrom,
      }
    });
  };

  return (
    <div className="flex-1 space-y-4 p-4 md:p-8 pt-6">
      <div className="flex items-center justify-between space-y-2">
        <h2 className="text-3xl font-bold tracking-tight">Payroll & Compensation</h2>
      </div>

      <Tabs defaultValue="payroll" className="space-y-4">
        <TabsList>
          <TabsTrigger value="payroll">Payroll Records</TabsTrigger>
          <TabsTrigger value="structures">Salary Structures</TabsTrigger>
        </TabsList>

        <TabsContent value="payroll" className="space-y-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle>Payroll for {month}</CardTitle>
                <CardDescription>Monthly payroll processing</CardDescription>
              </div>
              <div className="flex space-x-2 items-center">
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

                <Button onClick={() => generatePayroll.mutate({ data: { month } })} disabled={generatePayroll.isPending}>
                  {generatePayroll.isPending ? "Generating…" : "Generate Payroll"}
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Employee</TableHead>
                    <TableHead>Present Days</TableHead>
                    <TableHead>LOP Days</TableHead>
                    <TableHead>Basic</TableHead>
                    <TableHead>Gross</TableHead>
                    <TableHead>Deductions</TableHead>
                    <TableHead>Net Salary</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {payroll?.length ? payroll.map((p: any) => (
                    <TableRow key={p.id}>
                      <TableCell className="font-medium">
                        {employees?.find(e => e.id === p.employeeId)
                          ? `${employees.find(e => e.id === p.employeeId)!.firstName} ${employees.find(e => e.id === p.employeeId)!.lastName}`
                          : `EMP #${p.employeeId}`}
                      </TableCell>
                      <TableCell>{p.presentDays}</TableCell>
                      <TableCell>{p.lopDays}</TableCell>
                      <TableCell>₹{Number(p.basic).toLocaleString()}</TableCell>
                      <TableCell>₹{Number(p.grossSalary).toLocaleString()}</TableCell>
                      <TableCell>₹{Number(p.totalDeductions).toLocaleString()}</TableCell>
                      <TableCell className="font-semibold text-success">₹{Number(p.netSalary).toLocaleString()}</TableCell>
                      <TableCell>
                        <div className="flex items-center gap-3">
                          <Badge variant="outline" className={
                            p.status === "PAID" ? "bg-success/10 text-success border-success/20" :
                            p.status === "PROCESSED" ? "bg-primary/10 text-primary border-primary/20" :
                            "bg-muted text-muted-foreground"
                          }>
                            {p.status}
                          </Badge>
                          <Button
                            variant="link"
                            size="sm"
                            className="h-auto p-0 text-xs font-semibold text-primary underline decoration-primary/50 underline-offset-2 hover:text-primary/80"
                            onClick={() => setSelectedPayslip(p)}
                          >
                            View Payslip
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  )) : (
                    <TableRow>
                      <TableCell colSpan={8} className="text-center py-8 text-muted-foreground">
                        No payroll records for {month}. Click "Generate Payroll" to process.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="structures" className="space-y-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle>Salary Structures</CardTitle>
                <CardDescription>Define CTC breakdown for each employee.</CardDescription>
              </div>
              <Dialog open={isStructureDialog} onOpenChange={setIsStructureDialog}>
                <DialogTrigger asChild>
                  <Button><Plus className="mr-2 h-4 w-4" /> Add Structure</Button>
                </DialogTrigger>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>New Salary Structure</DialogTitle>
                  </DialogHeader>
                  <div className="grid gap-4 py-4">
                    <div className="grid gap-2">
                      <Label>Employee *</Label>
                      <SearchableEmployeeSelect
                        employees={employees || []}
                        value={structureData.employeeId}
                        onValueChange={(v) => setStructureData({ ...structureData, employeeId: v })}
                        placeholder="Search employee..."
                      />
                    </div>
                    <div className="grid gap-2">
                      <Label>Effective From</Label>
                      <Input type="date" value={structureData.effectiveFrom} onChange={e => setStructureData({ ...structureData, effectiveFrom: e.target.value })} />
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                      <div className="grid gap-2">
                        <Label>Basic (₹) *</Label>
                        <Input type="number" value={structureData.basic} onChange={e => {
                          const val = e.target.value;
                          const basicNum = Number(val) || 0;
                          if (basicNum > 0) {
                            setStructureData({
                              ...structureData,
                              basic: val,
                              hra: String(Math.round(basicNum * 0.5)),
                              specialAllowance: String(Math.round(basicNum * 0.5)),
                              conveyance: structureData.conveyance || "0",
                              telephoneReimbursement: String(Math.round(basicNum * 0.125)),
                              medicalAllowance: String(Math.round(basicNum * 0.36)),
                              educationAllowance: String(Math.round(basicNum * 0.015)),
                              gradeAllowance: structureData.gradeAllowance || "0",
                              specialAssistance: structureData.specialAssistance || "0",
                              employeePf: String(Math.min(Math.round(basicNum * 0.12), 1800)),
                              employerPf: String(Math.min(Math.round(basicNum * 0.12), 1800)),
                            });
                          } else {
                            setStructureData({ ...structureData, basic: val });
                          }
                        }} placeholder="0" />
                      </div>
                      <div className="grid gap-2">
                        <Label>HRA (₹)</Label>
                        <Input type="number" value={structureData.hra} onChange={e => setStructureData({ ...structureData, hra: e.target.value })} placeholder="0" />
                      </div>
                      <div className="grid gap-2">
                        <Label>Special Allowance (₹)</Label>
                        <Input type="number" value={structureData.specialAllowance} onChange={e => setStructureData({ ...structureData, specialAllowance: e.target.value })} placeholder="0" />
                      </div>
                      <div className="grid gap-2">
                        <Label>Conveyance (₹)</Label>
                        <Input type="number" value={structureData.conveyance} onChange={e => setStructureData({ ...structureData, conveyance: e.target.value })} placeholder="0" />
                      </div>
                      <div className="grid gap-2">
                        <Label>Telephone Reimbursement (₹)</Label>
                        <Input type="number" value={structureData.telephoneReimbursement} onChange={e => setStructureData({ ...structureData, telephoneReimbursement: e.target.value })} placeholder="0" />
                      </div>
                      <div className="grid gap-2">
                        <Label>Medical Allowance (₹)</Label>
                        <Input type="number" value={structureData.medicalAllowance} onChange={e => setStructureData({ ...structureData, medicalAllowance: e.target.value })} placeholder="0" />
                      </div>
                      <div className="grid gap-2">
                        <Label>Education Allowance (₹)</Label>
                        <Input type="number" value={structureData.educationAllowance} onChange={e => setStructureData({ ...structureData, educationAllowance: e.target.value })} placeholder="0" />
                      </div>
                      <div className="grid gap-2">
                        <Label>Grade Allowance (₹)</Label>
                        <Input type="number" value={structureData.gradeAllowance} onChange={e => setStructureData({ ...structureData, gradeAllowance: e.target.value })} placeholder="0" />
                      </div>
                      <div className="grid gap-2 col-span-2">
                        <Label>Special Assistance Allowance (in lieu of Chauffer) (₹)</Label>
                        <Input type="number" value={structureData.specialAssistance} onChange={e => setStructureData({ ...structureData, specialAssistance: e.target.value })} placeholder="0" />
                      </div>
                      <div className="grid gap-2">
                        <Label>Employee PF (₹)</Label>
                        <Input type="number" value={structureData.employeePf} onChange={e => setStructureData({ ...structureData, employeePf: e.target.value })} placeholder="0" />
                      </div>
                      <div className="grid gap-2">
                        <Label>Employer PF (₹)</Label>
                        <Input type="number" value={structureData.employerPf} onChange={e => setStructureData({ ...structureData, employerPf: e.target.value })} placeholder="0" />
                      </div>
                    </div>
                    {structureData.basic && (() => {
                      const basic = Number(structureData.basic) || 0;
                      const hra = Number(structureData.hra) || 0;
                      const specialAllowance = Number(structureData.specialAllowance) || 0;
                      const conveyance = Number(structureData.conveyance) || 0;
                      const telephone = Number(structureData.telephoneReimbursement) || 0;
                      const medical = Number(structureData.medicalAllowance) || 0;
                      const education = Number(structureData.educationAllowance) || 0;
                      const grade = Number(structureData.gradeAllowance) || 0;
                      const assistance = Number(structureData.specialAssistance) || 0;
                      const employeePf = Number(structureData.employeePf) || 0;
                      const employerPf = Number(structureData.employerPf) || 0;

                      const slabASum = basic + hra + specialAllowance + conveyance + telephone + medical + education + grade + assistance;
                      const slabBSum = employeePf + employerPf;
                      const netTakeHome = slabASum - slabBSum;

                      return (
                        <div className="bg-muted/50 border rounded-lg p-4 space-y-2 text-xs">
                          <div className="flex justify-between">
                            <span className="text-muted-foreground">Net Salary (Slab A Total):</span>
                            <span className="font-semibold text-foreground">₹{slabASum.toLocaleString()} / mo</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-muted-foreground">PF Deductions (Slab B Total):</span>
                            <span className="font-semibold text-destructive">₹{slabBSum.toLocaleString()} / mo</span>
                          </div>
                          <div className="border-t pt-2 flex justify-between text-sm font-bold">
                            <span className="text-primary">Net Take Home (A - B):</span>
                            <span className="text-success">₹{netTakeHome.toLocaleString()} / mo</span>
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                  <DialogFooter>
                    <Button onClick={handleCreateStructure} disabled={createStructure.isPending || !structureData.employeeId || !structureData.basic}>
                      Save Structure
                    </Button>
                  </DialogFooter>
                </DialogContent>
              </Dialog>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Employee</TableHead>
                    <TableHead>Effective From</TableHead>
                    <TableHead>Basic</TableHead>
                    <TableHead>Slab A (Net Salary)</TableHead>
                    <TableHead>Slab B (PF Deduct)</TableHead>
                    <TableHead className="text-right">Net Take Home (A-B)</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {structures?.length ? structures.map((s: any) => {
                    const basic = Number(s.basic) || 0;
                    const hra = Number(s.hra) || 0;
                    const special = Number(s.specialAllowance) || 0;
                    const conveyance = Number(s.conveyance) || 0;
                    const telephone = Number(s.telephoneReimbursement) || 0;
                    const medical = Number(s.medicalAllowance) || 0;
                    const education = Number(s.educationAllowance) || 0;
                    const grade = Number(s.gradeAllowance) || 0;
                    const assistance = Number(s.specialAssistance) || 0;
                    const employeePf = Number(s.employeePf) || 0;
                    const employerPf = Number(s.employerPf) || 0;

                    const slabA = basic + hra + special + conveyance + telephone + medical + education + grade + assistance;
                    const slabB = employeePf + employerPf;
                    const netTakeHome = slabA - slabB;

                    const emp = employees?.find(e => e.id === s.employeeId);
                    return (
                      <TableRow key={s.id}>
                        <TableCell className="font-medium">
                          {emp ? `${emp.firstName} ${emp.lastName}` : `EMP #${s.employeeId}`}
                        </TableCell>
                        <TableCell>{s.effectiveFrom ? format(new Date(s.effectiveFrom), "MMM d, yyyy") : "-"}</TableCell>
                        <TableCell>₹{basic.toLocaleString()}</TableCell>
                        <TableCell>₹{slabA.toLocaleString()}</TableCell>
                        <TableCell className="text-destructive">₹{slabB.toLocaleString()}</TableCell>
                        <TableCell className="text-right font-bold text-success">₹{netTakeHome.toLocaleString()}</TableCell>
                      </TableRow>
                    );
                  }) : (
                    <TableRow>
                      <TableCell colSpan={7} className="text-center py-8 text-muted-foreground">No salary structures found</TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Payslip Preview Dialog */}
      <Dialog open={!!selectedPayslip} onOpenChange={(open) => !open && setSelectedPayslip(null)}>
        <DialogContent className="max-w-2xl max-h-[95vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Payslip Preview</DialogTitle>
          </DialogHeader>

          {selectedPayslip && (() => {
            const emp = employees?.find((e: any) => e.id === selectedPayslip.employeeId);
            const empName = emp ? `${emp.firstName} ${emp.lastName}` : `EMP #${selectedPayslip.employeeId}`;
            const BRANCH_ADDRESSES: Record<string, string> = {
              Noida: "TWO HORIZON CENTER, LEVEL 6, WING B, GOLF COURSE RD, DLF PHASE 5, SECTOR 43, GURUGRAM 122002., HARYANA.",
              Mumbai: "TWO HORIZON CENTER, LEVEL 6, WING B, GOLF COURSE RD, DLF PHASE 5, SECTOR 43, GURUGRAM 122002., HARYANA.",
              Bangalore: "TWO HORIZON CENTER, LEVEL 6, WING B, GOLF COURSE RD, DLF PHASE 5, SECTOR 43, GURUGRAM 122002., HARYANA.",
              Delhi: "TWO HORIZON CENTER, LEVEL 6, WING B, GOLF COURSE RD, DLF PHASE 5, SECTOR 43, GURUGRAM 122002., HARYANA.",
            };
            const branchAddress = emp?.branch && BRANCH_ADDRESSES[emp.branch]
              ? BRANCH_ADDRESSES[emp.branch]
              : "TWO HORIZON CENTER, LEVEL 6, WING B, GOLF COURSE RD, DLF PHASE 5, SECTOR 43, GURUGRAM 122002., HARYANA.";
            return (
              <>
                {/* Printable Wrapper */}
                <div
                  className="border rounded-lg p-6 bg-card text-card-foreground shadow-sm max-w-2xl mx-auto my-2"
                  id={`payslip-content-${selectedPayslip.id}`}
                >
                  {/* Payslip Header */}
                  <div className="flex justify-between items-start border-b pb-4 mb-4">
                    <div>
                      <h3 className="text-xl font-bold tracking-tight text-primary">ALLVIEW INDIA</h3>
                      <p className="text-[10px] text-muted-foreground mt-0.5">AllView India Core System Ltd.</p>
                      <p className="text-[10px] text-muted-foreground">{branchAddress}</p>
                    </div>
                    <div className="text-right">
                      <h4 className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Payslip</h4>
                      <p className="text-sm font-bold text-foreground mt-1">
                        {format(new Date(selectedPayslip.month + "-02"), "MMMM yyyy")}
                      </p>
                      <p className="text-[10px] text-muted-foreground mt-0.5">Payslip ID: #PAY-{selectedPayslip.id}</p>
                    </div>
                  </div>

                  {/* Employee Info Grid */}
                  <div className="grid grid-cols-2 gap-x-6 gap-y-2 text-[11px] border-b pb-4 mb-4">
                    <div className="space-y-1">
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">Employee Name:</span>
                        <span className="font-medium text-foreground">{empName}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">Employee ID:</span>
                        <span className="font-medium text-foreground">{emp?.employeeId || "—"}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">Department:</span>
                        <span className="font-medium text-foreground">{emp?.departmentName || "General"}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">Designation:</span>
                        <span className="font-medium text-foreground">
                          {emp?.designationName || emp?.role || "Desk Employee"}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">Date of Joining:</span>
                        <span className="font-medium text-foreground">
                          {emp?.joiningDate ? format(new Date(emp.joiningDate), "dd MMM yyyy") : "—"}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">UAN No:</span>
                        <span className="font-medium text-foreground">—</span>
                      </div>
                    </div>
                    <div className="space-y-1">
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">Bank Name:</span>
                        <span className="font-medium text-foreground">{emp?.bankName || "—"}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">Bank Account:</span>
                        <span className="font-medium text-foreground">{emp?.bankAccount || "—"}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">IFSC Code:</span>
                        <span className="font-medium text-foreground">{emp?.ifscCode || "—"}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">PAN:</span>
                        <span className="font-medium text-foreground">{emp?.panNumber || "—"}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">PF Number:</span>
                        <span className="font-medium text-foreground">—</span>
                      </div>
                    </div>
                  </div>

                  {/* Attendance Info Grid */}
                  <div className="bg-muted/30 rounded-md p-2.5 mb-4 text-[11px] grid grid-cols-5 gap-4 text-center border">
                    <div>
                      <div className="text-muted-foreground font-medium">Working Days</div>
                      <div className="text-xs font-semibold mt-0.5">26</div>
                    </div>
                    <div>
                      <div className="text-muted-foreground font-medium">Present Days</div>
                      <div className="text-xs font-semibold text-blue-600 mt-0.5">{selectedPayslip.presentDays}</div>
                    </div>
                    <div>
                      <div className="text-muted-foreground font-medium">Half Days</div>
                      <div className="text-xs font-semibold text-amber-600 mt-0.5">{selectedPayslip.halfDays}</div>
                    </div>
                    <div>
                      <div className="text-muted-foreground font-medium">Absent Days (LOP)</div>
                      <div className="text-xs font-semibold text-destructive mt-0.5">{selectedPayslip.lopDays}</div>
                    </div>
                    <div>
                      <div className="text-muted-foreground font-medium">Leave Days</div>
                      <div className="text-xs font-semibold text-emerald-600 mt-0.5">{selectedPayslip.leaveDays || 0}</div>
                    </div>
                  </div>

                  {/* Earnings & Deductions Tables */}
                  <div className="grid grid-cols-2 gap-4 border rounded-md overflow-hidden text-[11px]">
                    {/* Earnings Column */}
                    <div className="border-r">
                      <div className="bg-muted px-3 py-1.5 font-bold border-b text-foreground">Earnings</div>
                      <div className="divide-y">
                        <div className="flex justify-between px-3 py-1.5">
                          <span>Basic Salary</span>
                          <span className="font-medium">₹{Number(selectedPayslip.basic).toLocaleString()}</span>
                        </div>
                        <div className="flex justify-between px-3 py-1.5">
                          <span>HRA</span>
                          <span className="font-medium">₹{Number(selectedPayslip.hra).toLocaleString()}</span>
                        </div>
                        <div className="flex justify-between px-3 py-1.5">
                          <span>Special Allowance</span>
                          <span className="font-medium">₹{Number(selectedPayslip.specialAllowance).toLocaleString()}</span>
                        </div>
                        <div className="flex justify-between px-3 py-1.5">
                          <span>Conveyance</span>
                          <span className="font-medium">₹{Number(selectedPayslip.conveyance).toLocaleString()}</span>
                        </div>
                        <div className="flex justify-between px-3 py-1.5">
                          <span>Telephone Reimbursement</span>
                          <span className="font-medium">₹{Number(selectedPayslip.telephoneReimbursement || 0).toLocaleString()}</span>
                        </div>
                        <div className="flex justify-between px-3 py-1.5">
                          <span>Medical Allowance</span>
                          <span className="font-medium">₹{Number(selectedPayslip.medicalAllowance || 0).toLocaleString()}</span>
                        </div>
                        <div className="flex justify-between px-3 py-1.5">
                          <span>Education Allowance</span>
                          <span className="font-medium">₹{Number(selectedPayslip.educationAllowance || 0).toLocaleString()}</span>
                        </div>
                        <div className="flex justify-between px-3 py-1.5">
                          <span>Grade Allowance</span>
                          <span className="font-medium">₹{Number(selectedPayslip.gradeAllowance || 0).toLocaleString()}</span>
                        </div>
                        <div className="flex justify-between px-3 py-1.5">
                          <span>Special Assistance Allowance</span>
                          <span className="font-medium">₹{Number(selectedPayslip.specialAssistance || 0).toLocaleString()}</span>
                        </div>
                        {/* <div className="flex justify-between px-3 py-1.5">
                          <span>Incentives</span>
                          <span className="font-medium">₹{Number(selectedPayslip.incentives || 0).toLocaleString()}</span>
                        </div> */}
                      </div>
                    </div>
                    {/* Deductions Column */}
                    <div>
                      <div className="bg-muted px-3 py-1.5 font-bold border-b text-foreground">Deductions</div>
                      <div className="divide-y">
                        <div className="flex justify-between px-3 py-1.5">
                          <span>Employee PF</span>
                          <span className="font-medium">₹{Number(selectedPayslip.pfDeduction).toLocaleString()}</span>
                        </div>
                        <div className="flex justify-between px-3 py-1.5">
                          <span>Employer PF</span>
                          <span className="font-medium">₹{Number(selectedPayslip.employerPf || 0).toLocaleString()}</span>
                        </div>
                        <div className="flex justify-between px-3 py-1.5">
                          <span>ESI Deduction</span>
                          <span className="font-medium">₹{Number(selectedPayslip.esiDeduction).toLocaleString()}</span>
                        </div>
                        <div className="flex justify-between px-3 py-1.5">
                          <span>TDS Deduction</span>
                          <span className="font-medium">₹{Number(selectedPayslip.tdsDeduction).toLocaleString()}</span>
                        </div>
                        <div className="flex justify-between px-3 py-1.5">
                          <span>Professional Tax</span>
                          <span className="font-medium">₹{Number(selectedPayslip.professionalTax).toLocaleString()}</span>
                        </div>
                        <div className="flex justify-between px-3 py-1.5 text-transparent select-none">
                          <span>Spacer</span>
                          <span>—</span>
                        </div>
                        <div className="flex justify-between px-3 py-1.5 text-transparent select-none">
                          <span>Spacer</span>
                          <span>—</span>
                        </div>
                        <div className="flex justify-between px-3 py-1.5 text-transparent select-none">
                          <span>Spacer</span>
                          <span>—</span>
                        </div>
                        <div className="flex justify-between px-3 py-1.5 text-transparent select-none">
                          <span>Spacer</span>
                          <span>—</span>
                        </div>
                        <div className="flex justify-between px-3 py-1.5 text-transparent select-none">
                          <span>Spacer</span>
                          <span>—</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="text-[10px] text-muted-foreground mt-4 px-3">
                    This is a computer generated pay slip, No signature is required.
                  </div>

                  {/* Totals Grid */}
                  <div className="grid grid-cols-2 gap-4 text-[11px] mt-3 border-b pb-3 font-semibold">
                    <div className="flex justify-between px-3">
                      <span>Total Earnings (Gross)</span>
                      <span>₹{Number(selectedPayslip.grossSalary).toLocaleString()}</span>
                    </div>
                    <div className="flex justify-between px-3">
                      <span>Total Deductions</span>
                      <span>₹{Number(selectedPayslip.totalDeductions).toLocaleString()}</span>
                    </div>
                  </div>

                  {/* Net Salary Area */}
                  <div className="flex justify-between items-center bg-primary/5 rounded-md p-3.5 mt-4 border border-primary/20">
                    <div className="max-w-[70%]">
                      <span className="text-[10px] text-muted-foreground font-medium uppercase tracking-wider block">
                        Net Salary Payout
                      </span>
                      <span className="text-[10px] font-semibold text-muted-foreground mt-0.5 block leading-tight">
                        In Words: <span className="text-foreground capitalize">{numberToWords(selectedPayslip.netSalary)}</span>
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="text-xl font-bold text-success">
                        ₹{Number(selectedPayslip.netSalary).toLocaleString()}
                      </span>
                    </div>
                  </div>
                </div>

                <DialogFooter className="sm:justify-between gap-2 mt-4">
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => handleDownloadPDF(selectedPayslip, emp)}
                    >
                      Download PDF
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => handlePrint(selectedPayslip)}
                    >
                      Print
                    </Button>
                  </div>
                  <Button type="button" onClick={() => setSelectedPayslip(null)}>
                    Close
                  </Button>
                </DialogFooter>
              </>
            );
          })()}
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function numberToWords(num: number): string {
  const a = [
    "", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten",
    "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"
  ];
  const b = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

  const convert = (n: number): string => {
    if (n < 20) return a[n];
    if (n < 100) return b[Math.floor(n / 10)] + (n % 10 !== 0 ? " " + a[n % 10] : "");
    if (n < 1000) return a[Math.floor(n / 100)] + " Hundred" + (n % 100 !== 0 ? " and " + convert(n % 100) : "");
    if (n < 100000) return convert(Math.floor(n / 1000)) + " Thousand" + (n % 1000 !== 0 ? " " + convert(n % 1000) : "");
    if (n < 10000000) return convert(Math.floor(n / 100000)) + " Lakh" + (n % 100000 !== 0 ? " " + convert(n % 100000) : "");
    return convert(Math.floor(n / 10000000)) + " Crore" + (n % 10000000 !== 0 ? " " + convert(n % 10000000) : "");
  };

  const integerPart = Math.floor(num);
  if (integerPart === 0) return "Zero Rupees";
  return convert(integerPart) + " Rupees Only";
}

const handleDownloadPDF = async (p: any, employee: any) => {
  try {
    // Load html2pdf library if not already loaded
    if (!(window as any).html2pdf) {
      await new Promise<void>((resolve, reject) => {
        const script = document.createElement("script");
        script.src = "https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js";
        script.async = true;
        script.onload = () => resolve();
        script.onerror = () => reject(new Error("Failed to load html2pdf library"));
        document.body.appendChild(script);
      });
    }

    const element = document.getElementById(`payslip-content-${p.id}`);
    if (!element) {
      console.error("Payslip element not found");
      alert("Payslip data not ready. Please try again.");
      return;
    }

    const opt = {
      margin: 12,
      filename: `Payslip_${employee?.firstName || "Employee"}_${p.month}.pdf`,
      image: { type: "jpeg", quality: 0.98 },
      html2canvas: { scale: 2, useCORS: true, logging: false },
      jsPDF: { unit: "mm", format: "a4", orientation: "portrait" }
    };

    (window as any).html2pdf().from(element).set(opt).save();
  } catch (error) {
    console.error("PDF download failed:", error);
    alert("Failed to download PDF. Please try again.");
  }
};

const handlePrint = (p: any) => {
  try {
    const element = document.getElementById(`payslip-content-${p.id}`);
    if (!element) {
      console.error("Payslip element not found");
      alert("Payslip data not ready for printing.");
      return;
    }
    
    const printWindow = window.open("", "_blank");
    if (!printWindow) {
      alert("Please allow pop-ups to print the payslip.");
      return;
    }
    
    let stylesHtml = "";
    document.querySelectorAll("style, link[rel='stylesheet']").forEach((node) => {
      stylesHtml += node.outerHTML;
    });

    printWindow.document.write(`
      <html>
        <head>
          <title>Payslip - ${p.month}</title>
          ${stylesHtml}
          <style>
            body {
              background-color: white !important;
              color: black !important;
              padding: 30px;
            }
            @media print {
              .no-print { display: none !important; }
            }
          </style>
        </head>
        <body>
          <div class="w-full max-w-3xl mx-auto">
            ${element.innerHTML}
          </div>
          <script>
            setTimeout(() => {
              window.print();
              window.close();
            }, 500);
          </script>
        </body>
      </html>
    `);
    printWindow.document.close();
  } catch (error) {
    console.error("Print failed:", error);
    alert("Failed to print payslip. Please try again.");
  }
};
