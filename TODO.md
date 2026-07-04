# TODO

- [x] Add backend debug log for `POST /api/auth/login` to confirm request method/path in production.
- [x] Make frontend login call use `_apiBaseUrl` when available, otherwise default to `/api/auth/login`.
- [ ] Run build/tests locally if available.
- [ ] Redeploy backend + frontend.
- [ ] Verify in production server logs that `[auth] login hit` appears for the failing request.
- [ ] Confirm `405 Method Not Allowed` is gone.

