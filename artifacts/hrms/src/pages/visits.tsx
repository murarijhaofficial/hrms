import { useState, useRef, useEffect, useCallback } from "react";
import { format } from "date-fns";
import { useQueryClient } from "@tanstack/react-query";
import {
  Plus, Clock, CheckCircle, Map, MapPin, Camera, Loader2,
  AlertTriangle, XCircle, Eye, Building2, LogOut
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter
} from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SearchableEmployeeSelect } from "@/components/ui/searchable-employee-select";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { useAuth, authFetch } from "@/lib/auth-context";
import {
  useListVisits, useCreateVisit, useGetVisitSummary,
  useListVendors, useCreateVendor, useUpdateVendor,
  useListEmployees,
  getListVisitsQueryKey, getListVendorsQueryKey, getGetVisitSummaryQueryKey
} from "@workspace/api-client-react";

// ── Helpers ───────────────────────────────────────────────────────────────────
function haversineDistance(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function fmtDistance(m: number): string {
  return m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(2)} km`;
}

/** Fetch coordinates from address using Nominatim (OpenStreetMap) */
async function fetchCoordinatesFromAddress(address: string): Promise<{ lat: number; lng: number } | null> {
  if (!address.trim()) return null;
  try {
    const response = await fetch(
      `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(address)}&format=json&limit=1`,
      { headers: { 'User-Agent': 'HRMS-Vendor-App' } }
    );
    if (!response.ok) throw new Error("Geocoding failed");
    const results = await response.json();
    if (results.length > 0) {
      return { lat: parseFloat(results[0].lat), lng: parseFloat(results[0].lon) };
    }
    return null;
  } catch (error) {
    console.error("Error fetching coordinates:", error);
    return null;
  }
}

async function fetchAddressFromCoordinates(lat: number, lng: number): Promise<string | null> {
  try {
    const response = await fetch(
      `https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lng}&format=json`,
      { headers: { 'User-Agent': 'HRMS-Vendor-App' } }
    );
    if (!response.ok) throw new Error("Reverse geocoding failed");
    const result = await response.json();
    return result.display_name || null;
  } catch (error) {
    console.error("Error fetching address from coordinates:", error);
    return null;
  }
}

type Role = "SUPER_ADMIN" | "ADMIN" | "HR" | "MANAGER" | "TEAM_LEADER" | "EMPLOYEE" | "INTERN";
const ELEVATED: Role[] = ["SUPER_ADMIN", "ADMIN", "HR", "MANAGER", "TEAM_LEADER"];

function isElevated(role: string): boolean {
  return ELEVATED.includes(role as Role);
}

/** Filter employees to only field executives (exclude "Desk Employee" role) */
function fieldExecutives(allEmployees: any[]): any[] {
  return (allEmployees || []).filter(
    (e: any) => e.role !== "Desk Employee"
  );
}

/** Searchable vendor select component — input + dropdown */
function SearchableVendorSelect({
  vendors,
  value,
  onValueChange,
}: {
  vendors: any[];
  value: string;
  onValueChange: (v: string) => void;
}) {
  const [search, setSearch] = useState("");
  const [isOpen, setIsOpen] = useState(false);

  // Sync search text with selected vendor
  useEffect(() => {
    if (!value) {
      setSearch("");
    } else {
      const selected = vendors.find((v: any) => v.id.toString() === value);
      if (selected) setSearch(selected.name);
    }
  }, [value, vendors]);

  const filtered = vendors.filter((v: any) => {
    const q = search.toLowerCase();
    return (
      v.name?.toLowerCase().includes(q) ||
      v.vendorCode?.toLowerCase().includes(q) ||
      v.contactPerson?.toLowerCase().includes(q)
    );
  });

  return (
    <div className="relative w-full">
      <Input
        placeholder="Search vendor..."
        value={search}
        onChange={(e) => { setSearch(e.target.value); setIsOpen(true); }}
        onFocus={() => setIsOpen(true)}
        onBlur={() => {
          setTimeout(() => {
            setIsOpen(false);
            if (!value) setSearch("");
            else {
              const selected = vendors.find((v: any) => v.id.toString() === value);
              if (selected) setSearch(selected.name);
            }
          }, 200);
        }}
      />
      {isOpen && (
        <div className="absolute z-50 w-full mt-1 max-h-60 overflow-y-auto rounded-md border bg-popover p-1 text-popover-foreground shadow-md">
          {filtered.length === 0 ? (
            <div className="py-2 px-3 text-sm text-muted-foreground">No vendor found</div>
          ) : (
            <div className="py-2 px-3">
              {filtered.map((v: any) => (
                <button
                  key={v.id}
                  type="button"
                  className="w-full text-left px-3 py-2 text-sm rounded-sm hover:bg-accent hover:text-accent-foreground transition-colors flex items-center justify-between"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    onValueChange(v.id.toString());
                    setSearch(v.name);
                    setIsOpen(false);
                  }}
                >
                  <span>{v.name}</span>
                  {v.vendorCode && <span className="text-xs text-muted-foreground">{v.vendorCode}</span>}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

interface LogVisitModalProps {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onSubmit: (data: any) => void;
  isSubmitting: boolean;
  employees: any[];
  vendors: any[];
  currentUser: any;
}

function LogVisitModal({ open, onOpenChange, onSubmit, isSubmitting, employees, vendors, currentUser }: LogVisitModalProps) {
  const userIsElevated = isElevated(currentUser?.role ?? "EMPLOYEE");

  const [step, setStep] = useState(1);
  const [selectedEmployee, setSelectedEmployee] = useState<string>(() =>
    userIsElevated ? "" : (currentUser?.employeeId?.toString() ?? "")
  );
  const [selectedVendorId, setSelectedVendorId] = useState("");
  const [orderValue, setOrderValue] = useState("");
  const [remarks, setRemarks] = useState("");

  // GPS state
  const [gpsStatus, setGpsStatus] = useState<"idle" | "loading" | "success" | "error">("idle");
  const [gpsCoords, setGpsCoords] = useState<{ lat: number; lng: number } | null>(null);

  // Camera state
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState(false);
  const [shopPhoto, setShopPhoto] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // Computed vendor info
  const selectedVendor = vendors?.find((v: any) => v.id.toString() === selectedVendorId);
  const vendorLat = selectedVendor?.lat ?? null;
  const vendorLng = selectedVendor?.lng ?? null;
  const vendorRadius = selectedVendor?.radius ?? 50;

  const distance = (gpsCoords && vendorLat != null && vendorLng != null)
    ? haversineDistance(gpsCoords.lat, gpsCoords.lng, vendorLat, vendorLng)
    : null;
  const withinRadius = distance == null || vendorLat == null ? true : distance <= vendorRadius;

  // Reset on open
  useEffect(() => {
    if (open) {
      setStep(1);
      setSelectedVendorId("");
      setOrderValue("");
      setRemarks("");
      setGpsStatus("idle");
      setGpsCoords(null);
      setCameraActive(false);
      setCameraError(false);
      setShopPhoto(null);
      if (!userIsElevated) {
        setSelectedEmployee(currentUser?.employeeId?.toString() ?? "");
      } else {
        setSelectedEmployee("");
      }
    }
  }, [open, userIsElevated, currentUser]);

  // Stop camera stream when dialog closes
  useEffect(() => {
    if (!open && streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  }, [open]);

  // Auto-capture GPS when page 2 is reached
  useEffect(() => {
    if (step === 2 && gpsStatus === "idle") {
      captureGPS();
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  const captureGPS = useCallback(() => {
    setGpsStatus("loading");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setGpsStatus("success");
      },
      () => setGpsStatus("error"),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }, []);

  const startCamera = useCallback(async () => {
    setCameraError(false);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" }, // rear camera for shop photo
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
    } catch {
      setCameraError(true);
    }
  }, []);

  useEffect(() => {
    if (cameraActive && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
      videoRef.current.play().catch(() => {});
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
      setShopPhoto(dataUrl);
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
      setCameraActive(false);
    }
  }, []);

  // For elevated users, only show field executives (non-Desk Employee) under this user's management
  const filteredEmployees = userIsElevated && currentUser?.employeeId
    ? (employees || []).filter(
        (e: any) => e.role !== "Desk Employee" && e.managerId === currentUser.employeeId
      )
    : employees || [];

  const canProceedStep1 = selectedEmployee && selectedVendorId;
  const canProceedStep2 = gpsStatus === "success";
  const canSubmit = selectedEmployee && selectedVendorId && gpsCoords && shopPhoto && withinRadius;

  const handleSubmit = () => {
    if (!canSubmit) return;
    onSubmit({
      employeeId: Number(selectedEmployee),
      vendorId: Number(selectedVendorId),
      shopPhoto,
      employeeLat: gpsCoords!.lat,
      employeeLng: gpsCoords!.lng,
      lat: gpsCoords!.lat,
      lng: gpsCoords!.lng,
      orderValue: orderValue ? Number(orderValue) : undefined,
      remarks: remarks || undefined,
    });
  };

  const steps = ["Details", "Location", "Shop Photo", "Confirm"];
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Building2 className="h-5 w-5 text-primary" /> Log Vendor Visit
          </DialogTitle>
        </DialogHeader>
        {/* Step indicator */}
        <div className="flex items-center gap-1 mb-1">
          {steps.map((_, i) => (
            <div key={i} className={`flex-1 h-1.5 rounded-full transition-colors ${step > i ? "bg-primary" : "bg-muted"}`} />
          ))}
        </div>
        <p className="text-xs text-muted-foreground mb-3">Step {step} of {steps.length} — {steps[step - 1]}</p>

        {/* Step 1: Employee + Vendor + Order Details */}
        {step === 1 && (
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Employee</Label>
              {userIsElevated ? (
                <SearchableEmployeeSelect
                  employees={filteredEmployees}
                  value={selectedEmployee}
                  onValueChange={setSelectedEmployee}
                  placeholder="Search employee..."
                />
              ) : (
                <Input
                  value={employees?.find((e: any) => e.id.toString() === selectedEmployee)
                    ? `${employees.find((e: any) => e.id.toString() === selectedEmployee).firstName} ${employees.find((e: any) => e.id.toString() === selectedEmployee).lastName}`
                    : `Employee #${currentUser?.employeeId}`}
                  readOnly
                  className="bg-muted cursor-not-allowed"
                />
              )}
            </div>
            <div className="space-y-2">
              <Label>Vendor</Label>
              <Select value={selectedVendorId} onValueChange={setSelectedVendorId}>
                <SelectTrigger><SelectValue placeholder="Select vendor" /></SelectTrigger>
                <SelectContent>
                  {vendors?.map((v: any) => (
                    <SelectItem key={v.id} value={v.id.toString()}>{v.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {selectedVendor && (
              <div className="p-3 bg-muted/40 rounded-lg text-sm space-y-1.5">
                <div className="font-medium text-xs text-muted-foreground uppercase tracking-wide mb-1">Vendor Location</div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Latitude</span>
                  <span className="font-mono">{vendorLat != null ? Number(vendorLat).toFixed(6) : <span className="text-amber-500">Not set</span>}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Longitude</span>
                  <span className="font-mono">{vendorLng != null ? Number(vendorLng).toFixed(6) : <span className="text-amber-500">Not set</span>}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Allowed Radius</span>
                  <span>{vendorRadius}m</span>
                </div>
              </div>
            )}
            <div className="space-y-2">
              <Label>Order Value (₹)</Label>
              <Input type="number" value={orderValue} onChange={(e) => setOrderValue(e.target.value)} placeholder="0" />
            </div>
            <div className="space-y-2">
              <Label>Remarks</Label>
              <Textarea value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Optional notes" rows={2} />
            </div>
            <Button className="w-full" onClick={() => setStep(2)} disabled={!canProceedStep1}>
              Continue to Location →
            </Button>
          </div>
        )}

        {/* Step 2: GPS Capture */}
        {step === 2 && (
          <div className="space-y-4">
            <div className="text-center">
              <h3 className="font-medium">Location Verification</h3>
              <p className="text-xs text-muted-foreground mt-1">Your live GPS is automatically captured and verified against the vendor location.</p>
            </div>
            {gpsStatus === "loading" && (
              <div className="flex items-center justify-center gap-2 py-8">
                <Loader2 className="h-5 w-5 animate-spin text-primary" />
                <span className="text-sm">Capturing your location...</span>
              </div>
            )}
            {gpsStatus === "success" && gpsCoords && (
              <div className="space-y-3">
                <div className="p-3 bg-green-50 dark:bg-green-900/20 border border-green-200 rounded-lg">
                  <div className="flex items-center gap-2 text-green-700 dark:text-green-400 font-medium text-sm mb-1">
                    <CheckCircle className="h-4 w-4" /> GPS Captured
                  </div>
                  <div className="text-xs font-mono text-green-600 dark:text-green-500">
                    {gpsCoords.lat.toFixed(6)}, {gpsCoords.lng.toFixed(6)}
                  </div>
                </div>
                {selectedVendor && vendorLat != null && vendorLng != null && distance != null && (
                  <div className={`p-3 rounded-lg border text-sm space-y-1.5 ${withinRadius ? "bg-green-50 border-green-200" : "bg-red-50 border-red-200"}`}>
                    <div className="flex items-center gap-2 font-medium">
                      {withinRadius ? <CheckCircle className="h-4 w-4 text-green-600" /> : <XCircle className="h-4 w-4 text-red-600" />}
                      <span>{selectedVendor.name}</span>
                    </div>
                    <div className="text-muted-foreground text-xs">
                      Distance: {fmtDistance(distance)} — {withinRadius ? "✓ Within radius" : `⚠ Outside ${vendorRadius}m radius`}
                    </div>
                    {!withinRadius && (
                      <div className="text-xs font-medium text-red-600">
                        ⛔ You must be at the vendor location to log a visit.
                      </div>
                    )}
                  </div>
                )}
                {selectedVendor && (vendorLat == null || vendorLng == null) && (
                  <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-700">
                    <AlertTriangle className="h-4 w-4 inline mr-1" />
                    This vendor has no GPS coordinates set. Geo-fencing is disabled for this visit.
                  </div>
                )}
              </div>
            )}
            {gpsStatus === "error" && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg">
                <div className="flex items-center gap-2 text-red-700 text-sm">
                  <XCircle className="h-4 w-4" /> GPS access denied. Please enable location permissions.
                </div>
                <Button size="sm" variant="outline" onClick={captureGPS} className="mt-2 w-full">Retry</Button>
              </div>
            )}
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setStep(1)} className="flex-1">← Back</Button>
              <Button onClick={() => setStep(3)} disabled={!canProceedStep2 || !withinRadius} className="flex-1">Continue →</Button>
            </div>
          </div>
        )}

        {/* Step 3: Shop Photo */}
        {step === 3 && (
          <div className="space-y-4">
            <div className="text-center">
              <h3 className="font-medium">Capture Shop Photo</h3>
              <p className="text-xs text-muted-foreground mt-1">Take a live photo of the vendor's shop. Gallery upload is not allowed.</p>
            </div>
            {!shopPhoto && !cameraActive && (
              <div className="space-y-2">
                {cameraError && (
                  <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-sm text-amber-700 text-center">
                    Camera not available. Please check permissions.
                  </div>
                )}
                <Button onClick={startCamera} className="w-full" variant="outline">
                  <Camera className="h-4 w-4 mr-2" /> Open Camera
                </Button>
              </div>
            )}
            {cameraActive && (
              <div className="space-y-3">
                <div className="relative rounded-lg overflow-hidden bg-black aspect-video">
                  <video ref={videoRef} className="w-full h-full object-cover" muted playsInline autoPlay />
                </div>
                <canvas ref={canvasRef} className="hidden" />
                <Button onClick={capturePhoto} className="w-full">
                  <Camera className="h-4 w-4 mr-2" /> Capture Photo
                </Button>
              </div>
            )}
            {shopPhoto && (
              <div className="space-y-3">
                <div className="rounded-lg overflow-hidden border aspect-video bg-muted">
                  <img src={shopPhoto} alt="Shop" className="w-full h-full object-cover" />
                </div>
                <div className="flex items-center gap-1 text-xs text-green-600">
                  <CheckCircle className="h-3 w-3" /> Photo captured at {format(new Date(), "h:mm a")}
                </div>
                <Button variant="outline" size="sm" className="w-full" onClick={() => { setShopPhoto(null); startCamera(); }}>
                  Retake Photo
                </Button>
              </div>
            )}
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setStep(2)} className="flex-1">← Back</Button>
              <Button onClick={() => setStep(4)} disabled={!shopPhoto} className="flex-1">Continue →</Button>
            </div>
          </div>
        )}

        {/* Step 4: Confirm */}
        {step === 4 && (
          <div className="space-y-4">
            <div className="text-center">
              <h3 className="font-medium">Confirm Visit</h3>
              <p className="text-xs text-muted-foreground">Review and submit</p>
            </div>
            <Card>
              <CardContent className="py-4 space-y-2.5 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Employee</span>
                  <span className="font-medium">{employees?.find((e: any) => e.id.toString() === selectedEmployee)
                    ? `${employees.find((e: any) => e.id.toString() === selectedEmployee).firstName} ${employees.find((e: any) => e.id.toString() === selectedEmployee).lastName}`
                    : `#${selectedEmployee}`}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Vendor</span>
                  <span className="font-medium">{selectedVendor?.name}</span>
                </div>
                {gpsCoords && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Your Location</span>
                    <span className="font-mono text-xs">{gpsCoords.lat.toFixed(5)}, {gpsCoords.lng.toFixed(5)}</span>
                  </div>
                )}
                {distance != null && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Distance</span>
                    <span className={withinRadius ? "text-green-600" : "text-red-600"}>{fmtDistance(distance)}</span>
                  </div>
                )}
                <div className="flex justify-between"><span className="text-muted-foreground">Order Value</span><span>₹{orderValue || 0}</span></div>
                <div className="border-t pt-2.5 space-y-1.5">
                  <div className="flex justify-between text-xs"><span className="text-muted-foreground">GPS</span><span className="text-green-600 flex items-center gap-1"><CheckCircle className="h-3 w-3" /> Captured</span></div>
                  <div className="flex justify-between text-xs"><span className="text-muted-foreground">Shop Photo</span><span className="text-green-600 flex items-center gap-1"><CheckCircle className="h-3 w-3" /> Captured</span></div>
                </div>
              </CardContent>
            </Card>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setStep(3)} className="flex-1">← Back</Button>
              <Button onClick={handleSubmit} disabled={!canSubmit || isSubmitting} className="flex-1">
                {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
                Log Visit ✓
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

// ── Visit Details Dialog ──────────────────────────────────────────────────────
function VisitDetailsDialog({
  visit,
  open,
  onClose,
}: {
  visit: any;
  open: boolean;
  onClose: () => void;
}) {
  if (!visit) return null;

  const vs = visit.visitStatus || (visit.isValid ? "Inside Range" : "Outside Range");
  const statusClass =
    vs === "Inside Range" ? "text-green-600 bg-green-50 border-green-200" :
    vs === "Outside Range" ? "text-red-600 bg-red-50 border-red-200" :
    "text-blue-600 bg-blue-50 border-blue-200";

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Eye className="h-5 w-5 text-primary" /> Visit Details
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          {/* Employee & Vendor Info */}
          <div className="grid grid-cols-2 gap-4">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium">Employee</CardTitle>
              </CardHeader>
              <CardContent className="text-sm space-y-1">
                <div className="font-medium">{visit.employeeName || `Employee #${visit.employeeId}`}</div>
                {visit.employeeCode && <div className="text-xs text-muted-foreground font-mono">{visit.employeeCode}</div>}
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium">Vendor</CardTitle>
              </CardHeader>
              <CardContent className="text-sm space-y-1">
                <div className="font-medium">{visit.vendorName || `Vendor #${visit.vendorId}`}</div>
              </CardContent>
            </Card>
          </div>

          {/* Date & Time */}
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">Date</Label>
              <div className="text-sm font-medium">
                {visit.visitDate ? format(new Date(visit.visitDate), "dd MMM yyyy") : "-"}
              </div>
            </div>
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">Time</Label>
              <div className="text-sm font-medium">
                {visit.visitTime || (visit.checkInTime ? format(new Date(visit.checkInTime), "h:mm a") : "-")}
              </div>
            </div>
          </div>

          {/* Location & Distance */}
          {visit.employeeLat != null && visit.employeeLng != null && (
            <div className="space-y-2">
              <Label className="text-xs text-muted-foreground">GPS Location</Label>
              <div className="font-mono text-xs bg-muted p-2 rounded">
                {Number(visit.employeeLat).toFixed(6)}, {Number(visit.employeeLng).toFixed(6)}
              </div>
            </div>
          )}
          {visit.distance != null && (
            <div className="flex justify-between items-center p-3 rounded-lg border text-sm">
              <span className="text-muted-foreground">Distance from vendor</span>
              <span className="font-medium">{fmtDistance(visit.distance)}</span>
            </div>
          )}

          {/* Order Value */}
          {(visit.orderValue != null && visit.orderValue > 0) && (
            <div className="flex justify-between items-center p-3 rounded-lg border text-sm">
              <span className="text-muted-foreground">Order / Collection Value</span>
              <span className="font-medium">₹{visit.orderValue}</span>
            </div>
          )}

          {/* Remarks */}
          {visit.remarks && (
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">Remarks</Label>
              <div className="text-sm bg-muted/40 p-3 rounded-lg">{visit.remarks}</div>
            </div>
          )}

          {/* Status Badge */}
          <div className="flex justify-between items-center">
            <Label className="text-xs text-muted-foreground">Status</Label>
            <Badge variant="outline" className={statusClass}>{vs}</Badge>
          </div>

          {/* Shop Photo */}
          {visit.shopPhoto && (
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">Shop Photo</Label>
              <div className="rounded-lg overflow-hidden border bg-muted">
                <img src={visit.shopPhoto} alt="Shop" className="w-full h-auto max-h-64 object-cover" />
              </div>
            </div>
          )}
        </div>
        <DialogFooter>
          <Button onClick={onClose}>Close</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────
export default function VisitsPage() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const userIsElevated = isElevated(user?.role ?? "EMPLOYEE");

  const [date, setDate] = useState<string>(format(new Date(), "yyyy-MM-dd"));
  const [isVisitDialog, setIsVisitDialog] = useState(false);
  const [isVendorDialog, setIsVendorDialog] = useState(false);
  const [isEditVendorDialog, setIsEditVendorDialog] = useState(false);
  const [selectedVisit, setSelectedVisit] = useState<any>(null);
  const [editingVendor, setEditingVendor] = useState<any>(null);

  const [vendorData, setVendorData] = useState({
    name: "", vendorCode: "", contactPerson: "", mobile: "", email: "",
    address: "", city: "", lat: "", lng: "", radius: "50"
  });
  const [editVendorData, setEditVendorData] = useState({
    name: "", vendorCode: "", contactPerson: "", mobile: "", email: "",
    address: "", lat: "", lng: "", radius: ""
  });
  const [fetchingCoordinates, setFetchingCoordinates] = useState(false);
  const [fetchingEditCoordinates, setFetchingEditCoordinates] = useState(false);
  const [geolocationError, setGeolocationError] = useState<string | null>(null);
  const [geolocationEditError, setGeolocationEditError] = useState<string | null>(null);
  const [liveLocationStatus, setLiveLocationStatus] = useState<"idle" | "loading" | "success" | "error">("idle");
  const [liveLocationError, setLiveLocationError] = useState<string | null>(null);
  const [lastFetchedAddress, setLastFetchedAddress] = useState("");
  const [lastFetchedEditAddress, setLastFetchedEditAddress] = useState("");

  const { data: visits } = useListVisits({ date });
  const { data: summary } = useGetVisitSummary({ date });
  const { data: vendors } = useListVendors();
  const { data: employees } = useListEmployees();

  const [checkingOut, setCheckingOut] = useState<number | null>(null);

  // Cleanup geolocation state when vendor dialog closes
  useEffect(() => {
    if (!isVendorDialog) {
      setGeolocationError(null);
      setLiveLocationStatus("idle");
      setLiveLocationError(null);
      setLastFetchedAddress("");
    }
  }, [isVendorDialog]);

  // Cleanup edit geolocation state when edit vendor dialog closes
  useEffect(() => {
    if (!isEditVendorDialog) {
      setGeolocationEditError(null);
      setLastFetchedEditAddress("");
    }
  }, [isEditVendorDialog]);

  const createVisit = useCreateVisit({
    mutation: {
      onSuccess: () => {
        toast({ title: "Visit logged successfully" });
        setIsVisitDialog(false);
        queryClient.invalidateQueries({ queryKey: getListVisitsQueryKey() });
        queryClient.invalidateQueries({ queryKey: getGetVisitSummaryQueryKey() });
      },
      onError: (err: any) => {
        const msg = err?.response?.data?.error ?? String(err);
        toast({ title: "Failed to log visit", description: msg, variant: "destructive" });
      }
    }
  });

  useEffect(() => {
    if (!isVendorDialog) return;
    if (!navigator.geolocation) {
      setLiveLocationStatus("error");
      setLiveLocationError("Browser does not support location.");
      return;
    }

    setLiveLocationStatus("loading");
    setLiveLocationError(null);

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const latitude = pos.coords.latitude.toString();
        const longitude = pos.coords.longitude.toString();

        setVendorData((prev) => ({
          ...prev,
          lat: prev.lat || latitude,
          lng: prev.lng || longitude,
        }));

        if (!vendorData.address.trim()) {
          const address = await fetchAddressFromCoordinates(pos.coords.latitude, pos.coords.longitude);
          if (address) {
            setVendorData((prev) => ({
              ...prev,
              address,
            }));
          }
        }

        setLiveLocationStatus("success");
      },
      (err) => {
        setLiveLocationStatus("error");
        setLiveLocationError("Unable to auto-detect your current location.");
        console.warn("Vendor geo location failed:", err);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }, [isVendorDialog]);

  const createVendor = useCreateVendor({
    mutation: {
      onSuccess: () => {
        toast({ title: "Vendor added successfully" });
        setIsVendorDialog(false);
        setVendorData({ name: "", vendorCode: "", contactPerson: "", mobile: "", email: "", address: "", city: "", lat: "", lng: "", radius: "50" });
        queryClient.invalidateQueries({ queryKey: getListVendorsQueryKey() });
      },
      onError: (err: any) => toast({ title: "Failed to add vendor", description: String(err), variant: "destructive" })
    }
  });

  const updateVendor = useUpdateVendor({
    mutation: {
      onSuccess: () => {
        toast({ title: "Vendor updated successfully" });
        setIsEditVendorDialog(false);
        setEditingVendor(null);
        queryClient.invalidateQueries({ queryKey: getListVendorsQueryKey() });
      },
      onError: (err: any) => toast({ title: "Failed to update vendor", description: String(err), variant: "destructive" })
    }
  });

  const handleCheckOut = async (visitId: number) => {
    setCheckingOut(visitId);
    try {
      const res = await authFetch(`/api/visits/${visitId}/checkout`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Checkout failed");
      }
      toast({ title: "Check-out successful" });
      queryClient.invalidateQueries({ queryKey: getListVisitsQueryKey() });
      queryClient.invalidateQueries({ queryKey: getGetVisitSummaryQueryKey() });
    } catch (err: any) {
      toast({ title: "Check-out failed", description: err.message, variant: "destructive" });
    } finally {
      setCheckingOut(null);
    }
  };

  const handleLogVisit = (data: any) => {
    createVisit.mutate({ data });
  };

  /** Handle address change in Add Vendor modal without auto-fetching on every keystroke */
  const handleAddVendorAddressChange = (address: string) => {
    setVendorData({ ...vendorData, address });
    setGeolocationError(null);
    setFetchingCoordinates(false);
  };

  const handleAddVendorAddressBlur = async (address: string) => {
    const trimmed = address.trim();
    if (!trimmed || trimmed === lastFetchedAddress) return;

    setFetchingCoordinates(true);
    setGeolocationError(null);

    const coords = await fetchCoordinatesFromAddress(trimmed);
    if (coords) {
      setVendorData((prev) => ({
        ...prev,
        lat: coords.lat.toString(),
        lng: coords.lng.toString(),
      }));
      setLastFetchedAddress(trimmed);
    } else {
      setGeolocationError("Could not find coordinates for this address");
    }

    setFetchingCoordinates(false);
  };

  /** Handle address change in Edit Vendor modal without auto-fetching on every keystroke */
  const handleEditVendorAddressChange = (address: string) => {
    setEditVendorData({ ...editVendorData, address });
    setGeolocationEditError(null);
    setFetchingEditCoordinates(false);
  };

  const handleEditVendorAddressBlur = async (address: string) => {
    const trimmed = address.trim();
    if (!trimmed || trimmed === lastFetchedEditAddress) return;

    setFetchingEditCoordinates(true);
    setGeolocationEditError(null);

    const coords = await fetchCoordinatesFromAddress(trimmed);
    if (coords) {
      setEditVendorData((prev) => ({
        ...prev,
        lat: coords.lat.toString(),
        lng: coords.lng.toString(),
      }));
      setLastFetchedEditAddress(trimmed);
    } else {
      setGeolocationEditError("Could not find coordinates for this address");
    }

    setFetchingEditCoordinates(false);
  };

  const handleAddVendor = () => {
    createVendor.mutate({
      data: {
        name: vendorData.name,
        vendorCode: vendorData.vendorCode || undefined,
        contactPerson: vendorData.contactPerson || undefined,
        mobile: vendorData.mobile || undefined,
        email: vendorData.email || undefined,
        address: vendorData.address || undefined,
        lat: vendorData.lat ? Number(vendorData.lat) : undefined,
        lng: vendorData.lng ? Number(vendorData.lng) : undefined,
        radius: vendorData.radius ? Number(vendorData.radius) : undefined,
      }
    });
  };

  const openEditVendor = (vendor: any) => {
    setEditingVendor(vendor);
    setEditVendorData({
      name: vendor.name ?? "",
      vendorCode: vendor.vendorCode ?? "",
      contactPerson: vendor.contactPerson ?? "",
      mobile: vendor.mobile ?? "",
      email: vendor.email ?? "",
      address: vendor.address ?? "",
      lat: vendor.lat?.toString() ?? "",
      lng: vendor.lng?.toString() ?? "",
      radius: vendor.radius?.toString() ?? "50",
    });
    setIsEditVendorDialog(true);
  };

  const handleUpdateVendor = () => {
    if (!editingVendor) return;
    updateVendor.mutate({
      id: editingVendor.id,
      data: {
        name: editVendorData.name || undefined,
        vendorCode: editVendorData.vendorCode || undefined,
        contactPerson: editVendorData.contactPerson || undefined,
        mobile: editVendorData.mobile || undefined,
        email: editVendorData.email || undefined,
        address: editVendorData.address || undefined,
        lat: editVendorData.lat ? Number(editVendorData.lat) : undefined,
        lng: editVendorData.lng ? Number(editVendorData.lng) : undefined,
        radius: editVendorData.radius ? Number(editVendorData.radius) : undefined,
      }
    });
  };

  const visitStatusBadge = (v: any) => {
    const vs = v.visitStatus || (v.isValid ? "Inside Range" : "Outside Range");
    const classes =
      vs === "Inside Range" ? "bg-green-50 text-green-700 border-green-200" :
      vs === "Outside Range" ? "bg-red-50 text-red-700 border-red-200" :
      "bg-blue-50 text-blue-700 border-blue-200";
    return <Badge variant="outline" className={classes}>{vs}</Badge>;
  };

  return (
    <div className="flex-1 space-y-4 p-4 md:p-8 pt-6">
      <div className="flex items-center justify-between space-y-2">
        <h2 className="text-3xl font-bold tracking-tight">Field Visits & Vendors</h2>
      </div>

      <Tabs defaultValue="visits" className="space-y-4">
        <TabsList>
          <TabsTrigger value="visits">Visits</TabsTrigger>
          <TabsTrigger value="vendors">Vendors</TabsTrigger>
        </TabsList>

        <TabsContent value="visits" className="space-y-4">
          {/* Summary cards */}
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Total Visits</CardTitle>
                <Clock className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent><div className="text-2xl font-bold">{summary?.totalVisits || 0}</div></CardContent>
            </Card>
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Valid / Invalid</CardTitle>
                <CheckCircle className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold text-success">
                  {summary?.validVisits || 0} <span className="text-muted-foreground text-sm font-normal">/ {summary?.invalidVisits || 0}</span>
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Total KM</CardTitle>
                <Map className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent><div className="text-2xl font-bold">{summary?.totalKm || 0} km</div></CardContent>
            </Card>
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Collection</CardTitle>
                <MapPin className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent><div className="text-2xl font-bold">₹{(summary as any)?.collectionAmount ?? summary?.ordersCollected ?? 0}</div></CardContent>
            </Card>
          </div>

          {/* Visit History Table */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle>Visit History</CardTitle>
                <CardDescription>Daily field visit records. Click a row to view details.</CardDescription>
              </div>
              <div className="flex items-center gap-3">
                <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-[160px]" />
                <Button onClick={() => setIsVisitDialog(true)}>
                  <Plus className="mr-2 h-4 w-4" /> Log Visit
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Employee</TableHead>
                    <TableHead>Code</TableHead>
                    <TableHead>Vendor</TableHead>
                    <TableHead>Date</TableHead>
                    <TableHead>In Time</TableHead>
                    <TableHead>Out Time</TableHead>
                    <TableHead>Distance</TableHead>
                    <TableHead>Order Value</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Photo</TableHead>
                    <TableHead></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {visits?.length ? visits.map((visit: any) => (
                    <TableRow key={visit.id} className="cursor-pointer hover:bg-muted/50" onClick={() => setSelectedVisit(visit)}>
                      <TableCell className="font-medium">{visit.employeeName || visit.employeeId}</TableCell>
                      <TableCell className="font-mono text-xs text-muted-foreground">{visit.employeeCode || "-"}</TableCell>
                      <TableCell>{visit.vendorName || visit.vendorId}</TableCell>
                      <TableCell>{visit.visitDate ? format(new Date(visit.visitDate), "dd MMM yyyy") : ""}</TableCell>
                      <TableCell>{visit.visitTime || (visit.checkInTime ? format(new Date(visit.checkInTime), "h:mm a") : "-")}</TableCell>
                      <TableCell>
                        {visit.checkOutTime
                          ? format(new Date(visit.checkOutTime), "h:mm a")
                          : <span className="text-xs text-muted-foreground">-</span>}
                      </TableCell>
                      <TableCell>{visit.distance != null ? fmtDistance(visit.distance) : "-"}</TableCell>
                      <TableCell>₹{visit.orderValue || 0}</TableCell>
                      <TableCell>{visitStatusBadge(visit)}</TableCell>
                      <TableCell>
                        {visit.shopPhoto
                          ? <img src={visit.shopPhoto} alt="shop" className="h-8 w-12 object-cover rounded border" />
                          : <span className="text-xs text-muted-foreground">-</span>}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1">
                          <Button size="sm" variant="ghost" onClick={(e) => { e.stopPropagation(); setSelectedVisit(visit); }}>
                            <Eye className="h-4 w-4" />
                          </Button>
                          {visit.checkInTime && !visit.checkOutTime && userIsElevated && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="text-xs h-7 px-2"
                              disabled={checkingOut === visit.id}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleCheckOut(visit.id);
                              }}
                            >
                              {checkingOut === visit.id ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <LogOut className="h-3 w-3 mr-1" />
                              )}
                              Check Out
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  )) : (
                    <TableRow>
                      <TableCell colSpan={11} className="text-center text-muted-foreground py-8">No visits found for this date</TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Vendors Tab */}
        <TabsContent value="vendors" className="space-y-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle>Vendors Directory</CardTitle>
                <CardDescription>Manage vendor contacts and GPS coordinates.</CardDescription>
              </div>
              {userIsElevated && (
                <Button onClick={() => setIsVendorDialog(true)}>
                  <Plus className="mr-2 h-4 w-4" /> Add Vendor
                </Button>
              )}
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Company Name</TableHead>
                    <TableHead>Code</TableHead>
                    <TableHead>Contact</TableHead>
                    <TableHead>Mobile</TableHead>
                    <TableHead>City / Address</TableHead>
                    <TableHead>Latitude</TableHead>
                    <TableHead>Longitude</TableHead>
                    <TableHead>Radius</TableHead>
                    {userIsElevated && <TableHead></TableHead>}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {vendors?.length ? vendors.map((vendor: any) => (
                    <TableRow key={vendor.id}>
                      <TableCell className="font-medium">{vendor.name}</TableCell>
                      <TableCell className="font-mono text-xs">{vendor.vendorCode || "-"}</TableCell>
                      <TableCell>{vendor.contactPerson || "-"}</TableCell>
                      <TableCell>{vendor.mobile || "-"}</TableCell>
                      <TableCell className="max-w-[160px] truncate">{vendor.address || "-"}</TableCell>
                      <TableCell className="font-mono text-xs">{vendor.lat != null ? Number(vendor.lat).toFixed(6) : <span className="text-muted-foreground">-</span>}</TableCell>
                      <TableCell className="font-mono text-xs">{vendor.lng != null ? Number(vendor.lng).toFixed(6) : <span className="text-muted-foreground">-</span>}</TableCell>
                      <TableCell>{vendor.radius != null ? `${vendor.radius}m` : "-"}</TableCell>
                      {userIsElevated && (
                        <TableCell>
                          <Button size="sm" variant="ghost" onClick={() => openEditVendor(vendor)}>Edit</Button>
                        </TableCell>
                      )}
                    </TableRow>
                  )) : (
                    <TableRow>
                      <TableCell colSpan={userIsElevated ? 9 : 8} className="text-center text-muted-foreground py-8">No vendors found</TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Log Visit Modal */}
      <LogVisitModal
        open={isVisitDialog}
        onOpenChange={setIsVisitDialog}
        onSubmit={handleLogVisit}
        isSubmitting={createVisit.isPending}
        employees={employees || []}
        vendors={vendors || []}
        currentUser={user}
      />

      {/* Visit Details Dialog */}
      <VisitDetailsDialog
        visit={selectedVisit}
        open={!!selectedVisit}
        onClose={() => setSelectedVisit(null)}
      />

      {/* Add Vendor Dialog */}
      <Dialog open={isVendorDialog} onOpenChange={setIsVendorDialog}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Add New Vendor</DialogTitle></DialogHeader>
          <div className="grid gap-4 py-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="grid gap-2">
                <Label>Company Name *</Label>
                <Input value={vendorData.name} onChange={e => setVendorData({ ...vendorData, name: e.target.value })} placeholder="ABC Enterprises" />
              </div>
              <div className="grid gap-2">
                <Label>Vendor Code</Label>
                <Input value={vendorData.vendorCode} onChange={e => setVendorData({ ...vendorData, vendorCode: e.target.value })} placeholder="V001" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="grid gap-2">
                <Label>Contact Person</Label>
                <Input value={vendorData.contactPerson} onChange={e => setVendorData({ ...vendorData, contactPerson: e.target.value })} placeholder="John Doe" />
              </div>
              <div className="grid gap-2">
                <Label>Mobile</Label>
                <Input value={vendorData.mobile} onChange={e => setVendorData({ ...vendorData, mobile: e.target.value })} placeholder="9876543210" />
              </div>
            </div>
            <div className="grid gap-2">
              <Label>Email</Label>
              <Input type="email" value={vendorData.email} onChange={e => setVendorData({ ...vendorData, email: e.target.value })} placeholder="contact@vendor.com" />
            </div>
            <div className="grid gap-2">
              <Label>Address</Label>
              <div className="relative">
                <Input
                  value={vendorData.address}
                  onChange={e => handleAddVendorAddressChange(e.target.value)}
                  onBlur={e => handleAddVendorAddressBlur(e.target.value)}
                  placeholder="Street address, City"
                />
                {(fetchingCoordinates || liveLocationStatus === "loading") && <Loader2 className="absolute right-3 top-3 h-4 w-4 animate-spin text-muted-foreground" />}
              </div>
              {geolocationError && <p className="text-xs text-red-500 mt-1">{geolocationError}</p>}
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="grid gap-2">
                <Label>Latitude <span className="text-xs text-muted-foreground">(edit to override)</span></Label>
                <Input type="number" step="any" value={vendorData.lat} onChange={e => setVendorData({ ...vendorData, lat: e.target.value })} placeholder="e.g. 28.6139" />
              </div>
              <div className="grid gap-2">
                <Label>Longitude <span className="text-xs text-muted-foreground">(edit to override)</span></Label>
                <Input type="number" step="any" value={vendorData.lng} onChange={e => setVendorData({ ...vendorData, lng: e.target.value })} placeholder="e.g. 77.2090" />
              </div>
            </div>
            <div className="grid gap-2">
              <Label>Allowed Radius (metres)</Label>
              <Input type="number" value={vendorData.radius} onChange={e => setVendorData({ ...vendorData, radius: e.target.value })} placeholder="50" />
            </div>
          </div>
          <DialogFooter>
            <Button onClick={handleAddVendor} disabled={createVendor.isPending || !vendorData.name}>
              {createVendor.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
              Add Vendor
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Vendor Dialog */}
      <Dialog open={isEditVendorDialog} onOpenChange={(v) => { if (!v) { setIsEditVendorDialog(false); setEditingVendor(null); } }}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Edit Vendor — {editingVendor?.name}</DialogTitle></DialogHeader>
          <div className="grid gap-4 py-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="grid gap-2">
                <Label>Company Name *</Label>
                <Input value={editVendorData.name} onChange={e => setEditVendorData({ ...editVendorData, name: e.target.value })} />
              </div>
              <div className="grid gap-2">
                <Label>Vendor Code</Label>
                <Input value={editVendorData.vendorCode} onChange={e => setEditVendorData({ ...editVendorData, vendorCode: e.target.value })} placeholder="V001" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="grid gap-2">
                <Label>Contact Person</Label>
                <Input value={editVendorData.contactPerson} onChange={e => setEditVendorData({ ...editVendorData, contactPerson: e.target.value })} />
              </div>
              <div className="grid gap-2">
                <Label>Mobile</Label>
                <Input value={editVendorData.mobile} onChange={e => setEditVendorData({ ...editVendorData, mobile: e.target.value })} />
              </div>
            </div>
            <div className="grid gap-2">
              <Label>Email</Label>
              <Input type="email" value={editVendorData.email} onChange={e => setEditVendorData({ ...editVendorData, email: e.target.value })} />
            </div>
            <div className="grid gap-2">
              <Label>Address</Label>
              <div className="relative">
                <Input
                  value={editVendorData.address}
                  onChange={e => handleEditVendorAddressChange(e.target.value)}
                  onBlur={e => handleEditVendorAddressBlur(e.target.value)}
                />
                {fetchingEditCoordinates && <Loader2 className="absolute right-3 top-3 h-4 w-4 animate-spin text-muted-foreground" />}
              </div>
              {geolocationEditError && <p className="text-xs text-red-500 mt-1">{geolocationEditError}</p>}
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="grid gap-2">
                <Label>Latitude <span className="text-xs text-muted-foreground">(edit to override)</span></Label>
                <Input type="number" step="any" value={editVendorData.lat} onChange={e => setEditVendorData({ ...editVendorData, lat: e.target.value })} placeholder="e.g. 28.6139" />
              </div>
              <div className="grid gap-2">
                <Label>Longitude <span className="text-xs text-muted-foreground">(edit to override)</span></Label>
                <Input type="number" step="any" value={editVendorData.lng} onChange={e => setEditVendorData({ ...editVendorData, lng: e.target.value })} placeholder="e.g. 77.2090" />
              </div>
            </div>
            <div className="grid gap-2">
              <Label>Allowed Radius (metres)</Label>
              <Input type="number" value={editVendorData.radius} onChange={e => setEditVendorData({ ...editVendorData, radius: e.target.value })} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => { setIsEditVendorDialog(false); setEditingVendor(null); }}>Cancel</Button>
            <Button onClick={handleUpdateVendor} disabled={updateVendor.isPending || !editVendorData.name}>
              {updateVendor.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
              Save Changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}