# TODO: Make Bill/Receipt Photo Mandatory with Live Camera Capture

## Steps
1. ✅ **API Zod schema** — Make `billPhoto` required in `CreateExpenseBody`
2. ✅ **Backend** — Add validation to require `billPhoto` (return 400 if missing)
3. ✅ **Frontend (expenses.tsx)** — Replace file upload with live camera capture, make mandatory
