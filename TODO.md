# Auto Check-Out (Out Time) for Vendor Visits

## Steps:
- [x] 1. DB Schema - Add `check_out_time` column to visitsTable
- [x] 2. Migration - Add `check_out_time` column migration
- [x] 3. API Route - Add `POST /visits/:id/checkout` endpoint in vendors.ts and update GET routes to include checkOutTime
- [ ] 4. OpenAPI Spec - Add checkout endpoint definition
- [ ] 5. Backend zod schemas - Add CheckoutVisit schemas
- [x] 6. Frontend - Add check-out logic and "Out Time" column in visits.tsx
- [x] Ran migration to add `check_out_time` column to the visits table in the actual database

